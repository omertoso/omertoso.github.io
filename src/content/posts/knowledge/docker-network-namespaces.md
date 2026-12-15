---
title: "用 ip netns 和 veth 理解 Docker 网络隔离"
published: 2026-12-15
updated: 2026-12-15
description: "从 Linux 网络命名空间出发，手工创建 veth 与网桥，再回到 docker bridge 的查看与验证，理解容器网络的基本链路。"
image: ""
tags: ["Docker", "Linux", "Network Namespace", "veth", "网络"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

容器里的 `ip addr` 往往只看到 `lo` 和 `eth0`，宿主机上却多出 `docker0` 和一对对 `veth` 网卡。这种差异来自 Linux 的网络命名空间。与其背 Docker 网络命令，不如先用 `ip` 手工搭一个最小模型：两个网络命名空间、一条 veth 虚拟线缆，再加一张网桥，然后把每一步对应回 Docker 的做法。

## 实验准备

以下操作直接修改 Linux 的网络配置，适合在临时虚拟机或实验主机上进行，不要在生产机上试。命令需要 root 权限，示例统一加了 `sudo`。还需要 `iproute2` 提供的 `ip`、`bridge` 等工具，以及常见的 `ping`。文中地址只使用 RFC 5737 的文档示例网段 `192.0.2.0/24`，不要把它们套到需要访问真实网络的环境里。

先看宿主机当前的网络接口，以及已有的命名空间：

```bash
ip link show
ip netns list
```

## 网络命名空间：独立的网络栈

`ip netns` 管理的是命名的网络命名空间。创建一个命名空间，再在里面执行命令：

```bash
sudo ip netns add ns-a
sudo ip netns add ns-b
sudo ip netns list

sudo ip netns exec ns-a ip link show
```

新命名空间里通常只有一个 `lo`，而且处于 DOWN 状态：

```bash
sudo ip netns exec ns-a ip link set lo up
sudo ip netns exec ns-a ping -c 2 127.0.0.1
```

`ip netns exec <name> <command>` 不是 SSH，而是在当前机器上切换命名空间后执行命令。命名空间中的网卡、地址、路由表和端口空间都是独立的：宿主机用 `ip link show` 看不到它们，`ns-a` 也看不到宿主机的物理网卡。把两个命名空间里的 `lo` 都启用，再继续下一步。

## veth pair：一根虚拟线缆

一对 veth 有两个接口，从一端发出的包会从另一端出来，效果类似一根虚拟网线。先在宿主机创建一对，再把两端分别放进两个命名空间：

```bash
sudo ip link add veth-a type veth peer name veth-b
sudo ip link set veth-a netns ns-a
sudo ip link set veth-b netns ns-b
```

这里 `netns` 后面跟的是命名空间名，不是对端的接口名。接着启用两端、启用 `lo`，并分配同一网段的地址：

```bash
sudo ip netns exec ns-a ip link set lo up
sudo ip netns exec ns-b ip link set lo up

sudo ip netns exec ns-a ip link set veth-a up
sudo ip netns exec ns-b ip link set veth-b up

sudo ip netns exec ns-a ip addr add 192.0.2.1/24 dev veth-a
sudo ip netns exec ns-b ip addr add 192.0.2.2/24 dev veth-b
```

`/24` 会让内核自动加上一条直连路由，因此不用再手工写 `ip route add`。检查地址、路由与连通性：

```bash
sudo ip netns exec ns-a ip addr show veth-a
sudo ip netns exec ns-a ip route
sudo ip netns exec ns-a ping -c 3 192.0.2.2
```

如果 `ip addr` 显示地址但没有 `UP`，回到上一步确认接口已启用；如果 ping 不通，先看 `ip route` 里有没有 `192.0.2.0/24` 这条直连路由。

一条 veth 只能把两个命名空间直接连起来。要接入第三个、第四个，就需要网桥。

## 用网桥把它们连成一个“交换机”

先删掉上一节的命名空间，再重新搭：

```bash
sudo ip netns delete ns-a
sudo ip netns delete ns-b
```

删除命名空间时，位于其中的 veth 端会随之消失，通常对端也会被一起清理。接下来建立网桥 `br-demo`：

```bash
sudo ip netns add ns-a
sudo ip netns add ns-b

sudo ip link add br-demo type bridge
sudo ip link set br-demo up
```

为每个命名空间创建一对 veth：一端留在宿主机并接入网桥，另一端放进命名空间当作容器网卡。

```bash
sudo ip link add veth-a type veth peer name veth-a-eth
sudo ip link set veth-a master br-demo
sudo ip link set veth-a up
sudo ip link set veth-a-eth netns ns-a
sudo ip netns exec ns-a ip link set veth-a-eth up
sudo ip netns exec ns-a ip link set lo up
sudo ip netns exec ns-a ip addr add 192.0.2.11/24 dev veth-a-eth

sudo ip link add veth-b type veth peer name veth-b-eth
sudo ip link set veth-b master br-demo
sudo ip link set veth-b up
sudo ip link set veth-b-eth netns ns-b
sudo ip netns exec ns-b ip link set veth-b-eth up
sudo ip netns exec ns-b ip link set lo up
sudo ip netns exec ns-b ip addr add 192.0.2.12/24 dev veth-b-eth
```

网桥在这里充当二层交换机，把连到它上面的 veth 端口转发到一起。两个命名空间在同一网段，网桥本身不配 IP 也能互通：

```bash
sudo ip netns exec ns-a ping -c 3 192.0.2.12

# 查看网桥上的端口
bridge link show | grep br-demo
```

如果还要让宿主机访问这些命名空间，或者让命名空间通过宿主机访问外部网络，就需要继续给网桥配置地址、开启转发并设置 NAT 规则。这一步已经超出本文的最小实验。

清理实验环境：

```bash
sudo ip netns delete ns-a
sudo ip netns delete ns-b
sudo ip link delete br-demo
```

再用 `ip netns list` 和 `ip link show br-demo` 确认没有残留。

## 回到 Docker：这套结构在哪里

Docker 的默认 bridge 网络正是同一套思路：宿主机上有一张 `docker0` 网桥；每启动一个容器，Docker 创建一对 veth，把一端接到网桥，把另一端放进容器的网络命名空间并命名为 `eth0`，再从地址池里为容器分配 IP。

```bash
docker network ls
docker network inspect bridge
docker network inspect <network>
```

`docker network inspect` 里的 Subnet、Gateway、Containers 可以告诉你这个网络用了哪个网段、网关是谁、有哪些容器接入。查看某个容器所接的网络：

```bash
docker inspect <container> --format '{{json .NetworkSettings.Networks}}'
docker port <container>
```

在容器里也可以做同样的观察（镜像需要带 `ip` 命令）：

```bash
docker exec -it <container> ip addr
docker exec -it <container> ip route
```

如果镜像里没有 `ip`，可以在运行 Docker 的 Linux 主机上，用容器的宿主机 PID 进入它的网络命名空间：

```bash
PID=$(docker inspect -f '{{.State.Pid}}' <container>)
sudo nsenter -t "$PID" -n ip addr
```

在 macOS 或 Windows 上使用 Docker Desktop 时，容器跑在 Linux 虚拟机里，这个 `nsenter` 命令要在虚拟机内部执行，而不是在宿主机终端里。

## 从手工模型看 Docker 的行为

| 手工操作 | Docker 中对应的机制 |
| --- | --- |
| `ip netns add` | 容器创建时拥有独立的网络命名空间 |
| `ip link add ... type veth` | Docker 为容器创建 veth pair |
| `ip link set veth-a master br-demo` | 宿主机端接到 `docker0` 或 Compose 创建的网桥 |
| `ip addr add 192.0.2.11/24` | Docker 通过 IPAM 给容器分配地址 |
| `ip route` | 容器内的默认路由指向网桥网关 |
| `ip netns exec ... ping` | 相当于用 `docker exec` 进入容器做连通性检查 |

Docker 还多做了两件便利的事：在用户自定义的 bridge 网络（包括 Compose 创建的网络）中，Docker 提供了内置 DNS，容器可以用服务名或容器名找到彼此；而在默认 bridge 网络上，按名称互访并不可靠。另一个是端口发布——`-p 8080:80` 依赖宿主机的 iptables/NAT 规则把流量转到容器地址，因此容器内看不到占用 8080，宿主机却可以访问。

对应的网络模式也很容易理解：

- **bridge**：容器用自己的网络命名空间，通过网桥与其他容器通信，这是默认模式；
- **host**：容器直接共享宿主机的网络命名空间，不再有自己的独立网络栈；
- **none**：只有回环接口，没有外部网络。

## 排查时的检查顺序

理解了上面的结构，遇到“容器 ping 不通另一个容器”“服务名解析失败”时，可以按层次查：

1. 两个容器是否在同一个 Docker 网络里；
2. 容器内是否有地址、路由是否正确，`ip addr` 与 `ip route` 看到什么；
3. 服务名能否解析：在容器内用 `getent hosts <service>` 测试，并查看服务名是否是 Compose 的服务名；
4. 宿主机桥上的 veth 端口是否存在，网桥是否启用；
5. 需要的端口是否已发布，或者从 Nginx 到上游是否指向了服务名而不是 `localhost`。

这就是网络命名空间的价值：当你知道每个容器只是拥有自己的网络栈、再由 veth 和网桥接在一起，Docker 网络就不再是一组需要死记的命令，而是一张能逐层排查的图。应用侧的连通性排查可以继续参考[Docker 排障常用命令](/posts/knowledge/docker-cli-guide/)；容器、镜像与存储机制的整体关系见[Docker 的架构与运行机制](/posts/knowledge/docker-architecture-framework/)。
