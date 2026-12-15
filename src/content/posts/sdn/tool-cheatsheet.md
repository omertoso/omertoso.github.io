---
title: "工具速查表"
published: 2026-12-15
updated: 2026-12-15
description: "把散落在各篇文章里的命令集中到一页，按「我要做什么」检索。"
image: ""
tags: ["附录", "知识库", "入门"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：把散落在各篇文章里的命令集中到一页，按「我要做什么」检索。

## 1. 连通性与端口

| 目的 | 命令 | 说明 |
| --- | --- | --- |
| 测连通 | `ping -c 4 192.0.2.11` | 只验证 ICMP 可达，不代表业务端口通 |
| 查路由 | `ip route` / `traceroute 192.0.2.11` | 逐跳定位断点 |
| 查监听端口 | `ss -lntp` | `-l` 监听、`-n` 数字、`-t` TCP、`-p` 进程 |
| 查邻居 | `ip neigh` | ARP/NDP 缓存，排 ARP 问题常用 |
| 临时监听 | `nc -l 9000` | 配合 `nc 127.0.0.1 9000` 做连通测试 |
| HTTP 调试 | `curl -v http://192.0.2.11/` | 看请求头、响应头、状态码 |
| 查证书 | `openssl s_client -connect example.com:443` | 验证 TLS 握手与证书链 |

## 2. Mininet 与虚拟网络

| 目的 | 命令 | 说明 |
| --- | --- | --- |
| 线性拓扑 | `sudo mn --topo linear,3 --controller=remote,ip=192.0.2.10,port=6653` | 3 台交换机各带 1 台主机 |
| 树形拓扑 | `sudo mn --topo tree,depth=2,fanout=2 --mac` | 快速构造多层拓扑 |
| 自定义拓扑 | `sudo mn --custom topo.py --topo mytopo --controller=remote,ip=192.0.2.10` | 需在脚本中定义 `topos` 字典 |
| 全连通测试 | `pingall` | Mininet CLI 内执行 |
| 查看拓扑 | `net` | 显示交换机与主机连接关系 |
| 打开终端 | `xterm h1` / `xterm s1` | 进入主机或交换机命名空间 |
| 带宽测试 | `iperf h1 h2` 或主机内 `iperf -s` / `iperf -c` | 注意 iperf2/iperf3 参数不同 |
| 清理 | `sudo mn -c` | 清残留进程与虚拟网卡 |

## 3. Open vSwitch

| 目的 | 命令 | 说明 |
| --- | --- | --- |
| 查看桥/端口 | `ovs-vsctl show` | 看 `is_connected` 判断控制器连接 |
| 建桥 | `ovs-vsctl add-br br0` | 可加 `-- set Bridge br0 protocols=OpenFlow13` |
| 删桥 | `ovs-vsctl del-br br0` | 会连带删除其端口 |
| 加端口 | `ovs-vsctl add-port br0 eth1` | 物理口或内部口 |
| 接控制器 | `ovs-vsctl set-controller br0 tcp:192.0.2.10:6653` | 6653 为新版默认，6633 为旧版 |
| 断控制器 | `ovs-vsctl del-controller br0` | 排障时先断开可避免流表被覆盖 |
| 接 OVSDB | `ovs-vsctl set-manager ptcp:6640` | 被动监听，供控制器连接 |
| 建 GRE | `ovs-vsctl add-port br0 gre0 -- set interface gre0 type=gre options:remote_ip=192.0.2.12` | 对端写 underlay 地址 |
| 建 VxLAN | `ovs-vsctl add-port br0 vx0 -- set interface vx0 type=vxlan options:remote_ip=192.0.2.12 options:key=100` | `key` 即 VNI |
| 查看数据库 | `ovsdb-client list-dbs` / `list-tables` | 排查 OVSDB 表结构 |

## 4. OpenFlow 流表与组表

| 目的 | 命令 | 说明 |
| --- | --- | --- |
| 查流表 | `ovs-ofctl -O OpenFlow13 dump-flows br0` | 不加 `-O` 可能按 1.0 解析 |
| 加 L2 流表 | `ovs-ofctl -O OpenFlow13 add-flow br0 priority=100,in_port=1,actions=output:2` | 从 1 口进、2 口出 |
| 加 L3 流表 | `ovs-ofctl -O OpenFlow13 add-flow br0 priority=200,ip,nw_src=192.0.2.11,nw_dst=192.0.2.12,actions=output:2` | 需先有 ARP 可达 |
| 丢弃流量 | `ovs-ofctl -O OpenFlow13 add-flow br0 priority=300,ip,nw_dst=192.0.2.99,actions=drop` | 验证 ACL/黑洞 |
| 删流表 | `ovs-ofctl -O OpenFlow13 del-flows br0` | 可加匹配条件精确删除 |
| 查看端口 | `ovs-ofctl -O OpenFlow13 show br0` | 看端口号与状态 |
| 加 all 组 | `ovs-ofctl -O OpenFlow13 add-group br0 group_id=1,type=all,bucket=output:1,bucket=output:2` | 广播/多播 |
| 加 select 组 | `ovs-ofctl -O OpenFlow13 add-group br0 group_id=2,type=select,bucket=weight:10,output:1,bucket=weight:90,output:2` | 加权选路 |
| 加 fast-failover | `ovs-ofctl -O OpenFlow13 add-group br0 group_id=3,type=ff,bucket=watch_port:1,output:1,bucket=watch_port:2,output:2` | 主备切换 |
| 查组表 | `ovs-ofctl -O OpenFlow13 dump-groups br0` | 看 bucket 与计数 |

## 5. OpenDaylight（ODL）

| 目的 | 命令 | 说明 |
| --- | --- | --- |
| 前台启动 | `./bin/karaf` | 进入 Karaf 控制台 |
| 后台启动 | `./bin/start` + `./bin/client -u karaf` | 生产更常用 |
| 安装组件 | `feature:install odl-restconf odl-l2switch-switch` | 按需安装，避免全量 |
| 查组件 | `feature:list \| grep odl-restconf` | 看是否已安装 |
| 看日志 | `log:display` | 启动失败先看这里 |
| 清缓存重启 | `rm -rf data && ./bin/karaf clean` | 组件异常时的最后手段 |
| 查端口 | `ss -lntp \| grep -E "6633\|6653\|8181\|8282"` | 6633/6653 OpenFlow、8181 REST、8282 OVSDB NB |

## 6. ONOS

| 目的 | 命令 | 说明 |
| --- | --- | --- |
| 启动 | `./bin/karaf clean` | 首次或配置变更后 |
| 激活应用 | `app activate org.onosproject.openflow` | 还需 fwd 等转发应用 |
| 查应用 | `app list` | 确认 ACTIVE 状态 |
| 组集群 | `./bin/onos-form-cluster 192.0.2.10 192.0.2.11` | 节点 IP 列表 |
| 平衡主控 | `balance-masters` | 交换机在控制器间重新分配 |
| 查主控 | `masters` / `roles` | 看每台交换机由谁主控 |
| 查路由 | `routes` | SDN-IP 场景常用 |
| 查 Intent | `intents` | 看高层策略是否下发 |

## 7. RESTCONF / OVSDB 北向

| 目的 | 命令 | 说明 |
| --- | --- | --- |
| 发现资源 | `curl -u admin:admin -X OPTIONS http://192.0.2.10:8181/restconf` | 看支持的方法与资源 |
| 查模块 | `curl -u admin:admin http://192.0.2.10:8181/restconf/modules` | 确认 YANG 模型已加载 |
| 查拓扑 | `curl -u admin:admin http://192.0.2.10:8181/restconf/operational/network-topology:network-topology` | operational 为只读状态数据 |
| 下发流表 | `curl -u admin:admin -X PUT -H "Content-Type: application/xml" -d @flow.xml http://192.0.2.10:8181/restconf/config/opendaylight-inventory:nodes/node/openflow:1/table/0/flow/100` | `config` 为配置数据 |
| 删流表 | `curl -u admin:admin -X DELETE .../flow/100` | 路径与 PUT 一致 |
| 查 OVSDB 节点 | `curl -u admin:admin http://192.0.2.10:8282/ovsdb/nb/v2/node/OVS` | 拿节点 id 再操作表 |
| 建网桥 | `curl -u admin:admin -X POST -H "Content-Type: application/json" -d '{"row":{"Bridge":{"name":"br0"}}}' .../tables/bridge/rows` | 返回 uuid 要记下 |

## 8. 侦察与扫描（仅限授权目标）

| 目的 | 命令 | 说明 |
| --- | --- | --- |
| 主机发现 | `nmap -sn 192.0.2.0/24` | 只做 ping 扫描 |
| SYN 扫描 | `sudo nmap -sS -p 1-1000 192.0.2.11` | 半连接，需 root |
| 全端口 | `nmap -p- --min-rate 1000 192.0.2.11` | 慢，注意速率与授权 |
| 服务版本 | `nmap -sV -sC 192.0.2.11` | 默认脚本 + 版本探测 |
| 综合扫描 | `nmap -A 192.0.2.11` | 含 OS、版本、脚本、traceroute |
| 漏洞脚本 | `nmap --script vuln 192.0.2.11` | 可能触发 IDS，先确认授权 |
| 输出报告 | `nmap -oX scan.xml -oN scan.txt 192.0.2.11` | 便于复核与留档 |

## 9. 抓包、嗅探与检测

| 目的 | 命令 | 说明 |
| --- | --- | --- |
| 抓包 | `sudo tcpdump -i eth0 -nn -vv` | `-nn` 不解析域名/端口名 |
| 抓 VxLAN | `sudo tcpdump -i eth0 -nn udp port 4789` | 看外层封装 |
| 存盘 | `sudo tcpdump -i eth0 -w cap.pcap` | 再用 Wireshark 分析 |
| 嗅探模式 | `snort -v` / `snort -dev` | 只打印，不检测 |
| 控制台告警 | `snort -A console -q -c /etc/snort/snort.conf` | 需先配置规则 |
| 查 ARP | `arp -a` / `ip neigh` | 看是否有重复 MAC 或网关漂移 |
| 防火墙规则 | `iptables -L -n -v` | 看命中计数判断是否生效 |
| 默认拒绝 | `iptables -P INPUT DROP` | 改之前先放行 SSH，避免自锁 |

## 10. 排障顺序（通用）

1. **链路**：`ip link`、`ip addr`、`ping` 网关。
2. **路由**：`ip route get 目标IP`，确认下一跳。
3. **端口**：`ss -lntp`、`nc -vz 目标 端口`。
4. **策略**：防火墙/安全组/ACL/流表逐层看。
5. **抓包**：在源、目的、中间各抓一次，定位丢包点。
6. **日志**：控制器日志、交换机日志、系统日志。

## 相关阅读

- [知识地图](/posts/sdn/knowledge-map/)
- [术语表](/posts/sdn/glossary/)
- [02-OpenFlow流表与匹配动作](/posts/sdn/openflow-flow-table/)
- [07-OVSDB南向配置协议](/posts/sdn/ovsdb-southbound/)
- [02-信息收集与Nmap端口扫描](/posts/sdn/nmap-port-scanning/)
