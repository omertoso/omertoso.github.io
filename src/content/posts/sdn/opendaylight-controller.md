---
title: "OpenDaylight 控制器实践"
published: 2026-12-15
updated: 2026-12-15
description: "把一个真实的 Java 控制器从解压、启动、装组件到下发第一条流表走通，搞清 Karaf、MD-SAL 与 RESTCONF 三者的关系。"
image: ""
tags: ["SDN", "控制器", "OpenDaylight", "实战"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：把一个真实的 Java 控制器从解压、启动、装组件到下发第一条流表走通，搞清 Karaf、MD-SAL 与 RESTCONF 三者的关系。

## 1. 为什么需要它

只看架构图会觉得控制器就是「一个收 Packet-In 的程序」。真跑起来才会遇到另一类问题：它是个跑在 OSGi 容器里的巨型 Java 应用，几十个 feature 互相依赖，启动要一两分钟，缺一个依赖就整个功能不可用；它的数据模型由 YANG 定义，下发流表的 JSON/XML 结构必须严格对上模型；它的北向是 RESTCONF，路径里每一段都是模型里的容器名。

不理解这三点，操作就会退化成「照着命令敲，错了不知道错在哪」。而一旦理解，就获得了迁移能力：ONOS、Ryu 的具体命令不同，但「模型驱动 + 容器化组件 + REST 北向」这套骨架是相通的。

## 2. 核心概念

先分清四个层次，它们经常被混着叫：

| 概念 | 是什么 | 出问题时表现 |
| --- | --- | --- |
| Karaf | OSGi 运行时，负责装包、解析依赖、启停组件 | 启动卡住、`feature:install` 报依赖缺失 |
| MD-SAL | 模型驱动的服务抽象层，把 YANG 模型编译成 Java 接口，维护 config/operational 两棵树 | 下发返回 200 但数据不生效、config 与 operational 不一致 |
| 南向插件 | 每种协议一个插件，把统一模型翻译成具体协议报文 | 端口在监听但交换机连不上、插件未安装 |
| 北向 RESTCONF | 用 HTTP 暴露模型树，路径即模型层级 | 401、404、400 与「路径写错」难以区分 |

几个必须记住的部署事实：

| 端口 | 用途 | 备注 |
| --- | --- | --- |
| 6633 / 6653 | OpenFlow 南向 | 6653 是 IANA 标准端口，6633 是历史端口，两个都要确认 |
| 8181 | RESTCONF 与 Web 界面 | 北向唯一入口，绝不能暴露到公网 |
| 8282 | OVSDB 北向 REST | 只有装了 OVSDB 相关 feature 才存在 |
| 1099 / 8101 | JMX 与 Karaf 远程 SSH | 运维用，生产应限制来源 |

MD-SAL 的 **config 与 operational 两棵树**是理解 ODL 的关键：往 `/restconf/config/...` 写入的是「期望状态」，读 `/restconf/operational/...` 得到的是「实际状态」。写入成功只代表模型接受了这份配置，不代表设备已经照做。判断真正生效，必须回到设备侧看流表。

四个常被拿来当「ODL 是什么」的组件项目，各自解决的问题完全不同：

- **L2Switch**：一套最小可用的交换机应用，包含 `packet-handler`（把 Packet-In 转成内部事件）、`loop-remover`（防环）、`arp-handler`（代答 ARP）、主机跟踪。它的价值在于提供一个「控制器该有的最小闭环」参考实现。
- **SFC**：业务链。把防火墙、负载均衡等 Service Function 串成一条链，用 NSH 或 VXLAN-GPE 做封装，由 SFF 负责把流量引到下一个 SF。解决的是「流量必须按顺序经过若干网元」。
- **BGPCEP**：BGP 与 PCEP 的实现。BGP 用来和外部路由器交换路由、通过 BGP-LS 收集拓扑；PCEP 用来做 MPLS-TE 的路径计算。解决的是「控制器怎么和传统路由域对话」。
- **TopoProcessing**：拓扑聚合。把 OpenFlow 域、BGP 域等多个 underlay 拓扑，按规则合并成一张 overlay 拓扑给上层应用看，规则有 `equality`（同一节点在多个拓扑中出现）和 `unification`（合并为一个）两类。解决的是「多域网络怎么给应用一个统一视图」。

## 3. 工作原理

```mermaid
flowchart TB
    APP["上层应用 / Postman / Web UI"] --> NB["RESTCONF :8181"]
    NB --> MD["MD-SAL：YANG 模型 + config/operational 双树"]
    MD --> OFP["OpenFlow 插件"]
    MD --> OVS["OVSDB 插件"]
    MD --> NCF["NETCONF 插件"]
    MD --> BGP["BGP / PCEP 插件"]
    OFP --> SW["OpenFlow 交换机 :6653"]
    OVS --> OVSD["ovsdb-server :6640"]
    NCF --> DEV["支持 NETCONF 的设备 :830"]
    BGP --> PE["外部路由器 :179"]
```

1. **启动容器**：`bin/karaf` 拉起 JVM 与 OSGi 框架，逐个解析并激活已安装的 bundle。这一步慢是正常的，因为要加载几百个 bundle 并注册服务。
2. **装组件**：`feature:install` 按 feature 的依赖关系一次性装入一组 bundle。装完 OpenFlow 插件后，6633/6653 才开始监听——**端口在监听，是插件已激活最可靠的信号**，比看日志更直接。
3. **建模**：插件把自己的能力用 YANG 描述出来，MD-SAL 据此生成统一的数据树和 RPC。北向的每个 URL 路径都对应树上的一个节点。
4. **写配置**：应用通过 RESTCONF 把意图写进 config 树，MD-SAL 校验后通知订阅了该节点的插件。
5. **翻译下发**：插件把模型对象翻译成 OpenFlow 的 `FLOW_MOD` 或 OVSDB 的 `transact`，通过南向连接发给设备。
6. **回填状态**：设备的状态变化经插件写回 operational 树，应用读到的就是「实际状态」。

这个链条有一个必然的后果：**写入返回 200，只证明第 4 步成功**。第 5、6 步是否成功，要另外验证。

## 4. 动手实践

```bash
# 解压后进入目录，先看结构：bin 放启动脚本，etc 放配置，data 是运行时数据
cd /opt/odl

# 前台启动，能看到完整日志，适合第一次排错
./bin/karaf

# 生产用后台启动，再用 client 连进去
./bin/start
./bin/client -u karaf
```

进入 Karaf 控制台后：

```text
# 看已装组件，确认关键 feature 是否存在
feature:list | grep -E "restconf|l2switch|ovsdb"

# 装最小可用组合：RESTCONF 北向 + L2Switch 应用 + Web 界面
feature:install odl-restconf odl-l2switch-switch-ui

# 看日志尾部，启动阶段的异常都在这儿
log:display
log:tail
```

```bash
# 端口是最终判据：三个都在监听才算组件装对了
ss -lntp | grep -E "6633|6653|8181|8282"

# 北向自检：能列出节点，说明 RESTCONF 与 inventory 模型都活着
curl -s -u admin:admin \
  "http://$CONTROLLER_IP:8181/restconf/operational/opendaylight-inventory:nodes" | head -c 300
```

接一台 Mininet 进来，验证端到端：

```bash
# 指定远程控制器与 OpenFlow 1.3
sudo mn --controller=remote,ip=$CONTROLLER_IP,port=6653 \
        --switch=ovsk,protocols=OpenFlow13 --topo linear,3

# 全互通就说明拓扑发现、ARP 代答、L2 转发都通了
mininet> pingall

# 交换机侧确认：is_connected 必须是 true
sudo ovs-vsctl show
```

用北向下发一条流表，体会「路径即模型」：

```bash
# PUT 到 config 树；flow/100 里的 100 是这条流表的 id，必须与 body 里的 <id> 一致
curl -s -u admin:admin -X PUT \
  -H "Content-Type: application/xml" \
  "http://$CONTROLLER_IP:8181/restconf/config/opendaylight-inventory:nodes/node/openflow:1/table/0/flow/100" \
  -d '<?xml version="1.0" encoding="UTF-8"?>
<flow xmlns="urn:opendaylight:flow:inventory">
  <id>100</id>
  <table_id>0</table_id>
  <priority>100</priority>
  <match><in-port>1</in-port></match>
  <instructions>
    <instruction>
      <order>0</order>
      <apply-actions>
        <action><order>0</order>
          <output-action><output-node-connector>2</output-node-connector></output-action>
        </action>
      </apply-actions>
    </instruction>
  </instructions>
</flow>'
```

**验证方法**：

- `ss -lntp` 看到 6653 与 8181 都在监听。
- `curl` 能返回 JSON，说明北向与模型正常；返回 401 是认证问题，404 多半是路径里的容器名写错。
- 下发后回到交换机执行 `ovs-ofctl -O OpenFlow13 dump-flows br-sw`，能看到 `priority=100` 且 `n_packets` 会随流量增长——这是「真的下发到设备」的唯一证据。
- `pingall` 全通说明控制闭环完整。
- 再读一次 `/restconf/operational/...`，确认状态已回填，而不是只有 config 里有数据。

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 启动后 6653 一直不监听 | OpenFlow 插件没装，或装失败了 | `feature:list` 看状态是否 `Started`；`log:display` 找 `BundleException` |
| `feature:install` 报依赖找不到 | 版本不匹配，或仓库索引没刷新 | 用同版本的 feature 仓库；`feature:repo-list` 确认仓库地址与版本 |
| 交换机 `is_connected: false` | 控制器还没起完、端口写错、或交换机上有防火墙 | 等端口监听后再连；`ovs-vsctl set-controller` 重连一次再看 |
| 北向写入返回 200，但流表没变 | 写进了 config 树，插件没处理或被模型校验拒绝 | 读 operational 树对照；看 `log:set DEBUG` 后的插件日志 |
| 重启后组件全丢、配置错乱 | `data/` 目录被异常写入或版本升级残留 | 停服后删 `data/`，用 `./bin/karaf clean` 重新初始化（会丢已存配置） |
| 8181 起不来 | 端口被占（常见是上一次进程没退干净） | `ss -lntp` 找到占用进程，先停干净再启 |

## 6. 安全与合规

- **第一件事是改掉 `admin/admin`**。这个默认口令几乎写在所有教程里，等于公开凭据；同时把 Karaf 远程 SSH 的默认口令一并改掉。
- **8181 与 8282 只开在带外管理网**。RESTCONF 能改全网流表，8282 能直接改 OVS 的数据库，暴露到公网等于把网络控制权交出去。
- **北向必须加 TLS 与来源 ACL**。RESTCONF 走 HTTP 时口令是 Base64 明文，抓包即得；有条件就上反向代理做 TLS 卸载与鉴权。
- **按角色开账号**。监控只要读 operational 树，就不该给 config 的写权限；ODL 的 AAA 功能可做细粒度授权。
- `data/` 目录含全网配置，属于敏感数据，备份要加密，废弃环境要彻底清理。

## 7. 自检

1. 为什么「8181 能返回 JSON」不能证明 OpenFlow 功能可用？还需要查哪个端口、看哪份日志？
2. 往 `/restconf/config` 写入成功，但交换机流表没变，可能卡在链条的哪几步？怎么用 operational 树缩小范围？
3. `karaf clean` 解决了什么问题、又破坏了什么？什么情况下不该用它？
4. L2Switch 与 SFC 解决的是完全不同的问题，为什么它们能装在同一台控制器上互不冲突？
5. 如果要把 ODL 部署成双活，应当先解决哪三个问题？

## 8. 延伸阅读

- [01-SDN架构与核心理念](/posts/sdn/sdn-architecture/)：先看清五层结构，再动手
- [06-ONOS控制器与集群](/posts/sdn/onos-controller-cluster/)：另一个主流控制器的架构对比
- [07-OVSDB南向配置协议](/posts/sdn/ovsdb-southbound/)：8282 端口背后的那套协议
- [09-RESTCONF与YANG北向接口](/posts/sdn/restconf-yang/)：把北向接口系统讲透
- 官方文档：OpenDaylight 的 Karaf 使用手册与 MD-SAL 开发者指南
