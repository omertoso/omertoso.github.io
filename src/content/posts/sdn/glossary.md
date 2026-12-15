---
title: "术语表"
published: 2026-12-15
updated: 2026-12-15
description: "把三个领域里最容易混淆的名词放在一张表里，随时可查。"
image: ""
tags: ["附录", "知识库", "入门"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：把三个领域里最容易混淆的名词放在一张表里，随时可查。

## 1. 网络与编程基础

| 术语 | 英文 | 一句话解释 | 相关文章 |
| --- | --- | --- | --- |
| 协议栈 | Protocol Stack | 操作系统内按层处理网络数据的实现，应用通过 Socket 调用它 | [01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/) |
| 套接字 | Socket | 应用与协议栈之间的编程接口，用 IP:端口 标识通信端点 | [01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/) |
| 三次握手 | Three-way Handshake | TCP 建立连接时交换 SYN、SYN+ACK、ACK 的过程 | [01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/) |
| 四次挥手 | Four-way Teardown | TCP 关闭连接时双方各发 FIN 并确认的过程 | [01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/) |
| 字节流 | Byte Stream | TCP 不保留消息边界，接收方需自行切分 | [01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/) |
| 数据报 | Datagram | UDP 的传输单位，保留边界但不保证送达 | [02-UDP-Socket编程与TCP对比](/posts/sdn/udp-socket-vs-tcp/) |
| 粘包/半包 | Sticky / Partial Packet | 一次读取拿到多条消息或半条消息，源于字节流特性 | [05-多客户端聊天室架构](/posts/sdn/multi-client-chat-architecture/) |
| MTU | Maximum Transmission Unit | 链路层单帧可承载的最大载荷，以太网通常 1500 字节 | [02-UDP-Socket编程与TCP对比](/posts/sdn/udp-socket-vs-tcp/) |
| MSS | Maximum Segment Size | TCP 单段最大数据量，通常由 MTU 推导 | [01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/) |
| 阻塞 I/O | Blocking I/O | 调用未就绪时线程挂起等待 | [03-PyQt5网络应用界面开发](/posts/sdn/pyqt5-network-ui/) |
| 多路复用 | Multiplexing | 用一个线程/进程同时管理多个连接（select/poll/epoll） | [05-多客户端聊天室架构](/posts/sdn/multi-client-chat-architecture/) |
| 混杂模式 | Promiscuous Mode | 网卡接收所有经过的帧，而不只发给自己的帧 | [06-网络嗅探与抓包编程](/posts/sdn/packet-sniffing-programming/) |
| BPF | Berkeley Packet Filter | 内核级抓包过滤器，用表达式描述只保留哪些包 | [06-网络嗅探与抓包编程](/posts/sdn/packet-sniffing-programming/) |
| SPAN | Switched Port Analyzer | 交换机端口镜像，把一个端口的流量复制到监控口 | [05-网络嗅探与明文协议风险](/posts/sdn/sniffing-cleartext-risk/) |

## 2. 软件定义网络

| 术语 | 英文 | 一句话解释 | 相关文章 |
| --- | --- | --- | --- |
| SDN | Software-Defined Networking | 控制与转发分离、集中控制、开放可编程的网络架构 | [01-SDN架构与核心理念](/posts/sdn/sdn-architecture/) |
| 控制平面 | Control Plane | 决定「怎么转发」的部分，负责计算与下发规则 | [01-SDN架构与核心理念](/posts/sdn/sdn-architecture/) |
| 数据平面 | Data Plane | 按规则执行「实际转发」的部分 | [01-SDN架构与核心理念](/posts/sdn/sdn-architecture/) |
| 北向接口 | Northbound API | 控制器向上层应用暴露能力的接口 | [09-RESTCONF与YANG北向接口](/posts/sdn/restconf-yang/) |
| 南向接口 | Southbound API | 控制器向下管理交换机的接口 | [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/) |
| OpenFlow | OpenFlow | 控制器与交换机之间的标准南向协议 | [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/) |
| 流表 | Flow Table | 由多条流表项组成的转发规则集合 | [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/) |
| 流表项 | Flow Entry | 匹配域 + 优先级 + 指令 + 计数器 + 超时的规则 | [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/) |
| 匹配域 | Match Field | 用来识别流量的字段集合（端口、MAC、IP、端口号等） | [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/) |
| 指令 | Instruction | 匹配后要执行的动作集合或跳转行为 | [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/) |
| 动作 | Action | 具体操作，如 output、drop、group、set-field | [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/) |
| 表未命中 | Table-Miss | 流表中没有匹配项时的默认处理，常送控制器 | [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/) |
| 组表 | Group Table | 把多个动作桶组织在一起，用于广播、选路、主备 | [04-OpenFlow组表与多播选路](/posts/sdn/openflow-group-table-multicast/) |
| 动作桶 | Bucket | 组表中的一个动作集合，可带权重和监控端口 | [04-OpenFlow组表与多播选路](/posts/sdn/openflow-group-table-multicast/) |
| Packet-In | Packet-In | 交换机把无法处理的数据包送给控制器 | [03-OpenFlow消息体系与交互流程](/posts/sdn/openflow-messages/) |
| Packet-Out | Packet-Out | 控制器指示交换机从指定端口发出数据包 | [03-OpenFlow消息体系与交互流程](/posts/sdn/openflow-messages/) |
| Flow-Mod | Flow-Mod | 控制器增删改流表项的消息 | [03-OpenFlow消息体系与交互流程](/posts/sdn/openflow-messages/) |
| DPID | Datapath ID | 交换机在 OpenFlow 中的唯一标识 | [03-OpenFlow消息体系与交互流程](/posts/sdn/openflow-messages/) |
| OVS | Open vSwitch | 开源虚拟交换机，常用于服务器与实验环境 | [07-OVSDB南向配置协议](/posts/sdn/ovsdb-southbound/) |
| OVSDB | OVS Database | OVS 的配置数据库与管理协议 | [07-OVSDB南向配置协议](/posts/sdn/ovsdb-southbound/) |
| OF-Config | OpenFlow Configuration | 基于 NETCONF 的 OpenFlow 交换机配置协议 | [08-OF-Config与NETCONF](/posts/sdn/of-config-netconf/) |
| NETCONF | Network Configuration Protocol | 用 XML 配置网络设备的协议，通常跑在 SSH 上 | [08-OF-Config与NETCONF](/posts/sdn/of-config-netconf/) |
| YANG | YANG | 描述网络设备配置与状态的数据建模语言 | [09-RESTCONF与YANG北向接口](/posts/sdn/restconf-yang/) |
| RESTCONF | RESTCONF | 用 HTTP 操作 YANG 模型的协议 | [09-RESTCONF与YANG北向接口](/posts/sdn/restconf-yang/) |
| MD-SAL | Model-Driven Service Abstraction Layer | ODL 的核心，把插件能力抽象为模型服务 | [05-OpenDaylight控制器实践](/posts/sdn/opendaylight-controller/) |
| Karaf | Apache Karaf | OSGi 容器，ODL/ONOS 的运行底座 | [05-OpenDaylight控制器实践](/posts/sdn/opendaylight-controller/) |
| Overlay | Overlay Network | 在物理网络之上用隧道构造的虚拟网络 | [10-Overlay隧道GRE与VxLAN](/posts/sdn/overlay-gre-vxlan/) |
| Underlay | Underlay Network | 承载 Overlay 的底层物理网络 | [10-Overlay隧道GRE与VxLAN](/posts/sdn/overlay-gre-vxlan/) |
| GRE | Generic Routing Encapsulation | 通用路由封装隧道，无状态、开销较小 | [10-Overlay隧道GRE与VxLAN](/posts/sdn/overlay-gre-vxlan/) |
| VxLAN | Virtual Extensible LAN | 用 UDP 封装二层帧的隧道，支持 24 位 VNI | [10-Overlay隧道GRE与VxLAN](/posts/sdn/overlay-gre-vxlan/) |
| VNI | VxLAN Network Identifier | VxLAN 的租户/网段标识，约 1600 万个 | [10-Overlay隧道GRE与VxLAN](/posts/sdn/overlay-gre-vxlan/) |
| VTEP | VxLAN Tunnel Endpoint | VxLAN 隧道的封装/解封装端点 | [10-Overlay隧道GRE与VxLAN](/posts/sdn/overlay-gre-vxlan/) |
| Fat-Tree | Fat-Tree | 数据中心常见的分层无阻塞拓扑 | [11-数据中心Fat-Tree组网与性能测试](/posts/sdn/datacenter-fat-tree/) |
| Spine-Leaf | Spine-Leaf | 两层全互联的数据中心拓扑，等价多路径 | [11-数据中心Fat-Tree组网与性能测试](/posts/sdn/datacenter-fat-tree/) |
| ECMP | Equal-Cost Multi-Path | 多条等价路径同时转发，提升带宽与冗余 | [12-SDN负载均衡与流量工程](/posts/sdn/sdn-load-balancing-traffic-engineering/) |
| Intent | Intent | ONOS 中「要什么结果」的高层策略，由框架翻译成流表 | [06-ONOS控制器与集群](/posts/sdn/onos-controller-cluster/) |
| sFlow | sFlow | 基于采样的流量监控协议 | [13-SDN安全-DDoS检测与清洗](/posts/sdn/sdn-ddos-detection-mitigation/) |
| VIP | Virtual IP | 对外统一暴露的虚拟地址，后端可多台真实服务器 | [14-SDN高可用-灾备与虚拟IP引流](/posts/sdn/sdn-high-availability-vip-failover/) |

## 3. 网络攻击与防范

| 术语 | 英文 | 一句话解释 | 相关文章 |
| --- | --- | --- | --- |
| CIA | Confidentiality, Integrity, Availability | 机密性、完整性、可用性三大安全目标 | [01-攻防模型与安全目标](/posts/sdn/security-models-cia/) |
| 攻击面 | Attack Surface | 系统所有可被攻击者接触的入口总和 | [01-攻防模型与安全目标](/posts/sdn/security-models-cia/) |
| 攻击链 | Kill Chain | 从侦察到外传的攻击阶段模型 | [10-从攻击链到防守清单](/posts/sdn/attack-chain-defense-checklist/) |
| 被动侦察 | Passive Reconnaissance | 不直接接触目标，靠公开信息收集情报 | [02-信息收集与Nmap端口扫描](/posts/sdn/nmap-port-scanning/) |
| 端口扫描 | Port Scanning | 探测目标端口是否开放及对应服务 | [02-信息收集与Nmap端口扫描](/posts/sdn/nmap-port-scanning/) |
| SYN 扫描 | Half-open Scan | 只发 SYN 不回 ACK，隐蔽性较高的扫描方式 | [02-信息收集与Nmap端口扫描](/posts/sdn/nmap-port-scanning/) |
| 漏洞扫描 | Vulnerability Scanning | 用插件/规则匹配已知漏洞并生成报告 | [03-漏洞扫描与Nessus实践](/posts/sdn/nessus-vulnerability-scanning/) |
| 误报 | False Positive | 扫描器报告存在、实际不存在的漏洞 | [03-漏洞扫描与Nessus实践](/posts/sdn/nessus-vulnerability-scanning/) |
| 漏报 | False Negative | 实际存在但扫描器未发现的漏洞 | [03-漏洞扫描与Nessus实践](/posts/sdn/nessus-vulnerability-scanning/) |
| 目录扫描 | Directory Brute Force | 用字典枚举 Web 路径与后台入口 | [04-Web目录与后台扫描](/posts/sdn/web-directory-scanning/) |
| 软 404 | Soft 404 | 不存在的页面也返回 200，干扰扫描判断 | [04-Web目录与后台扫描](/posts/sdn/web-directory-scanning/) |
| 嗅探 | Sniffing | 被动或主动获取网络中传输的数据 | [05-网络嗅探与明文协议风险](/posts/sdn/sniffing-cleartext-risk/) |
| ARP 欺骗 | ARP Spoofing | 伪造 ARP 应答，把流量引向攻击者 | [06-ARP欺骗与中间人攻击](/posts/sdn/arp-spoofing-mitm/) |
| 中间人 | Man-in-the-Middle | 攻击者位于通信双方之间，可窃听或篡改 | [06-ARP欺骗与中间人攻击](/posts/sdn/arp-spoofing-mitm/) |
| DAI | Dynamic ARP Inspection | 交换机校验 ARP 报文合法性的防护功能 | [06-ARP欺骗与中间人攻击](/posts/sdn/arp-spoofing-mitm/) |
| 防火墙 | Firewall | 不同安全域之间实施访问控制的设备/软件 | [07-防火墙原理与体系结构](/posts/sdn/firewall-architecture/) |
| 包过滤 | Packet Filtering | 按五元组等字段逐包放行或拒绝 | [07-防火墙原理与体系结构](/posts/sdn/firewall-architecture/) |
| 状态检测 | Stateful Inspection | 跟踪连接状态，只放行属于已建立连接的包 | [07-防火墙原理与体系结构](/posts/sdn/firewall-architecture/) |
| NAT | Network Address Translation | 转换 IP/端口，缓解地址短缺并隐藏内网 | [07-防火墙原理与体系结构](/posts/sdn/firewall-architecture/) |
| DMZ | Demilitarized Zone | 内外网之间的缓冲安全区，放置对外服务 | [07-防火墙原理与体系结构](/posts/sdn/firewall-architecture/) |
| ACL | Access Control List | 一组按顺序匹配的允许/拒绝规则 | [07-防火墙原理与体系结构](/posts/sdn/firewall-architecture/) |
| IDS | Intrusion Detection System | 旁路检测入侵并告警，不阻断流量 | [08-IDS-IPS与Snort](/posts/sdn/ids-ips-snort/) |
| IPS | Intrusion Prevention System | 串联部署，可实时阻断检测到的攻击 | [08-IDS-IPS与Snort](/posts/sdn/ids-ips-snort/) |
| 特征检测 | Signature-based Detection | 用已知攻击特征匹配流量 | [08-IDS-IPS与Snort](/posts/sdn/ids-ips-snort/) |
| 异常检测 | Anomaly-based Detection | 用基线偏离判断异常行为 | [08-IDS-IPS与Snort](/posts/sdn/ids-ips-snort/) |
| DDoS | Distributed Denial of Service | 用大量分布式源耗尽目标资源 | [09-DDoS攻击与防护](/posts/sdn/ddos-attack-defense/) |
| 反射放大 | Reflection Amplification | 伪造源地址请求第三方服务，放大攻击流量 | [09-DDoS攻击与防护](/posts/sdn/ddos-attack-defense/) |
| 清洗 | Scrubbing | 把攻击流量引流到清洗设备过滤后再回注 | [09-DDoS攻击与防护](/posts/sdn/ddos-attack-defense/) |
| 基线 | Baseline | 正常流量的统计特征，用于发现异常 | [13-SDN安全-DDoS检测与清洗](/posts/sdn/sdn-ddos-detection-mitigation/) |
| MTTD / MTTR | Mean Time to Detect / Respond | 平均发现时间 / 平均响应时间 | [10-从攻击链到防守清单](/posts/sdn/attack-chain-defense-checklist/) |

## 相关阅读

- [知识地图](/posts/sdn/knowledge-map/)
- [工具速查表](/posts/sdn/tool-cheatsheet/)
- [参考资料与免责声明](/posts/sdn/references-disclaimer/)
