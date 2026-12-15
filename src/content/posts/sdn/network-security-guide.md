---
title: 网络攻防导读
published: 2026-12-15
updated: 2026-12-15
description: 把「攻击者怎么做」与「防守者怎么挡」放在同一条链上，而不是各学一套工具。
image: ''
tags:
- 入门
- 学习路线
category: 网络与安全
subcategory: 网络攻击与防范
draft: false
lang: zh_CN
---

> **一句话定位**：把「攻击者怎么做」与「防守者怎么挡」放在同一条链上，而不是各学一套工具。

## 这个领域在讲什么

安全入门最常见的误区，是把工具当能力：会跑 Nmap 就是会侦察，会开 Nessus 就是会评估。真正的能力是**知道每一步在整条链上的位置，以及防守方在哪一层能把它掐断**。

本领域按「攻击链」组织：

`安全目标 → 侦察与扫描 → 漏洞发现 → 嗅探与欺骗 → 边界防护 → 检测响应 → 可用性防护 → 运营闭环`

## 文章地图

| 阶段 | 文章 | 攻击者视角 | 防守者视角 |
| --- | --- | --- | --- |
| 目标 | [01-攻防模型与安全目标](/posts/sdn/security-models-cia/) | 破坏 CIA 的哪一项 | 如何量化风险 |
| 侦察 | [02-信息收集与Nmap端口扫描](/posts/sdn/nmap-port-scanning/) | 找到开放端口与服务 | 关闭暴露面、限速、告警 |
| 漏洞 | [03-漏洞扫描与Nessus实践](/posts/sdn/nessus-vulnerability-scanning/) | 找到可利用的弱点 | 定级、修复、复测 |
| Web | [04-Web目录与后台扫描](/posts/sdn/web-directory-scanning/) | 找后台与敏感文件 | 统一 404、移除备份 |
| 窃听 | [05-网络嗅探与明文协议风险](/posts/sdn/sniffing-cleartext-risk/) | 抓明文凭据 | 加密、分段、DAI |
| 欺骗 | [06-ARP欺骗与中间人攻击](/posts/sdn/arp-spoofing-mitm/) | 改写邻居表、接管流量 | 静态绑定、DAI、加密 |
| 边界 | [07-防火墙原理与体系结构](/posts/sdn/firewall-architecture/) | 找规则漏洞与绕过 | 默认拒绝、最小开放 |
| 检测 | [08-IDS-IPS与Snort](/posts/sdn/ids-ips-snort/) | 规避特征、慢速攻击 | 规则调优、旁路+串联 |
| 可用性 | [09-DDoS攻击与防护](/posts/sdn/ddos-attack-defense/) | 耗尽带宽/连接/应用 | 清洗、限速、Anycast |
| 运营 | [10-从攻击链到防守清单](/posts/sdn/attack-chain-defense-checklist/) | 组合利用、权限维持 | 加固、监测、响应、复盘 |

## 三条底线

1. **授权**：只测试自己拥有或获得书面授权的系统。扫描别人的云主机、学校网站，同样可能违法。
2. **最小影响**：优先只读探测；任何可能造成中断的操作，先在隔离环境验证，并准备回滚。
3. **数据最小化**：抓到的包、扫到的漏洞、导出的报告，可能含个人信息与凭据，按最小必要原则保存与销毁。

## 学习顺序建议

- **零基础**：先读 [01-攻防模型与安全目标](/posts/sdn/security-models-cia/)，建立 CIA 与攻击阶段的概念，再进入工具。
- **有网络基础**：从 [02-信息收集与Nmap端口扫描](/posts/sdn/nmap-port-scanning/) 开始，配合 [05-网络嗅探与明文协议风险](/posts/sdn/sniffing-cleartext-risk/) 理解「看见流量」意味着什么。
- **做防守**：直接读 [07-防火墙原理与体系结构](/posts/sdn/firewall-architecture/)、[08-IDS-IPS与Snort](/posts/sdn/ids-ips-snort/)、[10-从攻击链到防守清单](/posts/sdn/attack-chain-defense-checklist/)，再回补攻击视角。
- **做云/数据中心**：加读 [13-SDN安全-DDoS检测与清洗](/posts/sdn/sdn-ddos-detection-mitigation/)，理解 SDN 如何参与清洗。

## 常见问题

**Q：学攻防需要先会编程吗？**
A：需要能读懂 Python 和 Shell。写利用不是入门必须，但能读懂脚本、改参数是必须的。

**Q：工具版本变化很快，学了会过时吗？**
A：具体界面会过时，但「端口状态、协议字段、检测原理、防守层次」不会。本知识库优先讲这些。

**Q：为什么没有完整的入侵步骤？**
A：对外知识库的边界是「理解与防御」。完整的武器化流程不适合公开传播，也不符合授权测试的最小影响原则。

## 相关阅读

- [知识地图](/posts/sdn/knowledge-map/)
- [学习路径](/posts/sdn/learning-path/)
- [工具速查表](/posts/sdn/tool-cheatsheet/)
- [参考资料与免责声明](/posts/sdn/references-disclaimer/)
