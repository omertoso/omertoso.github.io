---
title: "IDS-IPS 与 Snort"
published: 2026-12-15
updated: 2026-12-15
description: "防火墙只看「连不连得上」，IDS/IPS 补上「连上之后在干什么」——本文讲清两者的分工、Snort 的规则写法与部署调优，让告警从噪音变成证据。"
image: ""
tags: ["网络安全", "IDS", "IPS", "Snort", "实战"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：防火墙只看「连不连得上」，IDS/IPS 补上「连上之后在干什么」——本文讲清两者的分工、Snort 的规则写法与部署调优，让告警从噪音变成证据。

> **授权范围**：本文的抓包、规则测试与阻断动作，只能在自有或已获书面授权的网络中进行。旁路流量可能包含他人通信内容，采集前必须明确目的、范围与保留期限；串联阻断会直接影响业务，必须在维护窗口内小流量验证。

## 1. 为什么需要它

防火墙放行 443 端口，是因为「业务需要 HTTPS」。但从这个端口进来的，可能是正常的订单请求，也可能是一段 SQL 注入。五元组看不出区别，**必须看到载荷和行为**才谈得上判断。

IDS 与 IPS 就是干这个的。IDS 像监控摄像头：它只观察、记录、告警，不改变流量；IPS 像门口保安：它串在链路里，可以直接把包丢掉。这个差别决定了它们的风险模型完全不同——IDS 的问题是「看见了没人管」，IPS 的问题是「判断错了就断业务」。

另一个现实问题是告警量。一台没调优过的 IDS，在真实网络里一天能产生几十万条告警，其中绝大多数是误报。**IDS 的价值不在于能报多少，而在于报出来的能不能被处理**。这也是本文把「调优」和「排错」放在同等位置的原因。

## 2. 核心概念

| 维度 | IDS | IPS |
| --- | --- | --- |
| 部署方式 | 旁路（SPAN、TAP） | 串联（inline） |
| 对流量影响 | 无，最多是镜像口压力 | 有，时延与丢包都可能影响业务 |
| 动作 | 告警、记录、联动 | 丢弃、重置、阻断 |
| 失效后果 | 漏检 | 断网或性能下降 |
| 典型位置 | 核心交换、DMZ 镜像口 | 边界防火墙内侧、服务器前端 |

按检测对象分：**NIDS/NIPS** 看网络流量，**HIDS/HIPS** 看主机上的进程、文件、系统调用，**AIPS** 部署在应用服务器前端，专门理解 HTTP 等应用协议。

按检测方法分：

- **特征匹配（误用检测）**：拿已知攻击的特征去比对，准、快、可解释，但只能发现见过的攻击。Snort 默认走这条路。
- **异常检测**：先建正常行为基线，偏离即告警。能发现未知攻击，但误报高，基线也容易被污染。
- **行为分析**：看「做了什么」而不是「包长什么样」，比如短时间内大量失败登录、异常外连。介于两者之间，工程上最实用。

## 3. 工作原理

Snort 的处理链是「解码 → 预处理 → 检测 → 输出」，四段各司其职。

```mermaid
flowchart TD
    N["网卡抓包"] --> D["协议解码"]
    D --> P["预处理：分片与流重组"]
    P --> E["检测引擎：规则匹配"]
    E --> A["告警与日志输出"]
    E --> R["丢弃或重置（inline）"]
    A --> S["SIEM / 工单聚合"]
```

1. **抓包**：网卡进入混杂模式，或用 AF_PACKET/DAQ 高效取包。旁路部署时，数据来自交换机镜像口或分光器。
2. **解码**：把以太网帧逐层拆成 IP、TCP、HTTP 等结构。畸形包在这一步就可能被标记。
3. **预处理**：分片重组（frag3）、TCP 流重组（stream5）、HTTP 规范化（http_inspect）。这一步是**防规避的关键**：攻击者把特征拆到多个分片或乱序报文里，只有重组后才能还原真实内容。
4. **检测**：Snort 把规则编译成规则树，先用「快速匹配」定位候选规则，再逐项校验 content、flow、flags 等条件。命中即产生告警（pass 规则可提前终止判断）。
5. **输出**：按配置写入 fast alert、unified2 或数据库，也可通过插件转发到 SIEM。

规则是一条「**动作 + 协议 + 方向 + 选项**」的声明：

```text
动作 协议 源地址 源端口 -> 目的地址 目的端口 (选项; 选项; ...)
```

动作有 `alert`（告警）、`log`（记录）、`pass`（放行并停止后续匹配）、`drop`（丢弃，仅 inline 生效）、`reject`（丢弃并回 RST/ICMP 不可达）。

## 4. 动手实践

### 4.1 写三条本地规则

```text
# /etc/snort/rules/local.rules
# 1) 访问后台路径：先锁定方法与 URI，再用 nocase 兼容大小写变体
alert tcp $EXTERNAL_NET any -> $HTTP_SERVERS $HTTP_PORTS (msg:"WEB 后台路径探测 /admin"; flow:to_server,established; content:"GET"; http_method; content:"/admin"; http_uri; nocase; classtype:web-application-activity; sid:1000001; rev:1;)

# 2) SSH 暴力破解：按源 IP 计数，60 秒 5 次才告警，避免单次误连刷屏
alert tcp any any -> $HOME_NET 22 (msg:"SSH 疑似暴力破解"; flow:to_server; flags:S; threshold:type both, track by_src, count 5, seconds 60; classtype:attempted-admin; sid:1000002; rev:1;)

# 3) 大尺寸 ICMP：隧道与扫描都可能用，用 dsize 限定，减少正常 ping 误报
alert icmp any any -> $HOME_NET any (msg:"ICMP 超大载荷，疑似隧道"; dsize:>800; classtype:policy-violation; sid:1000003; rev:1;)
```

几个容易写错的地方：

- `sid` 必须唯一，本地规则从 1000000 起编，避免和官方规则冲突；改规则内容要 `rev` 加一，否则管理端无法判断版本。
- `flow:to_server,established` 能把「握手包」和「数据传输」区分开；漏写会让规则在 SYN 阶段就误报。
- `threshold` 是「降噪」而不是「检测」：它只能减少重复告警，不能提高检出率。

规则里的 `$HOME_NET`、`$HTTP_SERVERS` 来自 `snort.conf` 的变量定义，必须先按自己的网段改好；变量为空时规则会直接加载失败，而 `-T` 的报错往往只提示某一行有问题，不告诉你根因在变量。

### 4.2 加载与运行

```bash
# 1. 配置自检：这一步会报出规则语法错误与变量未定义
sudo snort -T -i eth0 -c /etc/snort/snort.conf

# 2. 旁路 IDS 模式：-A fast 输出单行告警，-q 静默启动信息
sudo snort -A fast -q -i eth0 -c /etc/snort/snort.conf -l /var/log/snort

# 3. 只看业务口，减少无关流量（BPF 过滤在检测之前生效，能显著降负载）
sudo snort -A fast -q -i eth0 -c /etc/snort/snort.conf 'tcp port 80 or tcp port 443'

# 4. 串联 IPS 模式：两块网卡一进一出，drop 规则才会真正生效
sudo snort -Q --daq afpacket -i eth0:eth1 -c /etc/snort/snort.conf
```

示例基于 Snort 2.9 的 `snort.conf` 配置体系；Snort 3 改用 Lua 配置（`snort.lua`）与 `ips` 模块，规则语法基本兼容，但配置路径、变量写法与 DAQ 绑定方式需要相应改写。

### 4.3 部署位置的取舍

- **镜像口（SPAN）**：最省事，不改链路。但镜像口带宽不足时会静默丢包，且必须同时镜像收、发两个方向，否则只能看到半条会话。
- **分光器（TAP）**：物理层复制，不丢包、不影响链路，代价是需要停机割接与额外硬件。
- **串联（inline）**：能阻断，但要接受时延与单点风险。生产上通常做 HA 双机与 bypass 网卡，设备故障时链路直通。
- **主机侧（HIDS）**：能看见加密流量解密后的行为与文件落地，补上网络侧的盲区，代价是每台机器都要装 agent 并管好资源占用。

### 验证方法

```bash
# 触发一条告警（在授权主机上访问自己的测试站点）
curl -s http://192.0.2.20/admin

# 确认告警落盘并能读出五元组
tail -n 20 /var/log/snort/alert

# 确认接口真的收到了双向流量（镜像口常见只镜像了单方向）
sudo tcpdump -i eth0 -nn -c 20 'tcp port 80'
```

`snort -T` 输出 `Snort successfully validated the configuration!` 只代表**语法正确**，不代表规则能命中。真正的验证必须走「造一条已知流量 → 看到对应 sid 的告警」这条闭环。如果告警文件为空，先确认接口方向与 BPF 过滤，再怀疑规则。

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 一条告警都没有 | 网卡不在混杂模式、镜像口方向错、BPF 写错 | 先用 `tcpdump` 确认能看到流量，再启动 Snort |
| 规则写了但不生效 | `snort.conf` 里 `include` 被注释，或 sid 与官方规则冲突 | `snort -T` 看加载数量与告警；本地规则统一用 100 万段 sid |
| 大量校验和错误告警 | 网卡 checksum offload，抓到的是未计算校验和的包 | 启动加 `-k none`，或抓包点前移到物理链路 |
| 特征被拆包绕过 | 未启用流重组，或攻击者用分片/乱序规避 | 确认 frag3、stream5 已加载，并核对策略与目标系统一致 |
| 告警风暴淹没真实事件 | 高频低价值规则未降噪，或阈值过松 | 用 `threshold`/`suppress` 抑制，按优先级分级，并定期评审 |
| inline 模式业务卡顿 | 检测性能不足、单网卡串接、DAQ 配置不当 | 换 AF_PACKET 多队列、按业务分流、设计 fail-open 旁路 |

## 6. 安全与合规

- **旁路抓包涉及通信内容**。采集前要有书面授权，明确抓什么、存多久、谁能看；对含个人信息的载荷做脱敏。
- **IDS 不阻断，不等于没有责任**。告警必须有人值守、有分级、有处置时限，否则只是昂贵的日志收集器。
- **IPS 的阻断权限要收敛**。默认先以「告警模式」上线观察一段时间，确认误报率可接受后再开阻断，并保留一键回退。
- **不要用别人的流量做规则测试**。测试流量应指向自己控制的测试服务。
- 日志与告警数据按等级保护要求留存，访问权限最小化，避免成为新的泄露源。

## 7. 自检

1. 同一段攻击流量，IDS 和 IPS 分别会做什么？IPS 误判的代价为什么更高？
2. 为什么说「分片重组和流重组」是防规避的核心，而不是可选项？
3. 一条规则加了 `threshold` 之后，检出能力变强还是变弱了？
4. 旁路部署时，为什么必须同时镜像收发两个方向？
5. 全站启用 HTTPS 后，NIDS 还能提供哪些仍然有价值的判断？

## 8. 延伸阅读

- [05-网络嗅探与明文协议风险](/posts/sdn/sniffing-cleartext-risk/)：Snort 嗅探模式与明文协议暴露面
- [07-防火墙原理与体系结构](/posts/sdn/firewall-architecture/)：边界策略与 IDS 的分工
- [09-DDoS攻击与防护](/posts/sdn/ddos-attack-defense/)：流量型攻击为什么不能只靠 IDS
- [10-从攻击链到防守清单](/posts/sdn/attack-chain-defense-checklist/)：把告警接入整体运营流程
