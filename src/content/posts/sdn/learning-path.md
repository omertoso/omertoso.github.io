---
title: 学习路径
published: 2026-12-15
updated: 2026-12-15
description: 给出三条经过排序的阅读路线，避免「每篇都看得懂，合起来不会用」。
image: ''
tags:
- 入门
- 学习路线
category: 网络与安全
subcategory: 导读与附录
draft: false
lang: zh_CN
---

> **一句话定位**：给出三条经过排序的阅读路线，避免「每篇都看得懂，合起来不会用」。

## 路线一：网络编程入门（约 12~16 小时）

**目标**：能独立写出一个带界面的多客户端聊天室，并说清每个系统调用在做什么。

| 阶段 | 内容 | 产出 | 预计 |
| --- | --- | --- | --- |
| 1 | [01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/) | 能跑通 echo 服务端/客户端 | 2 h |
| 2 | [02-UDP-Socket编程与TCP对比](/posts/sdn/udp-socket-vs-tcp/) | 写一个 UDP 一问一答 | 2 h |
| 3 | [03-PyQt5网络应用界面开发](/posts/sdn/pyqt5-network-ui/) | 界面不再卡死 | 3 h |
| 4 | [04-手写简易Web浏览器](/posts/sdn/build-a-simple-web-browser/) | 能打开一个静态页面 | 2 h |
| 5 | [05-多客户端聊天室架构](/posts/sdn/multi-client-chat-architecture/) | 支持 3 个客户端互发 | 4 h |
| 6 | [06-网络嗅探与抓包编程](/posts/sdn/packet-sniffing-programming/) | 能解析自己抓到的 UDP 包 | 3 h |

**检查点**：不看代码，画出「客户端点击发送 → 服务端收到 → 其他客户端显示」的完整时序图，标出阻塞点。

## 路线二：SDN 系统进阶（约 24~30 小时）

**目标**：能解释一条流表从控制器到交换机的全过程；能独立搭一个 Mininet + 控制器 + Overlay 的小网络。

| 阶段  | 内容                                                                      | 产出            | 预计  |
| --- | ----------------------------------------------------------------------- | ------------- | --- |
| 1   | [01-SDN架构与核心理念](/posts/sdn/sdn-architecture/)                                                       | 能画五层架构图       | 2 h |
| 2   | [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/)                                                  | 能手写 L2/L3 流表  | 4 h |
| 3   | [03-OpenFlow消息体系与交互流程](/posts/sdn/openflow-messages/)                                                | 能读懂抓包中的握手     | 3 h |
| 4   | [04-OpenFlow组表与多播选路](/posts/sdn/openflow-group-table-multicast/)                                                  | 用组表实现广播       | 3 h |
| 5   | [05-OpenDaylight控制器实践](/posts/sdn/opendaylight-controller/) 或 [06-ONOS控制器与集群](/posts/sdn/onos-controller-cluster/)                            | 控制器跑起来并看到拓扑   | 4 h |
| 6   | [07-OVSDB南向配置协议](/posts/sdn/ovsdb-southbound/)、[08-OF-Config与NETCONF](/posts/sdn/of-config-netconf/)                             | 能建/删网桥和端口     | 3 h |
| 7   | [09-RESTCONF与YANG北向接口](/posts/sdn/restconf-yang/)                                                | 用 curl 下发流表   | 3 h |
| 8   | [10-Overlay隧道GRE与VxLAN](/posts/sdn/overlay-gre-vxlan/)                                               | 两台主机跨网段互通     | 3 h |
| 9   | [11-数据中心Fat-Tree组网与性能测试](/posts/sdn/datacenter-fat-tree/)                                              | 跑出带宽数据        | 3 h |
| 10  | 应用三篇：[12-SDN负载均衡与流量工程](/posts/sdn/sdn-load-balancing-traffic-engineering/)、[13-SDN安全-DDoS检测与清洗](/posts/sdn/sdn-ddos-detection-mitigation/)、[14-SDN高可用-灾备与虚拟IP引流](/posts/sdn/sdn-high-availability-vip-failover/) | 各跑通一个场景       | 6 h |
| 11  | [15-SDN产业应用与演进](/posts/sdn/sdn-industry-evolution/)                                                       | 能讲清 SDN 的商业价值 | 1 h |

**检查点**：给定「h1 访问 h2 被丢弃」的现象，能在交换机、控制器、抓包三个层面各给出一种定位方法。

## 路线三：攻防实战基础（约 18~22 小时）

**目标**：建立「侦察 → 利用 → 防护 → 响应」的完整闭环，而不是只会点工具。

| 阶段  | 内容                   | 产出                | 预计  |
| --- | -------------------- | ----------------- | --- |
| 1   | [01-攻防模型与安全目标](/posts/sdn/security-models-cia/)     | 能用自己的话讲 CIA 与攻击阶段 | 2 h |
| 2   | [02-信息收集与Nmap端口扫描](/posts/sdn/nmap-port-scanning/) | 能解释每种扫描的包长什么样     | 4 h |
| 3   | [03-漏洞扫描与Nessus实践](/posts/sdn/nessus-vulnerability-scanning/) | 能区分「漏洞」与「误报」      | 3 h |
| 4   | [04-Web目录与后台扫描](/posts/sdn/web-directory-scanning/)    | 能判断 403/404 的含义   | 2 h |
| 5   | [05-网络嗅探与明文协议风险](/posts/sdn/sniffing-cleartext-risk/)   | 能说清交换机下为何还能嗅探     | 3 h |
| 6   | [06-ARP欺骗与中间人攻击](/posts/sdn/arp-spoofing-mitm/)   | 能在实验网复现并检测        | 3 h |
| 7   | [07-防火墙原理与体系结构](/posts/sdn/firewall-architecture/)    | 能写出一组有序 ACL       | 3 h |
| 8   | [08-IDS-IPS与Snort](/posts/sdn/ids-ips-snort/) | 能读懂一条 Snort 规则    | 2 h |
| 9   | [09-DDoS攻击与防护](/posts/sdn/ddos-attack-defense/)     | 能给出三层清洗方案         | 3 h |
| 10  | [10-从攻击链到防守清单](/posts/sdn/attack-chain-defense-checklist/)     | 输出一份加固清单          | 2 h |

**检查点**：拿到一台「开放 22/80/3306」的主机，能写出攻击者下一步会做什么，以及防守方应优先做什么。

## 怎么算「学会了」

不要用「看完」当标准，用下面三个信号：

1. **能复述**：合上文章，用 3 分钟讲清核心机制。
2. **能排错**：给一个故障现象，能列出至少 3 个可能原因和验证命令。
3. **能迁移**：换一个工具或厂商，仍然知道该看哪个字段、哪个接口。

## 相关阅读

- [知识地图](/posts/sdn/knowledge-map/)
- [工具速查表](/posts/sdn/tool-cheatsheet/)
- [学习路径](/posts/sdn/learning-path/) 中未覆盖的底层协议，建议配合任意一本《计算机网络》教材同步阅读。
