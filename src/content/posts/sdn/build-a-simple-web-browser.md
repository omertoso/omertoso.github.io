---
title: "手写简易 Web 浏览器"
published: 2026-12-15
updated: 2026-12-15
description: "从地址栏回车到页面出现，中间只有五步；用 Socket 走一遍，再用 Qt 内核走一遍，浏览器就不再是黑盒。"
image: ""
tags: ["网络编程", "HTTP", "浏览器", "PyQt5", "实战"]
category: "网络与安全"
draft: false
lang: "zh_CN"
---
> **一句话定位**：从地址栏回车到页面出现，中间只有五步；用 Socket 走一遍，再用 Qt 内核走一遍，浏览器就不再是黑盒。

## 1. 为什么需要它

日常用浏览器，HTTP 被封装得看不见：地址栏输入一个域名，页面就出来了。于是很多似是而非的印象长期存在——以为「网页是一个文件」「响应一定带长度」「服务器会主动断开」。真去抓一次包就会发现，同一类请求的头部长得并不一样，连接也不一定马上断。

自己写一遍的价值在于，把所有「魔法」拆成可以打印出来的步骤：字符串怎么拼成请求行、`Host` 为什么是强制的、响应体到哪里算结束、字符集从哪个头里读。写完之后再看抓包，每一条记录都能对应到代码里的某一行。

浏览器还有第二条路线：不自己实现协议，直接用 `QWebEngineView` 嵌入 Chromium 内核，把精力放在导航、多标签、地址栏同步上。两条路线解决的是不同问题，本文都给出。

另外一类误解关于导航：以为「后退」就是把上一个地址重新请求一遍。实际上内核维护着会话历史，后退通常直接取缓存，只有页面声明不可缓存或表单需要重提时才重新发起请求。这解释了为什么后退往往比首次打开快得多，也解释了为什么「后退后数据变旧」并不是 bug。

## 2. 核心概念

一个 URL 拆开之后，每个部分都决定了一步操作：

| 部分 | 示例 | 用途 |
| --- | --- | --- |
| scheme | `http`、`https` | 决定端口与是否加密 |
| host | `example.com` | 交给 DNS 解析成 IP |
| port | `8080` | 省略时按协议取 80 或 443 |
| path | `/a/b.html` | 放进请求行 |
| query | `?q=1` | 同样拼进请求行，需保持原样 |
| fragment | `#top` | **不会发给服务器**，只在本地定位 |

请求只有一行是必须的：`GET /a/b.html HTTP/1.1`。头部里唯一不可省略的是 `Host`——同一台服务器上可能挂着几十个站点，服务器靠它决定返回哪个；HTTP/1.1 规定缺少 `Host` 必须回 400。`Connection: close` 不是协议要求，而是给自己省事：它让服务器在响应后关闭连接，客户端就可以放心地「读到 EOF 为止」，不必猜长度。

响应的结构是：状态行、若干头部、一个空行、响应体。判断响应体在哪结束，只有三种合法方式：

| 方式 | 依据 | 客户端做法 |
| --- | --- | --- |
| 定长 | `Content-Length: N` | 读满 N 字节即结束 |
| 分块 | `Transfer-Encoding: chunked` | 按十六进制块长逐块读，直到 0 块 |
| 连接关闭 | 两者都没有，且 `Connection: close` | 读到 EOF 即结束 |

如果三者都没有、连接又是 keep-alive，客户端就无法判断结束位置——这是手写 HTTP 客户端最常见的死锁来源。

## 3. 工作原理

```mermaid
flowchart TD
    A["地址栏输入"] --> B["规范化 URL：缺协议补 http://"]
    B --> C["DNS 解析 host 得到 IP"]
    C --> D["TCP 连接 host:port，https 再加 TLS"]
    D --> E["发送 GET 请求行与 Host 头"]
    E --> F["读状态行与响应头"]
    F --> G{"响应体怎么定界"}
    G -- "Content-Length" --> H["读满指定字节"]
    G -- "chunked" --> I["按块长逐块读"]
    G -- "连接关闭" --> J["读到 EOF"]
    H --> K["按 charset 解码并渲染"]
    I --> K
    J --> K
```

1. **解析与规范化**：拆出 scheme、host、port、path。用户只输入 `example.com` 时补上 `http://`，否则 `urlsplit` 会把整个字符串当作路径。
2. **建连**：`socket.create_connection` 完成 TCP 三次握手；`https` 再套一层 `ssl`，此时才发送 HTTP 明文。
3. **发请求**：请求行 + 必需的头部 + 一个空行。空行是「头部结束」的唯一标志，少一个 `\r\n` 服务器就会一直等。
4. **定界响应体**：先解析头部，再按上表三种方式之一读完正文。
5. **解码与渲染**：按 `Content-Type` 里的 `charset` 解码；缺失时依次尝试 BOM、`<meta charset>`、UTF-8。

## 4. 动手实践

### 路线一：Socket 手写 HTTP 客户端

```python
import socket
import ssl
from urllib.parse import urljoin, urlsplit


def normalize(text: str) -> str:
    text = text.strip()
    if not text:
        raise ValueError("地址为空")
    if "://" not in text:
        text = "http://" + text  # 只输入域名时补默认协议
    return text


def split_response(raw: bytes):
    head, _, body = raw.partition(b"\r\n\r\n")
    lines = head.decode("iso-8859-1").split("\r\n")  # 头部按 latin-1 解，不会因非法字节抛异常
    status = int(lines[0].split(" ", 2)[1])
    headers = {}
    for line in lines[1:]:
        if not line:
            continue
        key, _, value = line.partition(":")
        headers[key.strip().lower()] = value.strip()
    if headers.get("transfer-encoding", "").lower() == "chunked":
        body = dechunk(body)
    return status, headers, body


def dechunk(body: bytes) -> bytes:
    out, pos = [], 0
    while True:
        eol = body.index(b"\r\n", pos)
        size = int(body[pos:eol].split(b";")[0], 16)  # 块长是十六进制，可能带扩展参数
        if size == 0:
            break
        start = eol + 2
        out.append(body[start:start + size])
        pos = start + size + 2  # 跳过块尾的 CRLF
    return b"".join(out)


def decode_body(headers, body: bytes) -> str:
    ctype = headers.get("content-type", "")
    charset = "utf-8"
    if "charset=" in ctype:
        charset = ctype.split("charset=", 1)[1].split(";")[0].strip()
    try:
        return body.decode(charset, errors="replace")
    except LookupError:  # 服务器写了一个不存在的字符集名
        return body.decode("utf-8", errors="replace")


def fetch(url: str, timeout: float = 5.0, max_redirects: int = 5):
    for _ in range(max_redirects + 1):
        parts = urlsplit(url)
        host = parts.hostname
        port = parts.port or (443 if parts.scheme == "https" else 80)
        path = parts.path or "/"
        if parts.query:
            path += "?" + parts.query

        request = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {host}\r\n"              # HTTP/1.1 唯一强制要求的头
            "User-Agent: mini-browser/1.0\r\n"
            "Accept: text/html,application/xhtml+xml\r\n"
            "Connection: close\r\n"          # 让服务器关连接，省去自己算长度
            "\r\n"
        ).encode("ascii")

        with socket.create_connection((host, port), timeout=timeout) as raw:
            conn = raw
            if parts.scheme == "https":
                ctx = ssl.create_default_context()  # 默认校验证书链与主机名
                conn = ctx.wrap_socket(raw, server_hostname=host)  # SNI 必须带
            with conn:
                conn.sendall(request)
                chunks = []
                while True:
                    buf = conn.recv(8192)
                    if not buf:
                        break  # 读到 EOF 就是响应结束
                    chunks.append(buf)

        status, headers, body = split_response(b"".join(chunks))
        if status in (301, 302, 303, 307, 308) and "location" in headers:
            url = urljoin(url, headers["location"])  # Location 可能是相对路径
            continue
        return url, status, headers, decode_body(headers, body)
    raise RuntimeError("重定向次数过多")


if __name__ == "__main__":
    import sys

    final_url, status, hdrs, text = fetch(normalize(sys.argv[1]))
    print(final_url, status, hdrs.get("content-type"))
    print(text[:500])
```

### 路线二：嵌入内核，只做导航

```python
# QtWebEngine 不在 PyQt5 主包里：pip install PyQtWebEngine
from PyQt5.QtCore import QUrl
from PyQt5.QtWidgets import QAction, QLineEdit, QMainWindow, QToolBar
from PyQt5.QtWebEngineWidgets import QWebEngineView


class Browser(QMainWindow):
    def __init__(self):
        super().__init__()
        self.view = QWebEngineView(self)
        self.setCentralWidget(self.view)

        bar = QToolBar("nav", self)
        self.addToolBar(bar)
        for text, slot in (("后退", self.view.back), ("前进", self.view.forward),
                           ("刷新", self.view.reload), ("停止", self.view.stop)):
            act = QAction(text, self)
            act.triggered.connect(slot)
            bar.addAction(act)

        self.urlbar = QLineEdit(self)
        self.urlbar.returnPressed.connect(self.navigate)
        bar.addWidget(self.urlbar)
        self.view.urlChanged.connect(self.sync_url)

    def navigate(self):
        text = self.urlbar.text().strip()
        if not text:
            return
        url = QUrl(text)
        if not url.scheme():
            url = QUrl("http://" + text)  # 补协议，否则内核会当成站内相对地址
        self.view.setUrl(url)

    def sync_url(self, url: QUrl):
        # 页面内部跳转、重定向之后，把真实地址回填地址栏
        self.urlbar.setText(url.toString())
        self.urlbar.setCursorPosition(0)
```

### 多标签与「新窗口」

标签页的关键是一个重写。页面里的 `target="_blank"` 链接或 `window.open()` 会触发 `QWebEngineView.createWindow`，默认返回 `None`，于是点了没反应。重写它、新建一个视图并加进 `QTabWidget`，标签页功能就有了：

```python
class TabbedView(QWebEngineView):
    def __init__(self, tabs: QTabWidget):
        super().__init__()
        self.tabs = tabs

    def createWindow(self, _type):
        view = TabbedView(self.tabs)   # 必须返回一个可用的 view，否则链接点不动
        self.tabs.addTab(view, "加载中")
        self.tabs.setCurrentWidget(view)
        view.titleChanged.connect(lambda t, v=view: self.tabs.setTabText(self.tabs.indexOf(v), t))
        return view
```

关闭标签时要注意内存：`removeTab` 只是把页面从界面上摘掉，视图对象如果没有其他引用，Python 的垃圾回收会处理；但正在播放媒体或持有下载任务的页面，最好显式 `deleteLater()`。

两条路线的分工很清楚：路线一负责「看懂协议」，能打印出每一行请求和响应头；路线二负责「做出可用的浏览器」，前进、后退、刷新、停止、多标签、Cookie、缓存都由内核处理。真实项目里通常是路线二，遇到诡异问题时用路线一或抓包去验证。

### 验证方法

```bash
python3 mini_browser.py example.com
# 与系统工具对照：状态码、Content-Type、Content-Length 应当一致
curl -sI http://example.com/ | head -5
```

能打印出状态行、`text/html` 和一段正文，说明「解析 → 建连 → 请求 → 定界 → 解码」整条链路正确。再故意去掉 `Host` 头重跑一次，多数服务器会返回 400，这就是 `Host` 存在的意义。

## 5. 常见误区与排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 服务器返回 400 Bad Request | 缺 `Host` 头，或请求行不是 `HTTP/1.1` | 补 `Host`，检查行尾必须是 `\r\n` |
| 头部读完了，正文一直读不到，程序卡住 | keep-alive 且响应体无 `Content-Length` | 加 `Connection: close`，或实现 chunked 解析 |
| 中文显示为乱码 | 一律按 UTF-8 解码 | 按 `Content-Type` 的 `charset` 解码，缺失时再猜 |
| 相对链接请求 404 | 用字符串拼接 `base + href` | 用 `urljoin(base, href)`，它能处理 `../` 与绝对路径 |
| 抓到 301 却显示空白页 | 没有跟随 `Location` | 跟随重定向，限制次数并检测循环 |
| `CERTIFICATE_VERIFY_FAILED` | 证书过期、自签名，或缺少根证书 | 修证书链或引入企业根证书，**不要** `verify_mode=CERT_NONE` |

## 6. 安全与合规

- **不要关闭 TLS 校验**。`ssl._create_unverified_context()` 或 `verify=False` 会让中间人攻击变得毫无门槛；遇到证书错误应该修证书，而不是关校验。
- **`QWebEngineView` 加载不可信页面要有隔离**。用独立 profile、禁用不需要的插件与下载，必要时放在低权限账户或容器里运行。
- **警惕 SSRF**。如果服务端提供「抓取用户输入的 URL」这类功能，必须限制协议（只允许 http/https）、解析后的目标地址（拒绝内网与回环）和重定向次数，否则它就成了打内网的跳板。
- **Cookie 与历史记录属于个人信息**。本地存储要限制权限，日志里不要打印完整 Cookie 和带 token 的 URL。

## 7. 自检

1. 为什么 `Host` 在 HTTP/1.1 里是强制的？没有它服务器无法区分什么？
2. `Connection: close` 解决的是哪一类解析难题？如果坚持用 keep-alive，客户端还要实现什么？
3. `Content-Length` 和 `chunked` 同时出现时，应该信哪个？
4. URL 里的 `#fragment` 为什么不会出现在请求行里？
5. 手写客户端跟随重定向时，为什么必须限制次数并检测循环？

## 8. 延伸阅读

- [01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/)：连接、超时与「读到 EOF」的语义
- [03-PyQt5网络应用界面开发](/posts/sdn/pyqt5-network-ui/)：把浏览器窗口接到事件循环上
- [06-网络嗅探与抓包编程](/posts/sdn/packet-sniffing-programming/)：亲眼确认请求行长什么样
- RFC 9110（HTTP 语义）、RFC 9112（HTTP/1.1 报文语法）
