---
title: "SDN 高可用 · 灾备与虚拟 IP 引流"
published: 2026-12-15
updated: 2026-12-15
description: "把「主挂了切备」这件事从主机上的守护进程搬进交换机，用组表的 watch_port 在数据面完成亚秒级切换。"
image: ""
tags: ["SDN", "高可用", "灾备", "实战"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：把「主挂了切备」这件事从主机上的守护进程搬进交换机，用组表的 `watch_port` 在数据面完成亚秒级切换。

## 1. 为什么需要它

业务连续性是算得出来的：一次数据库主库宕机，恢复时间每多一分钟，损失都是可量化的。所以高可用方案的第一件事不是选技术，而是定目标——**RTO**（能容忍多长的中断）和 **RPO**（能容忍丢多少数据）。RTO 要求秒级，就不能靠人工切；RPO 要求为零，就必须做同步复制，而不能只做主备机器。

传统做法是在服务器上跑 VRRP 或 keepalived：主备两台机器跑一个守护进程，通过心跳判断对方死活，谁活着谁把 VIP 配到自己网卡上，再发免费 ARP 通知网关更新 MAC 表。这套方案成熟、免费，但有几个结构性弱点。心跳依赖主机和网络，主机负载高时可能误判；VIP 漂移要等 ARP 广播传开，切换窗口常常是几秒；最麻烦的是脑裂——两条心跳链路都断，两边都以为对方死了，同时持有 VIP，流量被劈成两半。

SDN 的思路是把判断点下沉：**交换机看得见端口状态**，端口 down 是硬件事实，比任何心跳都可靠；**组表支持 `watch_port`**，端口一挂，数据面自己换桶，不用等控制器，也不用等 ARP 收敛。控制器则负责在必要时改写策略，做更复杂的决策。

## 2. 核心概念

| 术语 | 含义 | 实践要点 |
| --- | --- | --- |
| RTO | 故障到恢复服务的时间 | 秒级 RTO 必须自动化，不能有人工环节 |
| RPO | 故障时可能丢失的数据量 | 决定用同步复制还是异步复制 |
| VIP | 对外的虚拟地址，客户端只认它 | 需要有设备代答 ARP，否则客户端解析不到 MAC |
| 真实 IP | 后端服务器自己的地址 | 用于健康检查与管理，不对外暴露 |
| 流量牵引 | 把去往 VIP 的流量引到指定后端 | 靠流表 + 组表实现，与路由无关 |
| watch_port | 组表桶绑定的端口，down 即失效 | 写错端口号会导致「永不切换」或「一直切换」 |
| fast-failover | 端口状态驱动的自动选桶 | 数据面完成，时延在毫秒级 |
| 脑裂 | 主备同时认为自己是主 | 结果比单点故障更糟：数据双写、会话错乱 |

灾备与负载均衡的区别值得再强调一次：

| 维度 | 灾备（主备） | 负载均衡（多活） |
| --- | --- | --- |
| 活跃后端 | 一个 | 多个 |
| 切换依据 | 端口 down、心跳丢失 | 健康检查失败即摘除 |
| 组表类型 | `fast-failover` | `select` |
| 容量利用 | 备机平时闲置 | 全部参与分担 |
| 主要风险 | 切换不成功、脑裂 | 哈希不均、会话错乱 |

## 3. 工作原理

```mermaid
sequenceDiagram
    participant C as 客户端
    participant S as 交换机
    participant G as "组表 group10"
    participant P as 主服务器
    participant B as 备服务器
    C->>S: 访问 VIP 203.0.113.100
    S->>G: 命中流表 actions=group:10
    G->>P: watch_port 1 为 up，走桶 1
    P-->>C: 回包，源地址为 VIP
    Note over P: 主服务器故障，端口 1 down
    S->>S: 收到 Port-Status
    G->>B: 桶 1 失效，自动切到桶 2
    C->>S: 后续请求
    S->>G: 仍匹配同一条流表
    G->>B: 走桶 2
```

1. **引流**：流表把 `nw_dst=VIP` 的流量交给组表，组表决定从哪个端口出去。整个过程不改路由，客户端完全无感。
2. **监控**：`fast-failover` 组的每个桶绑定一个 `watch_port`，交换机持续监视这些端口的链路状态。
3. **切换**：被监视端口 down，交换机**在数据面直接**把该桶标记为不可用，后续报文走下一个可用桶。这个过程不产生 Packet-In，不需要控制器参与。
4. **通知**：控制器同时收到 Port-Status，更新自己的拓扑与策略，必要时下发新流表或修改组表。
5. **回切**：原端口恢复后，桶重新可用。要不要自动回切是策略问题——自动回切可能导致刚稳定的业务再次抖动，通常配置成人工确认或延迟回切。

第 3 步是这套方案的核心价值：切换时延取决于链路状态检测（毫秒级），而不是 ARP 收敛（秒级）。

## 4. 动手实践

一台交换机，三个端口：1 接主服务器，2 接备服务器，3 接客户端。

### 4.1 建拓扑

```bash
sudo mn --topo single,3 --controller=remote,ip=192.0.2.10,port=6653 \
  --switch ovs,protocols=OpenFlow13
```

约定 `h1` 为主、`h2` 为备、`h3` 为客户端，VIP 用 `203.0.113.100`。

### 4.2 让 VIP 有人应答

两台后端都把 VIP 配在回环上，这样它们愿意接收目的地址为 VIP 的包：

```bash
# 主、备都执行：VIP 挂在 lo 上，/32 避免影响其他网段
ip addr add 203.0.113.100/32 dev lo

# 同样重要：抑制后端自己应答 VIP 的 ARP，否则客户端会绕过组表直接学到后端 MAC
sysctl -w net.ipv4.conf.all.arp_ignore=1
sysctl -w net.ipv4.conf.all.arp_announce=2

# 交换机也配一个同样的地址（或由控制器做 proxy ARP），让 ARP 请求有人回答
# 这样无论当前是主还是备，客户端拿到的 MAC 都是网关的，切换后无需重新解析
ip addr add 203.0.113.100/32 dev s1
```

这是经典的「VIP 挂回环 + 网关代答 ARP」组合，好处是**切换不依赖 ARP 刷新**，客户端缓存始终有效。少了 `arp_ignore` 那两行，两台后端会抢着回答 VIP 的 ARP，客户端学到谁就直连谁，看起来「有时通有时不通」，组表完全失去意义。

### 4.3 下发 fast-failover 组

```bash
# 两个桶分别监视端口 1 和 2；watch_port 用的是 OpenFlow 端口号，不是网卡名
ovs-ofctl -O OpenFlow13 add-group s1 \
  group_id=10,type=ff,\
bucket=watch_port:1,mod_dl_dst:aa:bb:cc:00:00:01,output:1,\
bucket=watch_port:2,mod_dl_dst:aa:bb:cc:00:00:02,output:2

# 把 VIP 的流量交给组表；priority 要高于默认流表
ovs-ofctl -O OpenFlow13 add-flow s1 \
  priority=200,ip,nw_dst=203.0.113.100,actions=group:10
```

`watch_port` 写错是最常见的失败原因：写成网卡名、写成 0、或写成了另一个交换机的端口号，表现都是「端口断了但流量还在往死里送」。

### 4.4 验证切换

```bash
# 客户端持续 ping，同时观察切换瞬间的丢包数
mininet> h3 ping -i 0.2 203.0.113.100

# 两个后端各开一个抓包，看流量落点
mininet> h1 tcpdump -i h1-eth0 -n -c 20 host 203.0.113.100 &
mininet> h2 tcpdump -i h2-eth0 -n -c 20 host 203.0.113.100 &

# 断掉主服务器链路，触发切换
mininet> link s1 h1 down
```

预期现象：`ping` 丢 1~3 个包后恢复，`h1` 的抓包停止，`h2` 开始收到流量。

查看组表各桶的命中计数：

```bash
ovs-ofctl -O OpenFlow13 dump-groups s1
```

恢复链路再观察一次回切：

```bash
mininet> link s1 h1 up
```

### 4.5 用脚本做健康检查驱动的切换

端口 up 但进程已死的情况，`watch_port` 无能为力。这时需要应用层健康检查来改组表：

```bash
# 探测失败就删除对应桶，只保留健康的那个
if ! curl -sf --max-time 2 http://203.0.113.11/healthz; then
  ovs-ofctl -O OpenFlow13 mod-group s1 \
    group_id=10,type=ff,bucket=watch_port:2,mod_dl_dst:aa:bb:cc:00:00:02,output:2
fi
```

`mod-group` 是整组替换，不是增量修改——写的时候必须把要保留的桶一起写全，漏写就等于删掉。

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 端口断了但流量不切 | `watch_port` 写的不是 OpenFlow 端口号 | `ovs-ofctl show s1` 查真实端口号后重下组表 |
| 切换后客户端长时间不通 | 客户端 ARP 缓存仍指向旧 MAC | 由网关代答 ARP；或切换后发免费 ARP |
| 两个后端同时收到流量 | 组表里两个桶都可用，或存在多条流表 | 检查 `dump-flows` 是否有重复匹配；确认 `type=ff` 不是 `select` |
| 切换后来回抖动 | 端口接触不良导致 up/down 反复 | 加阻尼：连续 N 次 down 才切，或延迟回切 |
| TCP 连接在切换后全断 | 备机没有会话状态 | 应用层做会话复制；或接受「重连」并缩短超时 |
| 备机收到包但不回 | 备机没配 VIP 到 lo，内核认为地址不属于自己 | 两台都执行 `ip addr add VIP/32 dev lo` |

还有一个不那么明显的问题：如果主备两台机器都启用了动态路由，切换后可能出现回程走另一条路的情况，形成非对称路径。功能上能通，但中间只要有状态设备就会出问题。

## 6. 安全与合规

- **VIP 伪造**：任何主机都能给自己配上 VIP 并宣称自己是主。启用端口安全、ARP 防护（DAI），并把 VIP 的 ARP 应答收敛到网关一处。
- **健康检查可被欺骗**：如果健康检查接口可被外部访问，攻击者可以让一台有问题的机器看起来健康，或让所有机器看起来都不健康，制造拒绝服务。
- **切换风暴**：自动化脚本误判会引发反复切换，比不切更伤业务。切换动作要有速率限制和人工兜底。
- 组表与流表的写权限等同于「决定流量去哪」，必须纳入变更管理与审计。
- 灾备演练要在业务低峰进行，并提前准备好回滚步骤——演练本身造成的中断同样是事故。

## 7. 自检

1. `watch_port` 与健康检查各自能发现什么故障？为什么两者不能互相替代？
2. 为什么「VIP 挂回环 + 网关代答 ARP」能让切换不依赖 ARP 刷新？如果 VIP 配在后端网卡上会怎样？
3. 一个 `fast-failover` 组里两个桶都可用时，流量会怎么走？这和 `select` 有什么本质区别？
4. 切换后 TCP 连接全部中断，这是设计缺陷还是预期行为？要保住会话需要补什么？

## 8. 延伸阅读

- [04-OpenFlow组表与多播选路](/posts/sdn/openflow-group-table-multicast/)：组表四种类型的完整对比
- [12-SDN负载均衡与流量工程](/posts/sdn/sdn-load-balancing-traffic-engineering/)：多活分发与主备切换的取舍
- [13-SDN安全-DDoS检测与清洗](/posts/sdn/sdn-ddos-detection-mitigation/)：VIP 被打垮时的限速与清洗
- [09-DDoS攻击与防护](/posts/sdn/ddos-attack-defense/)：以可用性为目标的攻击面
