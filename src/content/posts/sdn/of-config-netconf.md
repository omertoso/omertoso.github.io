---
title: "OF-Config 与 NETCONF"
published: 2026-12-15
updated: 2026-12-15
description: "给纯 OpenFlow 交换机补上一条「配置通道」——用 NETCONF 承载，用 YANG 建模，管端口、队列和能力，而不碰转发行为。"
image: ""
tags: ["SDN", "OF-Config", "NETCONF", "进阶"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：给纯 OpenFlow 交换机补上一条「配置通道」——用 NETCONF 承载，用 YANG 建模，管端口、队列和能力，而不碰转发行为。

## 1. 为什么需要它

OpenFlow 把交换机的转发面打开得很彻底，配置面却留了个洞：协议里没有「新建一个端口」这种操作。端口是设备出厂就有的，只能改它的状态，不能凭空造一个；队列也一样，OpenFlow 只能引用队列号，不能定义队列的速率。这些能力在真实网络里是必须的——运营商要给某个端口限速、要把端口临时关掉做维护、要按业务划分队列。

OVSDB 解决了 Open vSwitch 上的这个问题，但它是 OVS 的私有数据库，纯硬件交换机不跑 OVS。于是 ONF 定义了 OF-Config：一套基于 NETCONF、用 YANG 建模的配置协议，专门描述「一台 OpenFlow 交换机应该长什么样」。

选 NETCONF 作为底座是有讲究的：它天然跑在 SSH 上，有成熟的鉴权、加密与配置事务语义，还能直接复用已有的网管体系。理解 OF-Config，本质上是理解 NETCONF 怎么把「改配置」变成一次有事务保证的远程调用。

## 2. 核心概念

先看 NETCONF 的四块基石：

| 概念 | 含义 | 实践要点 |
| --- | --- | --- |
| `hello` | 会话建立后双方互发，列出各自支持的 capability | 版本与模型都从这里协商出来，谈不拢直接断开 |
| 数据存储 | `running`（生效中）、`candidate`（候选）、`startup`（启动） | 改 `candidate` 必须 `commit` 才进 `running`；很多设备只有 `running` |
| 操作 | `get`、`get-config`、`edit-config`、`copy-config`、`lock`、`commit` | 写之前先 `lock`，避免两个客户端互相覆盖 |
| 承载 | SSH 的 `netconf` 子系统，标准端口 830 | 不是普通 SSH 登录，靠子系统分发 |

`edit-config` 的三个属性决定了行为，写错任何一个都会得到「看起来成功但结果不对」：

| 属性 | 取值 | 后果 |
| --- | --- | --- |
| `default-operation` | `merge`（默认） | 只改给出的节点，其余保留 |
| `default-operation` | `replace` | 用给出的内容整体替换该子树，没写的部分被删掉 |
| `default-operation` | `none` | 只按显式操作执行，不隐式增删 |
| `test-option` | `test-then-set` / `set` | 先校验再提交，或直接提交 |
| `error-option` | `stop-on-error` / `continue-on-error` | 出错即停，或继续执行后续操作 |

OF-Config 在 NETCONF 之上定义了自己的模型，根节点是 `capable-switch`，里面装三类东西：

| 部分 | 内容 | 对应现实 |
| --- | --- | --- |
| 标识 | `id`，交换机自己的名字 | 一台物理设备 |
| 资源 | `resources` 下的 `port` 列表，含 `resource-id`、端口号、速率、`admin-state` | 物理端口、逻辑端口 |
| 逻辑交换机 | `logical-switches` 下的 `switch`，引用若干端口并绑定控制器 | 把端口切成多个虚拟交换机 |

端口的状态分两层：`configuration/admin-state` 是「我希望它是 up 还是 down」，`state/oper-state` 是「它现在实际是什么」。这两个值必须分开看——把 `admin-state` 设成 `up` 之后立刻去读 `oper-state`，很可能还是 `down`，因为链路还没起来。

三个南向协议的分工，一张表说清：

| 维度 | OpenFlow | OVSDB | OF-Config |
| --- | --- | --- | --- |
| 管什么 | 转发行为：流表、组表、meter | OVS 的全部配置：网桥、端口、QoS | OpenFlow 交换机的端口、队列、能力 |
| 传输 | TCP/TLS，6653/6633 | JSON-RPC over TCP/TLS，6640 | NETCONF over SSH，830 |
| 建模方式 | 协议固定字段 | 自带 schema | YANG 模型 |
| 典型对象 | 白盒交换机、OVS | 只针对 Open vSwitch | 硬件 OpenFlow 交换机 |
| 能不能建端口 | 不能 | 能 | 能 |

## 3. 工作原理

```mermaid
sequenceDiagram
    participant CLI as netopeer-cli 客户端
    participant SRV as netopeer-server :830
    participant OFC as ofc-server（OF-Config 代理）
    participant SW as 交换机端口
    CLI->>SRV: SSH 连接 + netconf 子系统
    SRV->>CLI: hello（capabilities 与 YANG 模型）
    CLI->>SRV: lock running
    CLI->>SRV: edit-config（capable-switch/port）
    SRV->>OFC: 转成 OF-Config 操作
    OFC->>SW: 创建或修改端口
    SW-->>OFC: 实际状态
    OFC-->>SRV: 结果
    SRV-->>CLI: rpc-reply（ok 或 rpc-error）
    CLI->>SRV: get-config --source running
    SRV-->>CLI: 当前配置（含刚写入的端口）
```

1. **建会话**：客户端连 830，双方交换 `hello`。设备在 `hello` 里列出自己支持的 NETCONF 基础能力与全部 YANG 模型，客户端据此判断能不能操作目标节点。命名空间对不上，后面的 XML 会被当成未知元素直接拒绝。
2. **加锁**：`lock` 目标数据存储。这一步经常被跳过，结果是两个管理系统同时改同一台设备，后写的覆盖先写的，且双方都认为自己成功。
3. **下发配置**：`edit-config` 携带一段 XML，根节点是 `capable-switch`。`merge` 是默认行为，只改提到的节点；要清空某个子树必须显式用 `replace` 或 `<delete>`。
4. **设备执行**：NETCONF 服务端把请求交给 OF-Config 代理，代理再驱动交换机完成端口创建、状态切换等动作。这一步可能失败，失败会以 `rpc-error` 返回，带错误类型与错误标签。
5. **读回验证**：`get-config` 读的是配置，`get` 读的是配置加状态。判断成功与否要看 `oper-state` 之类的状态节点，而不是只看 `rpc-reply` 是不是 `ok`。

端口的生命周期是这套协议最典型的使用场景：**创建 → 置 down → 置 up → 删除**。四步分别对应「资源分配」「管理性关闭」「恢复服务」「资源回收」，每一步都要能单独验证，出问题时才能定位到是哪一步没生效。

## 4. 动手实践

先起服务。`ofc-server` 是 OF-Config 的服务端实现，`netopeer-server` 提供 NETCONF 传输层，两者要一起跑：

```bash
# 后台启动两个服务
sudo ofc-server &
sudo netopeer-server -d

# 确认进程与端口都在。830 没监听，后面所有操作都连不上
ps -ef | grep -E "ofc|netopeer" | grep -v grep
ss -lntp | grep 830
```

```bash
# 用客户端连上去。--login 必须是设备上真实存在的系统用户
netopeer-cli
> connect --port 830 --login $USER 192.0.2.11

# 先看设备公布了哪些模型，确认命名空间
> get-config --source running
```

端口四步操作，每步之间都要验证：

```bash
# 1. 创建端口。XML 结构示意，字段以设备公布的 YANG 模型为准
> edit-config --config=create_port_eth1.xml running

# 在另一个终端验证：网卡出现在系统里
ip link show eth1
```

```bash
# 2. 置为 down。改的是 admin-state，不是直接 ifdown
> edit-config --config=port_down.xml running

# 验证：网卡还在，但状态是 DOWN。ifconfig 不加 -a 可能看不到
ip link show eth1
```

```bash
# 3. 恢复 up
> edit-config --config=port_up.xml running
ip link show eth1

# 4. 删除端口
> edit-config --config=remove_port_eth1.xml running

# 验证：网卡彻底消失，用 -a 也看不到
ip link show eth1
```

配置文件的内容大致如下，关键是命名空间必须与设备 `hello` 里公布的一致：

```xml
<!-- 创建端口的请求体：根节点是 capable-switch，端口挂在 resources 下 -->
<capable-switch xmlns="urn:onf:of111:config:yang">
  <id>CS1</id>
  <resources>
    <port>
      <resource-id>eth1</resource-id>
      <configuration>
        <admin-state>up</admin-state>
      </configuration>
    </port>
  </resources>
</capable-switch>
```

**验证方法**：

- `ss -lntp | grep 830` 确认 NETCONF 在监听；`get-config` 能返回内容说明会话与模型都正常。
- 每次 `edit-config` 后看返回是 `ok` 还是 `rpc-error`。`ok` 只代表请求被接受，不代表端口已经按预期工作。
- 用 `ip link show` 与 `ip link show up` 两个命令区分「存在但 down」与「不存在」——这是最容易看错的地方。
- 用 `get-config` 读回配置，再用 `get` 读状态，两个结果对照，才能确认 `admin-state` 与 `oper-state` 是否一致。

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 客户端连不上 | 830 未监听，或 `netopeer-server` 没起 | `ss -lntp \| grep 830`；`ps -ef` 确认进程；先起服务再连 |
| 认证失败或权限不足 | 用户名不是系统真实用户，或 NACM 规则不允许该操作 | 用设备上存在的账号；检查服务端的访问控制配置，不要直接用 root 试 |
| 报未知元素或命名空间错误 | XML 的 `xmlns` 与设备公布的 YANG 模型不一致 | 从 `hello` 或 `get-config` 里确认命名空间再写，不要凭记忆 |
| `edit-config` 返回 ok，端口没变化 | 写进了 `candidate` 但没 `commit`，或只改了配置没触发 | 确认数据存储类型；有 `candidate` 就必须 `commit` |
| 端口删不掉 | 端口仍被逻辑交换机引用，或正被 OpenFlow 使用 | 先从 `logical-switches` 里解引用，再删端口 |
| `ifconfig` 看不到端口，以为创建失败 | 端口处于 down 状态，`ifconfig` 默认只显示 up 的接口 | 用 `ip link show` 或 `ifconfig -a` 复核 |

## 6. 安全与合规

- **只走 SSH，禁用明文通道**。NETCONF 的价值之一就是天然加密；如果为了图方便改用 telnet 或未加密的本地脚本，等于把设备配置暴露在链路上。
- **830 端口只对管理网开放**。它能创建、删除端口，能改队列，权限等同于设备的配置管理员。
- **最小权限账号**。给自动化系统单独建账号，只授予它需要的那几个节点的写权限，不要共用管理员账号；NACM 的作用就在于此。
- **每次变更都要可追溯**。记录「谁、从哪个 IP、改了什么节点、结果如何」，出问题时这是唯一能还原现场的证据。
- **变更前先 `lock`，变更后验证状态**。锁能防并发覆盖，验证能防「以为改了其实没改」。

## 7. 自检

1. OpenFlow 为什么不能建端口？如果强行用 OpenFlow 表达「创建端口」，会缺哪些信息？
2. `running` 与 `candidate` 的区别是什么？设备只支持 `running` 时，事务回滚靠什么保证？
3. 为什么 `edit-config` 返回 `ok` 之后还要再读一次状态？`ok` 到底承诺了什么？
4. OF-Config 与 OVSDB 都能配端口，什么场景下必须选 OF-Config？
5. XML 命名空间写错时，设备会怎么处理？为什么它不能「猜」操作者的意图？

## 8. 延伸阅读

- [07-OVSDB南向配置协议](/posts/sdn/ovsdb-southbound/)：OVS 场景下等价的配置通道
- [09-RESTCONF与YANG北向接口](/posts/sdn/restconf-yang/)：同一套 YANG 模型，换成 HTTP 的用法
- [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/)：配置好端口之后，转发规则从哪来
- 标准参考：RFC 6241（NETCONF）、RFC 6242（NETCONF over SSH）、ONF 的 OF-Config 1.1.1 与 1.2 规范
