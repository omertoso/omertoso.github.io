---
title: "网络嗅探与抓包编程"
published: 2026-12-15
updated: 2026-12-15
description: "绕过协议栈直接从网卡取帧，用 BPF 只留下关心的流量，再把链路层到传输层的字节按偏移解析出来。"
image: ""
tags: ["网络编程", "嗅探", "抓包", "pcap", "进阶"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：绕过协议栈直接从网卡取帧，用 BPF 只留下关心的流量，再把链路层到传输层的字节按偏移解析出来。

## 1. 为什么需要它

Socket 是「面向自己」的接口：只能收到发给本机的、以及自己发出的数据。可排障时经常需要第三种视角——**看链路上到底有什么**。服务端说没收到请求、客户端说已经发出，中间的防火墙、NAT、负载均衡、代理，每一跳都可能丢弃或改写报文。这时在两端同时抓包，对比同一个五元组的进出记录，是最快定位问题的方式。

抓包还是很多安全能力的基础：IDS 要靠它做特征匹配，流量分析要靠它做基线，协议逆向要以它为素材。这些系统的第一行代码，几乎都是「打开网卡 → 装过滤器 → 收帧 → 解析头部」。

难点不在 API，而在**前提条件与偏移计算**。抓包程序打开成功却抓不到任何东西，九成是因为网卡选错、流量根本不经过这块网卡，而不是代码有 bug；端口解析出来是乱码，九成是因为中间夹了 4 字节 VLAN 标签，偏移量算错了 4。把这些前提和偏移搞清楚，剩下的就是查文档。

## 2. 核心概念

抓包能不能成功，先取决于「帧会不会到你手上」：

| 条件 | 含义 | 说明 |
| --- | --- | --- |
| 共享介质 | 集线器、无线同频段 | 现代交换网络基本不存在 |
| 混杂模式 | 网卡接收所有帧，而不只是发给自己的 | 只能解决「网卡过滤」，解决不了「交换机不转发」 |
| 端口镜像 | 交换机把某端口流量复制到观测口 | 生产环境最常用的合法手段，又叫 SPAN |
| 网络 TAP | 串在链路中做无源复制 | 不改变转发行为，适合高要求场景 |
| ARP 欺骗 | 让流量主动绕到观测主机 | 属于攻击手法，只能用于授权测试 |
| 中间人位置 | 代理、网关、负载均衡器上 | 天然能看到全部流量 |

**混杂模式不是万能的**。交换机只把帧转发到目的端口，即使网卡开了混杂模式，也收不到别人之间的单播流量——这是很多「开了混杂模式还是抓不到」的根因。

### 抓包库

`libpcap` 是这套能力的经典实现：它把网卡置入混杂模式、在内核里挂 BPF 过滤器、把命中的帧复制到用户态缓冲区。Windows 上的对应实现先是 WinPcap（已停止维护），现在是 Npcap（WinPcap 的兼容继任者，安装时可勾选兼容模式）。Python 的 Scapy 在底层同样调用它们，所以过滤器语法与 tcpdump 完全一致。

过滤器写在内核里，只有匹配的帧才会被复制到用户态。这意味着**过滤条件越精确，CPU 和内存压力越小**；在高流量链路上，一条写错的过滤器足以让抓包主机自己先崩。

## 3. 工作原理

```mermaid
flowchart TD
    A["枚举网卡 pcap_findalldevs"] --> B["打开 pcap_open_live：snaplen / promisc / timeout"]
    B --> C["编译并安装 BPF：pcap_compile 与 pcap_setfilter"]
    C --> D["内核按过滤器筛选，只复制命中的帧"]
    D --> E["pcap_loop 回调逐帧交付"]
    E --> F["解析以太网头 14 字节，读 EtherType"]
    F --> G{"EtherType"}
    G -- "0x0800" --> H["IPv4：IHL 决定 IP 头长度"]
    G -- "0x86DD" --> I["IPv6：需链式解析扩展头"]
    G -- "0x8100" --> J["802.1Q：先跳过 4 字节再判类型"]
    H --> K["按协议号 6 或 17 解析 TCP / UDP 端口"]
```

1. **枚举与选择**：`pcap_findalldevs` 列出所有可抓的接口，回环、物理网卡、虚拟网卡、容器网桥都在其中。选错接口是抓不到包的第一大原因。
2. **打开**：`pcap_open_live` 指定抓包长度 `snaplen`、是否混杂、读超时。`snaplen` 太小会截断应用层数据，但能降低拷贝开销。
3. **过滤**：`pcap_compile` 把人类可读的表达式编译成 BPF 字节码，`pcap_setfilter` 把它装进内核。语法错误在这一步就会报出来，而不是运行到一半才发现。
4. **收帧**：`pcap_loop` 在循环里等帧并调用回调。回调必须足够快——它运行在抓包线程里，做重活会丢包。
5. **解析**：从帧首字节开始按固定偏移取字段。以太网头 14 字节；IPv4 头长度由 IHL 字段乘 4 得到（通常是 20）；TCP/UDP 头紧跟在 IP 头之后。

### 关键偏移

| 字段 | 偏移 | 长度 | 备注 |
| --- | --- | --- | --- |
| 目的 MAC | 0 | 6 | |
| 源 MAC | 6 | 6 | |
| EtherType | 12 | 2 | `0x0800` IPv4、`0x86DD` IPv6、`0x0806` ARP |
| IP 版本 + IHL | 14 | 1 | 高 4 位版本，低 4 位首部长度（单位 4 字节） |
| 协议号 | 23 | 1 | `6` TCP、`17` UDP、`1` ICMP |
| 源 IP | 26 | 4 | IPv4 |
| 目的 IP | 30 | 4 | IPv4 |
| 源端口 | 14 + IHL | 2 | 网络字节序，需 `ntohs` |
| 目的端口 | 16 + IHL | 2 | 同上 |

## 4. 动手实践

### C 侧流程

```c
/* 只保留 UDP 53，减少用户态拷贝与解析负担 */
pcap_t *h;
char errbuf[PCAP_ERRBUF_SIZE];
struct bpf_program fp;
bpf_u_int32 net = 0, mask = 0;

if (pcap_lookupnet(dev, &net, &mask, errbuf) < 0) {
    mask = PCAP_NETMASK_UNKNOWN;          /* 没有地址的接口也要给个掩码 */
}

h = pcap_open_live(dev, 65535, 1, 1000, errbuf);   /* snaplen 足够，promisc=1 */
if (h == NULL) { fprintf(stderr, "%s\n", errbuf); return -1; }
if (pcap_datalink(h) != DLT_EN10MB) {               /* 只处理以太网封装 */
    fprintf(stderr, "not ethernet\n");
    return -1;
}

if (pcap_compile(h, &fp, "udp port 53", 1, mask) < 0) return -1;
if (pcap_setfilter(h, &fp) < 0) return -1;
pcap_freecode(&fp);

pcap_loop(h, 0, on_packet, NULL);                   /* 0 表示一直抓到中断 */
pcap_close(h);
```

```c
void on_packet(u_char *user, const struct pcap_pkthdr *hdr, const u_char *pkt)
{
    const u_char *ip = pkt + 14;                    /* 跳过以太网头 */
    if ((ip[0] >> 4) != 4) return;                  /* 只解析 IPv4 */
    int ihl = (ip[0] & 0x0f) * 4;                   /* 首部长度以 4 字节为单位 */
    const u_char *l4 = ip + ihl;

    /* 端口是网络字节序，必须转成主机序再打印 */
    unsigned short sport = ntohs(*(const uint16_t *)l4);
    unsigned short dport = ntohs(*(const uint16_t *)(l4 + 2));

    printf("%u.%u.%u.%u:%u -> %u.%u.%u.%u:%u  len=%u\n",
           ip[12], ip[13], ip[14], ip[15], sport,
           ip[16], ip[17], ip[18], ip[19], dport, hdr->len);
}
```

这段是流程示意：真实代码里要把 `pkt` 长度与 `caplen` 做边界检查，并对 `uint16_t *` 做非对齐访问处理（用 `memcpy` 而不是直接解引用），否则在部分架构上会崩溃。

### Python 等价写法

```python
from scapy.all import IP, UDP, sniff


def on_packet(pkt):
    if IP in pkt and UDP in pkt:
        print(f"{pkt[IP].src}:{pkt[UDP].sport} -> {pkt[IP].dst}:{pkt[UDP].dport}")


# filter 交给 libpcap / Npcap 编译，语法与 tcpdump 相同
sniff(iface="eth0", filter="udp port 53", prn=on_packet, store=False)
```

`store=False` 很关键：默认 Scapy 会把抓到的包全部存进列表，长时间抓包内存会一路涨到被系统杀掉。

不想引入 Scapy 时，用标准库按偏移解析同样可以：

```python
import struct


def parse_eth(frame: bytes):
    dst, src, ethertype = struct.unpack("!6s6sH", frame[:14])
    return ethertype, frame[14:]


def parse_ipv4(pkt: bytes):
    ver_ihl = pkt[0]
    ihl = (ver_ihl & 0x0F) * 4
    proto = pkt[9]
    src = ".".join(map(str, pkt[12:16]))
    dst = ".".join(map(str, pkt[16:20]))
    return ihl, proto, src, dst, pkt[ihl:]


eth_type, payload = parse_eth(frame)          # frame 来自 pcap 或原始套接字
if eth_type == 0x0800:
    ihl, proto, src, dst, l4 = parse_ipv4(payload)
    if proto == 17:
        sport, dport = struct.unpack("!HH", l4[:4])
```

### 验证方法

先确认链路上真的有包，再确认程序能抓到——顺序反了会浪费很多时间：

```bash
# 终端 1：用系统工具确认有流量
sudo tcpdump -i any -n udp port 53
# 终端 2：制造一次查询
dig @192.0.2.53 example.com
# 终端 3：换成自己的程序，应打印出同样的五元组
sudo python3 sniff_dns.py
```

两边输出一致，说明接口、过滤器和偏移解析都对；只在一侧有输出，问题就在抓包位置或过滤器。

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `pcap_open_live` 失败或提示权限不足 | 普通用户没有抓包权限 | Linux 用 `setcap cap_net_raw,cap_net_admin+eip` 授权，或临时用 `sudo`；Windows 装 Npcap 后以管理员运行 |
| 程序在跑，一帧都没有 | 网卡选错，流量不经过该接口 | 先 `tcpdump -D` 列接口，容器或虚拟化环境选网桥而非物理网卡 |
| 只看到广播和本机流量 | 交换式网络没有镜像 | 配置 SPAN/TAP，或把程序部署在网关、代理等必经位置 |
| 端口解析出奇怪数字，IP 也错位 | 帧里有 802.1Q 标签，IP 头从 18 开始而不是 14 | 判断 EtherType 是否为 `0x8100`，是则先跳过 4 字节 |
| tcpdump 显示校验和错误，实际通信正常 | 网卡校验和卸载，出方向在算校验和之前就被复制 | 以对端或入方向为准，或临时关闭 offload 再抓 |
| 抓到帧但应用层数据不全 | `snaplen` 太小，被截断 | 设为 65535，或至少覆盖最大帧长 |

## 6. 安全与合规

- **只在自有网络或取得书面授权的网络中抓包**。在他人网络中启用混杂模式监听，可能触碰窃听与个人信息保护相关的法律边界。
- **抓到的数据可能包含个人信息与凭据**。明文协议里的账号、Cookie、token 都会原样落盘，必须按敏感数据管理：最小化采集、脱敏存储、限期删除、限制访问。
- **不要在核心链路长期全量抓包**。存储、隐私、性能三重风险；排障应尽量缩短时间窗并收窄过滤器。
- **抓包文件本身要当敏感资产**。传输加密、共享谨慎，对外提交材料前先确认里面没有真实地址与凭据。

## 7. 自检

1. 交换机上开启了网卡混杂模式，为什么还是看不到其他主机的单播流量？
2. `snaplen` 设成 96 字节，能抓到 IP 和端口吗？能抓到 HTTP 请求内容吗？
3. 帧里出现 `0x8100` 时，为什么不能直接把偏移 14 当作 IP 头起点？
4. 为什么抓包程序里的回调函数不能做磁盘写日志、字符串拼接这类重活？
5. 过滤器 `udp port 53` 与在用户态用 Python 判断端口，性能差在哪里？

## 8. 延伸阅读

- [05-网络嗅探与明文协议风险](/posts/sdn/sniffing-cleartext-risk/)：嗅探能拿到哪些明文凭据
- [08-IDS-IPS与Snort](/posts/sdn/ids-ips-snort/)：同一套抓包原理如何变成检测引擎
- [01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/)：对照「面向自己」的 Socket 视角
- libpcap 官方文档、tcpdump 的 `pcap-filter` 手册页
