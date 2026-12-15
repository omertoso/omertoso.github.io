---
title: "OpenFlow 消息体系与交互流程"
published: 2026-12-15
updated: 2026-12-15
description: "把「控制器和交换机之间到底说了什么话」按时间顺序讲清楚，让抓包里的每一条 OpenFlow 报文都能对上号。"
image: ""
tags: ["SDN", "OpenFlow", "协议", "进阶"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：把「控制器和交换机之间到底说了什么话」按时间顺序讲清楚，让抓包里的每一条 OpenFlow 报文都能对上号。

## 1. 为什么需要它

流表是结果，消息才是过程。排障时最有价值的信息往往不在 `dump-flows` 的输出里，而在「这条流表是谁、什么时候、因为哪条报文装进去的」。比如交换机显示已连接、流表却是空的，问题可能出在握手阶段版本没谈拢，也可能出在 `miss_send_len` 被设成了 0 导致交换机根本不上报未知流量——这两种情况在流表上看一模一样，只有看消息才能区分。

OpenFlow 的消息设计有一个很重要的特点：**所有交互都是「请求-应答」并且成对带事务号**。这让它可以被完整地抓包、回放、对账。理解了这一点，抓包文件就不再是天书，而是一份可以逐条核对的操作日志。

## 2. 核心概念

每条 OpenFlow 消息都以 8 字节固定头开始：

| 字段 | 长度 | 含义 |
| --- | --- | --- |
| `version` | 1 字节 | 协议版本：`0x01` 是 1.0，`0x04` 是 1.3，`0x05` 是 1.4，`0x06` 是 1.5 |
| `type` | 1 字节 | 消息类型，决定后面怎么解析 |
| `length` | 2 字节 | 含头部的总长度，解析器靠它切分消息边界 |
| `xid` | 4 字节 | 事务号，应答必须带回与请求相同的值 |

`xid` 是最容易被忽略、排错时最有用的一列。控制器可以并发发很多请求，靠 `xid` 把应答和请求配对；如果抓包看到 `Error` 的 `xid` 对不上任何请求，那多半是别的控制器实例在同时操作同一台交换机。

常用消息类型：

| 方向 | 消息 | 作用 |
| --- | --- | --- |
| 双向 | `HELLO` | 版本协商，双方各报自己支持的最高版本 |
| C→S | `FEATURES_REQUEST` | 只有头部，用来索要交换机基本信息 |
| S→C | `FEATURES_REPLY` | 返回 DPID、缓冲区数量、流表数量、能力位 |
| 双向 | `ECHO_REQUEST` / `ECHO_REPLY` | 保活与延迟测量，负载原样带回 |
| S→C | `PACKET_IN` | 把未命中或要求上报的报文送给控制器 |
| C→S | `PACKET_OUT` | 让交换机从指定端口发出一个报文 |
| C→S | `FLOW_MOD` | 增删改流表项，SDN 的主力消息 |
| C→S | `GROUP_MOD` / `METER_MOD` | 增删改组表、计量器 |
| S→C | `PORT_STATUS` | 端口增删或状态变化时主动通知 |
| 双向 | `MULTIPART_REQUEST` / `REPLY` | 批量取统计与描述信息，1.3 起取代了原来的 stats 框架 |
| 双向 | `BARRIER_REQUEST` / `REPLY` | 屏障：保证之前的消息都处理完 |
| 双向 | `ROLE_REQUEST` / `REPLY` | 声明自己是 master、slave 还是 equal |
| S→C | `ERROR` | 请求失败，附带错误类型、错误码和原始请求片段 |

`FLOW_MOD` 的 `command` 有五种，区别只在「匹配范围」和「是否允许改写已有表项」：

| 命令 | 语义 | 典型用途 |
| --- | --- | --- |
| `ADD` | 新增；若已存在完全相同的表项则覆盖 | 控制器下发新规则 |
| `MODIFY` | 修改匹配到的所有表项，不存在就新增 | 批量调优先级 |
| `MODIFY_STRICT` | 只修改严格匹配的那一条 | 精确改一条规则的动作 |
| `DELETE` | 删除匹配到的所有表项 | 清空某类流量策略 |
| `DELETE_STRICT` | 只删除严格匹配的那一条 | 撤掉单条规则，不影响同类 |

`ROLE` 是双控制器场景的关键：同一台交换机上，`master` 可以写流表，`slave` 只读并且默认收不到 Packet-In，`equal` 谁都能写。没有角色概念的多控制器部署，两边的流表会互相覆盖。

## 3. 工作原理

```mermaid
sequenceDiagram
    participant SW as 交换机
    participant C as 控制器
    SW->>C: TCP 三次握手（6653）
    SW->>C: HELLO version=0x04
    C->>SW: HELLO version=0x04
    Note over SW,C: 版本取双方都支持的最高值
    C->>SW: FEATURES_REQUEST
    SW->>C: FEATURES_REPLY（DPID、n_buffers、n_tables）
    C->>SW: SET_CONFIG（miss_send_len）
    C->>SW: MULTIPART_REQUEST PORT_DESC
    SW->>C: MULTIPART_REPLY（端口号、名称、MAC）
    C->>SW: ECHO_REQUEST
    SW->>C: ECHO_REPLY
    Note over SW,C: 连接建立完成，进入业务阶段
```

**建链阶段**分五步，顺序不能颠倒：

1. **TCP 连接**：交换机主动连控制器的 6653（老部署是 6633），或控制器主动连交换机。三次握手成功只代表链路通，不代表协议通。
2. **版本协商**：双方各发一条 `HELLO`，各自带上支持的最高版本。实际使用「双方都支持的最高版本」；谈不拢就回 `ERROR` 并断开。这里最常见的失败是交换机被固定成 `OpenFlow10`，而控制器只开 1.3。
3. **能力交换**：控制器发 `FEATURES_REQUEST`，拿到 `datapath_id`（DPID，低 48 位是 MAC，高 16 位自定义）、`n_buffers`（能缓存多少个待处理报文）、`n_tables`（支持多少张流表）。1.0 的 `FEATURES_REPLY` 里还带端口列表，1.3 把它挪到了 multipart。
4. **配置与端口描述**：控制器用 `SET_CONFIG` 设定 `miss_send_len`（Packet-In 最多带多少字节报文），再取一次 `PORT_DESC` 拿到端口清单。到这一步控制器才知道「这台交换机有几个口、每个口叫什么」。
5. **保活**：之后双方周期性互发 `ECHO`。连续多个周期没有应答，就判定连接失效并重连。

**业务阶段**的核心是「未知流量上报、控制器决策、下发流表」这个循环。一次 ping 的完整时序如下：

```mermaid
sequenceDiagram
    participant H1 as 主机1
    participant SW as 交换机
    participant C as 控制器
    participant H2 as 主机2
    H1->>SW: ICMP Echo Request
    SW->>C: PACKET_IN（NO_MATCH，含前 N 字节）
    C->>C: 查拓扑、算路径、生成流表
    C->>SW: FLOW_MOD（ADD）+ PACKET_OUT
    SW->>H2: 按 PACKET_OUT 的动作转发
    H2->>SW: ICMP Echo Reply
    SW->>SW: 命中刚装的流表，不再上报
    SW->>H1: 直接转发
```

注意两个细节：控制器通常同时下发 `FLOW_MOD` 和 `PACKET_OUT`，前者管「以后」，后者管「当前这个包」；如果不补 `PACKET_OUT`，首个报文就丢了，表现为「第一次 ping 丢一个包，之后正常」。

**拓扑发现**靠 LLDP，不靠交换机自报：

1. 控制器为每个端口构造一个 LLDP 帧（以太类型 `0x88CC`，目的 MAC 是 `01:80:c2:00:00:0e`），TLV 里写清 Chassis ID 和 Port ID。
2. 用 `PACKET_OUT` 让交换机从这个端口发出去。
3. 对端交换机收到 LLDP，匹配不到任何流表，于是以 `PACKET_IN` 上报，同时带上「我是从哪个口收到的」。
4. 控制器从 `PACKET_IN` 里解析出对端的 Chassis ID 和 Port ID，加上 `in_port`，就得到一条链路的两端。

单靠 `PORT_DESC` 只能知道「网络里有几台交换机、各有几个口」，不知道「谁连着谁」。这也是为什么拓扑图总是在连接建立之后才出现，而且需要几秒钟。

## 4. 动手实践

先抓包，再逐条对照。

```bash
# 抓 OpenFlow 通道上的全部报文。snaplen 设 0 表示抓完整帧，否则解析会缺字段
sudo tcpdump -i any -n -s 0 port 6653 -w /tmp/of.pcap

# 触发一次建链：先断开再连上，握手过程会完整重现
sudo ovs-vsctl del-controller br-sw
sudo ovs-vsctl set-controller br-sw tcp:$CONTROLLER_IP:6653
```

在 Wireshark 里打开 `/tmp/of.pcap`。过滤器按版本选：`openflow_v4` 对应 1.3，`openflow_v1` 对应 1.0。只想看流表操作就用 `openflow_v4.type == 14`，只看上报就用 `openflow_v4.type == 10`。

```bash
# 触发一次「未命中→上报→下发」：先清空流表，再 ping
sudo ovs-ofctl -O OpenFlow13 del-flows br-sw
ping -c 3 $HOST2_IP

# 对照：流表里应该出现与这次 ping 对应的表项，n_packets 已经不为 0
sudo ovs-ofctl -O OpenFlow13 dump-flows br-sw | grep -E "n_packets|priority"
```

```bash
# 确认版本与端口信息是控制器取到的，而不是配死在交换机里
sudo ovs-ofctl -O OpenFlow13 show br-sw
# 输出里的 dpid、n_tables、capabilities 就来自 FEATURES_REPLY

# 看端口描述：端口号、名称、MAC、状态
sudo ovs-ofctl -O OpenFlow13 dump-ports-desc br-sw
```

**验证方法**：

- 抓包里应当能看到 `HELLO` 成对出现，且两边 `version` 一致；随后是 `FEATURES_REQUEST/REPLY`，再是 `PORT_DESC`，最后是周期性的 `ECHO`。
- `ping` 之后应当出现一条 `PACKET_IN`（`reason` 为 `NO_MATCH`）和紧随其后的 `FLOW_MOD`（`command` 为 `ADD`），两者的 `xid` 一般不同，但时间上紧邻。
- 第二条 ping 报文不应再产生 `PACKET_IN`，否则说明流表没装进去或匹配域没覆盖到。
- `dump-flows` 里对应表项的 `n_packets` 应在增长；`duration` 反映它存活了多久。

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 连接建立后立刻断开，日志里有 `ERROR` | 版本协商失败，双方没有共同支持的主版本 | 两台设备都放开 1.3；确认 `ovs-vsctl set bridge br-sw protocols=OpenFlow13` 已生效 |
| `is_connected: true` 但流表为空、也没有 Packet-In | `miss_send_len` 被设为 0，或没有 table-miss 表项 | 调整 `SET_CONFIG` 的 `miss_send_len`，并确认优先级 0 的表项动作是送控制器 |
| 抓包里应答的 `xid` 对不上任何请求 | 同一台交换机上有多个控制器实例在写，或存在代理改写了报文 | `ROLE` 只留一个 master，其余设 slave；检查中间是否有转发设备 |
| 首个报文总是丢，后续正常 | 只下发了 `FLOW_MOD`，没补 `PACKET_OUT` | 控制器在装表的同时把当前报文发出去 |
| Packet-In 数量暴涨，控制器 CPU 打满 | 流表老化太快，或匹配域太窄导致每条流都要回控制器 | 放宽匹配域、延长超时；必要时对同类流量做聚合下发 |
| `PACKET_IN` 里的报文被截断，解析不出四层头 | `miss_send_len` 太小，默认只带前 128 字节 | 需要完整报文时把 `miss_send_len` 调到 `0xffff`，但要评估带宽开销 |

## 6. 安全与合规

- **OpenFlow 通道本身就是攻击面**。明文 6653 上，中间人可以伪造 `FLOW_MOD` 插入丢弃规则，也可以伪造 `PACKET_IN` 干扰控制器判断。生产环境应让通道走 TLS，或至少隔离在带外管理网。
- **`ROLE` 与 `xid` 要校验**。控制器应当拒绝来自非预期连接的报文，并校验 `xid` 的合法性，避免被重放的历史请求改掉流表。
- **Packet-In 会把用户流量送到控制器**。这些报文含真实 IP、端口乃至应用层内容，属于敏感数据，抓包文件和日志都要限制访问与留存时间。
- **`ECHO` 洪泛与 Packet-In 风暴**都是低成本 DoS：前者耗控制器连接资源，后者耗 CPU。上线前应设上报速率上限，并监控 Packet-In 速率基线。
- 在授权环境之外抓取他人网络的 OpenFlow 流量，可能触及窃听与数据保护相关法规。

## 7. 自检

1. `xid` 的作用是什么？如果一条 `ERROR` 的 `xid` 匹配不上任何已发请求，最可能的原因是什么？
2. 握手阶段如果交换机只支持 1.0、控制器只开 1.3，双方会看到什么？怎么快速确认是这个原因？
3. 为什么只有 `PORT_DESC` 不足以画出拓扑，还必须用 LLDP？LLDP 在这套机制里承担了什么不可替代的信息？
4. `DELETE` 和 `DELETE_STRICT` 在什么场景下会表现出完全不同的后果？举一个会误删的例子。
5. `PACKET_IN` 只带报文前若干字节，这对控制器做深度包检测有什么影响？怎么权衡？

## 8. 延伸阅读

- [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/)：消息最终落到的那张表长什么样
- [05-OpenDaylight控制器实践](/posts/sdn/opendaylight-controller/)：一个真实控制器怎么实现这些交互
- [06-ONOS控制器与集群](/posts/sdn/onos-controller-cluster/)：多控制器下 `ROLE` 与主备的实际用法
- 标准参考：OpenFlow Switch Specification 1.3.x 的 Protocol 与 Controller-to-Switch Messages 章节
