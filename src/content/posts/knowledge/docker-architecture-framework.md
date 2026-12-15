---
title: "Docker 的架构与运行机制：从镜像分层到容器隔离"
published: 2026-12-15
updated: 2026-12-15
description: "梳理镜像、容器与仓库的关系，解释 Docker Engine 如何借助分层文件系统、Namespace 与 Cgroups 运行容器，并串起存储、网络与 Compose。"
image: ""
tags: ["Docker", "容器", "架构", "Namespace", "DevOps"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

很多人第一次用 Docker，是从一句 `docker run nginx` 开始的。命令很短，但要真正用得住，需要知道它背后有哪些对象、镜像为什么能复用、容器又为什么能互相隔离。本文按“对象—引擎—镜像—容器—数据—网络—编排—交付”的顺序，搭一个整体框架。

## 为什么需要容器

Docker 解决的问题可以概括为三点：

- **环境一致**：把应用连同它的运行时、依赖和配置一起打包，减少“在我机器上是好的”这类差异。
- **交付更快**：构建一次，按镜像分发到测试、预发和生产环境，不必手工安装一遍。
- **资源利用率更高**：容器是共享宿主机内核的隔离进程，不需要为每个应用运行一套完整的客户机操作系统。

它也因此成为 DevOps 和微服务的基础设施：持续交付需要一个稳定的交付物，微服务则需要一种轻量、可复制、易于横向扩展的运行方式。贯穿这些实践的核心思想是 **Build Once, Run Anywhere**、**Immutable Infrastructure**（不可变基础设施）与**容器化交付**：环境的变化通过重新构建和替换来实现，而不是进入机器现场修补。

## 三个核心对象：镜像、容器、仓库

| 对象 | 是什么 | 关键点 |
| --- | --- | --- |
| Image（镜像） | 只读的应用打包模板 | 包含文件系统、依赖、配置和启动元数据 |
| Container（容器） | 镜像的运行实例 | 在镜像之上增加可写层，运行隔离的进程 |
| Registry（镜像仓库） | 镜像的分发中心 | 提供 `pull` / `push`，保存标签与摘要 |

它们的关系可以用下面的顺序理解：

```text
Image（只读模板）
   │ docker run
   ▼
Container（运行实例）

Image ⇄ Registry（docker push / docker pull）
```

镜像构建完成后可以推送到 Registry，需要运行的机器再把镜像拉下来并实例化；容器本身通常不在机器之间搬运。一次 `docker run` 做的事，就是基于镜像创建一个带独立文件系统、网络和资源限制的进程。

## Docker Engine：从命令行到内核

下图是一个简化后的职责视图：

```text
docker CLI
   │ API 请求（经本地 socket）
   ▼
dockerd（Docker Daemon）
   │
   ├── containerd ──► runc ──► 容器进程
   │                           ├── Namespaces
   │                           └── Cgroups
   ├── 镜像与构建（如 BuildKit）
   ├── 网络（bridge 等）
   └── 存储（OverlayFS、Volume）
```

- **CLI**：接收用户命令，把它翻译成对 Docker Daemon 的 API 请求。
- **Docker Daemon（dockerd）**：管理镜像、容器、网络和卷，对外提供 API。
- **containerd**：负责镜像拉取与容器生命周期等执行层面的工作。
- **runc**：按 OCI 规范调用内核能力，创建容器并启动其中的进程。
- **内核与文件系统**：Namespace 负责隔离视图，Cgroups 负责资源限制，OverlayFS 一类联合文件系统负责呈现镜像层。

这些组件合起来，才让“看起来像一个小型文件系统”的容器真正运行起来。

## 镜像：分层、只读、可缓存

镜像不是一整块不可拆的文件，而是由多层叠加而成。每一条会改变文件系统的 Dockerfile 指令都会留下一个只读层。下面这个 Dockerfile：

```dockerfile
FROM ubuntu
RUN apt-get update && apt-get install -y nginx && rm -rf /var/lib/apt/lists/*
COPY app /app
```

会形成类似这样的三组层结构：

```text
Layer 3   COPY app /app
Layer 2   RUN apt-get update && apt-get install -y nginx ...
Layer 1   基础镜像 ubuntu 的若干层
```

镜像的几个关键词：

- **分层**：共用基础层可以减少重复内容，也让镜像更容易复用和分发。
- **只读**：镜像层一旦生成就不再修改；容器启动时在其上叠一个可写层。
- **缓存**：Docker 会复用未变化的构建层。Dockerfile 的指令或它依赖的文件一旦变化，该层及其后的层通常需要重建。
- **联合文件系统与 Copy-on-Write**：联合文件系统把多层呈现成一个目录树；修改只读层里的文件时，会先把它复制到可写层再修改，这就是 Copy-on-Write。

由此得到一条很实用的构建习惯：**先放变化慢的内容**。把 `requirements.txt`、`package.json` 这类依赖清单和安装步骤放在复制业务代码之前，改代码时就不必重新安装依赖；同时用 `.dockerignore` 排除无关文件，避免无意义地破坏缓存。

## 容器：镜像加一个可写层

容器运行时，镜像层只读，容器层可写。它的本质不是“缩小的虚拟机”，而是一组被隔离的进程：

- **PID Namespace**：容器内可以看到自己的一套进程号，应用进程通常从 PID 1 开始，看不到宿主机的其他进程。
- **NET Namespace**：独立的网络栈、网卡、IP 与端口空间。
- **MNT Namespace**：独立的根目录与挂载点，决定容器看到的文件系统。
- **UTS Namespace**：独立的主机名与域名。
- **IPC Namespace**：独立的 System V IPC 与 POSIX 消息队列等进程间通信资源。
- **USER Namespace**：用户与组 ID 的映射。

另一组容易和 Namespace 混淆的是 **Cgroups**：它不决定进程“看见什么”，而决定进程“能用多少”——CPU、内存、I/O 等资源的统计与限制。Namespace 管隔离，Cgroups 管额度；资源被某个进程吃满时，往往要从 Cgroups 的限制和宿主机监控入手，而不是继续检查网络隔离。

## 数据管理：Volume 与 Bind Mount

容器可写层的生命周期与容器绑定。容器被删除，写在里面的数据也就没了。需要跨容器重启、重建而保留的数据，应放在：

- **命名卷（Named Volume）**：由 Docker 管理和存放，适合数据库数据、Redis 数据、应用持久化文件。
- **绑定挂载（Bind Mount）**：直接挂载宿主机上的目录，适合开发时共享代码、挂载配置文件。

```bash
docker run -d --name mysql-demo -v mysql_data:/var/lib/mysql mysql
docker run -d --name nginx-demo -v /host/path:/container/path nginx
```

挂载点会绕过容器的可写层，读写直接落到卷目录或宿主机路径上，因此不受容器删除的影响。命名卷的生命周期独立于容器，需要显式删除才会消失；是否使用 `down -v` 这类会删除卷的命令，执行前要先确认数据能否丢弃。

## 网络：容器如何互相看见

Docker 常见网络模式有：

| 模式 | 含义 |
| --- | --- |
| bridge | 默认模式，容器接入桥接网络，通过独立的网络命名空间通信 |
| host | 容器共享宿主机网络栈，不创建自己的网络隔离 |
| none | 只有回环接口，没有外部网络 |
| overlay | 跨主机通信，常见于 Swarm 集群；Kubernetes 通常由 CNI 插件负责跨节点网络 |

容器之间通信依赖几样东西的配合：

```text
Container A                    Host                    Container B
   eth0 ── veth 一端 ── docker0（网桥）── veth 一端 ── eth0
```

- **veth pair**：一对虚拟网卡，从一端发出去的包会从另一端出现；一端放在容器网络命名空间里，另一端接在宿主机网桥上。
- **bridge**：宿主机的虚拟交换机，把多个容器的 veth 连在一起。
- **iptables/NAT**：处理端口发布与出站地址转换；`-p 8080:80` 的端口映射就发生在这里。

在用户自定义的 bridge 网络（包括 Compose 创建的网络）中，Docker 的内置 DNS 允许容器用服务名或容器名找到对方；默认 bridge 网络上按名字互访则不能依赖这一点。关于手工搭 netns、veth 和网桥的过程，可以继续阅读[用 ip netns 和 veth 理解 Docker 网络隔离](/posts/knowledge/docker-network-namespaces/)。

## Compose：把多容器应用描述成一个项目

Compose 用一个 YAML 文件描述多个服务及其网络、卷等资源。例如：

```yaml
services:
  api:
    build: .
  redis:
    image: redis:7
  nginx:
    image: nginx:latest
    ports:
      - "80:80"
```

它的价值有三点：用声明式文件定义多容器应用，一条命令启动或停止整组服务，让环境配置成为版本可控的项目文件。Compose 不替代 Docker Engine，它只是在更高一层组织镜像、容器、网络和卷。服务之间通过 Compose 网络和其中的服务名解析互相访问，所以应用配置里写的是 `postgres:5432`，而不是 `localhost:5432`。

## Docker 在 DevOps 流水线中的位置

```text
Git push → CI/CD → docker build → push Registry → Deploy → Kubernetes
```

- **构建**：CI 根据 Dockerfile 把代码变成镜像。
- **分发**：把镜像打上标签并推送到 Registry；生产环境更应关注不可变的镜像摘要，而不仅是可被覆盖的标签。
- **部署**：运行环境拉取同一份镜像。环境差异通过环境变量、挂载、配置文件和密钥管理来注入，而不是重新打一个只属于该环境的镜像。
- **编排**：如果部署目标是集群，接下来的调度与扩缩容由 Kubernetes 一类系统负责。

这个流程也解释了“不可变基础设施”：变更时构建新镜像、替换运行实例，而不是进入容器里热改文件。

## Docker 与 Kubernetes：不在同一个层面

Docker 主要解决单机上的问题：镜像构建、容器运行、本地网络与存储。Kubernetes 是集群层面的容器编排系统，关注的是把容器调度到节点上，并管理副本、服务发现和流量入口。

- **Pod**：调度的最小单位，包含一个或多个共享网络与存储的容器。
- **Deployment**：管理副本数与滚动更新。
- **Service**：为一组 Pod 提供稳定的访问入口。
- **Ingress**：提供 HTTP 层的入口路由。

Kubernetes 不负责构建镜像；它运行的是 CI 构建并推送到 Registry 的镜像。把两者分清，就不会用“单机 Docker 的直觉”去理解集群中的服务发现、网络与存储问题。

## 安全：把最小权限带进镜像和运行时

安全不是最后加的一道检查，而是贯穿镜像与运行时的几个选择：

- **Rootless**：让 Docker 守护进程和容器以非 root 用户运行，降低进程被攻破后的影响。
- **镜像扫描**：在 CI 中用 Trivy 一类工具检查漏洞。
- **Cosign**：对镜像签名并在部署前验证来源与完整性。
- **最小镜像**：只装运行需要的组件，减少暴露面和需要修补的软件包。
- **最小权限**：去掉不需要的 Linux Capability（如通过 `--cap-drop`），避免容器以获得过大的内核权限运行。
- **凭据不入镜像**：密码、token 通过运行时注入或密钥管理提供，不写入 Dockerfile、`ENV` 或镜像层。

这条链路和前面的内容是相通的：镜像层会被缓存和分发，写进去的东西就可能被看到；容器会共享宿主机内核，权限与资源限制就必须由运行时明确给出。理解了这些机制，再看各种命令和排障场景，会更容易判断该从哪里查起。
