---
title: "OVSDB 南向配置协议"
published: 2026-12-15
updated: 2026-12-15
description: "OpenFlow 管「包怎么转发」，OVSDB 管「交换机长什么样」——用 JSON-RPC 远程读写 OVS 的配置数据库，建网桥、加端口、限速都不需要登录设备。"
image: ""
tags: ["SDN", "OVSDB", "Open vSwitch", "进阶"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：OpenFlow 管「包怎么转发」，OVSDB 管「交换机长什么样」——用 JSON-RPC 远程读写 OVS 的配置数据库，建网桥、加端口、限速都不需要登录设备。

## 1. 为什么需要它

用 OpenFlow 排障时经常遇到一类尴尬：流表全对，包就是不通。原因往往不在转发面，而在网桥根本不存在、端口没挂上去、或者端口被限速到了 1 kbps。这些都属于**设备配置**，OpenFlow 协议管不到——它的模型里没有「网桥」这个概念，也没有「队列」。

传统做法是 SSH 登录每台机器敲 `ovs-vsctl`，几十台就是几十次登录，还得自己保证版本一致。OVSDB 把这件事协议化：OVS 把自己所有的配置项存在一个结构化数据库里，对外暴露一个 JSON-RPC 接口，控制器远程读写这个库，OVS 收到变更后立即生效。于是「配置」也变成了可编程的。

必须强调分工，否则很容易用错工具：**OpenFlow 改转发行为，OVSDB 改设备形态**。想丢一个包，用 OpenFlow；想新建一个网桥，用 OVSDB。两者不能互相替代。

## 2. 核心概念

OVSDB 本质上是一个「带 schema 的键值数据库 + 事务接口 + 订阅通知」。

| 组成 | 说明 |
| --- | --- |
| 传输 | JSON-RPC 2.0 over TCP，默认端口 6640；也可用 TLS（`pssl:`/`ssl:`） |
| 数据库 | 主库名为 `Open_vSwitch`，另有硬件加速等扩展库 |
| 行与 UUID | 每行有唯一 `_uuid`，表之间用 UUID 引用，不靠名字 |
| 事务 | `transact` 一次提交多个操作，要么全成要么全不成 |
| 监控 | 客户端可 `monitor` 某张表，变更时推送通知，控制器靠它感知端口变化 |

最常打交道的表，按「从外到内」的顺序：

| 表 | 存什么 | 典型操作 |
| --- | --- | --- |
| `Open_vSwitch` | 全局配置：`ovs_version`、`bridges`、`managers`、`datapaths` | 查版本、看有哪些网桥 |
| `Bridge` | 网桥：`name`、`ports`、`datapath_type`、`protocols`、`controller` | 建/删网桥，设 OpenFlow 版本 |
| `Port` | 端口：`name`、`interfaces`、`tag`、`qos`、`trunks` | 加/删端口，绑 VLAN 与 QoS |
| `Interface` | 接口：`name`、`type`、`options`、`ofport`、`mac` | 配隧道、看实际端口号 |
| `QoS` | 限速策略：`type`（如 `linux-htb`）、`queues`、`other_config` | 给端口限总带宽 |
| `Queue` | 队列：`other_config:max-rate`、`dscp` | 细分每类流量的速率 |
| `Manager` | 谁可以远程连过来 | 开 OVSDB 远程管理 |
| `Controller` | OpenFlow 控制器地址 | 与 OVSDB 是两套东西，别混 |

几个容易踩的坑，提前说清：

- **引用靠 UUID**。建端口时必须把 `Interface` 的 UUID 填进 `Port.interfaces`，再把 `Port` 的 UUID 填进 `Bridge.ports`。只按名字写，接口会报「找不到引用」或建出一个游离端口。
- **`Manager` 与 `Controller` 是两张表**。`set-manager` 开的是 OVSDB 通道，`set-controller` 开的是 OpenFlow 通道，两者互不影响，可以只开一个。
- **被动与主动是两种模式**。`ptcp:6640` 是 OVS 监听、等控制器来连；`tcp:IP:6640` 是 OVS 主动去连控制器。选错模式，表现为「端口开了但控制器看不到节点」。

## 3. 工作原理

```mermaid
flowchart TB
    CTRL["控制器：OVSDB 插件"] -->|"JSON-RPC over TCP 6640"| SRV["ovsdb-server：Open_vSwitch 数据库"]
    CTRL -->|"OpenFlow 6653"| VSD["ovs-vswitchd：转发逻辑"]
    SRV -->|"变更通知"| VSD
    VSD --> DP["内核 datapath：实际收发"]
    CLI["ovs-vsctl / ovsdb-client"] --> SRV
    SRV --> FILE["conf.db：持久化"]
```

1. **建链**：控制器连接 `ovsdb-server` 的 6640，双方交换 schema 版本。客户端据此知道有哪些表、哪些列、列的类型。
2. **读现状**：控制器先 `monitor` 或 `list` 关键表，拿到当前网桥、端口、接口的 UUID 清单。后续所有写操作都基于这份快照。
3. **提事务**：一次 `transact` 里可以同时做「insert 一行 interface」「insert 一行 port 引用它」「update bridge 的 ports 加入新 port」。事务是原子的，避免了「端口建了但没挂上」的中间态。
4. **落库与通知**：`ovsdb-server` 写入 `conf.db` 并持久化，同时向订阅者推送变更。
5. **生效**：`ovs-vswitchd` 收到通知，重建内部数据结构，必要时调整内核 datapath。**只有到这一步，端口才真正出现在 `ovs-vsctl show` 里**。

因此有一个非常重要的判据：北向返回 200 只说明第 3 步成功，是否生效要看第 5 步。查 `ovs-vsctl show` 或读 operational 数据源才算验证。

还有一个容易被忽略的后果：**OVSDB 没有「归属」概念**。控制器在写库，运维同时在设备上敲 `ovs-vsctl`，两边改的是同一张表，谁后写谁生效。控制器如果订阅了变更，会发现配置被人改过，然后按自己的意图再改回去——表现为「网桥建了又消失、配置反复横跳」。这类冲突在排障时极难识别，因为两边日志都显示成功。规范的做法是先约定单一配置源：要么全部走控制器，要么手工操作前先断开控制器的 OVSDB 管理连接。

## 4. 动手实践

先打通链路。被动模式最简单，适合先在本机验证：

```bash
# OVS 监听 6640，等控制器来连。生产环境用 pssl: 加证书
sudo ovs-vsctl set-manager ptcp:6640

# 主动模式：让 OVS 去连控制器（两者选一种即可）
# sudo ovs-vsctl set-manager tcp:$CONTROLLER_IP:6640

# 确认 Manager 表里已经有这条记录
sudo ovs-vsctl show | grep -A2 Manager
```

不装控制器也能直接操作数据库，这是理解 schema 最快的方式：

```bash
# 有哪些库
sudo ovsdb-client list-dbs tcp:$SWITCH_IP:6640

# 主库里有哪些表
sudo ovsdb-client list-tables tcp:$SWITCH_IP:6640 Open_vSwitch

# 看具体内容：先看 Bridge 和 Port，理解 UUID 引用关系
sudo ovsdb-client dump tcp:$SWITCH_IP:6640 Open_vSwitch Bridge Port
```

走控制器北向做一套完整的增删。以 ODL 的 OVSDB 北向为例，默认端口 8282：

```bash
# 1. 列节点，拿到 node-id。格式是 IP:port，port 是这条会话的端口，
#    主动连接时通常是随机源端口，所以必须查，不能照抄文档里的数字
curl -s -u admin:admin "http://$CONTROLLER_IP:8282/ovsdb/nb/v3/node"

# 2. 建网桥。netdev 表示用户态数据面，system 表示走内核 datapath
curl -s -u admin:admin -X POST -H "Content-Type: application/json" \
  "http://$CONTROLLER_IP:8282/ovsdb/nb/v2/node/OVS/$SWITCH_IP:6640/tables/bridge/rows" \
  -d '{"row":{"Bridge":{"name":"br0","datapath_type":"netdev"}}}'

# 3. 读回来取 UUID：返回值里的 uuid 是后续删改的唯一凭据
curl -s -u admin:admin \
  "http://$CONTROLLER_IP:8282/ovsdb/nb/v2/node/OVS/$SWITCH_IP:6640/tables/bridge/rows"
```

拿到 UUID 后再建端口、删端口、删网桥，顺序不能反：

```bash
# 建端口：必须把 interface 的 uuid 放进 interfaces 列表
curl -s -u admin:admin -X POST -H "Content-Type: application/json" \
  "http://$CONTROLLER_IP:8282/ovsdb/nb/v2/node/OVS/$SWITCH_IP:6640/tables/port/rows" \
  -d '{"row":{"Port":{"name":"port0","interfaces":["<INTERFACE_UUID>"]}}}'

# 删端口：按 UUID 删，不要按名字猜
curl -s -u admin:admin -X DELETE \
  "http://$CONTROLLER_IP:8282/ovsdb/nb/v2/node/OVS/$SWITCH_IP:6640/tables/port/rows/<PORT_UUID>"

# 删网桥
curl -s -u admin:admin -X DELETE \
  "http://$CONTROLLER_IP:8282/ovsdb/nb/v2/node/OVS/$SWITCH_IP:6640/tables/bridge/rows/<BRIDGE_UUID>"
```

QoS 与队列走的是模型化路径，节点 id 里的 `://` 必须 URL 编码成 `%2F%2F`，否则路径解析会断在第一个斜杠：

```bash
# 建一个最大 1 Mbps 的队列
curl -s -u admin:admin -X PUT -H "Content-Type: application/json" \
  "http://$CONTROLLER_IP:8181/restconf/config/network-topology:network-topology/topology/ovsdb:1/node/ovsdb:%2F%2F$SWITCH_IP:6640/ovsdb:queues/QUEUE-TEST1" \
  -d '{"ovsdb:queues":[{"queue-id":"QUEUE-TEST1",
        "queues-other-config":[
          {"queue-other-config-key":"max-rate",
           "queue-other-config-value":"1000000"}]}]}'
```

不想走 REST，本地一条命令也能完成「建 QoS + 建队列 + 绑端口」：

```bash
# linux-htb 按类限速；max-rate 单位是 bit/s，100000000 就是 100 Mbps
sudo ovs-vsctl set port eth1 qos=@q -- \
  --id=@q create qos type=linux-htb other-config:max-rate=100000000 queues:0=@q0 -- \
  --id=@q0 create queue other-config:max-rate=50000000
```

**验证方法**：

- `sudo ovs-vsctl show` 里出现 `br0` 与 `port0`，`is_connected` 与 `Manager` 分别反映两条通道。
- `sudo ovs-vsctl list qos` 与 `list queue` 能看到刚建的策略与 `max-rate`。
- 读 operational 数据源（`/restconf/operational/...`）能回填出实际状态，说明设备真的接受了配置，而不是只写进了配置树。
- 限速是否生效，用 `iperf3 -c 192.0.2.20` 打流，观察吞吐是否被压在设定值附近。

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 控制器看不到 OVS 节点 | 只开了 `Controller` 表（OpenFlow），没开 `Manager` 表 | `ovs-vsctl set-manager` 补上；两种模式选对（`ptcp:` vs `tcp:`） |
| 建端口报「引用不存在」 | 直接按名字填了 `interfaces`，没有用 UUID | 先建 `Interface` 拿 UUID，再建 `Port` 引用它 |
| 路径里的 node-id 报 404 | 节点 id 含 `:` 与 `//`，未做 URL 编码 | 把 `ovsdb://192.0.2.12:6640` 编码成 `ovsdb:%2F%2F192.0.2.12:6640` |
| 删除失败或删错了对象 | UUID 用错，或拿的是上一次环境残留的 UUID | 每次操作前重新 `GET rows` 取当前 UUID，不要复用旧值 |
| 写配置返回 200 但设备没变化 | 写进了 config 模型，插件未下发或事务被拒 | 读 operational 对照；`ovsdb-client dump` 直接看库里的真实内容 |
| 6640 连不上 | `ovsdb-server` 只监听本地、或中间防火墙拦了 | `ss -lntp \| grep 6640` 确认监听地址；被动模式默认只监听部分地址时用 `ptcp:6640:0.0.0.0` 显式放开 |

## 6. 安全与合规

- **6640 是明文端口**。JSON-RPC 里带的网桥、端口、限速配置可以被中间人读取和篡改，跨网段必须用 `pssl:`/`ssl:` 加证书，或走带外管理网。
- **`Manager` 表等于「谁可以改我」**。默认只允许本地连接，不要为了方便直接 `ptcp:6640:0.0.0.0` 敞开；需要远程时限定源地址。
- **UUID 是删除凭据，泄露不等于可操作**，但把 `GET rows` 的结果贴到公开渠道会暴露内部网桥命名与拓扑，属于信息泄露。
- **QoS 配置能被用来做资源耗尽**：把 `max-rate` 设成极小值等于对某个端口做限速攻击，把队列数建满会消耗 datapath 资源。变更要审计、要能回滚。

## 7. 自检

1. OpenFlow 能改端口速率吗？如果不能，为什么还必须让 OVSDB 参与进来？
2. 为什么建端口必须先建 `Interface`、再用 UUID 引用？直接写名字会破坏什么？
3. `ptcp:6640` 与 `tcp:$CONTROLLER_IP:6640` 分别适用于什么部署场景？选错的症状是什么？
4. 北向返回 200 之后，怎么用一条命令判断配置到底有没有落到设备上？
5. 控制器重启后，之前通过 OVSDB 建的网桥会消失吗？为什么？

## 8. 延伸阅读

- [05-OpenDaylight控制器实践](/posts/sdn/opendaylight-controller/)：OVSDB 插件就装在这台控制器上
- [08-OF-Config与NETCONF](/posts/sdn/of-config-netconf/)：另一条设备配置通道，面向纯 OpenFlow 交换机
- [09-RESTCONF与YANG北向接口](/posts/sdn/restconf-yang/)：把 `ovsdb:1` 这类模型路径讲清楚
- 标准参考：RFC 7047（OVSDB 协议规范）、Open vSwitch 的 `ovs-vsctl` 与 `ovsdb-client` 手册
