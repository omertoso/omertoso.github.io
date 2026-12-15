---
title: 软件定义网络导读
published: 2026-12-15
updated: 2026-12-15
description: 用「一个控制器、一条流表、一条隧道」三个抓手，把 SDN 从概念落到可运行的系统。
image: ''
tags:
- 入门
- 学习路线
category: 网络与安全
subcategory: 软件定义网络
draft: false
lang: zh_CN
---

> **一句话定位**：用「一个控制器、一条流表、一条隧道」三个抓手，把 SDN 从概念落到可运行的系统。

## 这个领域在讲什么

SDN 的知识点很密，但可以收敛成四个问题：

1. **为什么要分离控制与转发**：传统网络哪里不够用。
2. **控制器用什么语言指挥交换机**：OpenFlow、OVSDB、OF-Config、NETCONF。
3. **上层怎么指挥控制器**：RESTCONF/YANG、Intent。
4. **分离之后能做什么新事情**：Overlay、数据中心、负载均衡、DDoS 清洗、灾备。

## 三条阅读主线

### 主线 1：协议与控制器（1~8 篇）

适合想「自己搭一套、看懂抓包」的读者。

`架构 → 流表 → 消息 → 组表 → ODL/ONOS → OVSDB → OF-Config`

### 主线 2：北向与组网（9~11 篇）

适合做自动化、云网、数据中心的人。

`RESTCONF → Overlay → Fat-Tree`

### 主线 3：网络应用（12~15 篇）

适合想把 SDN 用在真实业务的人。

`负载均衡 → DDoS → 灾备 → 产业演进`

## 文章地图

| 文章 | 关键词 | 读完后应该能回答 |
| --- | --- | --- |
| [01-SDN架构与核心理念](/posts/sdn/sdn-architecture/) | 控制/转发分离、五层架构 | SDN 与传统网络到底差在哪 |
| [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/) | match、instruction、action | 一条流表由哪些字段组成 |
| [03-OpenFlow消息体系与交互流程](/posts/sdn/openflow-messages/) | Hello、Packet-In、Flow-Mod | 一次 ping 触发哪些消息 |
| [04-OpenFlow组表与多播选路](/posts/sdn/openflow-group-table-multicast/) | all、select、fast-failover | 组表如何做广播与主备 |
| [05-OpenDaylight控制器实践](/posts/sdn/opendaylight-controller/) | Karaf、MD-SAL、feature | ODL 启动后该看哪些端口 |
| [06-ONOS控制器与集群](/posts/sdn/onos-controller-cluster/) | 分布式核心、Intent、mastership | ONOS 集群如何分配交换机 |
| [07-OVSDB南向配置协议](/posts/sdn/ovsdb-southbound/) | bridge、port、qos、uuid | 如何用 REST 建/删网桥 |
| [08-OF-Config与NETCONF](/posts/sdn/of-config-netconf/) | edit-config、running | 如何用 NETCONF 改端口状态 |
| [09-RESTCONF与YANG北向接口](/posts/sdn/restconf-yang/) | config/operational、YANG | 为什么写 operational 会失败 |
| [10-Overlay隧道GRE与VxLAN](/posts/sdn/overlay-gre-vxlan/) | VNI、VTEP、MTU | 跨网段为什么还要加路由 |
| [11-数据中心Fat-Tree组网与性能测试](/posts/sdn/datacenter-fat-tree/) | spine-leaf、iperf | 带宽测试结果怎么解读 |
| [12-SDN负载均衡与流量工程](/posts/sdn/sdn-load-balancing-traffic-engineering/) | VIP、select、ECMP | 单流为什么不均匀 |
| [13-SDN安全-DDoS检测与清洗](/posts/sdn/sdn-ddos-detection-mitigation/) | sFlow、阈值、流表丢弃 | 检测到攻击后控制器做什么 |
| [14-SDN高可用-灾备与虚拟IP引流](/posts/sdn/sdn-high-availability-vip-failover/) | VIP、watch_port、RTO | 主备切换靠什么触发 |
| [15-SDN产业应用与演进](/posts/sdn/sdn-industry-evolution/) | vDC、DCI、IP+光、SDON | SDN 的商业价值在哪里 |

## 四个最容易混的点

| 混淆 | 正确理解 |
| --- | --- |
| SDN = OpenFlow | OpenFlow 只是南向协议之一；OVSDB、NETCONF、P4 都可以是南向。 |
| SDN = 集中式单点 | 逻辑集中、物理可以分布式；生产控制器普遍做集群。 |
| 控制器 = 网管软件 | 控制器参与转发决策，网管主要做配置与监控。 |
| Overlay = SDN | Overlay 是组网方式，SDN 是控制方式，两者常配合但不等价。 |

## 实验环境建议

- 最低配置：一台 8 GB 内存的机器，跑 Mininet + 一个控制器。
- 网络：控制器与 Mininet 主机互通，注意 6633/6653、8181、6640、8282 端口。
- 版本：OpenFlow 1.3、OVS 2.x 以上、ODL/ONOS 选择同代版本，避免协议不匹配。
- 习惯：每次实验前 `mn -c` 清理，改配置前备份，抓包留在现场。

## 相关阅读

- [知识地图](/posts/sdn/knowledge-map/)
- [学习路径](/posts/sdn/learning-path/)
- [工具速查表](/posts/sdn/tool-cheatsheet/)
