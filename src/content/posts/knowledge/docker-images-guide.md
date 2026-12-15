---
title: "Docker 镜像与容器：生命周期、数据持久化与清理"
published: 2026-12-15
updated: 2026-12-15
description: "从镜像的构成与摘要讲起，梳理容器生命周期、数据卷、仓库推送、空间清理与常见启动故障。"
image: ""
tags: ["Docker", "镜像", "容器", "数据卷", "故障排查"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

镜像和容器是 Docker 里最容易被混着说的两个词。镜像是一次构建得到的只读交付物；容器是它运行起来之后的样子，多出一层可写层，并拥有独立的进程视图。把镜像里装了什么、标签和摘要有什么区别、容器什么时候丢数据、磁盘被什么占满这些问题弄清楚，很多日常操作就不再需要死记。

## 镜像里有什么

Docker 镜像可以理解为一个特殊的文件系统，里面包含：

- **程序文件**：应用二进制，或 Python、Node 等解释器；
- **库文件**：libc、OpenSSL 以及应用依赖；
- **配置文件**：如 `nginx.conf`、`my.cnf`；
- **环境变量**：如 `PATH`、`LANG` 的预设值；
- **元数据**：启动命令、暴露端口、数据卷定义等。

镜像本身不包含独立的操作系统内核；容器与宿主机共享内核，靠 Namespace、Cgroups 和文件系统隔离来获得“像一台独立机器”的视图。因此“把应用和依赖装进镜像”和“把整个操作系统装进镜像”是两件不同的事。

## 标签与摘要：引用镜像的两种方式

`docker images --digests` 可以同时列出标签和摘要（digest）。标签是给人看的可读名字，可以随时重新指向另一个镜像；摘要对应镜像内容的固定标识。因此在生产环境，应优先记录不可变标识：

```bash
docker pull nginx@sha256:<digest>
```

标签被覆盖后，部署同一标签可能得到不同的内容；摘要则不会有这个问题。标签依然适合日常使用，只是不要把它当成“内容不变的证明”。

Docker Hub 上的镜像也有不同的来源与定位：

- [Docker Official Images（DOI）](https://docs.docker.com/docker-hub/image-library/trusted-content/#docker-official-images)：为常见软件维护的精选镜像，遵循最佳实践并定期更新。
- [Docker Hardened Images（DHI）](https://docs.docker.com/dhi/)：面向更小攻击面和合规需求的生产级强化镜像，采用极简设计；Docker 说明其以 Apache 2.0 许可免费开源。

选择哪一种要根据团队对维护责任、验证流程和镜像大小的要求决定；无论来源如何，都需要结合自身场景做验证。

## 获取镜像的几种方式

```bash
# 从 Registry 拉取
docker pull nginx

# 从 Dockerfile 构建
docker build -t myapp .

# 从已有容器提交
docker commit <container> myapp:snapshot

# 从文件导入（镜像归档由 docker save 生成）
docker load < image.tar
```

`docker commit` 适合临时保存一次试验性改动；它不记录可重复的构建步骤，不应替代 Dockerfile。`docker history nginx:latest` 可以看到镜像的构建历史，`docker system df` 可以看镜像与其他资源占用的磁盘空间。

## 列出、筛选与导出镜像

```bash
docker images
docker images -q                          # 只输出镜像 ID
docker images --digests                   # 显示摘要
docker images -f since=nginx:latest       # 在 nginx:latest 之后创建的镜像
docker images -f reference='*:latest'     # 所有带 latest 标签的镜像
docker images -f label=maintainer=demo@example.com
docker images --format "{{.Repository}}:{{.Tag}}" > images.txt
```

按体积查看或做粗略筛选时，可以借助格式化输出与系统工具：

```bash
# 在支持 sort -h 的系统上按可读体积排序
docker images --format "{{.Size}}\t{{.Repository}}:{{.Tag}}" | sort -h

# 粗略找出 GB 级镜像或 500 MB 以上的镜像
docker images --format "{{.Size}}\t{{.Repository}}:{{.Tag}}" | grep -E 'GB|^[5-9][0-9]{2}MB'
```

这两个命令都是对格式化文本的处理：`sort -h` 依赖系统实现（macOS 自带的 `sort` 就不支持），用文本筛选大小时也要留意 `1.2GB` 这类带小数的输出。

## 容器的生命周期

```text
docker create ──► Created ──docker start──► Running
                                              │
                         docker stop / kill   │
                                              ▼
                                            Exited ──docker rm──► Removed
```

对应的常用命令：

```bash
# 创建并启动容器（最常用）
docker run nginx

# 分步操作
docker create nginx          # 只创建，不启动
docker start abc123          # 启动（abc123 为示例容器 ID）

# 停止
docker stop abc123           # 先发 SIGTERM，等待宽限期后再发 SIGKILL
docker kill abc123           # 直接发 SIGKILL

# 暂停与恢复
docker pause abc123
docker unpause abc123

# 删除
docker rm abc123             # 删除已停止的容器
docker rm -f abc123          # 强制删除运行中的容器
```

`docker run` 相当于“创建 + 启动”。退出容器后它仍处于停止状态，直到执行 `docker rm` 或被 `--rm` 自动删除。日常还有一些名字相关的操作：

```bash
docker run -d --name web nginx
docker ps
docker logs web
docker logs -f web
docker rename web web-old
docker compose watch         # 开发时监听文件变化并同步/重建
```

`docker compose watch` 需要服务配置了 `develop.watch` 规则，它服务于开发过程，不是生产发布命令。

## 可写层不是存储：数据的生命周期

容器启动时会在只读镜像层上叠加一个可写层。容器删除，这一层里的内容也随之消失。下面这个例子里，写入的文件随容器一起被删除：

```bash
docker run -it --name data-demo ubuntu bash

# 在容器内执行
echo "important data" > /data.txt
exit

# 回到宿主机后删除容器
docker rm data-demo
```

注意“退出”和“删除”不同：退出后容器还在，文件也还在；执行 `docker rm` 或使用 `--rm` 之后，可写层才被移除。容器存储层应当保持无状态，需要持久化的数据要放在：

| 方式 | 存放位置 | 适用场景 |
| --- | --- | --- |
| 命名卷（Volume） | 由 Docker 管理的存储 | 数据库数据、Redis 数据、应用持久化文件 |
| 绑定挂载（Bind Mount） | 宿主机上的指定目录 | 开发时共享代码、挂载配置文件 |

```bash
# 数据卷（推荐用于数据库等持久化数据）
docker volume create app-data
docker run -d --name mysql-demo -v app-data:/var/lib/mysql mysql

# 绑定挂载
docker run -d --name nginx-demo -v /host/path:/container/path nginx
```

卷和绑定挂载会绕过容器的可写层，读写直接落到宿主机上的卷目录或指定路径，因此不会随容器删除而消失。命名卷的生命周期独立于容器，需要显式删除；`docker compose down -v` 也会删除项目的命名卷，执行前要确认数据是否可以丢弃。

## 隔离机制速览

容器之所以能“各过各的”，来自内核提供的隔离能力：

| Namespace | 隔离内容 |
| --- | --- |
| PID | 进程 ID，容器内通常从 PID 1 开始 |
| NET | 网络栈、IP 地址与端口 |
| MNT | 根目录与挂载点 |
| UTS | 主机名与域名 |
| IPC | 信号量、消息队列等进程间通信资源 |
| USER | 用户与组 ID 的映射 |

资源用量的限制与统计由 Cgroups 负责。网络隔离在容器里的具体表现——网卡、veth、网桥与端口映射——可以继续读[用 ip netns 和 veth 理解 Docker 网络隔离](/posts/knowledge/docker-network-namespaces/)。

## 推送到镜像仓库

```bash
# 登录 Docker Hub 或其他 Registry
docker login
docker login registry.example.com

# 拉取指定标签的镜像
docker pull nginx:1.28

# 标记为仓库中的完整名称
docker tag myapp:latest registry.example.com/myteam/myapp:v1.0

# 推送
docker push registry.example.com/myteam/myapp:v1.0

docker logout
```

`registry.example.com`、`myteam` 与 `v1.0` 都是占位示例，目标仓库需要已经存在并有推送权限。登录凭据交给 Docker 的凭据存储或 CI 的密钥管理，不要写进脚本提交到仓库。

## 清理：先看占用，再决定范围

```bash
docker system df
```

输出按 `TYPE` 列出 Images、Containers、Local Volumes、Build Cache 的 TOTAL、ACTIVE、SIZE 与 RECLAIMABLE，先用它判断空间花在哪里，再决定清理什么。

```bash
# 删除虚悬（<none>:<none>）镜像
docker image prune -f

# 删除所有未被使用的镜像，范围更大
docker image prune -a

# 删除所有未使用的容器
docker container prune

# 一并清理未使用的容器、网络、镜像与构建缓存
docker system prune -a
```

开发环境与 CI 可以采用不同的策略。CI 环境可以定期删除创建超过 72 小时且未被使用的镜像，例如：

```bash
docker image prune -a --filter "until=72h" -f
```

这要求运行器里确实有本地的 Docker 守护进程。清理前要确认：未使用的镜像是否还被回滚流程依赖、命名卷是否需要保留。`docker system prune` 默认不会删除卷；带上 `--volumes` 时才会处理卷。清理后再用 `docker system df` 确认回收效果。

## 常见问题排查

### 容器启动后立即退出

1. 看退出状态：

   ```bash
   docker ps -a --filter "name=mycontainer"
   ```

   `STATUS` 列中的 `Exited (1)` 表示异常退出，输出中的数字是退出码。

2. 看日志：

   ```bash
   docker logs mycontainer
   ```

3. 用交互 shell 覆盖原启动命令，进入容器后手动执行原命令，定位具体报错：

   ```bash
   docker run -it --entrypoint /bin/sh myimage:v1.0.0
   ```

### 容器在后台运行，但服务无法访问

1. 检查端口映射：`docker port mycontainer`
2. 检查容器内进程：`docker exec mycontainer ps aux`
3. 同时确认应用监听的是 `0.0.0.0` 而不是仅 `127.0.0.1`，并查看 `docker logs` 是否有启动失败的信息。

### 让已在后台运行的容器回到前台

使用 `docker attach mycontainer`。它连接的是容器的主进程：如果主进程不是交互式的，可能只能看到输出而无法输入。要安全退出且不停止容器，用 `Ctrl+P` 再按 `Ctrl+Q`。

## 写一个可复现的 Dockerfile

理解了镜像分层，Dockerfile 就不只是命令清单。下面是一个最小可用的 Python 示例：

```dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

几个要点：

- 先复制依赖清单并安装，再复制业务代码，可以最大化利用构建缓存；
- 用 `.dockerignore` 排除不需要进入构建上下文的文件；
- 安装依赖和清理临时文件尽量放在同一个 `RUN` 里，避免无用内容留在镜像层中；
- `EXPOSE` 是元数据，不会自动发布端口；运行时还需要 `-p` 或 Compose 的 `ports`；
- 不要把密码、私钥或 `.env` 复制进镜像，它们可能留在层里被检查到。

关于分层清理与构建缓存的更多讨论，见[Docker 镜像的两个易错点：分层清理与容器无状态](/posts/knowledge/docker-reading-notes/)；完整的 Compose 示例见[用 Docker Compose 搭建 FastAPI + PostgreSQL + Redis 的 Todo API](/posts/knowledge/fastapi-redis-postgres-docker/)。

## 参考资料

- [Docker 官方概览](https://docs.docker.com/get-started/docker-overview/)
- [Docker 从入门到实践](https://yeasy.gitbook.io/docker_practice/)
