---
title: "OpenFlow 组表与多播选路"
published: 2026-12-15
updated: 2026-12-15
description: "当一条流需要「发往多个地方」或「在多个出口之间选一个」时，用组表把动作集从流表里解耦出来，实现广播、负载分担与主备切换。"
image: ""
tags: ["SDN", "OpenFlow", "组表", "进阶"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：当一条流需要「发往多个地方」或「在多个出口之间选一个」时，用组表把动作集从流表里解耦出来，实现广播、负载分担与主备切换。

## 1. 为什么需要它

流表的动作是「一个包、一串动作」，天然只能表达一对一。可现实里有两类需求它表达不了。

第一类是**一对多**：广播、组播、镜像、Hub 行为。如果不用组表，只能在流表里写 `output:1,output:2,output:3`，端口一变就要改所有相关流表，而且没法做「发往除入端口以外的所有口」这种动态语义。

第二类是**多选一**：两条上行链路做负载分担，或主备链路做故障切换。流表本身没有「选一个出口」的概念，出口是写死的。想按权重分流，就只能让控制器预先拆成多条流表，靠匹配域把流量分开——这既不可扩展，也无法应对端口 up/down。

组表解决了这两个问题：把「一组动作」抽出来单独编号，流表里只写 `actions=group:N`。端口变化、权重调整、主备切换都发生在组表内部，流表不用动。这个解耦是 SDN 做流量工程和负载均衡的基础。

## 2. 核心概念

一个组表项由四部分组成：

| 字段 | 含义 | 实践要点 |
| --- | --- | --- |
| `group_id` | 组编号，用户可用的范围是 `1` 到 `0xffffff00` 之前 | 预留值不要碰：`0xfffffffc` 表示「所有组」，`0xffffffff` 表示「任意组」 |
| `group_type` | 组类型，决定桶之间怎么协作 | 四种类型语义差别很大，选错等于做错 |
| `counters` | 组级别与桶级别的包数、字节数 | 桶级计数是验证分流是否真的生效的唯一直接证据 |
| `buckets` | 桶的列表，每个桶是一个动作集加若干属性 | 桶的执行顺序不保证，桶之间不共享状态 |

桶（bucket）里的属性只在特定组类型下有意义：

| 属性 | 适用类型 | 作用 |
| --- | --- | --- |
| `actions` | 全部 | 这个桶要执行的动作，通常是 `output`，也可以是 `set-field` 等 |
| `weight` | `select` | 相对权重，不写时默认按 1 处理；它是相对值不是百分比 |
| `watch_port` | `fast-failover` | 监视某个端口，端口 down 就把这个桶判为不可用 |
| `watch_group` | `fast-failover` | 监视另一个组，用于多级故障切换 |

四种组类型的语义与用途：

| 类型 | 编号 | 语义 | 典型用途 |
| --- | --- | --- | --- |
| `all` | 0 | 执行所有桶，每个桶各复制一份 | 广播、组播、端口镜像 |
| `select` | 1 | 按权重在可用桶中选一个，同一个流固定选同一个桶 | 多路径负载分担、ECMP |
| `indirect` | 2 | 只有一个桶，等价于给动作集取个别名 | 统一下一跳，改一处生效多处 |
| `fast-failover` | 3 | 按 `watch_port`/`watch_group` 的存活状态选第一个可用的桶 | 主备链路、双上行保护 |

几个必须提前知道的前提：

- **`all` 不会自动排除入端口**。桶里写了入端口就会把包原路送回，形成回环。做 Hub 时必须为每个入端口单独建组，或在桶里避开它。
- **`select` 是按流选路，不是按包轮询**。同一个五元组的报文哈希值相同，会一直落在同一个桶里。所谓「负载均衡」在单条大流上是无效的。
- **`fast-failover` 判断的是端口/组的存活，不是链路质量**。端口还 up 但对端已经黑洞，它不会切换。

## 3. 工作原理

```mermaid
flowchart TB
    F["流表项：in_port=1 → actions=group:10"] --> G["组 10，类型 select"]
    G --> B1["桶 1：weight=3，output:2"]
    G --> B2["桶 2：weight=1，output:3"]
    G --> B3["桶 3：weight=1，output:4，watch_port:4"]
    B1 --> P2["端口 2"]
    B2 --> P3["端口 3"]
    B3 --> P4["端口 4，down 时该桶被跳过"]
```

1. **流表先命中**：报文照常走多级流表，某条表项的动作是 `group:N`。此时流表的职责结束，后面的决策交给组表。
2. **组表按类型决策**：`all` 把所有桶都执行一遍；`select` 用报文头的哈希值在可用桶中选一个；`indirect` 直接执行唯一桶；`fast-failover` 从上到下找第一个所有被监视对象都存活的桶。
3. **桶内动作执行**：每个被选中的桶执行自己的动作集，最常见的是 `output`，也可以是 `set-field` 改 MAC、`push_vlan` 打标签。桶里的动作和流表里的动作语法一致。
4. **状态反馈**：端口 down 时，交换机会把对应桶标记为不可用（`fast-failover` 立即切换，`select` 把它从候选里剔除），并通过 `PORT_STATUS` 通知控制器。控制器也可以主动改组表。

理解 `select` 的关键是哈希从哪来。交换机会对报文头的一组字段做哈希得到一个固定值，再用这个值对权重区间取模。字段集合由实现决定，通常是源/目的 MAC、源/目的 IP、四层端口。这意味着：

- 大量短连接（不同五元组）能均匀分布到各个桶。
- 一条大流量 TCP 连接只会走一个桶，多出来的带宽用不上。
- 想让同一条流也分散，只能在两端建立多条并行连接，或换用支持自定义哈希字段的实现。

## 4. 动手实践

先看端口对应关系，组表里的端口号写错是最常见的返工原因：

```bash
# 看清楚每个端口号对应哪个网卡、哪个 MAC
sudo ovs-ofctl -O OpenFlow13 show br-sw
sudo ovs-ofctl -O OpenFlow13 dump-ports-desc br-sw
```

**场景一：用 `all` 实现 Hub（广播）**

```bash
# 组 1：从 1 号和 2 号口各发一份。注意这里刻意不含入端口 3，避免回环
sudo ovs-ofctl -O OpenFlow13 add-group br-sw \
  group_id=1,type=all,bucket=output:1,bucket=output:2

# 从 3 号口进来的一律走组 1
sudo ovs-ofctl -O OpenFlow13 add-flow br-sw in_port=3,actions=group:1
```

**场景二：用 `select` 做加权多路径**

```bash
# 组 10：权重 3:1，四分之三的流走 2 号口，四分之一走 3 号口
sudo ovs-ofctl -O OpenFlow13 add-group br-sw \
  group_id=10,type=select,bucket=weight:3,output:2,bucket=weight:1,output:3

# 目的网段是 198.51.100.0/24 的流量按组分发
sudo ovs-ofctl -O OpenFlow13 add-flow br-sw \
  priority=100,ip,nw_dst=198.51.100.0/24,actions=group:10
```

**场景三：用 `fast-failover` 做主备**

```bash
# 组 20：优先走 2 号口；2 号口 down 时自动切到 3 号口
sudo ovs-ofctl -O OpenFlow13 add-group br-sw \
  group_id=20,type=ff,bucket=watch_port:2,output:2,bucket=watch_port:3,output:3

sudo ovs-ofctl -O OpenFlow13 add-flow br-sw priority=100,ip,actions=group:20
```

**验证方法**：

```bash
# 1. 看组表与桶级计数：n_packets 应该只落在部分桶上（select 的正常表现）
sudo ovs-ofctl -O OpenFlow13 dump-groups br-sw

# 2. 用多条并发连接压一下，再看桶计数是否按权重分布
iperf3 -c 198.51.100.20 -p 5201 -t 10 -P 8

# 3. 主备切换：把 2 号口置 down，观察流量是否落到 3 号口
sudo ip link set eth2 down
ping -c 5 198.51.100.20
sudo ovs-ofctl -O OpenFlow13 dump-groups br-sw
```

判断标准：`dump-groups` 里每个桶的 `n_packets` 与自己预期一致；`-P 8` 的并发流应当大致按 3:1 分摊；把主口 down 掉后，`ff` 组的计数应当立刻转移到备桶，且 ping 只丢一两个包。如果 `select` 只有一个桶在涨，先怀疑「只有一条流」而不是「组表没生效」。

```bash
# 清理：只删自己建的组，别用 all 一把清空
sudo ovs-ofctl -O OpenFlow13 del-groups br-sw group_id=10
```

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `add-group` 报组 ID 已存在 | 同 ID 的组残留，或控制器也在用这个 ID 段 | 先 `dump-groups` 看占用情况，再 `del-groups group_id=N`；与控制器约定各自的 ID 段 |
| 流表写了 `group:N`，但报文被丢弃 | 组不存在，或组里所有桶都不可用 | `dump-groups` 确认组存在且桶的端口是 up；检查 `watch_port` 是否写成了不存在的端口 |
| `select` 组只有一个桶在涨，或比例严重偏离权重 | 只有一条大流，哈希值固定；或流数量太少，统计样本不足 | 这是哈希的固有行为；权重是相对值，`3:1` 与 `30:10` 等价；把并发流数量提上来再看，不要指望它做「按包轮询」 |
| `fast-failover` 不切换 | `watch_port` 监视的端口仍处于 up，或桶里没写 `watch_port` | 没写 `watch_port` 的桶永远视为可用；用 `ip link set` 真实改变端口状态来验证 |
| 交换机报「组类型不支持」 | 设备或 OpenFlow 版本只支持部分类型，1.0 根本没有组表 | 组表从 1.1 引入；确认协商版本不低于 1.3，并核对设备的能力位 |
| Hub 出现广播风暴 | `all` 组的桶里包含了入端口 | 为每个入端口建独立组，或在桶列表中排除它 |

## 6. 安全与合规

- **组表是天然的放大器**。一个 `all` 组配三个桶，就能把一份流量复制成三份；恶意构造的组可以把流量放大到链路上限，也能把指定流量镜像到攻击者控制的端口。组表的写权限必须与流表同等管控。
- **`select` 的哈希可以被预测和利用**。攻击者构造大量五元组，就能把流量集中打到某一个桶对应的链路上，造成局部拥塞。关键业务链路应配合限速与监控。
- **镜像类组表涉及隐私**。把用户流量复制到分析端口，等于在网络内部做了一次抓包，必须有授权、有范围、有留存期限。
- 组表项的变更同样要审计：记录「谁在什么时候把主用桶改成了哪个端口」。这类变更会直接影响可用性，事后追责必须有据。

## 7. 自检

1. 为什么 `all` 组做 Hub 时必须处理入端口？如果直接把 `1`、`2`、`3` 号口都放进桶里会发生什么？
2. `select` 组为什么要按「流」而不是按「包」选路？这个设计在什么场景下是优点，在什么场景下是缺陷？
3. `indirect` 组只有一个桶，它存在的意义是什么？举一个改一处生效多处的例子。
4. `fast-failover` 的 `watch_port` 监视的是端口状态，它能发现「端口 up 但对端已经丢包」的故障吗？如果不行，该怎么补？
5. 把 `select` 组的权重从 `3:1` 改成 `30:10`，分流比例会变吗？为什么说「权重是相对值」这件事很重要？

## 8. 延伸阅读

- [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/)：组表是流表动作的一种，先理解匹配与优先级
- [12-SDN负载均衡与流量工程](/posts/sdn/sdn-load-balancing-traffic-engineering/)：把 `select` 组用到 VIP 后面的真实后端池上
- [14-SDN高可用-灾备与虚拟IP引流](/posts/sdn/sdn-high-availability-vip-failover/)：`fast-failover` 在主备切换里的完整设计
- 标准参考：OpenFlow Switch Specification 1.3.x 的 Group Table 章节
