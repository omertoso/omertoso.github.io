---
title: "多客户端聊天室架构"
published: 2026-12-15
updated: 2026-12-15
description: "一个服务器维护一张在线表，把任意一个客户端发来的消息转发给其余所有人——这就是最典型的星型并发模型。"
image: ""
tags: ["网络编程", "Socket", "并发", "聊天室", "实战"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：一个服务器维护一张在线表，把任意一个客户端发来的消息转发给其余所有人——这就是最典型的星型并发模型。

## 1. 为什么需要它

写过一个「accept 一次、echo 一次」的示例之后，很容易产生一种错觉：服务器已经会用了。但只要第二个客户端连上来，问题立刻暴露——主循环被第一个连接的处理逻辑占住，新连接连三次握手都完不成。从「点对点」到「多对多」，需要三样新东西：**并发处理、共享状态、消息协议**。

聊天室是练这三件事最合适的题目。它足够小，一天能写完；又足够真实，把并发服务器的坑几乎踩全了：某个客户端网速慢会不会拖垮所有人？掉线了在线列表怎么清理？两条消息粘在一个 TCP 段里怎么切？广播时有人正在退出，遍历字典会不会报错？

更关键的是，它逼着设计者第一次认真对待「应用层协议」。TCP 只保证字节按序到达，不保证「一次 recv 就是一条消息」。不定义边界，程序在本地两人测试时正常，一上网络就会出现半句话。

## 2. 核心概念

| 概念 | 含义 | 关键点 |
| --- | --- | --- |
| 在线表 | 用户名到连接的映射 | 多线程读写，必须加锁 |
| 广播 | 把一条消息发给除发送者外的所有人 | 先做快照，再逐个发送 |
| 私聊 | 按用户名定向投递 | 目标不在线要有回执 |
| 消息边界 | 一条消息在字节流中的起止位置 | 换行定界或长度前缀 |
| 半包 | 一次 `recv` 只拿到消息的一部分 | 必须有缓冲区累积 |
| 粘包 | 一次 `recv` 拿到多条消息 | 必须循环切分直到取完 |
| 心跳 | 周期性空消息或 ping | 用于发现「假在线」 |
| 背压 | 接收方处理不过来时的反压 | 发送队列 + 限流，否则内存涨 |

### 协议设计

协议要回答「一条消息长什么样」。最省事也最实用的方案是**一行一个 JSON**：

```text
{"type":"login","user":"alice"}
{"type":"msg","text":"大家好"}
{"type":"to","user":"bob","text":"在吗"}
{"type":"users","list":["alice","bob"]}
{"type":"sys","text":"bob 离开了"}
```

换行符 `\n` 充当分隔符，接收方用 `partition(b"\n")` 逐条切。相比长度前缀，它多花一个字节，但可读、可调试、可以用 `nc` 手工测；代价是 JSON 里不能出现裸换行（`json.dumps` 会自动转义，不用担心）。

如果消息体可能很大或包含二进制，就用长度前缀：先发 4 字节大端长度，再发正文。二进制安全，但不可读，且必须严格校验长度上限，否则一个伪造的长度就能让服务端分配几个 G 内存。

## 3. 工作原理

```mermaid
sequenceDiagram
    participant S as 服务器
    participant A as 客户端 alice
    participant B as 客户端 bob
    A->>S: accept 后新建线程，登录 alice
    S->>A: 欢迎 + 当前在线列表
    B->>S: 登录 bob
    S-->>B: 欢迎
    S->>A: sys：bob 上线
    A->>S: msg：大家好
    S->>B: msg：alice 说 大家好
    B->>S: 关闭连接
    S->>S: recv 返回空，从在线表移除
    S->>A: sys：bob 离开了
```

1. **接收连接**：主线程只在 `accept` 上循环，拿到连接后立刻交给一个新线程，自己回去等下一个。
2. **登记身份**：连接线程读到的第一条消息必须是 `login`，把用户名与连接写进在线表。
3. **转发**：收到 `msg` 就广播，收到 `to` 就定向投递。所有发送都经过同一套「加锁 + 序列化 + 容错」逻辑。
4. **清理**：`recv` 返回空字节、`send` 抛异常、心跳超时，三种情况都走同一个清理函数：移除在线表项并广播下线通知。

## 4. 动手实践

### 服务端

```python
import json
import socket
import threading

HOST, PORT = "0.0.0.0", 9002
peers = {}                 # 用户名 -> (socket, 该连接的发送锁)
state = threading.Lock()   # 保护 peers 这张表


def send_line(peer, obj):
    sock, send_lock = peer
    data = (json.dumps(obj, ensure_ascii=False) + "\n").encode("utf-8")
    with send_lock:        # 同一连接被多线程并发写会互相撕裂成半行
        sock.sendall(data)


def broadcast(obj, skip=None):
    with state:
        targets = [(u, p) for u, p in peers.items() if u != skip]  # 先做快照
    for user, peer in targets:
        try:
            send_line(peer, obj)
        except OSError:
            drop(user)     # 写失败说明对端已断，顺手清理


def drop(user):
    with state:
        peer = peers.pop(user, None)
    if peer:
        peer[0].close()
        broadcast({"type": "sys", "text": f"{user} 离开了"})  # 在锁外广播，避免持锁发送


def handle(conn):
    user, buf = None, b""
    my_lock = threading.Lock()
    try:
        while True:
            chunk = conn.recv(4096)
            if not chunk:          # 对端正常关闭
                break
            buf += chunk
            while b"\n" in buf:    # TCP 是字节流：按分隔符切出完整消息
                line, _, buf = buf.partition(b"\n")
                msg = json.loads(line.decode("utf-8"))
                kind = msg.get("type")
                if kind == "login" and not user:
                    name = str(msg["user"])[:32]
                    with state:
                        if name in peers:
                            # 注意：此时 user 仍是 None，finally 只会关掉本连接，
                            # 不会误删同名用户已在线的登记
                            send_line((conn, my_lock), {"type": "sys", "text": "用户名已被占用"})
                            return
                        peers[name] = (conn, my_lock)
                        user = name          # 只有登记成功才认领身份
                    send_line((conn, my_lock), {"type": "sys", "text": "欢迎"})
                    broadcast({"type": "sys", "text": f"{user} 上线"}, skip=user)
                elif kind == "msg" and user:
                    broadcast({"type": "msg", "user": user, "text": str(msg["text"])[:2000]})
                elif kind == "to" and user:
                    with state:
                        target = peers.get(str(msg["user"]))
                    if target:
                        send_line(target, {"type": "msg", "user": user, "text": str(msg["text"])[:2000]})
    except (OSError, ValueError):
        pass                       # 连接重置或 JSON 非法，直接断开
    finally:
        if user:
            drop(user)
        else:
            conn.close()


srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
srv.bind((HOST, PORT))
srv.listen(50)
print("chat server on", PORT)
while True:
    conn, addr = srv.accept()
    threading.Thread(target=handle, args=(conn,), daemon=True).start()
```

几个设计决定值得说明：

- **每连接一把发送锁**。全局锁只保护在线表，绝不包住 `sendall`。否则一个卡住的客户端会让全服停摆。
- **先快照再发送**。`broadcast` 里复制出列表后就释放锁，发送失败的清理不会破坏正在进行的遍历。
- **`drop` 在锁外广播**。持锁调用 `broadcast` 会自己等自己，形成死锁。
- **每条消息都截断长度**。`[:32]`、`[:2000]` 是防止单个客户端用超长消息打爆内存和带宽。

### 客户端最小验证

不需要写客户端就能测协议：

```bash
# 终端 1
python3 chat_server.py
# 终端 2、3（各起一个）
nc 127.0.0.1 9002
{"type":"login","user":"alice"}
{"type":"msg","text":"hello"}
```

在终端 3 里登录 `bob` 后，终端 2 应立即收到 `bob 上线`；终端 3 发 `msg`，终端 2 应立即打印。再对终端 3 按 `Ctrl-C`，终端 2 应收到 `bob 离开了`，这就是断线检测与清理生效的证据。

### 扩展到更多连接

每连接一个线程的模型在几百连接内很稳，上万连接就不行了：线程栈默认就是 MB 量级（Linux 常见 8 MB），上下文切换开销也不小。三条演进路线：

| 方案 | 优点 | 代价 |
| --- | --- | --- |
| `select` | 跨平台，写法简单 | 有 1024 个描述符上限，每次全量遍历 |
| `epoll` / `kqueue` | 事件驱动，十万连接可行 | 平台相关，编程模型复杂 |
| `asyncio` | 单线程协程，代码接近同步风格 | 任何阻塞调用都会卡住整个事件循环 |

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 第二个客户端连不上，第一个正常 | `accept` 后直接进入阻塞读写，主循环停了 | 每连接一个线程或协程，`accept` 循环只负责分发 |
| 消息被拆成两半，或两条粘在一起 | 把一次 `recv` 当成一条消息 | 定义分隔符或长度前缀，用缓冲区循环切分 |
| 广播时抛 `RuntimeError: dictionary changed size during iteration` | 边遍历在线表边删元素 | 先复制快照，再释放锁发送 |
| 一个客户端网速慢，所有人都卡住 | 在持有全局锁时调用 `sendall` | 锁只保护表，发送用每连接锁；设置发送超时 |
| 掉线后在线列表还留着人 | 只依赖 `recv` 判活，对端悄悄消失时收不到空字节 | 心跳 + 超时；`send` 异常同样视为断开 |
| 私聊发错人，或两个人都叫同一个昵称 | 用户名没有唯一约束 | 登录时查重，服务端分配内部 ID，昵称仅作显示 |

## 6. 安全与合规

- **没有任何认证**。默认协议里「说自己是 alice 就是 alice」，昵称冒充只需改一个字符串。真实系统要在登录阶段校验凭据，之后用服务端会话绑定身份，而不是每次消息都相信客户端自报的名字。
- **消息注入**。如果客户端把消息直接拼进 HTML、SQL 或 shell 命令，一条精心构造的消息就能越权。转发时按纯文本处理，落库时用参数化查询。
- **广播放大**。一条消息会被复制 N 份，N 越大放大越明显。必须限制单连接发送速率、单条消息长度和在线总人数，否则一个客户端就能打满出口带宽。
- **日志与隐私**。聊天内容属于个人信息，留存要有目的、有期限、有访问控制；对外发布的示例代码不要带真实用户数据。

## 7. 自检

1. 为什么「每连接一个线程」能解决第二个客户端连不上的问题？它消耗的是什么资源？
2. 如果把 `sendall` 放在全局锁里，什么情况下整个服务会停摆？
3. `drop()` 为什么必须避免在持锁状态下调用 `broadcast()`？
4. 只靠 `recv` 返回空来判断掉线，会漏掉哪一类情况？
5. 在线人数到十万级时，哪些设计会成为瓶颈？

## 8. 延伸阅读

- [01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/)：字节流、`recv` 返回空、`sendall` 的语义
- [02-UDP-Socket编程与TCP对比](/posts/sdn/udp-socket-vs-tcp/)：为什么聊天室几乎不会选 UDP
- [03-PyQt5网络应用界面开发](/posts/sdn/pyqt5-network-ui/)：把在线列表和消息区接到这套服务上
