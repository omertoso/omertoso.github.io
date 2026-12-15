---
title: "知识地图"
published: 2026-12-15
updated: 2026-12-15
description: "用一张图看清「网络编程、SDN、网络攻防」三块知识如何咬合在一起。"
image: ""
tags: ["导读", "总览", "知识库", "入门"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：用一张图看清「网络编程、SDN、网络攻防」三块知识如何咬合在一起。

## 三条主线

这套知识库看似有三个主题，其实共享同一条底层主线：**数据包从一台主机到另一台主机，途中被谁处理、按什么规则处理、可能被谁利用**。

| 主线 | 关心的问题 | 对应领域 |
| --- | --- | --- |
| 数据流 | 字节如何变成数据包，又如何在应用之间传递 | 网络编程 |
| 控制流 | 谁来告诉网络设备「怎么转发」 | 软件定义网络 |
| 攻击流 | 谁能观察、篡改、阻断这条路径 | 网络攻击与防范 |

## 全局地图

```mermaid
flowchart TD
    BASE["计算机网络基础<br/>TCP/IP · 以太网 · 路由"] --> NP["网络编程"]
    BASE --> SDN["软件定义网络"]
    BASE --> SEC["网络攻击与防范"]

    NP --> NP1["传输层 Socket<br/>TCP / UDP"]
    NP --> NP2["应用层实现<br/>浏览器 · 聊天室"]
    NP --> NP3["界面与并发<br/>PyQt5 · 多线程"]
    NP --> NP4["链路层观察<br/>抓包与嗅探"]

    SDN --> SDN1["架构<br/>控制与转发分离"]
    SDN --> SDN2["协议<br/>OpenFlow · OVSDB · OF-Config"]
    SDN --> SDN3["控制器<br/>OpenDaylight · ONOS"]
    SDN --> SDN4["北向<br/>RESTCONF · YANG"]
    SDN --> SDN5["组网<br/>Overlay · 数据中心"]
    SDN --> SDN6["应用<br/>负载均衡 · DDoS · 灾备"]

    SEC --> SEC1["攻防模型<br/>CIA · 攻击链"]
    SEC --> SEC2["侦察<br/>Nmap · Nessus · 目录扫描"]
    SEC --> SEC3["窃听与欺骗<br/>嗅探 · ARP · 中间人"]
    SEC --> SEC4["防护<br/>防火墙 · IDS/IPS"]
    SEC --> SEC5["可用性<br/>DDoS 与清洗"]

    NP4 -. "同一套抓包原理" .-> SEC3
    SDN6 -. "用流表实现防护" .-> SEC5
    SDN2 -. "流表匹配字段来自协议栈" .-> NP1
```

## 三条学习主线怎么选

### 主线 A：从「写一个网络程序」入门

`TCP Socket → UDP 对比 → 界面与并发 → 浏览器/聊天室 → 抓包`

适合：编程基础尚可，但对「网络到底怎么跑起来」没有体感的人。写完一个能对话的聊天室，再回头看 TCP 三次握手，理解会完全不同。

入口：[01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/)

### 主线 B：从「网络为什么能集中控制」入门

`SDN 架构 → OpenFlow 流表 → 消息交互 → 控制器 → 南向/北向 → Overlay → 数据中心 → 网络应用`

适合：学过路由交换，想知道「控制器下发一条流表，交换机到底做了什么」的人。

入口：[01-SDN架构与核心理念](/posts/sdn/sdn-architecture/)

### 主线 C：从「攻击者怎么看这张网」入门

`安全目标 → 信息收集 → 漏洞扫描 → 嗅探/欺骗 → 防火墙 → IDS → DDoS → 运营`

适合：准备做安全、或需要给网络做加固的人。建议先读主线 A 的抓包一篇，再看嗅探会轻松很多。

入口：[01-攻防模型与安全目标](/posts/sdn/security-models-cia/)

## 概念之间的三个「接口」

1. **Socket 是应用与协议栈的接口**：应用只管 `send/recv`，下面由内核完成分段、寻址、重传。
2. **OpenFlow 是控制平面与数据平面的接口**：控制器只管「下发什么规则」，交换机只管「匹配并执行」。
3. **抓包点是观察者与网络的接口**：无论在主机、交换机还是控制器侧抓包，看到的都是同一套协议栈的不同切片。

理解这三个接口，三块知识就不再是孤立的章节，而是一条链上的三个位置。

## 按问题找文章

| 我想知道 | 去看 |
| --- | --- |
| `send` 之后数据去哪了 | [01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/) |
| 为什么 UDP 会丢包、TCP 不会 | [02-UDP-Socket编程与TCP对比](/posts/sdn/udp-socket-vs-tcp/) |
| 界面卡死和网络线程有什么关系 | [03-PyQt5网络应用界面开发](/posts/sdn/pyqt5-network-ui/) |
| 浏览器地址栏回车后发生了什么 | [04-手写简易Web浏览器](/posts/sdn/build-a-simple-web-browser/) |
| 一个服务器怎么同时服务多个人 | [05-多客户端聊天室架构](/posts/sdn/multi-client-chat-architecture/) |
| Wireshark 的包是怎么被捕获的 | [06-网络嗅探与抓包编程](/posts/sdn/packet-sniffing-programming/) |
| 控制器和交换机怎么建立连接 | [03-OpenFlow消息体系与交互流程](/posts/sdn/openflow-messages/) |
| 一条流表包含哪些字段 | [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/) |
| 组表为什么能做负载均衡和灾备 | [04-OpenFlow组表与多播选路](/posts/sdn/openflow-group-table-multicast/) |
| ODL 和 ONOS 有什么区别 | [05-OpenDaylight控制器实践](/posts/sdn/opendaylight-controller/)、[06-ONOS控制器与集群](/posts/sdn/onos-controller-cluster/) |
| 不改 OpenFlow 怎么配置交换机 | [07-OVSDB南向配置协议](/posts/sdn/ovsdb-southbound/)、[08-OF-Config与NETCONF](/posts/sdn/of-config-netconf/) |
| 怎么用 HTTP 管理网络设备 | [09-RESTCONF与YANG北向接口](/posts/sdn/restconf-yang/) |
| VxLAN 和 GRE 怎么选 | [10-Overlay隧道GRE与VxLAN](/posts/sdn/overlay-gre-vxlan/) |
| 扫描到什么程度算「有发现」 | [02-信息收集与Nmap端口扫描](/posts/sdn/nmap-port-scanning/) |
| 防火墙为什么挡不住内部攻击 | [07-防火墙原理与体系结构](/posts/sdn/firewall-architecture/) |
| IDS 和 IPS 到底差在哪 | [08-IDS-IPS与Snort](/posts/sdn/ids-ips-snort/) |
| 被打流量了先做什么 | [09-DDoS攻击与防护](/posts/sdn/ddos-attack-defense/) |

## 相关阅读

- [学习路径](/posts/sdn/learning-path/)
- [发布与脱敏说明](/posts/sdn/publishing-and-redaction/)
- [术语表](/posts/sdn/glossary/)
