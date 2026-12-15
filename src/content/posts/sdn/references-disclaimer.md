---
title: "参考资料与免责声明"
published: 2026-12-15
updated: 2026-12-15
description: "说明这套知识库的知识来自哪里、边界在哪、引用时该注意什么。"
image: ""
tags: ["附录", "知识库", "入门"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：说明这套知识库的知识来自哪里、边界在哪、引用时该注意什么。

## 1. 内容来源

本知识库是对以下三类材料的**重写与综合**，不是原文汇编：

1. 网络编程课程实验材料：TCP/UDP Socket、PyQt5 界面、简易浏览器、多客户端聊天、WinPcap 抓包。
2. 软件定义网络课程实验材料：OpenFlow 流表与消息、OVSDB、OF-Config、RESTCONF、OpenDaylight、ONOS、GRE/VxLAN、数据中心与 SDN 应用。
3. 网络攻击与防范课程实验材料与练习题库：Nmap、Nessus、Web 目录扫描、Snort、ARP、防火墙、IDS、DDoS。

原始材料中的个人信息、机构信息、实验环境与截图均已移除；原始文件不随本知识库发布。

## 2. 标准与规范

写作时参照的公开标准与规范（按主题列出，便于进一步查阅）：

| 主题 | 规范/文档 |
| --- | --- |
| OpenFlow | Open Networking Foundation，《OpenFlow Switch Specification》1.3.x |
| NETCONF | RFC 6241（NETCONF 配置协议）、RFC 6242（NETCONF over SSH） |
| YANG | RFC 6020（YANG 1.0）、RFC 7950（YANG 1.1） |
| RESTCONF | RFC 8040（RESTCONF） |
| OVSDB | RFC 7047（Open vSwitch Database Management Protocol） |
| VxLAN | RFC 7348（VXLAN: A Framework for Overlaying Virtualized Layer 2 Networks over Layer 3 Networks） |
| GRE | RFC 2784（Generic Routing Encapsulation）、RFC 2890（GRE Key and Sequence Number Extensions） |
| 漏洞评分 | FIRST，《Common Vulnerability Scoring System（CVSS）》规范 |
| 安全运营 | NIST SP 800-41（防火墙与策略）、SP 800-94（IDS/IPS）、SP 800-61（事件响应） |

> 规范会随版本演进。实际部署时，以所用设备/控制器版本对应的文档为准。

## 3. 推荐延伸阅读

- 《软件定义网络：SDN 与 OpenFlow 解析》（图灵程序设计丛书）
- 《计算机网络：自顶向下方法》
- 《TCP/IP 详解 卷 1：协议》
- Open vSwitch 官方文档（ovs-vsctl、ovs-ofctl、OVSDB schema）
- OpenDaylight 官方文档（Karaf、MD-SAL、RESTCONF）
- ONOS 官方文档（集群、Intent、SDN-IP）
- Mininet 官方文档（自定义拓扑、link 参数）
- Nmap 官方文档与《Nmap Network Scanning》
- Snort 官方文档（规则语法、部署模式）
- Nessus 官方文档（扫描策略、插件更新）

## 4. 许可建议

发布前请确认许可协议。若没有特殊要求，建议：

- **文字内容**：CC BY-NC-SA 4.0（署名—非商业性使用—相同方式共享）。
- **代码片段**：MIT 或 Apache-2.0，便于读者直接复用。
- **引用要求**：注明「来源：本知识库名称 + 文章标题 + 链接」，并保留本页的免责声明。

如知识库用于商业培训或付费产品，需要单独评估授权，不能默认沿用 CC 的非商业条款。

## 5. 免责声明

1. **仅供教学与研究**。本知识库中的扫描、嗅探、欺骗、拒绝服务等内容，仅用于理解原理与建设防护。未经目标所有者书面授权，对任何系统实施这些行为都可能违反《中华人民共和国网络安全法》《中华人民共和国刑法》及地方法规，后果由使用者自行承担。
2. **不提供攻击服务**。文中不包含可直接用于入侵真实系统、窃取数据或破坏业务的完整武器化流程；示例命令必须在隔离的实验环境中运行。
3. **不保证适用性**。网络设备、控制器版本、操作系统差异都可能导致命令行为不同。作者与维护者不对因使用本知识库造成的直接或间接损失负责。
4. **隐私与数据**。抓包、日志、扫描结果可能包含个人信息或业务数据，收集、存储、共享时须遵守最小必要原则与相关法律。
5. **第三方内容**。文中提及的工具、标准、书籍版权归各自权利人所有；引用仅用于说明与教学。

## 6. 纠错与贡献

如果发现事实错误、过时结论或断链，建议按以下格式提交：

- 文章名与章节
- 问题描述（现象/依据）
- 建议修正
- 影响范围（仅文字、还是涉及命令/结论）

维护者复核后更新 `updated` 字段，并在文末记录修订说明。

## 相关阅读

- [发布与脱敏说明](/posts/sdn/publishing-and-redaction/)
- [知识地图](/posts/sdn/knowledge-map/)
- [术语表](/posts/sdn/glossary/)
