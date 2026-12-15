---
title: "RESTCONF 与 YANG 北向接口"
published: 2026-12-15
updated: 2026-12-15
description: "把控制器的能力用「YANG 描述的数据树 + HTTP 动词」暴露出来，让自动化脚本不必依赖某个厂商的私有 API。"
image: ""
tags: ["SDN", "控制器", "RESTCONF", "进阶"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：把控制器的能力用「YANG 描述的数据树 + HTTP 动词」暴露出来，让自动化脚本不必依赖某个厂商的私有 API。

## 1. 为什么需要它

南向接口回答「控制器怎么指挥设备」，北向接口回答「谁在指挥控制器、用什么语言指挥」。这两件事的难度完全不同：南向要处理协议报文和状态机，北向要面对的是人写的脚本、编排系统和监控平台。

早期控制器的通行做法是每个项目自己定义一套 REST 接口。路径风格、字段命名、分页方式各不相同，甚至同一个控制器不同版本之间也会改字段。结果是上层自动化平台被牢牢绑死在一个控制器上，换控制器等于重写集成层。更隐蔽的问题是，这类私有接口通常只告诉你「能做什么」，不告诉你「数据长什么样」——想查一台交换机的端口状态，得先读文档猜路径，再靠字符串处理去解析返回结果。

RESTCONF 把这件事拆成两层：**数据模型交给 YANG**，用一棵有命名空间、有类型、有嵌套关系的树描述设备；**传输交给 HTTP**，用 GET、PUT、POST、PATCH、DELETE 表达读、建、改、删。因为模型是标准的，同一个脚本在理论上可以同时操作不同厂商的控制器；因为传输是 HTTP，`curl` 就够了，不需要专门的客户端库。

代价是入门门槛：不理解 YANG 的树形结构，就看不懂那些长得离谱的 URL；分不清配置库和运行库，就会把只读状态当成可写配置去提交。

## 2. 核心概念

| 术语 | 最小定义 | 实践要点 |
| --- | --- | --- |
| YANG | 描述网络设备数据的建模语言 | 定义节点名、类型、约束、默认值，不定义传输方式 |
| module | 一组相关节点的集合，带命名空间和前缀 | URL 里的 `模块名:` 前缀就来自这里 |
| container | 只能有一个实例的节点，相当于结构体 | 通常不写键，直接嵌在路径里 |
| list | 可有多实例、靠 key 区分的节点，相当于表 | 流表项、组表项、端口都是 list |
| leaf / leaf-list | 单个值 / 一组同类型的值 | 类型错误会直接被服务器拒绝，不会「自动转换」 |
| config 数据源 | 期望状态的配置库 | 可读可写，写入后由南向渲染到设备 |
| operational 数据源 | 从设备采集的实际状态 | **只读**，写它会失败 |
| 媒体类型 | `application/yang-data+json` 或 `+xml` | 请求和响应各有一份，都要设对 |

三种北向/管理协议的定位差异：

| 维度 | SNMP | NETCONF | RESTCONF |
| --- | --- | --- | --- |
| 传输 | UDP 161/162 | SSH 830 | HTTP/HTTPS 443 或 8181 |
| 数据描述 | MIB | YANG | YANG |
| 编码 | BER | XML | XML 或 JSON |
| 配置能力 | 弱，偏监控 | 强，有候选库与事务 | 中，逐资源操作 |
| 典型使用者 | 监控系统 | 网元配置系统 | Web 应用与脚本 |

RESTCONF 并不取代 NETCONF，它更像是同一套 YANG 模型之上的「HTTP 门面」。需要多设备事务、候选配置、回滚时，仍然要用 NETCONF。

## 3. 工作原理

```mermaid
flowchart LR
    APP["自动化脚本 / 运维平台"] -->|"HTTPS + JSON"| RC["RESTCONF 接入层"]
    RC --> AUTH["认证与授权"]
    AUTH --> VAL["YANG 模型校验"]
    VAL --> CFG["config 配置库"]
    VAL --> OPS["operational 运行库"]
    CFG --> SB["南向插件 OpenFlow / OVSDB"]
    OPS --> SB
    SB --> DEV["交换机与网元"]
```

1. **认证**：请求先过 HTTP 认证（常见是 Basic Auth），再按角色判断有没有写权限。
2. **定位**：把 URI 逐段映射到 YANG 树上——`模块:容器/列表=键/叶子`，任何一段对不上就返回 404。
3. **校验**：按模型检查节点是否存在、类型是否正确、必填项是否齐全。这一步失败返回 400，报文根本到不了设备。
4. **落库**：写操作落到 config 库，读操作按数据源从 config 或 operational 取。
5. **渲染**：南向插件把配置差异翻译成 OpenFlow、OVSDB 或 NETCONF 操作下发给设备，设备再回填运行状态。

关键点在第 4 步：**写入成功只代表配置库接受了这份数据**。如果交换机没连上控制器，config 里照样有这条流表，但设备上什么都没有。这是排查「接口返回 200 但业务不通」时第一个要确认的地方。

## 4. 动手实践

以下示例以 OpenDaylight 为参照，控制器地址用文档专用地址 `192.0.2.10`，管理端口 8181。

### 4.1 探测支持的方法

`OPTIONS` 是最省事的探测手段，返回的 `Allow` 头会告诉你这个资源支持哪些动词。

```bash
# -i 显示响应头，Allow 字段就是可用方法列表
curl -i -u admin:admin -X OPTIONS http://192.0.2.10:8181/restconf/
```

### 4.2 查 YANG 模块与拓扑

```bash
# 列出控制器加载的所有 YANG 模块；路径以这里返回的模块名为准，不要凭记忆拼
curl -s -u admin:admin \
  -H 'Accept: application/yang-data+json' \
  http://192.0.2.10:8181/restconf/modules | jq -r '.modules.module[].name' | head

# 查运行态拓扑：node 是交换机，link 是控制器探测到的链路
curl -s -u admin:admin \
  -H 'Accept: application/yang-data+json' \
  http://192.0.2.10:8181/restconf/operational/network-topology:network-topology \
  | jq '.topology[0].node[].node-id'
```

拓扑里的 link 由控制器主动探测得到（OpenFlow 场景通常是 LLDP），所以「拓扑为空」往往不是 RESTCONF 的问题，而是探测链路没通。

### 4.3 下发一条流表

先把请求体写进文件，避免 shell 引号把 XML 弄坏：

```xml
<!-- flow.xml：把发往 198.51.100.20 的流量从 2 号端口送出去 -->
<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<flow xmlns="urn:opendaylight:flow:inventory">
  <flow-name>to-host2</flow-name>
  <table_id>0</table_id>
  <id>100</id>
  <priority>100</priority>
  <strict>false</strict>
  <instructions>
    <instruction>
      <order>0</order>
      <apply-actions>
        <action>
          <order>0</order>
          <output-action>
            <output-node-connector>2</output-node-connector>
          </output-action>
        </action>
      </apply-actions>
    </instruction>
  </instructions>
</flow>
```

```bash
# PUT 是「整条替换」，同一路径重复提交不会产生第二条流表；这一点和 POST 有本质区别
curl -i -u admin:admin -X PUT \
  -H 'Content-Type: application/yang-data+xml' \
  -H 'Accept: application/yang-data+xml' \
  --data-binary @flow.xml \
  "http://192.0.2.10:8181/restconf/config/opendaylight-inventory:nodes/node/openflow:1/table/0/flow/100"
```

路径里的 `node-id` 取自 4.2 的查询结果，`openflow:1` 只是占位写法。部分客户端会把冒号当协议分隔符解析失败，这时把 `:` 编码成 `%3A` 再试。

### 4.4 组表的增删改查

组表的路径比流表短，字段也更适合用 JSON：

```bash
# 建一个 all 类型的组，把包同时从 1、2 号端口送出
curl -i -u admin:admin -X PUT \
  -H 'Content-Type: application/yang-data+json' \
  --data-binary '{"group":[
    {"group-id":1,"group-name":"bc","group-type":"group-all","barrier":false,
     "buckets":[{"bucket-id":12,"action":[{"order":0,"output-action":{"output-node-connector":"1"}}]},
                {"bucket-id":13,"action":[{"order":0,"output-action":{"output-node-connector":"2"}}]}]}]}' \
  "http://192.0.2.10:8181/restconf/config/opendaylight-inventory:nodes/node/openflow:1/flow-node-inventory:group/1"

# 删除：204 表示删掉了（部分实现返回 200），404 表示本来就没有
curl -i -u admin:admin -X DELETE \
  "http://192.0.2.10:8181/restconf/config/opendaylight-inventory:nodes/node/openflow:1/flow-node-inventory:group/1"
```

### 4.5 验证

北向接口返回 201 只是「配置库接受」。真正的验证必须回到设备侧：

```bash
# 看设备上到底有没有这条流表，n_packets 增长才说明真的在转发
ovs-ofctl -O OpenFlow13 dump-flows br0 table=0
ovs-ofctl -O OpenFlow13 dump-groups br0

# 确认交换机仍在受控状态
ovs-vsctl show | grep -A2 Controller
```

如果 `dump-flows` 看不到，先看 `ovs-vsctl show` 里的 `is_connected` 是否为 true，再看控制器的 config 库有没有这条记录——两头对一次，就能判断是渲染没发生还是根本没写进去。

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 406 Not Acceptable | 只设了 `Content-Type`，没设 `Accept` | 两个头都写，值与请求体编码保持一致 |
| 415 Unsupported Media Type | 请求体是 JSON，`Content-Type` 却写成 `application/xml` | 改 `application/yang-data+json`；有些实现也接受 `application/json` |
| 400 报未知元素 | XML 少了 `xmlns="urn:opendaylight:flow:inventory"` | 补命名空间；缺了它所有子元素都不被识别 |
| 404 找不到资源 | `node-id`、`table_id` 或列表键写错 | 先 GET 父节点，按返回的实际键值拼路径 |
| 写入成功但设备上无流表 | 交换机未连接，或写进了另一个数据源 | 查 `is_connected`；确认路径是 `/config/` 而非 `/operational/` |
| 写 `operational` 总失败 | 运行库是只读的 | 改写到 `/config/`；状态数据只能读不能写 |

还有一个高频问题是路径末尾的斜杠。`/flow/100` 与 `/flow/100/` 在部分实现里会被当成两个不同资源，前者成功后者 404，粘贴 URL 时多带一个斜杠就会让人怀疑人生。

## 6. 安全与合规

- **Basic Auth 不是加密**，用户名密码只是 Base64，等同于明文。任何跨网段的调用都必须走 HTTPS，禁止在公网直接暴露 8181。
- 默认口令必须换。`admin/admin` 这类出厂账号是所有扫描器的第一批字典。
- 按角色分配写权限：只做监控的账号不该有 `PUT`/`DELETE`。北向接口能下发流表，就等于能改转发路径、能做流量镜像。
- 所有配置变更留审计记录：谁、什么时候、从哪个源 IP、改了哪个资源。出问题时要能还原到最后一次正常配置。
- 生产环境的自动化脚本要加幂等和回滚：`PUT` 整条替换很适合做幂等，但仍应在变更前先 `GET` 备份当前状态。

## 7. 自检

1. 一条流表通过 RESTCONF 写入返回 201，但 `ovs-ofctl dump-flows` 看不到。列出至少三种可能原因，并说明各自的确认方法。
2. 为什么同一个资源用 `PUT` 重复提交不会产生重复条目，而 `POST` 会？这对编写幂等的自动化脚本意味着什么？
3. 要查一台交换机的端口收发包计数，应该访问 `config` 还是 `operational`？如果对方要求「可写」，说明什么？
4. 把 `Content-Type` 从 `application/yang-data+xml` 改成 `application/yang-data+json`，请求体需要做哪些对应改动？只改头部会怎样？

## 8. 延伸阅读

- [05-OpenDaylight控制器实践](/posts/sdn/opendaylight-controller/)：控制器如何装配 RESTCONF 与南向插件
- [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/)：流表项各字段的真实含义
- [07-OVSDB南向配置协议](/posts/sdn/ovsdb-southbound/)：另一种北向风格，以及它与 RESTCONF 的分工
- [08-OF-Config与NETCONF](/posts/sdn/of-config-netconf/)：需要事务与回滚时该选谁
- 参考标准：RFC 8040（RESTCONF）、RFC 7950（YANG 1.1）
