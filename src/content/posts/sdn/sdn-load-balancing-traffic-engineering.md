---
title: "SDN 负载均衡与流量工程"
published: 2026-12-15
updated: 2026-12-15
description: "用一条流表把访问 VIP 的请求交给组表，再由组表按权重把连接分给多台后端，顺便让链路权值跟着负载动起来。"
image: ""
tags: ["SDN", "负载均衡", "流量工程", "实战"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：用一条流表把访问 VIP 的请求交给组表，再由组表按权重把连接分给多台后端，顺便让链路权值跟着负载动起来。

## 1. 为什么需要它

单台服务器有明确的天花板：CPU 核数、连接数、网卡带宽。业务一涨，第一反应是加机器，但加了机器之后问题才刚开始——用户访问的是同一个域名、同一个地址，谁来决定这次请求落到哪台机器？

最原始的做法是 DNS 轮询：给域名配多条 A 记录，让解析结果轮着来。它便宜、无状态，但缺陷也明显。DNS 有缓存，TTL 内客户端根本不会重新解析；某台后端挂了，DNS 毫不知情，仍然把用户往死里送；更麻烦的是流量比例无法精细控制，权重只能靠增减记录条数来凑。

硬件负载均衡设备能解决这些问题，但价格高、扩容慢，而且在云和虚拟化环境里，用户往往希望能用软件方式定义「什么样的流量走哪条路」。SDN 的切入点正在这里：**转发表本身就是可编程的**，把「VIP 到后端池的映射」写成组表，把「链路选择」写成流表，负载均衡就变成了控制器的一次配置下发。

## 2. 核心概念

| 术语 | 含义 | 实践要点 |
| --- | --- | --- |
| VIP | 对外暴露的虚拟地址，用户只认它 | 需要有人代答 ARP，否则客户端拿不到 MAC |
| 后端池 | 真正处理请求的服务器集合 | 每台都要有独立的健康检查 |
| 健康检查 | 周期性探测后端是否可用 | 只看端口存活会漏掉「进程活着但不干活」 |
| 四层均衡 | 按 IP/端口/协议分发 | 快，不改报文内容，看不到 URL |
| 七层均衡 | 解析 HTTP 后按路径/头部分发 | 灵活，但要终止连接，开销大 |
| 会话保持 | 同一客户端固定到同一后端 | 靠源 IP 哈希或 Cookie 实现 |
| 哈希极化 | 哈希结果分布极不均匀 | 表现是「一条链路吃满，其余闲着」 |

两个容易混淆的概念：

| 维度 | 负载均衡 | 灾备切换 |
| --- | --- | --- |
| 同时工作的后端 | 多个 | 通常只有一个 |
| 目标 | 分摊压力、提升吞吐 | 故障时接管，保业务连续 |
| 切换触发 | 健康检查失败 | 端口 down 或心跳丢失 |
| 组表类型 | `select` | `fast-failover` |

两者都建立在「VIP + 后端池」之上，但一个是横向分摊，一个是纵向兜底，不能互相替代。灾备的细节见 [14-SDN高可用-灾备与虚拟IP引流](/posts/sdn/sdn-high-availability-vip-failover/)。

## 3. 工作原理

```mermaid
sequenceDiagram
    participant C as 客户端
    participant S as 交换机 s1
    participant G as "组表 group1"
    participant B1 as 后端 1
    participant B2 as 后端 2
    C->>S: 目的 203.0.113.100:80
    S->>G: 命中流表 actions=group:1
    G->>G: 按五元组哈希选桶
    G->>B1: 改目的 MAC，从端口 1 送出
    B1-->>C: 直接回包（源地址改写为 VIP）
    Note over G,B2: 另一条连接哈希到桶 2
    G->>B2: 改目的 MAC，从端口 2 送出
```

1. **命中**：流表用 `nw_dst=VIP` 匹配，动作不是 `output` 而是 `group:1`。这一步把「选路」交给了组表。
2. **选桶**：`select` 类型的组按权重和哈希结果挑一个桶。默认哈希输入是五元组，所以**同一条 TCP 连接始终落在同一个桶**——这是会话保持的天然来源，也解释了为什么单流测不出均衡效果。
3. **改写与转发**：桶内先 `mod_dl_dst` 把目的 MAC 改成后端网卡地址，再 `output` 到对应端口。不改 MAC 的话，后端会因为目的 IP 不是自己而丢弃。
4. **回程**：后端回包时源地址是它自己的 IP，需要交换机或后端本机把它改回 VIP，否则客户端会认为回应来自陌生地址而拒绝。常见做法是在后端上配 VIP 的回环地址，或让交换机做源地址转换。
5. **权值调整**：控制器周期性读取端口计数，算出链路利用率，更新权值后重算路径并下发新流表。这就是「流量工程」的闭环。

第 4 步是实践里最容易漏的一环：正向通了、`curl` 却超时，往往就是回程地址没处理。

## 4. 动手实践

假设拓扑是：客户端在交换机 3 号端口，两台后端在 1、2 号端口，VIP 为 `203.0.113.100`。

### 4.1 建拓扑

```bash
# 两台后端 + 一台客户端，挂到同一个 OVS 上便于观察
sudo mn --topo single,3 --controller=remote,ip=192.0.2.10,port=6653 \
  --switch ovs,protocols=OpenFlow13

# 给后端与客户端配地址；文档里统一用 203.0.113.0/24
mininet> h1 ip addr add 203.0.113.11/24 dev h1-eth0
mininet> h2 ip addr add 203.0.113.12/24 dev h2-eth0
mininet> h3 ip addr add 203.0.113.30/24 dev h3-eth0
```

### 4.2 下发 select 组

```bash
# 权重 2:1，表示第一台后端承担约三分之二的连接
# mod_dl_dst 必须写在 output 之前，否则包已经发出去了，改 MAC 没有意义
ovs-ofctl -O OpenFlow13 add-group s1 \
  group_id=1,type=select,\
bucket=weight:2,mod_dl_dst:aa:bb:cc:00:00:01,output:1,\
bucket=weight:1,mod_dl_dst:aa:bb:cc:00:00:02,output:2
```

`weight` 的写法在不同版本的 `ovs-ofctl` 上有差异：多数版本接受 `weight:2`，官方手册写的是 `weight=2`。报 `unknown bucket parameter` 时换个写法即可，语义完全相同。

### 4.3 把 VIP 指到组表

```bash
# 高优先级精确匹配，避免被默认流表抢先
ovs-ofctl -O OpenFlow13 add-flow s1 \
  priority=100,ip,nw_dst=203.0.113.100,tcp_dst=80,actions=group:1
```

如果 VIP 和客户端不在同一网段，还要保证 ARP 有人应答。最省事的办法是把 VIP 配在交换机的一个内部接口上，让内核代答；纯流表方案则需要控制器响应 ARP 请求（proxy ARP）。

### 4.4 健康检查脚本

真实环境不能让坏节点留在组表里。下面这段脚本定期探测，失败就重建组表：

```python
#!/usr/bin/env python3
"""按健康检查结果重建 select 组，失败的后端直接摘除"""
import subprocess, urllib.request

BACKENDS = [  # (端口, MAC, 健康检查 URL)
    (1, "aa:bb:cc:00:00:01", "http://203.0.113.11/healthz"),
    (2, "aa:bb:cc:00:00:02", "http://203.0.113.12/healthz"),
]

def healthy(url):
    try:
        with urllib.request.urlopen(url, timeout=2) as r:
            return r.status == 200
    except Exception:
        return False

def rebuild():
    buckets = [f"bucket=weight:1,mod_dl_dst:{mac},output:{port}"
               for port, mac, url in BACKENDS if healthy(url)]
    subprocess.run(["ovs-ofctl", "-O", "OpenFlow13", "del-groups", "s1", "group_id=1"],
                   check=False)
    if not buckets:
        print("全部后端不可用，保留 VIP 但不下发组表")
        return
    subprocess.run(["ovs-ofctl", "-O", "OpenFlow13", "add-group", "s1",
                    "group_id=1,type=select," + ",".join(buckets)], check=True)

if __name__ == "__main__":
    rebuild()
```

用 `crontab` 或 `while true; sleep 5` 跑它，就得到一个最小可用的健康检查闭环。

### 4.5 验证

```bash
# 看每个桶分到多少包：n_packets 严重偏斜说明哈希极化
ovs-ofctl -O OpenFlow13 dump-groups s1

# 多次新建连接，统计后端落点；-H 关闭连接复用，否则只有一条连接
for i in $(seq 20); do curl -s -o /dev/null -w '%{remote_ip}\n' http://203.0.113.100/; done | sort | uniq -c

# 确认目的 MAC 真的被改写
tcpdump -i s1 -n -e -c 5 tcp port 80
```

`dump-groups` 里各桶的 `n_packets` 比例应接近权重比。若某个桶为 0，先怀疑 `weight` 写错或端口 down。

### 4.6 流量工程：让权值跟着负载走

```bash
# 读端口统计，算出两条上行链路的利用率
ovs-ofctl -O OpenFlow13 dump-ports s1
```

控制器的逻辑很简单：链路权值 = 基准值 ×（1 + 利用率），利用率越高权值越大；然后在这张带权图上跑最短路，把新路径下发给新建的流。已经建立的流不会自动迁移，除非显式删除对应流表项——所以真实系统会配合「大流识别 + 重路由」，只搬大象流，避免频繁抖动。

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 只有一条链路有流量 | 哈希极化，或只测了一条长连接 | 换 `fields` 增加哈希维度；用多流并发测试 |
| 单条 `iperf` 只跑出 1/N 带宽 | ECMP/select 按流分发，单流只走一条路 | 用 `-P 8` 多流，或接受单流上限 |
| 请求间歇性 502/超时 | 坏后端仍在组表里 | 补健康检查；确认摘除后 `dump-groups` 已更新 |
| `curl` 卡住不返回 | 回程源地址不是 VIP，客户端丢弃 | 后端配 VIP 回环，或交换机做源地址改写 |
| VIP ping 不通 | 无人应答 ARP | 配 VIP 到接口让内核代答，或实现 proxy ARP |
| 改了权值但流量分布没变 | 旧流表项还在，新连接才用新组表 | 删除旧流或设 `idle_timeout` 让它自然老化 |

还有一个隐蔽的坑：如果后端和客户端在同一网段，回程可能绕过交换机直接回给客户端，形成非对称路径。功能上常常没问题，但一旦中间有状态防火墙或 NAT，就会大量丢包。

## 6. 安全与合规

- **VIP 是暴露面**。把 VIP 直接放到公网，就等于把后端池的存在公开；应配合 ACL 只放行业务端口，其余一律丢弃。
- 负载均衡器本身会成为 DDoS 的靶心。VIP 上的流量洪泛要先过限速或清洗，再谈分发，参见 [13-SDN安全-DDoS检测与清洗](/posts/sdn/sdn-ddos-detection-mitigation/)。
- **防止后端被绕过**。如果后端 IP 可直接访问，攻击者会跳过 VIP 直连后端，绕过所有基于 VIP 的策略。后端应只允许来自交换机侧的流量。
- 组表可以一次让流量同时从多个端口出去，滥用它做镜像或放大很隐蔽。组表的写权限要与流表同级管理，并留变更审计。
- 健康检查接口不要暴露敏感信息，也不要允许外部伪造响应——否则攻击者能让所有流量集中到一台后端。

## 7. 自检

1. 为什么 `select` 组下同一条 TCP 连接不会被分到两个桶？这对「会话保持」是好事还是坏事？
2. 权重 2:1 的组，用 100 个并发短连接测出的比例接近 2:1，但用 1 个 `iperf` 流测却是 0:1。解释这个差异。
3. 后端回包源地址不改写会发生什么？为什么有些环境「看起来能用」，换个客户端就不行？
4. 「路径权值随负载变化」的调度如果每秒重算一次，会带来什么问题？怎么抑制震荡？

## 8. 延伸阅读

- [04-OpenFlow组表与多播选路](/posts/sdn/openflow-group-table-multicast/)：select、all、fast-failover 的完整语义
- [14-SDN高可用-灾备与虚拟IP引流](/posts/sdn/sdn-high-availability-vip-failover/)：主备切换与 VIP 引流的另一条路
- [11-数据中心Fat-Tree组网与性能测试](/posts/sdn/datacenter-fat-tree/)：等价路径从哪来
- [13-SDN安全-DDoS检测与清洗](/posts/sdn/sdn-ddos-detection-mitigation/)：VIP 被打时怎么限速与清洗
- 参考标准：RFC 2991（ECMP）、OpenFlow Switch Specification 1.3 组表章节
