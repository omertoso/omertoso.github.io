---
title: "ONOS 控制器与集群"
published: 2026-12-15
updated: 2026-12-15
description: "讲清面向运营商的控制器如何用「分布式核心 + Intent 抽象」把逻辑集中的控制面做成物理上的多机集群。"
image: ""
tags: ["SDN", "控制器", "ONOS", "实战"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：讲清面向运营商的控制器如何用「分布式核心 + Intent 抽象」把逻辑集中的控制面做成物理上的多机集群。

## 1. 为什么需要它

上一篇的 OpenDaylight 展示了控制器能做什么，但没回答一个致命问题：**控制器挂了怎么办**。园区网里控制器宕机几分钟还能忍，运营商骨干网上，一个机架的服务中断就是事故。所以运营商场景对控制器的要求不是「功能多」，而是「多台机器像一台一样工作」。

ONOS 就是按这个前提设计的。它一开始就把「分布式核心」放在架构中心：多台实例组成集群，共享同一份网络状态图，设备的主备归属（mastership）由集群选举产生。任何一台挂了，它管的设备会被其他实例接管，业务不断。

第二个设计是 **Intent**：应用不再直接写流表，而是声明「A 到 B 要通」。由核心负责把意图编译成具体设备的流表，链路变化时自动重编译。这让应用与设备解耦——网络拓扑变了，应用那行代码不用改。

## 2. 核心概念

| 层次 | 组成 | 职责 |
| --- | --- | --- |
| 北向 | Intent API、CLI、REST | 用「要什么」的方式表达需求，不涉及具体设备 |
| 核心 | 拓扑、设备、链路、主机、流表规则管理 | 维护全局状态图，编译 Intent，决定谁主谁备 |
| 南向 | OpenFlow、OVSDB、NETCONF、PCEP 等 provider | 与设备对话，把规则翻译成协议报文 |

常被激活的几个应用，职责各不相同：

| 应用 | 作用 | 不装的后果 |
| --- | --- | --- |
| `openflow` | OpenFlow 南向 provider | 交换机连不上，6633 不监听 |
| `fwd` | 最基础的二层转发 | 主机之间不通 |
| `proxyarp` | 代答 ARP，减少广播 | 跨网段解析慢，广播多 |
| `mobility` | 主机迁移时更新位置 | 虚拟机漂移后流量走错 |
| `sdnip` | 用 BGP 学路由并转成 Intent | 无法与传统路由域对接 |
| `cpman` | 采集控制平面消息与系统指标 | 没有控制面性能数据 |

集群相关的几个概念必须分清：

- **实例（instance）**：集群里的一个 ONOS 进程，各有自己的 IP。
- **主备（mastership）**：按**设备**粒度划分，不是按链路也不是按端口。同一台交换机在同一时刻只有一个 master 能写流表，其余是 standby。
- **分区（partition）**：集群把设备分成若干分区，每个分区由一个实例负责，便于横向扩展和故障隔离。
- **集群通信**：实例之间通过固定端口互连（默认 9876 用于节点间通信），必须双向可达。这一条不通，集群会分裂成多个「各自以为自己是唯一」的小集群。

## 3. 工作原理

```mermaid
flowchart TB
    subgraph CL["ONOS 集群"]
        N1["实例 1：master 负责 s1、s2"]
        N2["实例 2：master 负责 s3、s4"]
        N3["实例 3：standby，随时接管"]
        N1 <--> N2
        N2 <--> N3
        N1 <--> N3
    end
    APP["应用：Intent / CLI / REST"] --> N1
    N1 --> S1["交换机 s1"]
    N2 --> S3["交换机 s3"]
    N3 -.->|"只读，故障时升主"| S1
    S1 --> H["主机"]
```

1. **组集群**：每台实例先独立启动，再用 `onos-form-cluster` 把节点列表写进各自的配置。重启后实例互相发现，选出一个 leader 负责元数据一致性。
2. **分主备**：集群按设备做选举，每台交换机得到一个 master 和若干 standby。master 负责下发流表，standby 保持连接、同步状态但不写。
3. **编译 Intent**：应用提交「A 到 B 要通」，核心结合当前拓扑算出路径，把路径展开成沿途每台设备的流表规则，只发给对应设备的 master。
4. **故障接管**：某个实例失联，集群重新选举，它原来负责的设备被其他实例接管；因为状态图是共享的，接管方不需要重新学习拓扑，只需要重装流表。
5. **再平衡**：`balance-masters` 按当前实例数重新分配设备的归属，避免一台机器管太多、其他机器闲着。

关于 Intent，最需要理解的是**它不是流表**。一条 Intent 可能对应十几条流表，也可能对应零条（路径还没通）。所以「Intent 显示 installed 但 ping 不通」是正常现象，要往下查编译结果和设备状态。

SDN-IP 是 Intent 用得最漂亮的地方：ONOS 内置 BGP speaker 与外部路由器建邻居，学到路由后，把每条路由转换成一个 `MultiPointToSinglePoint` Intent（任意入口进来的、去往该前缀的流量，都交给通告这条路由的邻居）；而为维持 BGP 会话本身，还需要 `PointToPoint` Intent 保证两个 BGP 端点互通。这就是为什么 `routes` 里几条路由，`intents` 里却有几十条。

## 4. 动手实践

```bash
# 依赖 Java 8 与 Karaf。先确认版本，Java 11 以上常见启动失败
java -version

# 首次或配置损坏时清空运行时数据（会丢已保存的配置）
cd /opt/onos
./bin/karaf clean
```

进入 ONOS CLI 后激活应用并确认端口：

```text
# 装最小组合：OpenFlow 南向 + 二层转发 + ARP 代答
app activate org.onosproject.openflow
app activate org.onosproject.fwd
app activate org.onosproject.proxyarp

# 确认应用真的 ACTIVE，而不是 INSTALLED
apps -s | grep -E "openflow|fwd|proxyarp"
```

```bash
# 三个端口各有用途：6653 南向、8181 Web/REST、9876 集群内部通信
ss -lntp | grep -E "6653|8181|9876"
```

组集群（两台为例，两台都要能免密互信、时间同步）：

```bash
cd /opt/onos/bin

# 把节点列表写到每台实例的配置里；IP 用管理网地址，不要用业务地址
./onos-form-cluster 192.0.2.11 192.0.2.12
```

接交换机，并让同一台交换机同时连两个控制器：

```bash
# Mininet 先连第一台
sudo mn --controller=remote,ip=192.0.2.11,port=6653 \
        --switch=ovsk,protocols=OpenFlow13 --topo linear,4 --mac

# 再手工给每台交换机补上第二台控制器，形成双连接
sudo ovs-vsctl set-controller s1 tcp:192.0.2.11:6653 tcp:192.0.2.12:6653
sudo ovs-vsctl set-controller s2 tcp:192.0.2.11:6653 tcp:192.0.2.12:6653
```

**验证方法**：

```text
# 1. 看设备归属：每台设备应当只有一个 master，其余是 standby
masters
roles

# 2. 发现全压在实例 1 上时，做一次再平衡
balance-masters
masters

# 3. 确认连通性（集群重新分配后仍应全通）
mininet> pingall
```

`masters` 的输出应当是「设备均匀分布」，而不是全部挂在同一个实例上。如果 `roles` 里某台设备出现两个 master，说明集群没形成单一视图，先查 9876 的连通性和时间同步。切换演练：直接停掉实例 1，再执行 `masters`，看设备是否被实例 2 接管，同时 `pingall` 只应丢少量包。

监控分两层，别混用：

```text
# CPMan 看控制平面自己的开销：某台设备产生了多少控制消息
cpman-stats-list 192.0.2.11 control_message of:of:0000000000000001
```

Ganglia 看的是**主机层**指标：负载、内存、CPU、带宽。两者结合才能判断「控制器慢」是消息太多还是机器资源不够。部署 Ganglia 只需在控制器主机上装 `ganglia-monitor`，在监控机上装 `gmetad` 与 Web 前端，把 `gmond.conf` 里的集群名统一，再重启服务即可。

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 集群里节点反复上下线 | 各节点时间不同步，选举与租约判断失效 | 所有节点接同一个 NTP 源，`chronyc sources` 确认偏差在毫秒级 |
| 交换机只连上一台控制器 | 第二台控制器端口未监听，或交换机侧只配了一个地址 | `ovs-vsctl set-controller` 一次写两个地址；两台都确认 6653 监听 |
| `masters` 显示设备全在一台上 | 先连的实例把设备全占了，没有触发再平衡 | 执行 `balance-masters`；集群扩容后也要手动做一次 |
| 命令报「应用未激活」 | 只 install 没 activate，或依赖的 provider 没起 | `apps -s` 看状态；先起 `openflow` 再起 `fwd` |
| Intent 显示 installed 但业务不通 | Intent 编译结果没落到设备，或路径本身不通 | `intents` 看详情，`flows` 看实际流表，再回设备 `dump-flows` 对照 |
| 集群分裂成两个「小集群」 | 节点间 9876 被防火墙拦，或管理网不通 | 双向放通 9876；`onos-form-cluster` 的 IP 必须是互通的地址 |

## 6. 安全与合规

- **默认口令 `onos/rocks` 必须改**。它还常被写进自动化脚本，改口令时要同步改脚本，否则下次部署又退回去。
- **集群端口 9876 是最敏感的面**。它能同步全网状态，一旦被接入，攻击者可以伪造节点、污染拓扑。只允许集群内部地址互访，绝不跨越不可信网段。
- **8181 的 REST 接口能改 Intent**，等同于改全网转发策略。对外只暴露经过鉴权与 TLS 的反向代理，不要直接把 8181 暴露出去。
- **多租户场景要隔离 Intent**。不同应用提交的 Intent 可能互相覆盖，按应用划分权限并审计提交记录。
- 集群配置（节点列表、分区）变更属于高风险操作，要有回滚方案并避开业务高峰。

## 7. 自检

1. 为什么 ONOS 按「设备」而不是按「链路」划分主备？按链路分会带来什么问题？
2. 一条 Intent 可能对应零条流表，这个说法成立吗？在什么情况下会出现？
3. 集群扩容后为什么必须执行 `balance-masters`？不执行会有什么后果？
4. SDN-IP 里为什么既有 `PointToPoint` 又有 `MultiPointToSinglePoint` 两类 Intent？各自解决什么？
5. 如果 9876 端口单向不通，集群会表现成什么样？和「节点宕机」怎么区分？

## 8. 延伸阅读

- [05-OpenDaylight控制器实践](/posts/sdn/opendaylight-controller/)：另一个控制器，对照看架构取舍
- [13-SDN安全-DDoS检测与清洗](/posts/sdn/sdn-ddos-detection-mitigation/)：用 ONOS 做检测与清洗联动
- [15-SDN产业应用与演进](/posts/sdn/sdn-industry-evolution/)：运营商为什么需要这种级别的控制器
- 官方文档：ONOS 集群部署指南与 Intent Framework 说明
