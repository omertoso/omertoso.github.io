---
title: "OpenFlow 流表与匹配动作"
published: 2026-12-15
updated: 2026-12-15
description: "把「什么样的包、按什么优先级、执行哪些动作」写成一张可编程的表，让交换机从协议执行者变成规则执行者。"
image: ""
tags: ["SDN", "OpenFlow", "流表", "进阶"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：把「什么样的包、按什么优先级、执行哪些动作」写成一张可编程的表，让交换机从协议执行者变成规则执行者。

## 1. 为什么需要它

传统交换机的转发表结构很窄：要么是按目的 MAC 查表，要么是按目的 IP 做最长前缀匹配，出口只有一个。这种表能表达「去哪」，表达不了「怎么去」——它没法说「匹配到源 IP 是 A、目的端口是 80 的流量，改掉目的 MAC、压一层 VLAN、从 3 号口出去，同时复制一份给监控口」。

OpenFlow 的做法是把转发逻辑拆成三块互相正交的东西：**匹配域**（看包头的哪些字段）、**优先级**（多条规则冲突时谁赢）、**指令与动作**（命中之后干什么）。拆开之后，一条规则可以同时表达二层、三层、四层的条件，动作也不止「转发」，还可以改写、丢弃、复制、限速、跳转到下一张表。

好处是表达能力上来了，代价是排错变难：一张表里有几十条规则、优先级各不相同，ping 不通时没法靠「看路由表」定位，只能靠计数器确认到底命中了哪一条。所以这一篇的重点不是背字段，而是搞清楚「包进来之后按什么顺序被哪条规则吃掉」。

## 2. 核心概念

一条流表项由六部分组成：

| 字段 | 作用 | 实践要点 |
| --- | --- | --- |
| `match` | 匹配域集合，空集合表示匹配任意包 | 字段越具体，规则越安全；但字段过多会让表项爆炸 |
| `priority` | 优先级，0~65535，数值大者先匹配 | 特殊规则给高值，兜底规则固定为 0 |
| `counters` | `n_packets`、`n_bytes`、`duration` | 排错第一手证据：用它判断规则是否真的命中 |
| `instructions` | 命中后要执行的指令集合，决定「改表还是改包」 | `goto-table` 与 `apply-actions` 是两条主线 |
| `timeouts` | `idle_timeout`（空闲多久删）、`hard_timeout`（存活多久删） | 0 表示永不过期，控制器下发的表常带短超时 |
| `cookie` | 控制器自己用的标识，交换机不解释 | 批量删除自己下发的表项时靠它，别误删别人的 |
| `flags` | 如 `OFPFF_SEND_FLOW_REM`，表项被删时是否通知控制器 | 做流量统计和老化分析时必须打开 |

常用匹配字段，按层归类：

| 层 | 字段 | 说明 |
| --- | --- | --- |
| 入向 | `in_port` | 物理端口号或逻辑端口，最常用的收敛维度 |
| 二层 | `eth_src`、`eth_dst`、`eth_type` | `eth_type` 是分流的总开关，`0x0800` 是 IPv4、`0x0806` 是 ARP、`0x86dd` 是 IPv6 |
| 二层 | `vlan_vid`、`vlan_pcp` | 带 VLAN 的帧才有意义，注意 `vlan_vid` 的 present 位 |
| 三层 | `ip_src`、`ip_dst`、`ip_proto`、`ip_dscp` | `ip_proto` 为 6 是 TCP、17 是 UDP、1 是 ICMP |
| 四层 | `tcp_src`、`tcp_dst`、`udp_src`、`udp_dst` | 用四层字段前必须先匹配对应的 `ip_proto`，否则字段无意义 |

**指令**决定「流水线怎么走」，**动作**决定「包怎么处理」，两者不在一个层级上：

| 类别 | 成员 | 语义 |
| --- | --- | --- |
| 指令 | `apply-actions` | 立即执行动作，改的是当前这个包 |
| 指令 | `write-actions` | 把动作累积到动作集，等流水线结束时统一执行 |
| 指令 | `goto-table` | 跳到指定表继续匹配，只能往后跳 |
| 指令 | `meter` | 先过计量器，超速按 meter 的策略处理 |
| 指令 | `group` | 交给组表执行，实现广播、选路、主备 |
| 动作 | `output` | 从指定端口发出，`CONTROLLER` 表示送控制器 |
| 动作 | `drop` | 丢弃，OF1.3 里等价于「动作集为空」 |
| 动作 | `set-field` | 改写包头字段，源/目的 MAC 是最常改的 |
| 动作 | `push_vlan` / `pop_vlan` | 压入或弹出 VLAN 标签 |
| 动作 | `dec_ttl` | TTL 减一，做三层转发时不能忘 |
| 动作 | `group` | 跳去执行组表项 |

几个必须说清的前提：

- **优先级只在同一张表内比较**。跨表没有优先级概念，顺序由 `goto-table` 决定。
- **优先级相同时，命中哪条是不确定的**。规范没有规定，不同实现行为可能不同。所以永远不要靠「后加的先匹配」这种假设。
- **table-miss 也是普通表项**，只是优先级为 0、匹配任意。它的指令通常是「送控制器」或「丢弃」。没有 table-miss 的表，未命中就是静默丢弃。

## 3. 工作原理

```mermaid
flowchart TB
    PKT["数据包进入交换机"] --> T0["表 0：按优先级从高到低匹配"]
    T0 -- "命中 L2 规则" --> A1["apply-actions：改写 MAC，output:2"]
    T0 -- "命中分类规则" --> G1["goto-table 跳到表 1"]
    T0 -- "未命中" --> MISS["table-miss：送控制器"]
    G1 --> T1["表 1：按 IP 与端口细分"]
    T1 -- "命中 L3 规则" --> A2["dec_ttl + set-field + output:3"]
    T1 -- "命中 L4 规则" --> A3["meter 限速后 output"]
    T1 -- "未命中" --> MISS
    MISS --> CTRL["控制器决策后下发 Flow-Mod"]
    CTRL --> T0
```

1. **入口定表**：包进入交换机后固定从表 0 开始，不存在「先查哪张表」的歧义。
2. **表内匹配**：在该表内按 `priority` 从高到低尝试，第一个完全匹配的表项胜出。匹配是「所有给定字段都相等」，没写的字段表示不关心。
3. **执行指令**：命中后执行该表项的指令。`apply-actions` 立刻改包，`goto-table` 把包交给下一张表，两者可以同时存在。
4. **未命中处理**：走到表尾仍无匹配，交给 table-miss。这一步决定了网络的默认行为——是上报控制器，还是直接丢。
5. **闭环**：控制器收到 Packet-In，算出规则后用 Flow-Mod 写回表 0，后续同类型的包直接命中，不再打扰控制器。

多级流表的价值在于**分工**：表 0 只做粗分类（按 `in_port` 或 `eth_type`），表 1 做安全策略，表 2 做转发。这样每条规则的字段都很少，表项数量和匹配开销都降下来。代价是链路变长，一条规则的生效位置需要沿着 `goto-table` 一路追。

## 4. 动手实践

以 OVS 为例。显式指定 `-O OpenFlow13`，否则可能按默认版本建表，出现「字段不支持」的怪错。

```bash
# 看清现状：不加 table 参数会列出所有表
sudo ovs-ofctl -O OpenFlow13 dump-flows br-sw

# 一条最朴素的 L2 转发：1 号口进来的从 2 号口出去
sudo ovs-ofctl -O OpenFlow13 add-flow br-sw priority=100,in_port=1,actions=output:2
sudo ovs-ofctl -O OpenFlow13 add-flow br-sw priority=100,in_port=2,actions=output:1
```

三层转发要改写目的 MAC 并减 TTL。这里假设主机已把网关指向交换机的 MAC 地址：

```bash
# 匹配目的 IP 为 192.0.2.12 的包，改写成下一跳的 MAC 后从 2 号口送出
sudo ovs-ofctl -O OpenFlow13 add-flow br-sw \
  "priority=200,ip,in_port=1,ip_dst=192.0.2.12,\
actions=set_field:aa:bb:cc:00:00:03->eth_dst,\
set_field:aa:bb:cc:00:00:02->eth_src,dec_ttl,output:2"
```

多级流表用 `table=` 指定落点，用 `goto_table:` 串联：

```bash
# 表 0 只做分类：所有 IPv4 交给表 1
sudo ovs-ofctl -O OpenFlow13 add-flow br-sw table=0,priority=10,ip,actions=goto_table:1
# 表 1 做策略：来源是 192.0.2.11 的 Web 流量丢弃
sudo ovs-ofctl -O OpenFlow13 add-flow br-sw table=1,priority=100,ip,ip_src=192.0.2.11,tcp_dst=80,actions=drop
# 表 1 的兜底：其余放行
sudo ovs-ofctl -O OpenFlow13 add-flow br-sw table=1,priority=0,actions=output:2
```

用 cookie 给自己下发的规则打标签，清理时只删自己的，不动控制器装的表项：

```bash
sudo ovs-ofctl -O OpenFlow13 add-flow br-sw cookie=0x1,priority=300,in_port=1,actions=drop
# -1 表示 cookie 掩码全匹配，即精确匹配 cookie=0x1 的表项
sudo ovs-ofctl -O OpenFlow13 del-flows br-sw cookie=0x1/-1
```

**验证方法**：

```bash
# 1. 看计数器：n_packets 增长说明这条规则真的被命中
sudo ovs-ofctl -O OpenFlow13 dump-flows br-sw | grep n_packets

# 2. 不看包，直接问流水线：这个包会命中哪条规则
sudo ovs-appctl ofproto/trace br-sw \
  "in_port=1,icmp,nw_src=192.0.2.11,nw_dst=192.0.2.12"

# 3. 端到端确认
ping -c 3 192.0.2.12
```

`ofproto/trace` 会打印逐表匹配过程和最终动作，是排查「为什么这个包没走我预期的规则」最省时间的手段。判定成功不能只看 `ping`，必须同时看到对应的 `n_packets` 在涨，否则可能命中的是另一条兜底规则。

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 新加的规则不生效，流量仍走老路 | 老规则优先级更高，或同优先级下命中了先装的那条 | `dump-flows` 按 `priority` 排序看；新规则给更高的值，别赌同优先级的顺序 |
| 规则写在表 1，但没人跳过去 | 表 0 没有 `goto_table:1` 的规则，包根本到不了表 1 | 从表 0 开始补一条分发规则，再用 `ofproto/trace` 确认跳转发生 |
| 报 `unknown match field` 或字段被忽略 | `ovs-ofctl` 用了默认版本，或交换机不支持该字段 | 显式 `-O OpenFlow13`；先用 `ovs-ofctl show` 看交换机支持的能力 |
| 规则刚加上就被覆盖 | 控制器也在管这张表，用自己的逻辑重算后覆盖了手工表项 | 手工调试前先 `del-controller`，或改用控制器北向下发 |
| 规则命中但包发不出去 | 只写了 `set-field` 忘了 `output`，或忘了 `dec_ttl` 导致对端丢弃 | 动作集里必须有一个出口；三层转发必须减 TTL |
| 表项莫名消失 | `idle_timeout` / `hard_timeout` 到期，或控制器的流老化策略 | 调试时把超时设为 0，稳定后再加 |

## 6. 安全与合规

- **流表是全网通行的规则，写权限等于放行权限**。谁能下发流表，谁就能让任意流量绕过防火墙，所以南向写接口必须限定来源，并记录变更审计。
- **`actions=drop` 是最危险的调试动作**。误匹配一条宽泛的 drop 规则可能瞬断业务，务必带上尽可能具体的匹配域和独立 cookie，便于回滚。
- **不要在生产交换机上留调试用的宽匹配规则**（如 `priority=65535,actions=normal`），它们会长期绕过所有策略。
- 流表项数量是资源。恶意或错误的大批量下发会打满 TCAM，导致正常规则装不进去——这类「表项耗尽」既是稳定性问题，也是拒绝服务手段。
- 抓包与流表导出会暴露内网地址与端口分布，属于敏感数据，取用要有范围和留存期限。

## 7. 自检

1. 两条规则的匹配域完全相同、优先级也相同，交换机命中哪一条？为什么不能依赖这个行为？
2. `write-actions` 和 `apply-actions` 的区别是什么？在「先改 MAC 再跳到下一张表」的场景里该用哪个？
3. 一张表里没有 table-miss 表项，未命中的包会怎样？这和「有 table-miss 但动作是 drop」有区别吗？
4. 三层转发流表里漏了 `dec_ttl`，会出现什么现象？为什么对端或中间设备会丢包？
5. 为什么用 `cookie` 而不是靠匹配域来批量删除自己下发的表项？

## 8. 延伸阅读

- [03-OpenFlow消息体系与交互流程](/posts/sdn/openflow-messages/)：这些表项是通过什么消息装进去的
- [04-OpenFlow组表与多播选路](/posts/sdn/openflow-group-table-multicast/)：把 `output` 换成 `group` 之后能做什么
- [09-RESTCONF与YANG北向接口](/posts/sdn/restconf-yang/)：不登录交换机，从北向下发同样的流表
- 标准参考：OpenFlow Switch Specification 1.3.x 的 Flow Table 与 Instructions 章节
