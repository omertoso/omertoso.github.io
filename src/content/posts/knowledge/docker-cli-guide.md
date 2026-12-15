---
title: "Docker 排障常用命令：从日志、网络到持久化的十个场景"
published: 2026-12-15
updated: 2026-12-15
description: "按运行时、构建、网络、存储与资源几个方向整理 Docker CLI，再用十个典型故障串起定位顺序和修复方法。"
image: ""
tags: ["Docker", "CLI", "故障排查", "运维"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

Docker 的命令很多，但日常用到的常常集中在几类：看容器是否还活着、读日志、进入容器确认环境、检查网络和挂载、看资源占用。麻烦在于，这些命令往往是一起用的——一个 502 可能要依次经过日志、DNS、监听地址和健康检查才能定位。本文先用一张命令地图集中常用入口，再用十个典型故障演示怎样把它们串成排查路径。示例中的 `api`、`postgres` 是 Compose 服务名，请按自己的项目替换。

## 一张按场景划分的命令地图

| 场景 | 入口命令 | 主要用途 |
| --- | --- | --- |
| Runtime | `ps`、`logs`、`exec` | 看状态、读输出、进入容器检查 |
| Build | `build`、`compose up -d --build` | 从 Dockerfile 构建并启动 |
| Network | `network ls`、`network inspect`，容器内 `ping` / `curl` | 查网络与连通性 |
| Storage | `volume ls`、`system df` | 查卷与磁盘占用 |
| Debug | `inspect`、`stats` | 看配置、挂载、状态与资源 |
| Registry | `login`、`pull`、`push` | 与镜像仓库交互 |
| Reliability | `ps` 的 STATUS、`inspect` 的 Health | 看健康检查结果 |

## 基础命令与检查方法

### 看状态、构建和启动

```bash
docker ps
docker ps -a
```

`docker ps` 只列运行中的容器；怀疑容器已经退出时，用 `docker ps -a` 才能看到 `Exited` 状态和退出码。

```bash
# 只构建镜像，不启动容器
docker build -t myapp .

# 读取 Compose 配置，需要时重新构建，并在后台启动
docker compose up -d --build
```

`docker compose config` 可以先检查 YAML 是否能被正确解析和合并；配置有问题时，它通常比启动失败后的报错更直接。

### 看日志

```bash
docker logs api

# 持续跟随输出
docker logs -f api

# 查看指定时间窗口内的日志，只留下可能的报错
docker logs --since "2025-01-01T10:00:00" --until "2025-01-01T10:10:00" api | grep -i error

# 最近 24 小时、最近 1 小时
docker logs --since 24h api | grep -i error
docker logs --since 1h api | grep -i error
```

`--since` 与 `--until` 既接受时间戳，也接受相对时长。日志来自容器主进程的标准输出和标准错误；如果应用把日志写进文件而没有输出到控制台，`docker logs` 可能看不到关键信息。

### 进入容器做检查

```bash
# 在运行中的容器里另起一个 shell 进程
docker exec -it api sh
```

进入后常见的检查有：

```bash
env                  # 环境变量是否注入，例如 DATABASE_URL、SECRET_KEY
ps aux               # 主进程是否还在
curl localhost:8000  # 容器内部能否访问自己的服务
ping postgres        # 服务名是否可解析
cat /etc/hosts       # 查看 hosts 条目
```

精简镜像里未必有 `bash`、`ps`、`curl` 或 `ping`，优先用 `sh`，并先确认所用镜像带了哪些工具。没有这些工具时，回到宿主机用 `docker inspect` 查网络配置，或临时用一个带工具的调试容器做连通性检查。

### 看网络、存储和容器详情

```bash
docker network ls
docker network inspect <network>
docker volume ls
docker system df
```

`docker inspect api` 的输出里，建议按这张清单读：

| 关注点 | 主要字段 | 能回答的问题 |
| --- | --- | --- |
| IP 与网络 | `NetworkSettings` | 容器在哪个网络、地址是什么 |
| Env | `Config.Env` | 配置是否注入 |
| Mount | `Mounts` | 数据目录是否挂了卷 |
| State | `State.Status`、`State.ExitCode` | 容器是否在运行、为何退出 |
| Health | `State.Health` | 健康检查的最近结果与输出 |

需要只看健康检查时，可以用格式化输出：

```bash
docker inspect --format '{{json .State.Health}}' api
```

### 看资源与健康状态

```bash
docker stats
docker ps
```

`docker stats` 看 CPU、内存和 I/O 的实时占用；`docker ps` 的 STATUS 列会显示 `healthy`、`unhealthy` 或 `starting`，前提是镜像或 Compose 配置了 healthcheck。

### 镜像仓库

```bash
docker login
docker push myapp:v1
```

登录凭据应通过 Docker 的凭据存储或 CI 的密钥管理提供，不要写入脚本或镜像。推送前需要先把本地镜像标记成仓库期望的完整名称。

最后提醒一句：`docker system prune` 会删除未使用的容器、网络、构建缓存等资源，`-a` 的范围更大。执行前先看 `docker system df`，确认清理范围。

## 十个排障场景

### 1. 看到 502：先去读日志

`docker compose up -d` 之后访问服务得到 502，这通常只是反向代理在说“上游不可用”，真正的原因在 `api` 容器里。先运行：

```bash
docker logs api
```

如果输出中有：

```text
ModuleNotFoundError: No module named 'psycopg2'
```

说明容器里的 Python 缺少数据库驱动。常见原因是 `requirements.txt` 没有记录这个依赖，或者改了依赖却没有重新构建镜像。补上依赖后重新构建：

```bash
docker compose up -d --build
```

单纯 `restart` 用的是旧镜像，不会把新装的依赖带进来。这也是“看日志”成为第一站的原因：它往往直接给出缺失的模块、配置键或启动参数。

### 2. API 连不上 PostgreSQL：先确认服务名

接口返回 `{"detail":"database connection failed"}` 时，可以先进容器确认网络与配置：

```bash
docker exec -it api sh
ping postgres
```

如果看到 `Name or service not known`，问题更可能在 Compose 的网络或 DNS，而不是 SQL 写法。继续检查：

```bash
cat /etc/hosts
env
```

确认 `DATABASE_URL` 中的主机名是 Compose 里 PostgreSQL 的服务名（如 `postgres`），不是 `localhost`。在 Compose 中，每个服务在项目网络里都可以用服务名访问；而 `localhost` 永远指当前容器自己。还要确认两个服务处在同一个网络里——如果配置了自定义网络，检查是否都加入了它：

```bash
docker network inspect <network>
```

需要注意，容器内地址解析主要由 Docker 的内置 DNS 完成，`/etc/hosts` 只反映其中一部分来源，不能作为唯一判断。若 DNS 正常，再回头检查用户名、数据库名和密码等连接信息。

### 3. Nginx 502：监听地址和上游地址都要对

一个常见原因是应用只监听了回环地址。FastAPI 的 Uvicorn 启动时如果写成：

```python
uvicorn.run(host="127.0.0.1")
```

容器内的 `127.0.0.1` 只覆盖该容器自己的网络栈，容器外的 Nginx 访问不到。应改成监听所有接口：

```python
uvicorn.run(host="0.0.0.0")
```

命令行启动时对应使用 `--host 0.0.0.0`。

另一个常见原因是 Nginx 的上游写错。Nginx 和 API 分处两个容器时：

```nginx
# 错误：localhost 指向 Nginx 容器自己
proxy_pass http://localhost:8000;

# 正确：使用 Compose 服务名
proxy_pass http://api:8000;
```

定位时先确认 API 自己的监听地址，再确认 Nginx 能否通过服务名找到它。修复后可以在 API 日志里看是否收到了来自 Nginx 的请求。

### 4. Compose YAML 报错：先检查缩进和冒号

`mapping values are not allowed` 通常说明解析器遇到了一个没有预料到的冒号。常见原因有两种：一个值里出现了未加引号的冒号，或者同一映射里各行的缩进不一致。例如：

```yaml
services:
  api:
    environment:
      APP_NAME: my app: demo
```

`APP_NAME` 的值里出现的第二个冒号会被 YAML 当成新的键值结构，需要给整个值加上引号：

```yaml
services:
  api:
    environment:
      APP_NAME: "my app: demo"
```

缩进错位同样会让字段落到错误的层级：

```yaml
services:
  api:
    build: .
   ports:
     - "8000:8000"
```

这里的 `ports` 和 `build` 不在同一层。正确的写法是：

```yaml
services:
  api:
    build: .
    ports:
      - "8000:8000"
```

与其盯着报错行猜，不如直接运行：

```bash
docker compose config
```

它会校验 YAML 并显示合并后的配置，定位问题通常更快。

### 5. 数据库数据“丢了”：没有挂载 Volume

如果执行 `docker compose down`、`docker compose up` 后 PostgreSQL 的数据消失，先检查 Compose 里有没有为数据目录声明持久化卷。没有挂载时，新的容器会得到一个全新的数据目录。配置应包含：

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - postgres_data:/var/lib/postgresql/data

volumes:
  postgres_data:
```

注意最外层还要声明 `volumes`，否则 Compose 无法解析该卷。验证时不要只看应用是否启动，还要用 `docker inspect <container>` 的 `Mounts` 确认数据目录确实已被挂载。

`docker compose down` 默认会保留命名卷，方便重启后继续使用；而 `docker compose down -v` 会删除卷，数据也会一起丢掉。执行带 `-v` 的命令之前，先确认数据已经备份或可以丢弃。若数据此前从未被持久化，卷本身就不存在，无法靠这条配置找回，只能从备份恢复。

### 6. Registry 超时：从 DNS 到 IPv6 逐层查

CI/CD 拉取镜像失败，日志里出现 `i/o timeout` 或 `TLS handshake timeout` 时，第一步不是改 Dockerfile，而是确认到镜像仓库的网络链路：

```bash
nslookup registry-1.docker.io
curl https://registry-1.docker.io/v2/
```

如果 `curl` 返回 401，通常说明链路已经打通——Registry 在未认证时会先以 401 发起认证挑战。超时才说明 DNS、出站网络、代理或 TLS 握手有问题。可以进一步：

- 换用 `curl -4` 验证是否只有 IPv6 路径不通；
- 检查企业网络是否需要 HTTP 代理；
- 检查 Registry 是否可达、证书链是否受信任；
- 在 Docker 的配置里使用镜像加速器、代理或明确走 IPv4；
- 修改 `daemon.json` 后需重启 Docker 守护进程再验证。

在 CI 环境里，这些问题可能由运行器所在网络造成，而不是镜像本身。具体配置方式见[Docker 镜像的两个易错点：分层清理与容器无状态](/posts/knowledge/docker-reading-notes/)。

### 7. 资源占用异常：用 stats 找到源头，再回到根因

服务器变慢时，先看哪个容器在消耗资源：

```bash
docker stats
```

如果发现 PostgreSQL 的 CPU 或内存持续升高，不要只想着“给容器多一点内存”。先查是否有慢查询、缺失索引、异常日志或较高的磁盘 I/O；这些问题在数据库内部。之后再考虑在 Compose 里加资源限制，作为隔离手段：

```yaml
services:
  postgres:
    deploy:
      resources:
        limits:
          cpus: "1.0"
          memory: 512M
```

这里的数值只是示例，需要按实际负载调整。资源限制可以防止一个服务拖垮整台机器，但不会修复慢查询本身。

### 8. 容器反复重启：日志里有答案

`docker ps` 的 STATUS 显示 `Restarting (1)`，说明容器启动后退出、退出码非零，重启策略又把它拉了起来。查看日志：

```bash
docker logs api
```

若看到 `KeyError: SECRET_KEY`，说明环境变量没有注入。把值通过 Compose 注入：

```yaml
services:
  api:
    environment:
      SECRET_KEY: ${SECRET_KEY}
```

然后在启动 Compose 的 shell 或本地 `.env` 中提供这个变量；不要把它提交到仓库，生产环境应改用密钥管理或 Docker secrets。类似地，缺失的配置文件、错误的启动命令和暂时不可用的依赖，都可能表现为循环重启。重启策略只是让容器再试一次，并不负责修复原因。

### 9. Healthcheck 显示 unhealthy，但服务其实正常

先确认健康检查命令本身能否在镜像里执行。例如 Dockerfile 里写了：

```dockerfile
HEALTHCHECK CMD curl -f http://localhost:8000/ || exit 1
```

如果镜像根本没有安装 `curl`，容器就会一直 `unhealthy`，尽管应用实际上在工作。检查最近一次测试的输出：

```bash
docker inspect --format '{{json .State.Health}}' api
```

修复方式要么在构建时安装 `curl`，要么换用镜像里已有的工具（如 `wget`，或 Python 的 `urllib`）。同时要确认健康检查访问的端口和路径正确；容器刚启动时，应用尚未就绪，也可以适当设置 `start_period` 与重试次数。`unhealthy` 表达的是“检查命令没有成功”，不等于“业务一定已经坏掉”；反过来，检查通过也不代表业务完全没有问题。

### 10. depends_on 不等于等待就绪

API 启动比 PostgreSQL 快，日志里出现 `connection refused`，这类问题是启动顺序的经典表现。只写：

```yaml
depends_on:
  - postgres
```

只保证 Compose 按顺序启动容器，不保证 PostgreSQL 已经开始接受连接。更稳妥的做法是给数据库加健康检查，并让 API 等待它健康：

```yaml
services:
  api:
    depends_on:
      postgres:
        condition: service_healthy

  postgres:
    image: postgres:16
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U admin -d demo"]
      interval: 5s
      timeout: 5s
      retries: 5
```

即便这样，应用在运行期间也可能遇到数据库暂时不可用，因此连接失败后的重试和退避逻辑仍然值得实现。`depends_on` 解决的是启动顺序，不解决运行期的连接中断。

## 把排查顺序固化成习惯

真正省时间的，不是记住所有命令，而是有一套稳定的顺序：

1. **看状态**：`docker ps -a` 或 `docker compose ps`，先确认容器是在运行、已退出还是重启中。
2. **看日志**：`docker logs`，优先找第一条真正的异常，而不是只看最后一条报错。
3. **看环境**：进入容器检查环境变量、监听地址与服务名解析。
4. **看详情**：`docker inspect` 的 Mounts、NetworkSettings、Health，确认配置是否符合预期。
5. **看资源**：`docker stats`，排除 CPU、内存和 I/O 的压力。
6. **回到根因**：镜像没重建、依赖没装、卷没挂、健康检查写错——修复之后用同样的命令和请求再验证一次。

一些信号对应的第一站：

| 现象 | 先查什么 |
| --- | --- |
| 容器立刻退出、反复重启 | `docker logs`、退出码、环境变量 |
| `unhealthy`，但服务可访问 | `State.Health`、镜像内是否有检查工具 |
| 502 | Nginx 日志、上游监听地址与服务名 |
| `connection refused` | 启动顺序、监听地址、端口映射 |
| `Name or service not known` | 服务名、是否同一网络、Docker DNS |
| 数据消失 | `Mounts`、Volume 是否声明 |
| 拉取超时 | 到 Registry 的 DNS、网络、代理与 IPv6 路径 |
| 资源异常 | `docker stats`、数据库与应用日志、资源限制 |

排查完成后别急着停在这里：把验证步骤记下来，下次再遇到同类问题时，就能从“猜”变成按证据逐项排除。
