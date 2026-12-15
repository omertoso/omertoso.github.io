---
title: "Docker 学习地图：从会用到理解 L4 的能力清单"
published: 2026-12-15
updated: 2026-12-15
description: "把 Docker 学习拆成六个层级，逐项列出从跑起容器到理解分层、Namespace 与 Cgroups 的自检清单。"
image: ""
tags: ["Docker", "容器", "学习路线", "DevOps"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

Docker 的学习很容易停在“能跑起来”这一步：会拉镜像、会启动容器，也能用 Compose 一次拉起几个服务。再往下走，难点就从命令变成了机制——镜像为什么能复用，容器之间为什么互不看见，资源限制到底落在哪一层。下面这张学习地图把 Docker 分成六层，并给出每一层可以自检的问题。

## 六级能力地图

| 层级 | 阶段 | 关注点 | 代表性能力 |
| --- | --- | --- | --- |
| L1 | User | 使用现成镜像 | `run` / `pull` / `ps` |
| L2 | Builder | 构建自己的镜像 | 写 Dockerfile |
| L3 | Operator | 管理多容器应用 | Compose、Volume、Network |
| L4 | Engineer | 理解运行机制 | Layer、Namespace、Cgroups |
| L5 | DevOps | 接入发布流程 | CI/CD、Registry、部署 |
| L6 | Cloud Native | 面向集群与平台 | Kubernetes、微服务、平台工程 |

这张表的顺序不是硬性门槛，而是一个检查依赖关系的方式：L4 解释 L2、L3 里“为什么这样有效”，L5、L6 则把单机上的容器放进更大的交付与运行体系。

## L1 User：把现成镜像跑起来

目标是不依赖教程，能把一个公开镜像变成可访问的服务。

- 能说清 `docker run`、`docker start`、`docker ps` 的关系，知道 `docker ps -a` 才能看到已经退出的容器。
- 能用 `-p` 做端口映射，并用 `curl` 从宿主机验证服务。
- 会用 `docker logs` 与 `docker logs -f` 看输出，能区分“容器退出了”和“容器在运行但服务异常”两类问题。

自检：给你一个镜像名和端口，你能自己把它运行起来，并解释访问宿主机端口时请求经过了哪几步。

## L2 Builder：把应用做成镜像

目标是让镜像可以重复构建，而不是手工改出来的一个快照。

- 能读懂 Dockerfile 中的 `FROM`、`WORKDIR`、`COPY`、`RUN`、`EXPOSE`、`CMD`。
- 能把依赖安装放在复制业务代码之前，知道这样能提高构建缓存的命中率。
- 知道 `.dockerignore` 的作用，能把不需要的文件挡在构建上下文之外。
- 能用 `docker build -t <name>:<tag> .` 构建并运行自己的镜像。

自检：能按 Dockerfile 的指令顺序，逐层讲出镜像里最终多了什么。

## L3 Operator：让多个容器一起工作

目标是从“一个容器”过渡到“一套可管理的服务”。

- 能用 Compose 声明多个服务，用 `docker compose up -d` 启动，用 `docker compose down` 停止。
- 能区分命名卷（named volume）与绑定挂载（bind mount），并按用途选择：数据库数据、日志，还是开发时代码同步。
- 能让容器通过服务名互相访问，知道容器里的 `localhost` 不是宿主机，也不是另一个容器。
- 看得懂 `docker network inspect`、`docker volume ls`、`docker inspect` 的关键字段。
- 能解释 `docker compose down` 与 `docker compose down -v` 的差别：前者保留命名卷，后者会连带删除卷。执行带 `-v` 的命令前，先确认数据是否可以丢弃。

自检：给一个“API 连不上数据库”的场景，你知道先查网络、服务名，还是先查应用日志。

## L4 Engineer：理解 Docker 为什么成立

L4 是分水岭。会用 Compose 但说不清机制，遇到问题时往往只能靠猜。这一层的要求是能解释四个机制：

- **Layer**：镜像由只读层叠加而成，Dockerfile 中的每条相关指令会产生一层；只改后面的层时，前面的层可以复用缓存。底层用联合文件系统（如 OverlayFS）呈现为一个完整文件系统，修改只读层中的文件时触发 Copy-on-Write。
- **Namespace**：容器进程拥有独立的 PID、网络、挂载、主机名等视图。常见的是 PID、NET、MNT、UTS、IPC、USER 这几类命名空间。
- **Cgroups**：命名空间负责“看见什么”，cgroups 负责“能用多少”。CPU、内存等资源限制与统计落在这里，而不是 Namespace 里。
- **数据生命周期**：容器运行时多出一个可写层，它的生命周期与容器绑定；镜像层只读，需要长期保存的数据应放入 Volume 或绑定挂载。

会用的检查命令：

```bash
docker history <image>
docker inspect <container>
docker stats
```

三个必须能回答的问题：

1. 删除容器后，在容器里新建的文件为什么一起消失了？哪些路径不受这个生命周期影响？
2. 为什么两个容器里的 `localhost:8000` 可能指向不同进程，而 `postgres:5432` 又能通过服务名工作？
3. 怎样限制一个失控进程，使它不至于吃光宿主机的 CPU 或内存？

想把这三题补扎实，可以依次阅读：[Docker 的架构与运行机制](/posts/knowledge/docker-architecture-framework/)、[用 ip netns 和 veth 理解 Docker 网络隔离](/posts/knowledge/docker-network-namespaces/)、[Docker 镜像与容器：生命周期、数据持久化与清理](/posts/knowledge/docker-images-guide/)。

## L5 DevOps：让镜像进入发布流程

目标是让“在本地能跑”变成“每次提交都能得到一致的交付物”。

- 能画出从 Git push、CI、镜像构建、推送 Registry 到部署的流程，并知道每一步的产物是什么。
- 理解标签与摘要的区别：标签可能被重新指向，摘要则对应固定内容；生产环境应使用不可变标识。
- 会登录 Registry、推送镜像，也知道凭据应当来自密钥管理，而不是写进仓库。
- 能区分“构建成功”与“部署成功”，知道失败时要回到镜像、配置还是运行环境去查。

## L6 Cloud Native：把容器交给编排系统

目标是理解单机容器运行时与集群编排的边界。

- 能解释 Pod、Deployment、Service、Ingress 各自解决什么问题。
- 知道 Docker 面向单机容器运行时，Kubernetes 负责集群层面的调度、服务发现与滚动管理。
- 了解微服务与平台工程为什么建立在容器镜像这种交付物之上。

这一层不必在 L4 之前触碰；先把分层、隔离、资源控制和数据持久化弄清楚，再去看 Kubernetes，许多概念会容易得多。

## 怎样使用这张清单

不要把它当成需要一次学完的课程表。更实际的用法是定位：遇到问题时，判断自己卡在哪一层，再回到对应条目补课。

每个条目尽量用两个标准检查自己：**能解释**，即不用术语堆砌也能讲清原因；**能验证**，即能给出命令或一个可观察的现象来证明判断。只会敲命令但讲不出原因，通常说明还停在上一层；只会背概念而从未验证过，则容易在真实故障里迷失。

L4 的内容不多，却值得停久一点。等你能自然地回答前面那三个问题，再进入 Registry、CI/CD 和集群编排，会发现自己学的不是更多命令，而是一张能互相解释的知识网。
