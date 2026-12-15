---
title: "数据中心 Fat-Tree 组网与性能测试"
published: 2026-12-15
updated: 2026-12-15
description: "用「每一层都全互联」的拓扑把数据中心从单路径树改成多路径网，再用 iperf 量出它到底快在哪、慢在哪。"
image: ""
tags: ["SDN", "数据中心", "性能测试", "实战"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：用「每一层都全互联」的拓扑把数据中心从单路径树改成多路径网，再用 `iperf` 量出它到底快在哪、慢在哪。

## 1. 为什么需要它

传统企业网是三层树：接入 → 汇聚 → 核心。这套结构假设流量以南北向为主——用户访问服务器，出网走核心。数据中心不是这样：一个请求进来，后面跟着几十次服务之间的调用、副本同步、分布式查询，**东西向流量占了绝对多数**。在三层树里，同一汇聚下的两台服务器通信必须绕到汇聚交换机，跨汇聚的必须绕到核心，核心成了瓶颈。

更浪费的是链路。三层树为了避免环路必须依赖生成树协议，而生成树的做法是「把多余的链路直接阻塞掉」。于是每台交换机为了冗余买了双上行，实际只有一条在转发，另一半带宽常年闲置。想扩容只能买更贵的核心设备，收敛比越来越难看。

Fat-Tree 的答案很直接：**不做环路，做等价多路径**。让每台下层交换机同时连到多台上层交换机，任意两台主机之间都存在多条代价相同的路径，由路由或 ECMP 把流量分摊到所有链路上。链路全部用上，带宽随规模线性增长，而且任意一条断了只损失一部分容量，不影响连通。

## 2. 核心概念

| 术语 | 含义 | 实践要点 |
| --- | --- | --- |
| 收敛比 | 下行带宽与上行带宽之比 | 1:1 即无阻塞，实际常按 3:1 折中成本 |
| Spine-Leaf | 两层全互联结构，叶接主机、脊接叶 | 叶之间不直连，跨叶必过脊 |
| ECMP | 等价多路径，按哈希分摊到多条下一跳 | 单条大流仍然只走一条路径 |
| Pod | Fat-Tree 的分组单元，内含汇聚与边缘 | 同一 Pod 内两跳可达 |
| 全互联 | 每台下层设备连到所有上层设备 | 布线成本高，是 Fat-Tree 的主要代价 |
| 东西向流量 | 数据中心内部服务之间 | 决定了拓扑必须扁平 |

严格 k 叉 Fat-Tree 的规模公式：

| 参数 | 公式 | k=4 | k=6 | k=8 |
| --- | --- | --- | --- | --- |
| 每台交换机端口数 | k | 4 | 6 | 8 |
| 核心交换机 | k²/4 | 4 | 9 | 16 |
| 汇聚交换机 | k²/2 | 8 | 18 | 32 |
| 边缘交换机 | k²/2 | 8 | 18 | 32 |
| 主机数 | k³/4 | 16 | 54 | 128 |
| 交换机总数 | 5k²/4 | 20 | 45 | 80 |

这套结构的漂亮之处在于：主机数按 k³ 增长，交换机数只按 k² 增长，规模化时单位端口成本是下降的。代价是布线量与配置复杂度同步上升——这也是为什么真实机房更愿意用 Spine-Leaf 的两层变体。

## 3. 工作原理

```mermaid
flowchart TB
    C1["core-1"]
    C2["core-2"]
    A1["agg-1"]
    A2["agg-2"]
    A3["agg-3"]
    A4["agg-4"]
    E1["edge-1"]
    E2["edge-2"]
    E3["edge-3"]
    E4["edge-4"]
    H1["h1"]
    H2["h2"]
    C1 --- A1
    C1 --- A2
    C1 --- A3
    C1 --- A4
    C2 --- A1
    C2 --- A2
    C2 --- A3
    C2 --- A4
    A1 --- E1
    A1 --- E2
    A2 --- E1
    A2 --- E2
    A3 --- E3
    A3 --- E4
    A4 --- E3
    A4 --- E4
    E1 --- H1
    E1 --- H2
```

1. **分层互联**：核心与汇聚之间、汇聚与边缘之间都是全互联。图中每台汇聚都同时连两台核心，于是从 `h1` 到 `h2` 有两条等价的「边缘→汇聚→核心→汇聚→边缘」路径。
2. **路径冗余带来容量**：同 Pod 内通信只需两跳，不必上核心；跨 Pod 才用核心，核心的负载被 Pod 均摊。
3. **控制器掌全局**：SDN 控制器通过 LLDP 探测拼出完整拓扑，据此计算路径并下发流表。路径计算和 ECMP 分组都依赖这张全局视图，拓扑探测不全，流表就会算错。
4. **故障收敛**：某条上行断开时，控制器收到 Port-Status，重算可用路径；或者在设备侧用组表的 fast-failover 直接切换，不必等控制器。
5. **容量评估**：把「主机到主机」的实测带宽与理论值对比，就能看出瓶颈在链路、在虚拟化、还是在控制器。

## 4. 动手实践

### 4.1 写拓扑脚本

Mininet 的自定义拓扑靠继承 `Topo` 并调用 `addSwitch`/`addHost`/`addLink`。下面这版把 Pod 数压到 2，便于单机运行：

```python
#!/usr/bin/env python3
"""fattree.py：2 核心 + 4 汇聚 + 4 边缘 + 8 主机"""
from mininet.topo import Topo

class FatTree(Topo):
    def __init__(self):
        super().__init__()
        L1 = 2              # 核心数
        L2 = L1 * 2         # 汇聚数
        L3 = L2             # 边缘数
        PODS = 2            # 分组数，决定汇聚/边缘的配对方式

        core = [self.addSwitch(f"c{i+1}") for i in range(L1)]
        agg  = [self.addSwitch(f"a{i+1}") for i in range(L2)]
        edge = [self.addSwitch(f"e{i+1}") for i in range(L3)]

        # 核心与汇聚全互联：保证每条跨 Pod 路径都等价
        for a in agg:
            for c in core:
                self.addLink(a, c)

        # 每个 Pod 内，汇聚与边缘全互联
        for i, a in enumerate(agg):
            pod = i % PODS
            for j in range(2):
                self.addLink(a, edge[pod * 2 + j])

        # 每台边缘挂两台主机
        n = 1
        for e in edge:
            for _ in range(2):
                self.addHost(f"h{n}")
                self.addLink(e, f"h{n}")
                n += 1

topos = {"mytopo": FatTree}
```

用 `--custom` 加载脚本、`--topo` 指定入口，两者必须对应：

```bash
# protocols 要和控制器的 OpenFlow 版本一致，否则交换机会连上但流表下发失败
sudo mn --custom fattree.py --topo mytopo \
  --controller=remote,ip=192.0.2.10,port=6653 \
  --switch ovs,protocols=OpenFlow13
```

### 4.2 连通性检查

```bash
mininet> pingall          # 全通才说明 ARP 与流表都正常
mininet> links            # 检查链路是否都在 up
mininet> dump             # 看每台交换机的 DPID 与端口
```

`pingall` 有失败时不要急着测带宽。先 `h1 ping h2`，再 `h1 ping h5`（跨 Pod），逐步缩小范围。

### 4.3 分层测带宽

```bash
# 服务端：绑定固定端口，避免和上一次残留进程冲突
# 下文的 192.0.2.x 是文档示例地址，实际以 h1 ip addr 查到的地址为准
mininet> h1 iperf -s -p 5001 &
# 客户端：4 条并行流，跑 10 秒
mininet> h2 iperf -c 192.0.2.1 -p 5001 -t 10 -P 4
```

三个对照点要分别测：同一边缘下的 `h1`↔`h2`（两跳）、同一 Pod 内的 `h1`↔`h3`（跨汇聚）、跨 Pod 的 `h1`↔`h5`（过核心）。在同一台机器上跑，绝对值会被 CPU 和虚拟化压住，**看相对关系而不是看绝对值**才是正确解读方式。

UDP 模式才能看抖动和丢包：

```bash
mininet> h1 iperf -s -u -p 5001 &
mininet> h2 iperf -c 192.0.2.1 -p 5001 -u -b 200M -t 10
```

### 4.4 自动化

把建拓扑、查连通、跑测试串成一个脚本，结果才可复现：

```python
from mininet.net import Mininet
from mininet.node import RemoteController, OVSKernelSwitch
from fattree import FatTree          # 复用 4.1 的拓扑定义
from mininet.log import setLogLevel

def run():
    net = Mininet(topo=FatTree(), controller=RemoteController,
                  switch=OVSKernelSwitch, autoSetMacs=True)
    net.addController("c0", ip="192.0.2.10", port=6653)
    net.start()
    lost = net.pingAll()                      # 返回丢包率，非 0 直接退出
    if lost:
        print(f"连通性异常，丢包率 {lost}")
        net.stop(); return
    for dst in ("h2", "h3", "h5"):            # 同边缘 / 同 Pod / 跨 Pod
        out = net.get("h1").cmd(f"iperf -c {net.get(dst).IP()} -t 5 -P 4")
        print(dst, out.strip().splitlines()[-1])
    net.stop()

if __name__ == "__main__":
    setLogLevel("info")
    run()
```

### 4.5 验证

自动化脚本能跑完、`pingAll` 返回 0 丢包、三个对照点都能出带宽数字，就算这条链路打通了。再看一眼控制器侧：

```bash
# 交换机是否都在受控状态
ovs-vsctl show | grep -c is_connected
# 流表是否真的下发到了边缘交换机
ovs-ofctl -O OpenFlow13 dump-flows s1 | wc -l
```

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `pingall` 全失败，交换机显示已连接 | 控制器没算出路径，table-miss 无处可去 | 看控制器是否收到 Packet-In；确认 `protocols` 与控制器一致 |
| 交换机 `is_connected:false` | 控制器启动慢，或 6653 未监听 | `netstat -an \| grep 6653`；重设 controller 后重连 |
| `iperf` 报 `Address already in use` | 上次的 `iperf -s` 没退出 | `pkill iperf` 或换 `-p` 端口 |
| 带宽只有几十 Mbit/s | 链路被 `TCLink(bw=...)` 限速，或虚拟化 CPU 打满 | 去掉限速参数；看 `top` 里是谁在占 CPU |
| 单流带宽远低于多流总和 | 单条流只走一条等价路径 | 用 `-P` 多流；或换 UDP 观察总吞吐 |
| 拓扑图缺链路 | 脚本 `addLink` 写错，或 LLDP 被过滤 | `links` 对照脚本；确认 OVS 允许 LLDP |

一条经验：Mininet 里跑出来的 8 Gbit/s 之类数字**没有绝对意义**，它测的是「本机回环 + 虚拟网桥」的上限。真正要比较的是同一台机器上不同拓扑位置的相对值，以及同一位置在改动前后的变化。

## 6. 安全与合规

- **测试流量不要进生产网**。`iperf` 打满带宽会直接影响同网段的业务，压测必须限定在隔离环境并事先报备。
- 多租户场景下，Fat-Tree 只提供连通性，租户隔离要靠 VLAN、VNI 或流表策略实现，不要假设「不同 Pod 天然隔离」。
- 控制面要单独管理：控制器的 6653 与管理口不应与业务网段互通，必要时加 ACL 只允许交换机管理地址访问。
- 控制器是全局单点，它的可用性等级要高于任何一台交换机；至少做主备或集群。
- 拓扑与流表信息会暴露内网结构，导出报告前先脱敏。

## 7. 自检

1. 为什么 Fat-Tree 不能靠生成树来防环？如果强行启用 STP，会损失什么？
2. k=6 的严格 Fat-Tree 有多少台核心交换机、能接多少台主机？换成 Spine-Leaf 两层结构，同样的端口数能接多少台？
3. `pingall` 全通但跨 Pod 带宽只有同 Pod 的一半，可能的原因有哪些？
4. 单流 `iperf` 只有链路带宽的 1/N（N 为等价路径数），这正常吗？怎么验证是 ECMP 哈希造成的？

## 8. 延伸阅读

- [10-Overlay隧道GRE与VxLAN](/posts/sdn/overlay-gre-vxlan/)：在 Fat-Tree 之上叠加多租户网络
- [12-SDN负载均衡与流量工程](/posts/sdn/sdn-load-balancing-traffic-engineering/)：把等价路径用组表显式分流
- [04-OpenFlow组表与多播选路](/posts/sdn/openflow-group-table-multicast/)：select 组与 ECMP 的关系
- [01-SDN架构与核心理念](/posts/sdn/sdn-architecture/)：控制平面为什么需要全局拓扑
