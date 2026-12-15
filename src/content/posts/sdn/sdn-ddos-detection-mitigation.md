---
title: "SDN 安全 · DDoS 检测与清洗"
published: 2026-12-15
updated: 2026-12-15
description: "让边界交换机把流量样本送出来，检测引擎算出异常，控制器随即下发限速或丢弃流表——把「发现」和「处置」缩到秒级。"
image: ""
tags: ["SDN", "网络安全", "DDoS", "实战"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：让边界交换机把流量样本送出来，检测引擎算出异常，控制器随即下发限速或丢弃流表——把「发现」和「处置」缩到秒级。

## 1. 为什么需要它

DDoS 防护的传统路径是「流量打到门口 → 路由器做流量分析 → 人工判断 → 打电话给清洗中心 → 牵引流量」。每一环都要分钟级，而攻击的峰值往往在几十秒内就打满链路。更尴尬的是，很多园区的出口设备只有 ACL，能做的动作只有「封 IP」和「封端口」，粒度粗到足以误伤正常业务。

SDN 在这件事上有两个天然优势。第一，**数据面可编程**：丢弃、限速、改写、引流都能用流表表达，不必等厂商出新版本。第二，**控制面有全局视图**：控制器同时看到所有交换机的端口计数和采样数据，判断「这是攻击还是促销」比单机设备更靠谱。

不过要先把预期放正。OpenFlow 交换机的流表容量有限、控制器每秒能处理的请求有限，所以 SDN 清洗适合**园区边界、数据中心入口、单机房出口**这类每秒几十万到几百万包量级的场景。T 级骨干的清洗仍然要靠专用硬件、CDN 和 Anycast。SDN 的价值是「快」和「细」，不是「大」。

## 2. 核心概念

| 类型 | 代表攻击 | 主要特征 | 检测信号 |
| --- | --- | --- | --- |
| 流量型 | UDP flood、反射放大 | 带宽被打满，包很大或很碎 | 出口 bps 突增、包长分布异常 |
| 协议型 | SYN flood、ACK flood | 连接表被打满，带宽不高 | 新建连接数、SYN/ACK 比例失衡 |
| 应用型 | HTTP flood、Slowloris | 请求看似合法，后端处理不过来 | 请求速率、并发连接数、响应时间 |

| 工具/概念 | 作用 | 关键参数 |
| --- | --- | --- |
| sFlow | 抽样导出报文头与端口计数 | `sampling`（每 N 包抽 1 个）、`header`（截取字节数）、`polling`（计数周期秒） |
| NetFlow/IPFIX | 按流聚合导出统计 | 只出五元组与字节数，看不到 payload |
| 采集器 | 接收并聚合样本 | 默认 UDP 6343 |
| 基线 | 正常时段的流量画像 | 按小时/按天分别建，别用单一阈值 |
| 清洗 | 丢弃、限速、引流 | 优先限速，确认后再丢弃 |

采样率决定了你能看到什么：`sampling=64` 时，每秒 6400 包的攻击还能被看见，每秒 64 包的小扫描就基本看不见。反过来，采样率太高会让采集器和控制器吃不消。这是一个必须显式权衡的参数，不是越大越好。

## 3. 工作原理

```mermaid
flowchart LR
    ATK["异常流量源"] --> EDGE["边界交换机 sFlow agent"]
    EDGE -->|"采样报文 UDP 6343"| COL["采集与检测引擎"]
    COL --> DASH["可视化与告警"]
    COL -->|"超过阈值"| CTRL["SDN 控制器"]
    CTRL -->|"Flow-Mod 限速或丢弃"| EDGE
    EDGE --> SRV["受保护服务器"]
    CTRL -->|"读取端口计数"| EDGE
```

1. **采样**：交换机在每个端口上按 `sampling` 比例复制报文头，封装成 sFlow 数据报发给采集器。这一步不改变转发，只是旁路观察。
2. **聚合**：采集器把样本还原成「谁在打谁、打什么端口、多少 bps」，按目的 IP、目的端口、协议聚合出 Top N。
3. **判定**：把当前值与基线比较。超过阈值且持续若干周期，才判定为攻击——单点尖峰很容易是正常业务抖动。
4. **决策**：控制器拿到「受害 IP + 攻击特征」后决定动作：先限速（meter），再考虑丢弃（drop）；同时把正常流量的白名单排除在外。
5. **下发与观察**：Flow-Mod 到达交换机后，攻击流量在入口就被压掉。控制器继续读端口计数，确认曲线下降，否则升级动作或转人工。
6. **收敛**：攻击停止后要能撤销流表。没有自动撤销的清洗策略，最后一定会把正常流量一起封死。

## 4. 动手实践

先起一张最小拓扑，两台主机挂在同一台交换机上，便于观察「攻击流量在入口被压掉」：

```bash
sudo mn --topo single,2 --controller=remote,ip=192.0.2.10,port=6653 \
  --switch ovs,protocols=OpenFlow13
# 文档里统一用 192.0.2.0/24；Mininet 默认分配的网段不同，按 ip addr 查到的值替换
mininet> h1 ip addr add 192.0.2.1/24 dev h1-eth0
mininet> h2 ip addr add 192.0.2.2/24 dev h2-eth0
```

### 4.1 在 OVS 上开 sFlow

```bash
# agent 填承载流量的接口名；target 是采集器地址
# sampling=64 表示 64 个包里抽 1 个，header=128 只取报文头，避免把 payload 送出去
ovs-vsctl -- --id=@s create sflow \
  agent=eth0 target="198.51.100.20:6343" header=128 sampling=64 polling=10 \
  -- set bridge s1 sflow=@s

# 确认配置生效
ovs-vsctl list sflow
ovs-vsctl list bridge s1 | grep sflow
```

采集器一侧通常提供 Web 界面（常见端口 8008）。先打开页面确认能看到 agent 和端口列表，再谈检测脚本——看不到 agent，后面全是空谈。

### 4.2 建立基线并观察

```bash
# 采集器的 REST 接口可以拿到按目的地址排序的实时流量，用于确认字段名
curl -s "http://198.51.100.20:8008/flow/json" | head -c 500
```

不同版本的采集器字段名略有差异，先用浏览器打开页面照着抄，比对着文档猜要快。

### 4.3 检测与自动下发

下面这段脚本做三件事：轮询流量、按阈值判断、调用控制器下发限速流表。阈值和动作都写死在配置里，便于审计。

```python
#!/usr/bin/env python3
"""轮询采样数据，发现异常目的 IP 后下发 meter 限速流表"""
import json, urllib.request, subprocess

COLLECTOR = "http://198.51.100.20:8008/flow/json"
THRESHOLD_BPS = 200 * 1000 * 1000        # 200 Mbit/s，按自己的基线改
WHITELIST = {"192.0.2.50"}             # 监控、备份等已知大流量

def top_dst():
    with urllib.request.urlopen(COLLECTOR, timeout=5) as r:
        data = json.load(r)
    # 采集器通常返回 {key: {bps: ...}} 形式，取流量最大的前几个
    items = sorted(data.items(), key=lambda kv: kv[1].get("bps", 0), reverse=True)
    return [(k, v.get("bps", 0)) for k, v in items[:5]]

def mitigate(dst):
    # 先限速再考虑丢弃：drop 会造成不可逆的业务中断
    subprocess.run(["ovs-ofctl", "-O", "OpenFlow13", "add-meter", "s1",
                    "meter=1,kbps,band=type=drop,rate=20000"], check=False)
    subprocess.run(["ovs-ofctl", "-O", "OpenFlow13", "add-flow", "s1",
                    f"priority=200,ip,nw_dst={dst},actions=meter:1,normal"],
                   check=True)
    print(f"已对 {dst} 限速 20 Mbps")

if __name__ == "__main__":
    for dst, bps in top_dst():
        if dst in WHITELIST:
            continue
        if bps > THRESHOLD_BPS:
            mitigate(dst)
```

`actions=meter:1,normal` 的含义是「限速后继续正常转发」，而不是直接丢。这一步很关键：**限速保留业务，丢弃直接断服**。只有确认是纯攻击流量，才升级成 `actions=drop`。

### 4.4 模拟与验证

只能在隔离环境里造流量，用 `iperf` 打 UDP 就足够：

```bash
# 服务端
mininet> h2 iperf -s -u -p 5001 &
# 客户端：1 Gbit/s 的 UDP 突发，观察检测是否触发
mininet> h1 iperf -c 192.0.2.2 -u -b 1G -t 30
```

验证三件事：

```bash
# 1. 流表是否真的下发，n_packets 是否在涨
ovs-ofctl -O OpenFlow13 dump-flows s1 | grep meter
# 2. 限速是否生效：客户端观测到的实际速率应被压到阈值附近
# 3. 攻击停止后能否撤销
ovs-ofctl -O OpenFlow13 del-flows s1 ip,nw_dst=192.0.2.2
```

正常的现象是：攻击开始后几秒内 bps 冲到峰值，流表出现，随后端口计数掉到阈值以下，业务 `ping` 恢复。

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 攻击已经打满，检测毫无反应 | 采样率太低，小包攻击几乎抽不到样本 | 临时调高 `sampling`；或改用端口计数做辅助判断 |
| 每天固定时段误报 | 基线没区分时段，把备份流量当成攻击 | 按小时建基线；把备份源加白名单 |
| 限速后业务也不可用 | 匹配条件太宽，把正常流量一起限了 | 增加 `tcp_dst`、`in_port` 等维度收窄匹配 |
| 流表下发失败，交换机报错 | 表项已满，或 meter 数量超限 | 用聚合匹配替代逐 IP；清理过期流表 |
| 控制器 CPU 打满 | 每包都触发 Packet-In，形成请求风暴 | 用 `table-miss` 默认丢弃；把高频匹配下沉到交换机 |
| 攻击换源 IP 后失效 | 只按源地址封禁 | 改为按「目的 IP + 协议 + 包长」等行为特征匹配 |

最值得记住的一条：**先用限速，后用丢弃，并且永远留撤销路径**。很多事故不是被攻击打垮的，而是清洗规则把正常用户挡在外面。

## 6. 安全与合规

- 所有压测与攻击模拟**必须**在自己可控的隔离环境内，且事先书面确认范围。对第三方发起流量攻击是违法行为，不因「技术研究」而豁免。
- 保留证据：攻击时段的采样数据、流表变更记录、时间线。既是复盘依据，也是必要时向监管或上游运营商说明的材料。
- 控制清洗动作的审批：`drop` 类流表应由人工确认或设置自动过期，避免自动化脚本一次误判造成大面积中断。
- 采样报文含用户 IP 与部分报文头，属于个人信息范畴。采样率、留存期、访问权限都要有明确规定。
- 控制器与采集器是高价值目标，一旦被拿下等于拿到全网改写能力。管理面必须隔离，接口不能暴露公网。

## 7. 自检

1. `sampling=1024` 与 `sampling=64` 各适合什么场景？如果攻击是每秒 5000 个 64 字节的小包，前者能看到吗？
2. 为什么「按目的 IP 丢弃」比「按源 IP 丢弃」更适合反射放大攻击？反过来，源 IP 封禁在什么场景仍然有效？
3. 限速（meter）与丢弃（drop）在用户体验上的差别是什么？什么条件下才应该升级到 drop？
4. 控制器每秒只能处理几千个 Packet-In，这对清洗方案的设计有什么硬约束？

## 8. 延伸阅读

- [09-DDoS攻击与防护](/posts/sdn/ddos-attack-defense/)：攻击分类、反射放大原理与分层防护
- [12-SDN负载均衡与流量工程](/posts/sdn/sdn-load-balancing-traffic-engineering/)：VIP 背后的流量分发与回程处理
- [06-ONOS控制器与集群](/posts/sdn/onos-controller-cluster/)：控制器集群如何扛住大规模事件
- [04-OpenFlow组表与多播选路](/posts/sdn/openflow-group-table-multicast/)：fast-failover 在链路故障时的作用
