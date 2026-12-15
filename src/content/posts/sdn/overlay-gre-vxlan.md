---
title: "Overlay 隧道 GRE 与 VxLAN"
published: 2026-12-15
updated: 2026-12-15
description: "在不改动机房三层路由的前提下，用封装把分散的主机「骗」进同一个二层网络，顺便把不同租户隔开。"
image: ""
tags: ["SDN", "Overlay", "隧道", "进阶"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：在不改动机房三层路由的前提下，用封装把分散的主机「骗」进同一个二层网络，顺便把不同租户隔开。

## 1. 为什么需要它

物理网络是按三层设计的：每个机架一个子网，跨机架要过路由器。这套设计稳定、可扩展，但它有一个硬约束——**二层广播域不能跨路由器**。而虚拟化环境里的很多假设都建立在二层之上：虚拟机热迁移要求迁移前后 IP 不变，集群心跳和存储流量常常依赖二层可达，传统应用把「同一网段」当成「同一局域网」。

解决办法要么改物理网络（把整个数据中心做成一个大二层，广播域爆炸、环路难控），要么在 IP 网络之上再叠一层虚拟的二层——后者就是 Overlay。

Overlay 的第二个价值是隔离。多租户场景下，不同租户可能用到完全相同的 IP 网段，物理网络无法区分。隧道封装在原始帧外面加了一个标识（GRE 的 key、VxLAN 的 VNI），接收端按标识把帧交还给对应的虚拟网络，于是同一套物理设备可以承载成千上万个互相看不见的「独立二层网络」。

需要强调的是，Overlay 不改变底层转发。underlay 只负责把封装后的外层 IP 包送到对端 VTEP，路由、ECMP、故障收敛都由 underlay 决定。**Overlay 解决的是「地址空间和隔离」，不是「带宽和可靠性」**，这两件事仍然要在 underlay 上做。

## 2. 核心概念

| 术语 | 含义 | 容易混淆的点 |
| --- | --- | --- |
| Underlay | 承载隧道的物理/IP 网络 | 它只看到外层头，看不到租户的 MAC |
| Overlay | 隧道两端虚拟出来的二层网络 | 不是独立链路，是一条逻辑边 |
| VTEP | 隧道端点，负责封装与解封装 | 在 OVS 里就是一个 `type=vxlan` 的端口 |
| VNI | VxLAN 网络标识，24 位 | 只做隔离标识，**不做认证** |
| 封装开销 | 每个包额外占用的字节 | 直接决定 MTU 怎么配 |
| 头端复制 | 源 VTEP 把广播复制给所有对端 | 没有组播时用它替代泛洪 |

GRE 与 VxLAN 的取舍：

| 维度 | GRE | VxLAN |
| --- | --- | --- |
| 封装位置 | IP 之上，协议号 47 | UDP 之上，目的端口 4789 |
| 头部开销 | 外层 IP 20 + GRE 4 = 24 字节 | 外层 IP 20 + UDP 8 + VxLAN 8 = 36 字节 |
| 隔离标识 | 32 位 key（厂商实现有差异） | 24 位 VNI，约 1600 万个 |
| 状态 | 无状态，对端写死 | 无状态，通常也静态配对端 |
| NAT 穿透 | 差，协议号 47 常被丢弃 | 较好，本质是 UDP |
| 硬件支持 | 一般 | 广泛，网卡可卸载 |
| 典型用途 | 点对点互联、临时打通 | 数据中心多租户、云网络 |

GRE 的历史更久、配置更简单，适合两端固定的场景；VxLAN 因为走 UDP、有标准化的 VNI 和成熟的硬件卸载，成了数据中心 Overlay 的事实标准。

## 3. 工作原理

```mermaid
flowchart LR
    VM1["租户 A 的 VM"] --> BR0A["br0 数据面网桥"]
    BR0A --> VT1["VTEP 封装"]
    VT1 -->|"外层 IP 包"| UD["Underlay 三层网络"]
    UD --> VT2["VTEP 解封装"]
    VT2 --> BR0B["br0 数据面网桥"]
    BR0B --> VM2["租户 A 的 VM"]
    ETH["eth0 物理网卡"] --- BR1["br1 控制面网桥"]
    BR1 -.->|"提供 VTEP 之间的 IP 可达"| VT1
```

1. **控制面先通**：两台主机各建一个 `br1`，把物理网卡 `eth0` 挂进去，IP 配在 `br1` 上。这一步保证两个 VTEP 之间三层可达，是隧道能建立的前提。
2. **数据面隔离**：另建一个 `br0`，不挂物理网卡，只挂虚拟机和隧道端口。`br0` 上的 IP 属于租户网段，和 underlay 完全无关。
3. **封装**：`br0` 收到虚拟机发出的原始以太帧，按端口配置加上外层头（源/目的 VTEP IP + VNI 或 key），从物理网卡发出。
4. **解封装**：对端 VTEP 校验标识，剥掉外层头，把原始帧注入自己的 `br0`。虚拟机看到的是一台「直连的交换机」。
5. **回程对称**：反向流量按对端配置再封一次，所以**两端都必须配对方的 `remote_ip`**，只配一边只能单向通。

第 5 步是最常见的翻车点：单向 `ping` 不通、抓包只看到去程没有回程，八成是只配了一端。

## 4. 动手实践

两台主机，underlay 用 `198.51.100.0/24`，租户网段用 `192.0.2.0/24`。

### 4.1 搭控制面

```bash
# 从干净状态开始，避免镜像自带的网桥干扰
ovs-vsctl del-br br-sw 2>/dev/null
ovs-vsctl add-br br0          # 数据面：只走租户流量
ovs-vsctl add-br br1          # 控制面：承载 underlay IP
ovs-vsctl add-port br1 eth0   # 物理网卡挂到控制面

# IP 配在 br1 上；eth0 本身不再持有地址，否则会和 br1 抢
ip addr flush dev eth0
ip addr add 198.51.100.11/24 dev br1
ip link set br1 up
ip link set br0 up
```

主机 B 对应改成 `198.51.100.12/24`。先 `ping` 通对端 `br1`，再往下做。

### 4.2 配数据面（先不建隧道）

```bash
# 租户网段配在 br0 上，此时两端还不通——这正是需要隧道的原因
ip addr add 192.0.2.11/24 dev br0
ip link set br0 up
ping -c 3 192.0.2.12    # 预期失败
```

### 4.3 建 VxLAN 隧道

```bash
# 主机 A：remote_ip 必须是主机 B 的 underlay 地址（br1 的 IP）
ovs-vsctl add-port br0 vxlan0 -- set interface vxlan0 \
  type=vxlan options:remote_ip=198.51.100.12 options:key=100

# 主机 B：对称配置，key 必须一致
ovs-vsctl add-port br0 vxlan0 -- set interface vxlan0 \
  type=vxlan options:remote_ip=198.51.100.11 options:key=100
```

换成 GRE 只需把 `type=vxlan` 改成 `type=gre`，`options:key` 的写法不变（部分实现支持 `options:key=flow`，按流自动分配 key）。GRE 没有 `key` 时两端也能通，但多租户就失去隔离手段了。

### 4.4 验证

```bash
# 三层：应该通
ping -c 3 192.0.2.12

# 看封装：能抓到 UDP 4789 就说明走的是隧道而不是本地直连
tcpdump -i eth0 -n -c 5 udp port 4789
# GRE 则是：tcpdump -i eth0 -n proto gre

# 看端口状态：vxlan0 的 type 与 options 是否如预期
ovs-vsctl show
```

`tcpdump` 是这里最有说服力的证据：`ping` 通可能只是路由走对了，只有在外层抓到封装包，才能确认 Overlay 真的在工作。

### 4.5 跨网段与 MTU

两端 `br0` 不在同一网段时，隧道只提供二层通路，三层还要各自加路由：

```bash
# 主机 A：去往对端租户网段，从 br0 出
ip route add 192.0.2.128/25 dev br0
# 主机 B：对称配置
ip route add 192.0.2.0/25 dev br0
```

MTU 要一次算清：VxLAN 额外 50 字节（外层以太 14 + IP 20 + UDP 8 + VxLAN 8），GRE 额外 24 字节（外层 IP 20 + GRE 4，加以太头是 38）。内层 1500 字节的帧要求 underlay 至少 1550。

```bash
# 方案一：收窄内层 MTU，最稳妥
ip link set br0 mtu 1450
# 方案二：抬高 underlay MTU（需要整条路径都支持，含物理交换机）
ip link set br1 mtu 1550
```

只在两端调大而中间设备不支持，会得到典型的「MTU 黑洞」：小包能通、`ping -s 1400` 能通、一旦传文件或走 TLS 握手就卡死。

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `ping` 完全不通，`ovs-vsctl show` 里端口正常 | `remote_ip` 写成了租户地址或写反 | 用 `tcpdump` 确认外层目的 IP；对端必须是 underlay 地址 |
| 去程有包、回程没有 | 只配了一端的隧道端口 | 两端都配，且互相指向对方 |
| 隧道通了但两个租户能互访 | 两端 `key`/VNI 不一致或都用了默认值 | 显式指定 `options:key`，不同租户用不同值 |
| 小包通、大包卡死 | MTU 未按封装开销收窄 | 内层降到 1450；或用 `ping -M do -s 1472` 定位 |
| 抓不到任何外层包 | 流量走了默认路由而非 `br0` | `ip route get` 确认出口；检查 `br0` 是否有地址 |
| UDP 4789 被丢 | 中间防火墙只放行 TCP，或安全组未开 | underlay 放行 4789/UDP（GRE 需放行 IP 协议 47） |

补充一个容易忽略的点：点对点隧道里 ARP 广播会随泛洪穿过去，所以小规模场景不需要额外配置；但一旦对端超过两个，就得靠组播或头端复制来同步广播，否则新加入的 VTEP 收不到 ARP。

## 6. 安全与合规

- **隧道不提供加密**。GRE 与 VxLAN 都是明文封装，中间任何一跳都能看到内层完整帧。跨不可信网络必须叠加 IPsec 或 MACsec。
- **VNI 不是安全边界**。它只是一个隔离标识，能配 `key=100` 就能配 `key=200`。真正的租户隔离要靠 VTEP 侧的策略和 underlay 的访问控制。
- 4789/UDP 与协议 47 一旦对公网开放，等于把封装入口交出去。VTEP 地址应限制在受控网段，入口做 ACL。
- OVS 的隧道端口配置属于 `ovs-vsctl` 权限范围，能改它就等于能改网络拓扑。生产环境要限制谁能登录 hypervisor。
- 排障抓包会看到租户明文流量，抓包文件按敏感数据管理，用完即删。

## 7. 自检

1. 为什么 underlay 的三层可达是隧道的前提？如果两个 VTEP 之间需要经过 NAT，VxLAN 和 GRE 谁会先出问题？
2. 内层 MTU 1500，underlay 只有 1500，会发生什么？为什么 `ping` 能通但 SSH 登录卡住？
3. 两个租户都用 `192.168.0.0/24`，VxLAN 如何保证互不干扰？如果两端 VNI 配成一样会怎样？
4. 只有两个 VTEP 时广播能过去，扩到五个之后 ARP 为什么会时通时不通？

## 8. 延伸阅读

- [11-数据中心Fat-Tree组网与性能测试](/posts/sdn/datacenter-fat-tree/)：underlay 怎么设计才能承载大量隧道
- [07-OVSDB南向配置协议](/posts/sdn/ovsdb-southbound/)：用控制器批量下发隧道端口配置
- [15-SDN产业应用与演进](/posts/sdn/sdn-industry-evolution/)：Overlay 在云网与专线里的实际形态
- [01-SDN架构与核心理念](/posts/sdn/sdn-architecture/)：Overlay 与 SDN、NFV 的关系边界
- 参考标准：RFC 2784（GRE）、RFC 7348（VxLAN）
