---
title: "企业无线准入实施手册：从 PKI 到 RADIUS 的分阶段落地"
published: 2026-12-15
updated: 2026-12-15
description: "按准备、PKI、终端登记、准入服务、FreeRADIUS 与无线侧配置分阶段说明企业无线准入的实施要点和阶段验收。"
image: ""
tags: ["网络工程", "FreeRADIUS", "EAP-TLS", "PKI", "实施手册"]
category: "网络工程"
draft: false
lang: "zh_CN"
---

按阶段推进，每个阶段都以可验证的结果收口，再进入下一阶段。顺序不是随意的：先处理旧体系遗留的密钥风险，再建立新 PKI 和终端登记，之后接入准入服务与 FreeRADIUS，最后才迁移用户。下面给出每一步需要准备什么、配置哪些关键项，以及阶段验收应看什么。身份源平台和无线控制器在这里都按职责描述，具体界面与字段以实际产品文档为准。

## 阶段 0：资源与角色

| 资源 | 建议 | 说明 |
|---|---|---|
| 离线根 CA 主机 | 1 台 | 不联网，锁柜保管 |
| 硬件 HSM | 至少 3 个 | 根 CA 主备各 1，签发 CA 至少 1；测试可用软件模拟，生产必须用硬件 |
| FreeRADIUS 服务器 | 2 台 | 部署在不同机柜或故障域 |
| 准入服务主机 | 2 台 | 可以与 FreeRADIUS 同机部署 |
| 关系数据库 | 主备各 1 | 保存人员、设备、证书与会话 |
| MDM | 1 套 | macOS / iOS 通常必需；Windows 可使用 MDM 或组策略 |

| 角色 | 职责 |
|---|---|
| PKI 管理员（至少两人） | 双人保管根 CA，负责签发 CA 的生命周期管理 |
| 网络管理员 | 无线控制器与 FreeRADIUS |
| 开发 / 平台管理员 | 准入服务的开发与运行 |
| 终端管理员 | 设备登记与 MDM |
| 身份源管理员 | 配置事件订阅、导出人员名单 |

## 阶段 1：止血与旧体系退场

1. 盘点旧证书服务器上 `.key`、`.p12`、`.pfx`、`.pem` 等文件对应的证书，形成清单并全部作废。
2. 如果旧 CA 私钥也存放在同一台主机上，整个旧 CA 弃用，新体系不再信任它签发的证书。
3. 轮换无线控制器 / AP 与 RADIUS 之间的 shared secret，按站点或网段独立生成。
4. 审计旧主机的登录、sudo 与外发记录，保留证据。
5. 新体系上线前旧 SSID 继续运行，确保业务不中断；新 SSID 单独建立。

阶段出口：旧证书清单已归档，作废计划确定并开始执行。

## 阶段 2：自建 PKI

### 证书层级

```text
Root CA（离线，有效期 10 年，ECDSA P-384）
  └─ Issuing CA（在线，有效期 3 年，ECDSA P-256，私钥在 HSM）
       ├─ RADIUS 服务端证书（1 年）
       └─ 设备客户端证书（每台设备一张，90 天）
```

### 根 CA 与签发 CA

- 根 CA 密钥在离线主机的 HSM 内生成，自签根证书；只用于签发“签发 CA”的证书和根 CRL，操作完成后断电入柜。
- 根 CA 的主、备 HSM 分开存放，操作时双人在场并留存记录，备份要定期做恢复演练。
- 签发 CA 的密钥在 HSM 内生成，导出 CSR 后由根 CA 签发；准入服务通过 PKCS#11 调用私钥签名，私钥不落盘。

### 设备证书模板

| 字段 | 值 |
|---|---|
| Subject | `O=<示例组织>, CN=<设备 ID>` |
| SAN | `URI:https://example.com/accounts/<账号标识>`，`URI:https://example.com/devices/<设备 ID>` |
| Key Usage | `digitalSignature`（critical） |
| Extended Key Usage | `clientAuth` |
| Basic Constraints | `CA:FALSE`（critical） |
| 有效期 | 90 天 |
| 序列号 | 随机生成，不少于 120 位 |

签发规则：

- 只采用 CSR 里的公钥，CSR 自带的扩展字段一律丢弃；
- 签发前校验 CSR 自签名，以及 CN 与设备 ID 是否一致；
- 员工账号不是启用状态时禁止签发。

### 实现注意事项

- 在部分 Linux 与 OpenSSL 3.0 的组合中，通过 PKCS#11 让 HSM 签证书时，`openssl x509 -req` 应使用 engine 方式：`-engine pkcs11 -CAkeyform engine -CAkey "pkcs11:..."`；provider 方式可能报 `operation not supported for this keytype`，应以实际版本组合验证。
- 软件 HSM 只用于测试，生产环境必须使用硬件 HSM。

阶段出口：尝试从 HSM 导出 CA 私钥失败；HSM 签发的测试证书通过 `openssl verify` 校验。

## 阶段 3：终端不可导出私钥与登记

### 各平台方式

| 平台 | 方式 | 关键点 |
|---|---|---|
| Windows 10/11 | `certreq` + TPM | `ProviderName = "Microsoft Platform Crypto Provider"`、`Exportable = FALSE`、`MachineKeySet = TRUE` |
| macOS 13+ / iOS 16+ | MDM 下发 ACME 描述文件 | `HardwareBound = true`、`Attest = true` |
| Android | Android Enterprise 或自建登记 App | KeyStore 设置 `setIsStrongBoxBacked(true)`，并校验密钥证明 |
| Linux | TPM 2.0 的 OpenSSL / PKCS#11 提供程序 | 802.1X 客户端通过 PKCS#11 URI 使用私钥 |
| 无安全芯片的设备 | 不发证书 | 进入隔离 VLAN，或不允许接入 |

### 登记流程

1. 终端接入隔离的登记网络，或由 IT 现场处理。
2. 设备在本机生成私钥和 CSR，私钥不离开设备。
3. 登记系统核对：身份源账号为启用状态、设备归属正确、私钥保护方式为硬件。
4. 签发 CA 签发证书，准入库写入设备 ID、账号标识、证书序列号、私钥保护方式与证明结果。
5. 下发证书、根 CA 和 Wi-Fi 配置；Wi-Fi 配置中锁定 RADIUS 服务器名称，只信任自建根 CA。

### 硬件证明

- macOS / iOS：ACME 设备证明（Attest）。
- Android：Key Attestation 证书链。
- Windows / Linux：TPM 证明（EK 证书 + Make/Activate Credential）。条件不具备时，可先由 IT 现场登记，记为“已声明”，上线后再补做证明，补齐后记为“已验证”。

阶段出口：Windows 证书管理器中私钥导出选项为灰色；把证书和相关文件拷到另一台设备后，认证失败。

## 阶段 4：准入服务

### 接口边界

| 接口（示例路径） | 调用方 | 暴露范围 | 作用 |
|---|---|---|---|
| `/events` | 身份源 | 通过反向代理对外，只开放这一个路径 | 接收账号状态事件 |
| `/authorize` | FreeRADIUS | 仅 `127.0.0.1` | 准入判定，放行时返回 VLAN |
| `/accounting` | FreeRADIUS | 仅 `127.0.0.1` | 记录会话，供 CoA 使用 |
| `/healthz` | 监控 | 内网 | 健康检查 |

示例路径可以按实际实现调整；核心是暴露范围不要扩大。

### 身份源事件接入

1. 在身份源管理后台创建事件订阅，订阅账号状态变更事件。
2. 配置校验令牌（必填）和事件加密密钥（建议）。平台支持时优先使用带签名或加密的事件。
3. 保存回调地址时，平台可能发送地址验证挑战，需要在约定时限内原样返回挑战值；具体格式以平台文档为准。
4. 普通事件需要尽快返回成功，否则平台会重试；断线、吊销等耗时操作放到异步队列。
5. 处理顺序为：校验请求、解密（如已配置）、解析与校验结构、幂等去重、乱序判断、更新状态、触发后续动作。

下面是一个通用的账号状态事件示例。字段名只是示意，接入时应按身份源的事件规范做映射，并把平台状态归一为四种通用语义。

```json
{
  "eventId": "evt-0001",
  "eventType": "account.status.changed",
  "occurredAt": "2026-12-15T00:00:00Z",
  "accountId": "account-001",
  "accountState": "disabled"
}
```

### 事件安全处理

| 风险 | 处理 |
|---|---|
| 伪造请求 | 校验请求头中的令牌或签名，使用常量时间比较；不一致返回未授权，例如 401 |
| 明文冒充 | 已配置加密密钥时，拒收未加密的请求 |
| 重放 | 按事件唯一标识去重，并持久化去重记录 |
| 乱序 | 比较事件发生时间与库中记录的更新时间，早于当前状态的事件直接丢弃 |
| 时钟偏差 | 服务器时间统一走 NTP |
| 未知事件类型 | 按平台规范返回处理结果，记录日志，不触发状态变更 |

### 账号状态与准入动作

| 身份源语义 | 准入动作 |
|---|---|
| 启用 | 允许认证 |
| 禁用 | 拒绝新认证，对在线会话发送 Disconnect-Request |
| 离职 | 同上，并吊销该账号名下全部设备与证书 |
| 未激活 | 拒绝认证，禁止签发证书 |

不同平台的状态名可以不同，接入层统一映射为这四类，不要直接在判定代码里判断平台私有字段。

### 初始化与对账

- 上线前：从身份源导出全员名单，导入准入库。
- 每周：再次导出全量名单，与准入库比对；有差异就告警，并以身份源数据为准修正。

### 数据模型

字段为概念示例，具体命名可按实现调整。

| 表 | 主要字段 |
|---|---|
| accounts | 账号标识，姓名，联系方式，状态，部门 ID，角色 ID，状态更新时间 |
| devices | 设备 ID，账号标识，私钥保护方式，证明结果，状态，最后在线时间 |
| certificates | 证书序列号，设备 ID，公钥指纹，生效时间，到期时间，状态 |
| processed_events | 事件 ID，事件类型，接收时间 |
| radius_sessions | 计费会话 ID，NAS 地址，MAC，设备 ID，账号标识，是否活跃 |

### VLAN 策略

- 按部门 ID 或角色 ID 映射 VLAN。例如 VLAN 10 对应一类岗位，VLAN 20 对应另一类，其余启用状态的员工进入默认 VLAN。
- 私钥保护方式不是硬件、或硬件证明未通过的设备，直接拒绝或放入隔离 VLAN，具体由策略开关决定。

## 阶段 5：FreeRADIUS

### EAP 模块

- `default_eap_type = tls`，删除或注释 PEAP、TTLS、MD5、MSCHAPv2；
- `ca_file` 只放自建 CA 链，**不能**指向系统根证书包（例如 `/etc/ssl/certs/ca-certificates.crt`）；
- `tls_min_version = "1.2"`；
- 关闭 TLS 会话缓存：`cache { enable = no }`，保证每次重连都重新判断账号状态；
- 在 `tls { }` 中设置 `virtual_server = check-eap-tls`。

### check-eap-tls 虚拟服务器

逻辑如下：

```text
默认将 Auth-Type 设为 Reject
调用 rlm_rest 请求准入服务
  在调用处显式捕获 reject / fail / invalid / notfound 返回码
  只有返回 ok 或 updated 时才将 Auth-Type 设为 Accept
  将 Tunnel-*、Session-Timeout、Class 写入 outer.session-state
其余情况保持拒绝
```

对应到配置：

1. 首先 `update config { &Auth-Type := Reject }`，默认拒绝。
2. 调用 `rlm_rest` 模块请求准入服务，并在调用处写明 `reject = 1`、`fail = 1`、`invalid = 1`、`notfound = 1`，捕获失败返回码，避免流程中途退出。
3. 只有返回 `ok` 或 `updated` 时，才设置 `&Auth-Type := Accept`。
4. 把准入服务返回的 `Tunnel-*`、`Session-Timeout`、`Class` 写入 `outer.session-state`。

### 外层 default 站点

- `post-auth`：从 `session-state` 把 VLAN、`Session-Timeout`、`Class` 复制到 `reply`。
- `accounting`：调用 `rlm_rest`，把计费报文转发给准入服务。

在参考环境中，以上路径基于 FreeRADIUS 3.2 系列验证过，VLAN 属性能够出现在最终的 Access-Accept 中；实际部署仍要在自己的 FreeRADIUS 版本和无线控制器上复验。

### RADIUS 服务端私钥

- 常见 FreeRADIUS 3.2 部署不直接支持把 EAP-TLS 服务端私钥留在 HSM 中，只能以文件形式存放。
- 控制措施：权限设为 `0640 root:freerad`，服务器专用，禁止无关人员登录，每年轮换。
- 风险评估：EAP-TLS 下终端不发送密码，这把私钥即使泄露，攻击者也拿不到员工凭据；真正需要防复制的是设备私钥和 CA 私钥，这两把都在硬件里。服务端私钥泄露后，主要需要防范伪造热点，设备侧锁定服务器名称并只信任自建根 CA 是必要的配套措施。

### 客户端（NAS）定义

- 每个站点的 AP 网段使用独立的 shared secret，长度不少于 32 个随机字符。
- 开启 `require_message_authenticator = yes`，用于防范 BlastRADIUS 类攻击。

## 阶段 6：无线网络侧

1. 在无线控制器中配置 RADIUS Profile：认证服务器指向两台 FreeRADIUS 的 1812 端口，计费服务器指向两台 FreeRADIUS 的 1813 端口；启用 RADIUS 下发 VLAN 的支持。
2. 新建 SSID：安全协议选 WPA2 Enterprise 或 WPA3 Enterprise；绑定上述 RADIUS Profile；开启 CoA（Disconnect-Request）；计费中间更新间隔设为 300 秒。
3. 预先建好各业务 VLAN。
4. RADIUS 返回的 VLAN 属性：

```text
Tunnel-Type = 13（VLAN）
Tunnel-Medium-Type = 6（IEEE-802）
Tunnel-Private-Group-Id = <VLAN ID>
```

5. 防火墙放行 RADIUS 服务器到 AP 的 UDP 3799，并放行 AP 到 RADIUS 的 UDP 1812、1813。

## 阶段 7：试点与迁移

1. 新建测试 SSID，选择少量覆盖不同平台的终端试点，例如 5 台 Windows、2 台 macOS、1 台 Android。
2. 按[验收清单](/posts/knowledge/wireless-nac-acceptance-checklist/)逐项执行，全部通过后再进入下一步。
3. 按部门分批迁移，每批观察拒绝日志和工单。
4. 全部迁移完成后，关闭旧 SSID，旧 CA 正式下线。

任一步骤不通过，都回到上一阶段修正并重新验证，不要跳过验收直接扩大试点范围。

## 系列导航

- [系列导读与架构地图](/posts/knowledge/wireless-nac-index/)
- [方案总览](/posts/knowledge/wireless-nac-overview/)
- [验收清单](/posts/knowledge/wireless-nac-acceptance-checklist/)
- [运维与应急预案](/posts/knowledge/wireless-nac-operations-runbook/)
- [参考实现架构](/posts/knowledge/wireless-nac-reference-architecture/)
