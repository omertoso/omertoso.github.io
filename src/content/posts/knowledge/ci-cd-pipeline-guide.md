---
title: "从零搭建 CI/CD：GitHub Actions、Docker 与自托管 Runner"
published: 2026-12-15
updated: 2026-12-15
description: "以 Node.js 应用为例，用 GitHub Actions、Docker 与自托管 Runner 串起测试、镜像构建、部署与回滚，并整理排障和安全要点。"
image: ""
tags: ["CI-CD", "GitHub Actions", "Docker", "自动化部署", "DevOps"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

很多团队并不是没有自动化，而是自动化只覆盖了「本地能跑」：代码合并后才手动构建，上线前才手动测试，回滚时靠记忆找上一版镜像。CI/CD 要解决的是这种不可重复：让每次提交都经过同一套验证和发布步骤，并留下可追踪的产物。

本文用一个 Node.js 应用做示例，从一台 Linux 主机开始，搭出「GitHub Actions → 自托管 Runner → Docker 镜像 → Docker Compose 部署」的最小闭环。文中的仓库名、主机、域名、令牌与密码均为占位符，示例中的 `example-app`、`<dockerhub-user>` 等可按需替换。前置的 Docker 与 Nginx 知识可参考 [Docker 常用 CLI](/posts/knowledge/docker-cli-guide/) 和 [Nginx 配置笔记](/posts/knowledge/nginx-configuration-notes/)。

## 核心概念

| 概念 | 含义 | 直白理解 |
| --- | --- | --- |
| CI（持续集成） | 代码频繁合入，自动构建并运行测试 | 每次 push 都自动验证代码能否运行 |
| CD（持续交付/部署） | 通过验证后自动交付到目标环境 | CI 通过后可以自动上线 |
| Pipeline | 定义整个 CI/CD 流程的配置与脚本 | 流水线的蓝图 |
| Artifact | 构建产物，如 jar、Docker 镜像、zip | 最终要部署的东西 |
| Runner / Agent | 执行 Pipeline 的机器或进程 | 实际干活的执行器 |
| Stage | Pipeline 中的一个阶段，如 build → test → deploy | 流水线的一站 |
| Job | Stage 中的具体任务，可以并行 | 一站的多个工序 |

CI 的收益是尽早暴露问题：分支越晚合并，冲突和回归越难定位。CD 的收益是把发布变成可重复的动作，而不是临时操作。需要区分的是，**持续交付**通常在最后一步保留人工批准，**持续部署**则自动走到生产；本文示例为了演示完整链路，会在 main 分支推送后自动部署，适合学习或受控环境。

在没有 CI/CD 时，一条常见路径是：长时间分支开发 → 合并冲突 → 手动构建 → 手动上传 → 手动重启 → 出问题后回滚。接入自动化后，这条路径变为：push → 自动构建和测试 → 产出镜像 → 部署并做健康检查。流程没有变少，但每一步都被固定下来，结果也能复现。

## 工具怎么选

| 工具 | 形态 | 更适合 | 学习曲线 |
| --- | --- | --- | --- |
| GitHub Actions | SaaS，与 GitHub 仓库集成 | 个人、小团队、开源项目 | 低 |
| GitLab CI | SaaS + 自托管 | 企业全流程 | 中 |
| Jenkins | 自托管 | 传统企业、高度定制 | 高 |
| Drone CI | 自托管、轻量 | Docker 原生、简单场景 | 中 |
| Argo Workflows | Kubernetes 原生 | Kubernetes 环境 | 高 |
| Tekton | Kubernetes 原生 | Kubernetes 环境 | 高 |

可以按「GitHub Actions 入门 → GitLab CI 进阶 → Jenkins 理解传统企业环境」的顺序学习，先掌握 Pipeline、Artifact、Runner 这些通用概念，再迁移到具体工具。托管服务的免费额度与计费方式经常变化，选型时以各平台当前政策为准。

## 方案与架构

本文选择 **GitHub Actions + Docker + 自托管 Runner + Docker Compose**：Actions 负责触发与编排，Docker 把应用及运行环境打包成不可变镜像，自托管 Runner 负责执行，目标主机上的 Compose 负责运行。这样可以在不引入 Kubernetes 的情况下理解完整链路。

```text
开发者 push / 提 PR
        │
        ▼
GitHub 触发 Workflow
        │
        ▼
自托管 Runner
  ├─ checkout 代码
  ├─ lint、测试
  ├─ 构建并推送镜像
  └─ 通过 SSH 触发部署
                │
                ▼
目标主机：Docker Compose（app + Nginx）
  └─ 镜像以 commit SHA 为 tag，部署动作可重复
```

Runner 是执行 Job 的机器，Job 中的命令会在这台机器上运行。自托管 Runner 的好处是可以复用已有主机和学到更底层的东西，但也要把它当成生产服务器来管理：限制账号权限、及时更新、不要让它接触不必要的密钥。若仓库是公开的，不要把 `pull_request` 触发的构建放到自托管 Runner 上执行，因为来自外部贡献者的代码不受信任；更稳妥的做法是 PR 测试使用 GitHub 托管 Runner，只有可信分支才用自托管 Runner 做构建和部署。

## 准备实验环境

学习阶段推荐使用可随时重建的本地虚拟机（例如 VirtualBox 中的 Ubuntu）或一次性云主机；Windows 用户可用 WSL2，预算有限也可以用树莓派。下面以 Debian/Ubuntu 系为例，其他发行版替换包管理器命令即可。

```bash
# 更新系统
sudo apt update && sudo apt upgrade -y

# 安装 Docker：先阅读官方安装脚本，再决定是否执行
curl -fsSL https://get.docker.com | bash
sudo usermod -aG docker "$USER"   # 重新登录后生效

# Docker Compose 插件
sudo apt install docker-compose-plugin -y

# 自托管 Runner 及本地构建都需要 Node.js（示例用 20.x）
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install nodejs -y
```

## 注册自托管 Runner

在 GitHub 仓库的 **Settings → Actions → Runners → New self-hosted runner** 页面选择 Linux，页面会给出与系统架构匹配的下载链接和校验和。按页面提示执行：

```bash
mkdir actions-runner && cd actions-runner

# 下载链接使用页面给出的地址，不要照抄示例
curl -o actions-runner-linux-x64.tar.gz -L "<runner-download-url>"
tar xzf ./actions-runner-linux-x64.tar.gz

# 注册：URL 与 token 均来自 Runner 页面
./config.sh --url https://github.com/<owner>/<repo> --token <runner-registration-token>

# 前台试跑
./run.sh

# 正式使用时安装为 systemd 服务
sudo ./svc.sh install
sudo ./svc.sh start
```

注册 token 是短期凭据，不要提交到仓库，也不要把它和仓库的访问令牌混用。注册完成后回到 Runner 页面确认状态为 Idle。正式环境建议用专用低权限账号运行 Runner，并由 systemd 托管；不要让 Runner 以 root 身份直接部署生产服务。

## 编写第一条流水线

下面的 Workflow 假设项目已经能通过 `npm ci`、`npm run lint` 和 `npm test`。它分为三个阶段：`test` 负责检查，`build-image` 只在 main 分支推送时构建并推送镜像，`deploy` 通过 SSH 在目标主机上更新 Compose 服务。提交到 `.github/workflows/ci-cd.yml`。

```yaml
name: CI/CD

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

permissions:
  contents: read

env:
  DOCKER_REGISTRY: docker.io
  IMAGE_NAME: "<dockerhub-user>/example-app"

jobs:
  test:
    runs-on: self-hosted
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: npm

      - name: 安装依赖
        run: npm ci

      - name: 代码检查
        run: npm run lint

      - name: 单元测试
        run: npm test -- --coverage

      - name: 上传覆盖率报告
        uses: actions/upload-artifact@v4
        with:
          name: coverage-report
          path: coverage/

  build-image:
    needs: test
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: self-hosted
    steps:
      - uses: actions/checkout@v4

      - uses: docker/login-action@v3
        with:
          username: ${{ secrets.DOCKER_USERNAME }}
          password: ${{ secrets.DOCKER_PASSWORD }}

      - uses: docker/build-push-action@v5
        with:
          context: .
          push: true
          tags: |
            ${{ env.DOCKER_REGISTRY }}/${{ env.IMAGE_NAME }}:${{ github.sha }}
            ${{ env.DOCKER_REGISTRY }}/${{ env.IMAGE_NAME }}:latest

  deploy:
    needs: build-image
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: self-hosted
    steps:
      - name: 通过 SSH 部署到目标主机
        uses: appleboy/ssh-action@v1.0.3
        with:
          host: ${{ secrets.DEPLOY_HOST }}
          username: ${{ secrets.DEPLOY_USER }}
          key: ${{ secrets.DEPLOY_SSH_KEY }}
          script: |
            set -e
            cd /opt/example-app
            export IMAGE_TAG=${{ github.sha }}
            docker compose pull app
            docker compose up -d --remove-orphans
            docker image prune -f
```

这段配置里，镜像使用 `github.sha` 作为不可变 tag，所以每次部署都能对应到一个确定的提交。`<dockerhub-user>` 要换成你的 Docker Hub 用户名或组织名；只写仓库名会落到官方镜像命名空间，无法向你的账号推送。`needs` 保证阶段顺序，`if` 让 PR 只做测试、不构建也不部署。`appleboy/ssh-action` 和 Docker Hub 只是示例；生产环境也可以换成 GitLab CI、自建部署脚本或 Kubernetes，安全上建议把第三方 Action 固定到具体 commit SHA，而不是只依赖可移动的版本 tag。

需要在仓库的 **Settings → Secrets and variables → Actions** 中准备以下 Secrets，它们不会写进仓库：

| Secret | 用途 |
| --- | --- |
| `DOCKER_USERNAME` / `DOCKER_PASSWORD` | 登录 Docker 镜像仓库 |
| `DEPLOY_HOST` | 目标主机地址 |
| `DEPLOY_USER` | SSH 登录用户 |
| `DEPLOY_SSH_KEY` | 与目标主机 `authorized_keys` 匹配的私钥 |

## 配套的 Docker 配置

### 多阶段 Dockerfile

下面的 Dockerfile 使用两个阶段：构建阶段安装依赖，运行阶段只复制所需产物，并用非 root 用户启动。

```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

FROM node:20-alpine AS runtime
WORKDIR /app
RUN addgroup -g 1001 appgroup && adduser -u 1001 -G appgroup -s /bin/sh -D appuser
COPY --from=builder /app/node_modules ./node_modules
COPY . .
USER appuser
EXPOSE 3000
CMD ["node", "src/index.js"]
```

示例假设 `node src/index.js` 可以直接运行，不需要在构建阶段编译 TypeScript 或打包前端产物；如果项目需要构建步骤，应在 builder 阶段先安装全部依赖并完成构建，再把结果复制到运行阶段。建议再放一个 `.dockerignore`，避免把本地依赖、测试覆盖率、`.git` 和 `.env` 打进构建上下文：

```text
node_modules
coverage
.git
.env
```

### 目标主机上的 docker-compose.yml

Compose v2 不再需要 `version` 字段。这里让 app 只暴露在 Compose 网络内，由 Nginx 统一接收 80/443，`IMAGE_TAG` 由部署脚本注入，确保拉取的就是本次提交构建的镜像。

```yaml
services:
  app:
    image: "docker.io/<dockerhub-user>/example-app:${IMAGE_TAG:?set IMAGE_TAG}"
    restart: unless-stopped
    environment:
      NODE_ENV: production
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://127.0.0.1:3000/health"]
      interval: 30s
      timeout: 10s
      retries: 3

  nginx:
    image: nginx:alpine
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx.conf:/etc/nginx/nginx.conf:ro
    depends_on:
      - app
```

这份 compose 假设 `/opt/example-app/nginx.conf` 已把请求代理到 `http://app:3000`，具体写法见 [Nginx 配置笔记](/posts/knowledge/nginx-configuration-notes/)。应用需要的其他环境变量，例如 `DB_HOST`，可以在 Compose 中用 `${DB_HOST}` 引用并由部署机的 `.env` 提供；这个 `.env` 不应提交到 Git。若使用私有镜像仓库，部署机也需要先登录该仓库，否则 `docker compose pull` 会失败。若修改了 `IMAGE_NAME`，记得同步修改 Compose 里的镜像名。

## 从 GitHub Actions 到 GitLab CI

GitHub Actions 上手后，可以继续学 GitLab CI。两者的核心概念大致对应如下：

| GitHub Actions | GitLab CI |
| --- | --- |
| Workflow | Pipeline |
| Job | Job |
| Step | `script` / `before_script` / `after_script` |
| Action | 没有直接等价物，通常用 template 或 include 复用 |
| Runner | Runner |
| `.github/workflows/` | `.gitlab-ci.yml` |

下面是一份等价的 GitLab CI 示例。它把镜像推送到 GitLab 自带的镜像仓库，并在部署 job 中通过 SSH 执行 Compose 命令；部署 job 省略了 SSH 私钥加载和 `known_hosts` 的配置，实际使用时需要通过 CI/CD Variables 注入并显式配置，且不要关闭主机密钥校验。

```yaml
stages: [build, test, deploy]

variables:
  DOCKER_IMAGE: "$CI_REGISTRY_IMAGE:$CI_COMMIT_SHA"

build:
  stage: build
  image: docker:latest
  services: [docker:dind]
  before_script:
    - docker login -u "$CI_REGISTRY_USER" -p "$CI_JOB_TOKEN" "$CI_REGISTRY"
  script:
    - docker build -t "$DOCKER_IMAGE" .
    - docker push "$DOCKER_IMAGE"
  rules:
    - if: $CI_COMMIT_BRANCH == "main"

test:
  stage: test
  image: node:20
  script:
    - npm ci
    - npm test
  coverage: '/All files[^|]*\|[^|]*\s+([\d.]+)/'

deploy:
  stage: deploy
  image: alpine:latest
  before_script:
    - apk add --no-cache openssh-client
  script:
    - ssh "$DEPLOY_USER@$DEPLOY_HOST" "docker pull $DOCKER_IMAGE && docker compose up -d"
  rules:
    - if: $CI_COMMIT_BRANCH == "main"
```

再往后，可以按 Kubernetes 基础 → Helm → Argo CD 或 Flux CD（GitOps）→ Prometheus + Grafana → Terraform 的顺序扩展。容器镜像、编排和声明式部署是三个不同的层次，不必在第一天全部引入。

## 流水线设计与安全要点

| 原则 | 含义 |
| --- | --- |
| Fail Fast | 把最快、最容易失败的步骤放前面，例如 lint → test → build → deploy |
| 幂等 | 同一个提交重复执行应得到相同结果 |
| 不可变基础设施 | 变更通过流水线完成，而不是登录主机后手动修改 |
| 产物一次构建 | 同一份镜像推进 dev、staging、prod，避免每个环境各构建一次 |
| Secrets 不进仓库 | 使用平台 Secrets、CI Variables 或外部密钥管理服务 |

不要像下面这样把密码写进工作流：

```yaml
# 错误示例：密码会进入仓库历史
env:
  DB_PASSWORD: "changeme"
```

正确做法是引用平台 Secrets，并只在需要的 Job 中暴露：

```yaml
env:
  DB_PASSWORD: ${{ secrets.DB_PASSWORD }}
```

部署策略上，滚动更新逐个替换实例，适合无状态服务；蓝绿部署同时保留新旧环境，切流量后可快速回退；金丝雀发布先把小比例流量导到新版本，再逐步扩大。选择哪一种取决于回滚要求、可用的编排能力和监控成熟度，而不是越复杂越好。

回滚也应该是一条可重复的路径。使用本文的 SHA tag 方案时，可以把 `IMAGE_TAG` 切回上一个已知可用的提交对应的镜像；`git revert` 同样有效，因为它会生成新提交并重新走一遍流水线：

```bash
# 用上一个已知可用的镜像回滚（假设该 sha 镜像仍在镜像仓库）
export IMAGE_TAG=<previous-commit-sha>
docker compose -f /opt/example-app/docker-compose.yml pull app
docker compose -f /opt/example-app/docker-compose.yml up -d

# 或者撤销提交并重新触发流水线
git revert HEAD
git push

# Kubernetes 环境下的应用级回滚
kubectl rollout undo deployment/example-app
```

## 常见故障与排查

| 现象 | 可能原因 | 排查与处理 |
| --- | --- | --- |
| Runner 显示 Offline | Runner 服务停止、网络不通或主机重启后未自启 | 执行 `./svc.sh status`，检查 systemd 服务与到 GitHub 的出站连接 |
| 构建很慢 | 每次重新下载依赖 | 使用 `actions/setup-node` 的 `cache: npm` 或 `actions/cache`；自托管 Runner 可复用构建缓存 |
| 磁盘满了 | 旧镜像、构建缓存和日志堆积 | 用 `docker system df` 定位；`docker image prune -f` 清理悬空镜像，不要在共享主机上随意执行 `docker system prune -af` |
| SSH 部署失败 | 安全组或防火墙、私钥权限、`known_hosts` | 检查私钥权限为 600、目标用户 `~/.ssh/authorized_keys`；用 `ssh -v` 手动验证 |
| 环境变量不生效 | `.env` 没传进容器，或变量名不一致 | Secrets 不会自动变成容器环境变量；在 Workflow 中显式注入，或让 Compose 从部署机 `.env` 读取，核对变量名 |
| `npm ci` 报错 | `package-lock.json` 与 `package.json` 不同步 | 本地运行 `npm install` 后提交 lock 文件；CI 中继续使用 `npm ci` |
| 部署后返回 502 | 容器未就绪、健康检查失败或 Nginx 指向了旧地址 | 看 `docker compose ps`、`docker compose logs app`，再检查 Nginx 的 `error.log` 和 upstream 配置 |
| 改完配置不生效 | 没有 reload，或改的不是正在加载的文件 | 执行 `nginx -t` 后 reload；用 `nginx -T` 查看最终生效的配置 |

## 动手练习

| 序号 | 任务 | 验收标准 |
| --- | --- | --- |
| 1 | 写一个带 `/health` 接口的 Web 应用（Express、Flask 或 Gin 任选） | 本地 `curl` 能访问健康检查接口 |
| 2 | 编写 Dockerfile 与 `docker-compose.yml` | `docker compose up -d` 能启动服务，`/health` 返回正常 |
| 3 | 注册自托管 Runner | GitHub 的 Runners 页面显示 Idle |
| 4 | 编写 `.github/workflows/ci-cd.yml` | push 后自动触发流水线，日志中能看到各步骤结果 |
| 5 | 修改代码并 push | 流水线自动完成构建、推送镜像和部署，目标主机运行新版本 |
| 6 | 故意提交一个会失败的测试 | 流水线在测试阶段停下，构建与部署被跳过 |
| 7 | 演练回滚 | 把 `IMAGE_TAG` 切回上一版后，服务恢复到上一版且可对外访问 |

## 常用命令速查

```bash
# Runner 管理
./svc.sh status
./svc.sh stop
./svc.sh start
./config.sh remove --token <runner-remove-token>

# Docker 观察与清理
docker system df
docker image ls
docker ps -a
docker image prune -f          # 只清理悬空镜像
# docker system prune -af      # 慎用：会清理所有未使用资源

# 手动部署或回滚
export IMAGE_TAG=<tag>
docker compose pull app
docker compose up -d
docker compose logs -f app

# SSH 排障（确认主机指纹后再信任）
ssh -v <DEPLOY_USER>@<DEPLOY_HOST>
ssh-keyscan <DEPLOY_HOST> >> ~/.ssh/known_hosts
```

## 参考资源

- [GitHub Actions 官方文档](https://docs.github.com/en/actions)
- [GitLab CI 官方文档](https://docs.gitlab.com/ee/ci/)
- [Docker 多阶段构建](https://docs.docker.com/build/building/multi-stage/)
- [12-Factor App](https://12factor.net/)
