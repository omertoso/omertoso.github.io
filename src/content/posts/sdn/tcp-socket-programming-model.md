---
title: "TCP Socket 编程模型"
published: 2026-12-15
updated: 2026-12-15
description: "用一套「服务端监听、客户端连接、双方读写字节流」的模型，把应用数据可靠地送到对端。"
image: ""
tags: ["网络编程", "Socket", "TCP", "入门"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：用一套「服务端监听、客户端连接、双方读写字节流」的模型，把应用数据可靠地送到对端。

## 1. 为什么需要它

应用层没法直接操作网卡。它需要一个**稳定的、像文件一样的读写接口**，由操作系统替它完成分段、编号、重传、排序、流控。这个接口就是 Socket。

理解 Socket 的关键，是接受一个反直觉的事实：**`send()` 成功只代表数据交给了内核，不代表对方收到了**。TCP 保证的是「最终按序、不丢、不重地送到对端缓冲区」，不是「调用返回即送达」。很多「消息发了但没收到」的 bug，根源都在这里。

## 2. 核心概念

| 概念 | 含义 | 容易混淆的点 |
| --- | --- | --- |
| 套接字 | 一个「IP:端口」的通信端点 | 监听套接字和已连接套接字是两个对象 |
| 四元组 | 源 IP、源端口、目的 IP、目的端口 | 同一端口可以同时服务多个客户端，靠四元组区分 |
| 监听 | `listen()` 把套接字变为被动等待连接 | `listen` 的参数是**等待队列长度**，不是最大连接数 |
| 连接 | 三次握手后内核维护的连接状态 | `accept()` 返回的是**新套接字**，原套接字继续监听 |
| 字节流 | TCP 没有消息边界 | 一次 `send` 可能对应多次 `recv`，反之亦然 |
| 阻塞 | 默认情况下 `accept/recv` 会卡住等待 | 界面卡死、程序「没反应」多与此有关 |

## 3. 工作原理

```mermaid
sequenceDiagram
    participant S as 服务端
    participant C as 客户端
    S->>S: socket() / bind() / listen()
    C->>S: connect() 发起 SYN
    S-->>C: SYN + ACK
    C-->>S: ACK
    Note over S,C: 三次握手完成，连接建立
    S->>S: accept() 返回新套接字
    C->>S: send("hello")
    S->>S: recv() 读取字节流
    S-->>C: send("world")
    C->>C: recv() 读取
    C->>S: close() 发送 FIN
    S-->>C: ACK，随后 close()
```

1. **创建与绑定**：服务端创建套接字并绑定端口，客户端通常不绑定，由内核分配临时端口。
2. **建立连接**：`connect()` 触发三次握手；服务端 `accept()` 从完成队列取出连接。
3. **传输数据**：双方把数据写入内核发送缓冲区，TCP 负责切分、重传与排序。
4. **关闭连接**：`close()` 触发四次挥手；主动关闭方会进入 `TIME_WAIT`，等待 2MSL 以处理残留报文。

## 4. 动手实践

### 服务端

```python
import socket

HOST, PORT = "0.0.0.0", 9000

with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as srv:
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)  # 避免重启时报 Address already in use
    srv.bind((HOST, PORT))
    srv.listen(5)
    print(f"listening on {PORT}")

    while True:
        conn, addr = srv.accept()          # 阻塞等待新连接
        with conn:
            print("connected:", addr)
            while True:
                data = conn.recv(1024)     # 一次不一定收到完整消息
                if not data:               # 返回 b"" 表示对端已关闭
                    break
                conn.sendall(data.upper())  # sendall 负责把整个缓冲区发完
```

### 客户端

```python
import socket

with socket.create_connection(("127.0.0.1", 9000), timeout=5) as cli:
    cli.sendall("hello tcp\n".encode("utf-8"))
    print(cli.recv(1024).decode("utf-8"))
```

### 验证

```bash
# 终端 1：启动服务端后，用 nc 手工测试
nc 127.0.0.1 9000
hello
# 应返回 HELLO

# 查看端口监听状态
ss -lntp | grep 9000
```

能收到大写回显，说明「连接建立 → 收发 → 关闭」整条链路正常。

### 关于消息边界

TCP 是字节流，**应用层必须自己定边界**。最简单的三种做法：

- 换行分隔：每条消息以 `\n` 结尾，接收方按行切分。
- 长度前缀：先发 4 字节大端长度，再发正文。
- 定长消息：每条固定 N 字节，不足补齐。

直接用 `recv(1024)` 当作「一条消息」，在本地测试常常正常，一上网络就会粘包/拆包。

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `Address already in use` | 上次进程未完全退出，端口处于 `TIME_WAIT` | 设置 `SO_REUSEADDR`；确认没有残留进程 |
| 客户端连不上，服务端无日志 | 服务端绑定在 `127.0.0.1`，只接受本机连接 | 需要对外服务时绑定 `0.0.0.0`，并检查防火墙 |
| `recv` 返回空 bytes | 对端已关闭连接 | 视为正常结束，退出循环，不要继续 `send` |
| 消息被截断 | 一次 `recv` 只读到部分数据 | 循环读到预期长度或分隔符 |
| 界面卡死 | 在 UI 线程里调用了阻塞的 `accept/recv` | 网络操作放到子线程或异步框架 |
| 高并发下连接被拒 | `listen` 队列太小或未及时 `accept` | 增大 backlog，改用多路复用/线程池 |

## 6. 安全与合规

- **不要默认绑定 `0.0.0.0`**。只服务本机的程序应绑定 `127.0.0.1`，减少暴露面。
- **Socket 本身不提供加密与身份认证**。跨公网传输敏感数据必须叠加 TLS（如 `ssl` 模块）或走 SSH 隧道。
- 对收到的数据做长度与格式校验，避免把网络输入直接拼进 SQL、命令或文件路径。
- 对外服务要设置连接超时与最大并发，防止慢连接耗尽资源。

## 7. 自检

1. 为什么 `listen(5)` 之后还能接受第 100 个客户端？
2. `send()` 返回成功，对端一定收到了吗？如果进程此时崩溃，数据会怎样？
3. 两个客户端同时连接同一服务端端口，服务端如何区分它们？
4. 如果协议规定「先发 4 字节长度，再发正文」，接收方应该怎么写循环？

## 8. 延伸阅读

- [02-UDP-Socket编程与TCP对比](/posts/sdn/udp-socket-vs-tcp/)：无连接模型与适用场景
- [03-PyQt5网络应用界面开发](/posts/sdn/pyqt5-network-ui/)：把阻塞的网络调用移出 UI 线程
- [05-多客户端聊天室架构](/posts/sdn/multi-client-chat-architecture/)：从单连接扩展到多客户端
- [06-网络嗅探与抓包编程](/posts/sdn/packet-sniffing-programming/)：在链路层观察 TCP 报文
