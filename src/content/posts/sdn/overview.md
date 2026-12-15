---
title: 网络编程 · SDN · 网络攻防知识库总览
published: 2026-12-15
updated: 2026-12-15
description: 把一组大学网络实验，重写成任何人都能独立阅读、按知识点检索的技术知识库。
image: ''
tags:
- 入门
- 学习路线
category: 网络与安全
subcategory: 导读与附录
draft: false
lang: zh_CN
---

> **一句话定位**：把一组大学网络实验，重写成任何人都能独立阅读、按知识点检索的技术知识库。

## 这套知识库解决什么问题

网上关于 Socket、OpenFlow、Nmap 的资料并不少，但大多有两个问题：**要么是零散的命令速查，要么是写给已经懂的人看的**。这套知识库试图补上中间层——从「为什么需要它」讲到「怎么验证成功」，再讲到「哪里容易踩坑」。

内容来自三类实验的提炼与重写：网络编程（Socket、GUI、浏览器、聊天室、抓包）、软件定义网络（OpenFlow、ODL/ONOS、OVSDB、RESTCONF、Overlay、数据中心）、网络攻击与防范（扫描、嗅探、ARP、防火墙、IDS、DDoS）。原始材料中的个人信息、学校信息、课程报告模板和环境截图均已移除。

## 适合谁读

- 学过计算机网络，但没真正写过网络程序的在校学生
- 想从传统网络转向 SDN / 云网络的工程师
- 准备入门安全、需要建立完整攻防框架的读者
- 需要一份可对外分享的教学资料的高校教师或社群组织者

## 从哪里开始

| 你的目标 | 建议入口 |
| --- | --- |
| 先建立全局地图 | [知识地图](/posts/sdn/knowledge-map/) |
| 按最短路径学习 | [学习路径](/posts/sdn/learning-path/) |
| 直接写代码 | [01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/) |
| 直接理解 SDN | [01-SDN架构与核心理念](/posts/sdn/sdn-architecture/) |
| 直接入门攻防 | [01-攻防模型与安全目标](/posts/sdn/security-models-cia/) |
| 查命令和术语 | [工具速查表](/posts/sdn/tool-cheatsheet/)、[术语表](/posts/sdn/glossary/) |

## 目录

### 00 · 导读

- [知识地图](/posts/sdn/knowledge-map/)：三大领域的概念关系图
- [学习路径](/posts/sdn/learning-path/)：入门 / 进阶 / 实战三条路线
- [发布与脱敏说明](/posts/sdn/publishing-and-redaction/)：对外发布前的检查清单

### 01 · 网络编程基础

- [00-网络编程导读](/posts/sdn/network-programming-guide/)：本领域学习顺序与常见问题
- [01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/)
- [02-UDP-Socket编程与TCP对比](/posts/sdn/udp-socket-vs-tcp/)
- [03-PyQt5网络应用界面开发](/posts/sdn/pyqt5-network-ui/)
- [04-手写简易Web浏览器](/posts/sdn/build-a-simple-web-browser/)
- [05-多客户端聊天室架构](/posts/sdn/multi-client-chat-architecture/)
- [06-网络嗅探与抓包编程](/posts/sdn/packet-sniffing-programming/)

### 02 · 软件定义网络

- [00-软件定义网络导读](/posts/sdn/sdn-guide/)：三条阅读主线与实验环境建议
- [01-SDN架构与核心理念](/posts/sdn/sdn-architecture/)
- [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/)
- [03-OpenFlow消息体系与交互流程](/posts/sdn/openflow-messages/)
- [04-OpenFlow组表与多播选路](/posts/sdn/openflow-group-table-multicast/)
- [05-OpenDaylight控制器实践](/posts/sdn/opendaylight-controller/)
- [06-ONOS控制器与集群](/posts/sdn/onos-controller-cluster/)
- [07-OVSDB南向配置协议](/posts/sdn/ovsdb-southbound/)
- [08-OF-Config与NETCONF](/posts/sdn/of-config-netconf/)
- [09-RESTCONF与YANG北向接口](/posts/sdn/restconf-yang/)
- [10-Overlay隧道GRE与VxLAN](/posts/sdn/overlay-gre-vxlan/)
- [11-数据中心Fat-Tree组网与性能测试](/posts/sdn/datacenter-fat-tree/)
- [12-SDN负载均衡与流量工程](/posts/sdn/sdn-load-balancing-traffic-engineering/)
- [13-SDN安全-DDoS检测与清洗](/posts/sdn/sdn-ddos-detection-mitigation/)
- [14-SDN高可用-灾备与虚拟IP引流](/posts/sdn/sdn-high-availability-vip-failover/)
- [15-SDN产业应用与演进](/posts/sdn/sdn-industry-evolution/)

### 03 · 网络攻击与防范

- [00-网络攻防导读](/posts/sdn/network-security-guide/)：按攻击链组织的阅读顺序
- [01-攻防模型与安全目标](/posts/sdn/security-models-cia/)
- [02-信息收集与Nmap端口扫描](/posts/sdn/nmap-port-scanning/)
- [03-漏洞扫描与Nessus实践](/posts/sdn/nessus-vulnerability-scanning/)
- [04-Web目录与后台扫描](/posts/sdn/web-directory-scanning/)
- [05-网络嗅探与明文协议风险](/posts/sdn/sniffing-cleartext-risk/)
- [06-ARP欺骗与中间人攻击](/posts/sdn/arp-spoofing-mitm/)
- [07-防火墙原理与体系结构](/posts/sdn/firewall-architecture/)
- [08-IDS-IPS与Snort](/posts/sdn/ids-ips-snort/)
- [09-DDoS攻击与防护](/posts/sdn/ddos-attack-defense/)
- [10-从攻击链到防守清单](/posts/sdn/attack-chain-defense-checklist/)

### 99 · 附录

- [术语表](/posts/sdn/glossary/)
- [工具速查表](/posts/sdn/tool-cheatsheet/)
- [内容来源映射](/posts/sdn/content-source-map/)：每篇文章由哪些素材提炼而来
- [参考资料与免责声明](/posts/sdn/references-disclaimer/)

## 规模与结构

- 共 42 篇 Markdown，约 7.4 万字（含表格与代码）。
- 31 篇知识文章：网络编程 6 篇、SDN 15 篇、网络攻防 10 篇。
- 3 篇领域导读 + 3 篇总导读（地图 / 路径 / 发布说明）+ 4 篇附录。
- 每篇知识文章至少 1 张 Mermaid 图、1 个实践段、1 张排错表、3~5 道自检题。

## 使用约定

1. **代码与命令都是示例**：IP、MAC、端口、交换机 ID 均为占位值，请替换成自己的环境。
2. **每篇文章自带自检题**：读完能答出来，再进入下一篇。
3. **攻防内容仅限授权环境**：所有扫描、嗅探、欺骗技术都必须在自己的实验环境或书面授权范围内使用。
4. **欢迎二次整理**：文章之间用 Obsidian 双链连接，可整体导出为静态站点或 PDF。

## 版本

- 内容版本：v1.0
- 整理日期：2026-10-18
- 维护方式：按主题增补，旧文标注「待复核」后再更新，不直接覆盖历史结论

> 免责声明：本知识库用于教学与技术研究。任何未经授权的扫描、入侵、嗅探、拒绝服务行为都可能违反法律法规，后果由使用者自行承担。详见 [参考资料与免责声明](/posts/sdn/references-disclaimer/)。
