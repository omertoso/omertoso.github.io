---
title: "自托管 OAuth 2.0 / OIDC 与 MFA：方案对比与 Authentik 实践"
published: 2026-12-15
updated: 2026-12-15
description: "对比 Authentik、Keycloak、Authelia 与 ORY 生态，梳理自托管身份认证的架构、MFA 策略、代理集成与安全加固清单。"
image: ""
tags: ["OAuth", "OIDC", "MFA", "Authentik", "自托管"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

自部署服务一多，账号体系往往先失控：每个应用各有一套密码和会话，有的开了 MFA，有的只靠一层 HTTP Basic。把认证集中到一个身份提供者（Identity Provider，IdP），应用只负责业务和授权，这是自托管 OAuth 2.0 / OIDC 方案的核心思路。本文先对比四个常见开源方案，再以 Authentik 为主线说明架构、MFA 策略、反向代理集成和安全加固。

文中的 `auth.example.com`、`app.example.com`、`<your-domain>` 以及各类密码、密钥都是占位符，示例不依赖任何个人主机或内部环境。OAuth 2.0 是授权框架，OIDC 在其上提供身份认证；日常说的「用 IdP 登录」通常走 OIDC 授权码流程。

## 架构总览

```text
                    Internet
                       │
                       ▼
        Reverse Proxy（Nginx / Caddy）
        TLS 终止 · 域名路由 · 限流
             │                     │
             ▼                     ▼
        业务服务 A/B          Authentik（IdP）
        （OAuth Client）       ├─ PostgreSQL（用户、客户端、配置）
             │                └─ Redis（缓存、会话、任务队列）
             │
             └─ 可选：应用会话存 Redis
```

各组件的职责可以分开看：

- **反向代理**：接收公网连接，终止 TLS，按域名把请求分发给业务服务或 IdP；认证入口也应只暴露必要的端口。
- **业务服务（OAuth Client）**：不保存用户密码。需要登录时把浏览器重定向到 IdP，这是标准的授权码流程。
- **IdP（Authentik）**：负责用户目录、登录流程、MFA、会话和客户端管理。
- **PostgreSQL**：保存用户、客户端和管理配置等持久数据。
- **Redis**：为 Authentik 提供缓存、会话和后台任务队列；业务应用的会话存储是另一项独立选择。

## 开源方案对比

| 方案 | 技术栈 | 协议与能力 | MFA | 部署与界面 | 许可证 | 主要取舍 |
| --- | --- | --- | --- | --- | --- | --- |
| **Authentik** | Python（Django） | OAuth 2.0、OIDC、SAML、LDAP；内置用户，支持 LDAP、Active Directory、SCIM 2.0 同步 | TOTP、WebAuthn、Duo、SMS、Email 等 | Docker Compose；现代化管理后台和可自定义登录页；支持 Outpost | MIT | 功能全面、界面和文档友好、社区活跃；资源占用略高，Python 技术栈 |
| **Keycloak** | Java（Quarkus） | OAuth 2.0、OIDC、SAML 2.0；内置用户、LDAP、自定义 SPI | TOTP、WebAuthn、条件认证策略 | Docker 或独立 Java 应用；传统 Admin Console | Apache 2.0 | 最成熟、企业特性和协议覆盖全；Java 栈偏重，配置复杂，界面较旧 |
| **Authelia** | Go | 认证门户 + 反向代理集成；可作为 OIDC Provider；用户源支持 YAML 文件、LDAP | TOTP、WebAuthn、Duo Push | Docker Compose 或单二进制；简洁登录页 | Apache 2.0 | 轻量、性能好、部署简单；不是功能完整的 IdP，复杂场景能力有限 |
| **ORY Hydra + Kratos + Oathkeeper** | Go | OAuth 2.0、OIDC；Hydra 负责授权服务器，Kratos 负责用户身份，Oathkeeper 负责代理鉴权 | 由 Kratos 提供 | Docker / Helm；无内置统一 UI，需要自行开发或组合 | Apache 2.0 | 模块化、云原生友好；组件多，学习曲线陡，需要额外维护 UI |

许可证与功能范围以各项目仓库和官方文档为准，功能会随版本变化。选型时先写下自己的硬性条件，例如是否必须 SAML、是否需要 LDAP 同步、是否接受 Java 栈、是否要求单二进制部署，再用一个小环境做验证。

在这些方案中，Authentik 常被作为入门选择：它在功能完整度、易用性和文档之间比较均衡，既能当 IdP，也能通过代理认证网关保护本身不支持 OIDC 的应用。它支持授权码流程与 PKCE，也提供 Outpost 做代理认证。这个结论不是绝对的：已有 Java 体系或强依赖 SAML、企业目录的团队，Keycloak 往往更合适；只需要给少量静态站点加一层登录时，Authelia 更轻。

## Authentik 的组件与部署

Authentik 自托管部署通常包含四类组件：

| 组件 | 作用 |
| --- | --- |
| `authentik-server` | 核心服务，提供 API、Web UI 和认证端点 |
| `authentik-worker` | 后台任务，例如邮件发送、Token 刷新等 |
| PostgreSQL | 主数据库，保存用户、客户端、策略与配置 |
| Redis | 缓存、会话及后台任务的消息队列 |

官方镜像为 `ghcr.io/goauthentik/server`，通过 `command: server` 或 `command: worker` 区分角色；数据库和 Redis 可以分别使用 `postgres`、`redis` 镜像。部署时最需要注意的是 **server 与 worker 必须使用同一套数据库、Redis、密钥和媒体存储配置**。关键环境变量包括 PostgreSQL 连接信息、`AUTHENTIK_REDIS__HOST`、`AUTHENTIK_SECRET_KEY` 等。`AUTHENTIK_SECRET_KEY` 应随机生成并妥善保存，修改后可能导致已有会话或加密数据失效。镜像版本建议固定到具体 release，不要在生产环境长期使用 `latest`；数据库、媒体文件和签名密钥都要纳入备份。

把上述组件映射到 Docker Compose，最小结构大致如下。它用于说明组件职责和共享配置，不是完整的生产模板；正式部署请按官方示例补齐健康检查、卷与版本固定等细节。

```yaml
services:
  postgresql:
    image: docker.io/library/postgres:16-alpine
    environment:
      POSTGRES_DB: authentik
      POSTGRES_USER: authentik
      POSTGRES_PASSWORD: ${PG_PASS:?set PG_PASS}
    volumes:
      - database:/var/lib/postgresql/data

  redis:
    image: docker.io/library/redis:7-alpine
    volumes:
      - redis:/data

  server:
    image: ghcr.io/goauthentik/server:latest
    command: server
    environment:
      AUTHENTIK_REDIS__HOST: redis
      AUTHENTIK_POSTGRESQL__HOST: postgresql
      AUTHENTIK_POSTGRESQL__USER: authentik
      AUTHENTIK_POSTGRESQL__NAME: authentik
      AUTHENTIK_POSTGRESQL__PASSWORD: ${PG_PASS}
      AUTHENTIK_SECRET_KEY: ${SECRET_KEY:?set SECRET_KEY}
    volumes:
      - media:/media
    ports:
      - "9000:9000"
      - "9443:9443"
    depends_on:
      - postgresql
      - redis

  worker:
    image: ghcr.io/goauthentik/server:latest
    command: worker
    environment:
      # 必须与 server 使用相同的数据库、Redis 与密钥
      AUTHENTIK_REDIS__HOST: redis
      AUTHENTIK_POSTGRESQL__HOST: postgresql
      AUTHENTIK_POSTGRESQL__USER: authentik
      AUTHENTIK_POSTGRESQL__NAME: authentik
      AUTHENTIK_POSTGRESQL__PASSWORD: ${PG_PASS}
      AUTHENTIK_SECRET_KEY: ${SECRET_KEY:?set SECRET_KEY}
    volumes:
      - media:/media
    depends_on:
      - postgresql
      - redis

volumes:
  database:
  redis:
  media:
```

示例中的 `${PG_PASS}`、`${SECRET_KEY}` 应由部署目录中不入库的 `.env` 提供；`latest` 也只是示意，正式使用时请换成固定版本。

一份起步资源参考如下，它不是官方最低要求；实际取决于用户数、并发、审计日志保留时间和是否启用额外 Outpost，部署前应按官方文档确认当前版本的兼容矩阵。

| 组件 | 起步参考 | 更宽裕的配置 |
| --- | --- | --- |
| CPU | 1 核 | 2 核 |
| 内存 | 2 GB | 4 GB |
| 磁盘 | 20 GB | 40 GB SSD |
| 操作系统 | Ubuntu 22.04 / Debian 12 / Rocky Linux 9 等主流发行版 | 使用发行版当前的稳定版本 |
| Docker | 24+ | 26+ |

## MFA 策略

Authentik 支持的常见 MFA 能力包括：

| 方式 | 说明 | 建议 |
| --- | --- | --- |
| TOTP | 基于时间的一次性密码，兼容常见验证器应用 | 建议默认开启 |
| WebAuthn | 硬件密钥或平台 Passkey，抗钓鱼能力更强 | 高价值账号优先 |
| Duo Push | 通过 Duo Security 推送 | 可选，取决于是否已有 Duo |
| SMS | 短信验证码 | 依赖第三方，安全性较弱，仅作辅助 |
| Email | 邮箱验证码 | 内置支持，安全性有限 |
| 一次性恢复码 | 丢失 MFA 设备时的恢复手段 | 应生成并离线保存 |

不必对所有应用使用同一种强度，可以按风险分层：

```text
低风险、仅内网使用的应用  → 密码
面向公网的一般应用        → 密码 + TOTP
管理员与高价值应用        → 密码 + WebAuthn + TOTP
```

在 Authentik 中，这类差异通过认证流程与策略绑定来实现：把不同的 Flow 和 Stage 绑定到应用、用户组或更细的条件上，而不是在每个业务应用中重复实现 MFA。恢复码应当像密码一样保存在受控位置；至少为管理员保留一种不依赖单一手机的恢复路径，避免设备丢失后把管理后台锁死。具体可用的因子与策略类型取决于版本和配置，上线前逐项验证登录、失败、恢复和注销流程。

## 反向代理集成

Authentik 可以通过 Outpost 提供代理认证，适合被保护的应用本身没有 OIDC 支持的情况。典型链路是：

```text
用户请求 → Nginx → 向 Authentik Outpost 发起认证子请求
                         ├─ 未登录/未完成 MFA → 跳转到 Authentik 登录流程
                         └─ 已登录 → 返回身份信息并放行
                                          │
                                          ▼
                                    目标服务
```

在 Nginx 中，这通常通过 `auth_request` 子请求实现。需要关注的要点是：认证子请求的路径、未认证时跳转到登录流程、认证 Cookie 的传递，以及把用户名、邮箱等身份头注入后端。Authentik 的官方文档提供了对应的 Nginx 模板，建议直接使用官方模板并逐项核对，不要只截取其中几行就上线。反向代理与 IdP 还要使用一致的公网域名或受信的代理头设置，否则容易出现重定向循环或回调地址错误。

如果采用应用级集成，则每个服务作为 OAuth Client，通过 OIDC 客户端库完成登录：

```text
浏览器 → 服务 A（OAuth Client） → Authentik（IdP）
         ← Redirect URI 与授权码回调 ←
         Authorization Code + PKCE
```

对于不支持 OIDC 的旧应用，可以考虑 `oauth2-proxy` 之类的通用认证代理；不过能直接改应用认证流程时，优先使用标准的 OIDC 集成。接入时确认回调地址（Redirect URI）与公网域名完全一致，客户端密钥只放在服务端，并优先使用 Authorization Code + PKCE。不要为新应用启用 Implicit 或 Resource Owner Password 这类已不推荐的流程。

## 安全最佳实践

- **全站 TLS**：业务入口和 IdP 都启用 HTTPS；Let's Encrypt 或 Caddy 可以自动签发和续期证书。
- **数据库隔离**：PostgreSQL 使用独立账号与强密码，不要和业务数据库共用凭证。
- **Secret 管理**：不要硬编码。用环境变量、容器 Secret 或 Vault 管理 `AUTHENTIK_SECRET_KEY`、数据库密码等。
- **最小暴露面**：防火墙只开放必要的 443（以及受控的管理入口）；管理后台限制来源 IP 或通过内网访问。
- **定期备份**：备份 PostgreSQL，并验证恢复流程；只备份不演练，关键时候往往不可用。
- **开启审计日志**：保留登录、MFA 变更、客户端与策略修改记录，并限制日志访问。
- **MFA 覆盖管理员**：管理员账号强制 WebAuthn 或 TOTP，恢复码离线保存。
- **禁用不安全的 OAuth 授权模式**：如 Resource Owner Password；新应用使用 Authorization Code + PKCE。
- **固定版本、及时更新**：关注安全公告，镜像固定 tag，升级前先在测试环境验证。
- **验证注销与会话**：确认用户注销后，业务应用与 IdP 的会话都按预期失效。

## 参考与延伸

- [Authentik 官方文档](https://docs.goauthentik.io/)
- [Keycloak 官方文档](https://www.keycloak.org/documentation)
- [Authelia 官方文档](https://www.authelia.com/)
- [ORY 生态](https://www.ory.sh/)
- 相关阅读：[Nginx 配置笔记](/posts/knowledge/nginx-configuration-notes/)、[Docker 架构框架](/posts/knowledge/docker-architecture-framework/)
