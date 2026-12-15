---
title: "内容来源映射"
published: 2026-12-15
updated: 2026-12-15
description: "记录每篇对外文章由哪些原始素材提炼而来，用于覆盖度检查与后续维护。"
image: ""
tags: ["附录", "维护", "知识库", "入门"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：记录每篇对外文章由哪些原始素材提炼而来，用于覆盖度检查与后续维护。

## 1. 网络编程

| 原始素材主题 | 核心知识点 | 对外文章 |
| --- | --- | --- |
| TCP Socket 服务器/客户端 | bind、listen、accept、send/recv、阻塞 | [01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/) |
| UDP Socket 简易通信 | 数据报、sendto/recvfrom、TCP 对比 | [02-UDP-Socket编程与TCP对比](/posts/sdn/udp-socket-vs-tcp/) |
| PyQt5 网络通信界面 | 信号槽、界面布局、线程更新 UI | [03-PyQt5网络应用界面开发](/posts/sdn/pyqt5-network-ui/) |
| 简易网页浏览器 | HTTP 请求/响应、导航、标签页 | [04-手写简易Web浏览器](/posts/sdn/build-a-simple-web-browser/) |
| Q 版多客户端聊天 | 在线列表、消息转发、私聊 | [05-多客户端聊天室架构](/posts/sdn/multi-client-chat-architecture/) |
| WinPcap 抓包编程 | 混杂模式、BPF 过滤、帧解析 | [06-网络嗅探与抓包编程](/posts/sdn/packet-sniffing-programming/) |

## 2. 软件定义网络

| 原始素材主题 | 核心知识点 | 对外文章 |
| --- | --- | --- |
| OpenDaylight 安装与组件 | Karaf、feature、端口、Web | [05-OpenDaylight控制器实践](/posts/sdn/opendaylight-controller/) |
| 使用界面/Postman 下发流表 | 流表结构、L2/L3/L4 匹配、REST | [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/)、[09-RESTCONF与YANG北向接口](/posts/sdn/restconf-yang/) |
| OpenDaylight BGPCEP | BGP、PCEP、RIB、NETCONF 挂载 | [05-OpenDaylight控制器实践](/posts/sdn/opendaylight-controller/) |
| OpenDaylight SFC | 服务功能链、SF/SFF/SFP/RSP | [15-SDN产业应用与演进](/posts/sdn/sdn-industry-evolution/) |
| OpenDaylight TopoProcessing | 拓扑聚合、overlay/underlay | [05-OpenDaylight控制器实践](/posts/sdn/opendaylight-controller/)、[09-RESTCONF与YANG北向接口](/posts/sdn/restconf-yang/) |
| ONOS 安装与验证 | 应用激活、6633/8181、OpenFlow 版本 | [06-ONOS控制器与集群](/posts/sdn/onos-controller-cluster/) |
| ONOS 集群 | 集群组建、mastership、负载均衡 | [06-ONOS控制器与集群](/posts/sdn/onos-controller-cluster/) |
| ONOS SDN-IP | BGP 路由转 Intent、外部网络互通 | [06-ONOS控制器与集群](/posts/sdn/onos-controller-cluster/) |
| ONOS Monitoring | CPMan、Ganglia、控制消息统计 | [06-ONOS控制器与集群](/posts/sdn/onos-controller-cluster/) |
| OpenFlow 流表 | 匹配域、指令、动作、优先级 | [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/) |
| OpenFlow 组表 | all/select/indirect/ff、bucket | [04-OpenFlow组表与多播选路](/posts/sdn/openflow-group-table-multicast/) |
| OpenFlow 消息与拓扑检测 | Hello、Features、Packet-In/Out、LLDP | [03-OpenFlow消息体系与交互流程](/posts/sdn/openflow-messages/) |
| OVSDB 网桥/端口管理 | OVSDB schema、REST NB、UUID | [07-OVSDB南向配置协议](/posts/sdn/ovsdb-southbound/) |
| OVSDB QoS/队列 | queue、qos、linux-htb、限速 | [07-OVSDB南向配置协议](/posts/sdn/ovsdb-southbound/) |
| OF-Config 端口配置 | NETCONF、edit-config、端口 up/down | [08-OF-Config与NETCONF](/posts/sdn/of-config-netconf/) |
| RESTCONF 流表/组表/拓扑 | YANG、config/operational、HTTP 方法 | [09-RESTCONF与YANG北向接口](/posts/sdn/restconf-yang/) |
| GRE 隧道 | 封装、remote_ip、静态路由 | [10-Overlay隧道GRE与VxLAN](/posts/sdn/overlay-gre-vxlan/) |
| VxLAN 隧道 | VNI、VTEP、同/异网段、MTU | [10-Overlay隧道GRE与VxLAN](/posts/sdn/overlay-gre-vxlan/) |
| 数据中心组网与 iPerf | Fat-Tree、自定义拓扑、带宽测试 | [11-数据中心Fat-Tree组网与性能测试](/posts/sdn/datacenter-fat-tree/) |
| 简易负载均衡 | 多路径、权值、动态选路 | [12-SDN负载均衡与流量工程](/posts/sdn/sdn-load-balancing-traffic-engineering/) |
| 防 DDoS | sFlow、阈值、流表丢弃 | [13-SDN安全-DDoS检测与清洗](/posts/sdn/sdn-ddos-detection-mitigation/) |
| 服务器灾备 | 虚拟 IP、组表引流、主备切换 | [14-SDN高可用-灾备与虚拟IP引流](/posts/sdn/sdn-high-availability-vip-failover/) |
| SDN 综述与产业应用 | vDC、DCI、IP+光、NFV、SDON | [15-SDN产业应用与演进](/posts/sdn/sdn-industry-evolution/) |

## 3. 网络攻击与防范

| 原始素材主题 | 核心知识点 | 对外文章 |
| --- | --- | --- |
| Nmap 扫描 | 主机发现、SYN/连接/UDP 扫描、NSE | [02-信息收集与Nmap端口扫描](/posts/sdn/nmap-port-scanning/) |
| Nessus 漏洞扫描 | 插件、扫描策略、CVSS、修复闭环 | [03-漏洞扫描与Nessus实践](/posts/sdn/nessus-vulnerability-scanning/) |
| 网站后台扫描 | 字典、状态码、敏感路径 | [04-Web目录与后台扫描](/posts/sdn/web-directory-scanning/) |
| Snort 嗅探与明文嗅探 | 混杂模式、明文协议、凭据暴露 | [05-网络嗅探与明文协议风险](/posts/sdn/sniffing-cleartext-risk/) |
| ARP 欺骗 | ARP 缓存投毒、中间人、检测与防御 | [06-ARP欺骗与中间人攻击](/posts/sdn/arp-spoofing-mitm/) |
| 防火墙与 NAT 题库 | 包过滤、状态检测、NAT、DMZ | [07-防火墙原理与体系结构](/posts/sdn/firewall-architecture/) |
| 入侵检测题库 | IDS/IPS、部署、检测方法 | [08-IDS-IPS与Snort](/posts/sdn/ids-ips-snort/) |
| 拒绝服务题库 | DoS/DDoS 分类、可用性 | [09-DDoS攻击与防护](/posts/sdn/ddos-attack-defense/) |
| 攻击模型与安全目标题库 | CIA、攻击阶段、主动/被动 | [01-攻防模型与安全目标](/posts/sdn/security-models-cia/) |
| 综合攻防与运营 | 攻击链、加固、响应、度量 | [10-从攻击链到防守清单](/posts/sdn/attack-chain-defense-checklist/) |

## 4. 覆盖度自检

- 三类原始素材是否都有对应文章：是。
- 每个原始实验是否至少映射到一篇：是。
- 是否存在只在一篇文章中出现、没有交叉链接的知识点：见文末检查记录。
- 题库类素材是否只提炼概念、未整题复制：是。

## 5. 维护约定

1. 新增原始素材时，先在本表登记「素材主题 → 知识点 → 目标文章」。
2. 修改文章结论时，同步检查本表映射是否仍准确。
3. 删除文章时，必须同步清理所有指向它的双链，并更新本表。

## 相关阅读

- [发布与脱敏说明](/posts/sdn/publishing-and-redaction/)
- [知识地图](/posts/sdn/knowledge-map/)
- [参考资料与免责声明](/posts/sdn/references-disclaimer/)
