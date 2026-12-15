---
title: "Nginx 配置笔记：虚拟主机、反向代理、HTTPS 与排错"
published: 2026-12-15
updated: 2026-12-15
description: "整理 Nginx 常用配置：虚拟主机、location、反向代理、WebSocket、负载均衡与 HTTPS，并附 502/504 等排错方法。"
image: ""
tags: ["Nginx", "反向代理", "HTTPS", "配置", "排错"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

这份笔记面向已经能启动 Nginx 的读者，按「能照做」的方式整理高频配置：静态站点与虚拟主机、location 匹配、反向代理、WebSocket、负载均衡、HTTPS，以及生产环境常见项和排错方法。所有域名统一使用 `example.com` 的子域，示例 IP 为文档地址；路径、证书和上游地址要按你的环境替换。学习顺序和阶段目标见 [Nginx 学习路线](/posts/knowledge/nginx-learning-roadmap/)。

## 配置结构与生效方式

Nginx 的配置是一个嵌套结构：

```text
main
 └── http
      └── server
            └── location
```

`http` 块里可以放多个 `server`，每个 `server` 通过 `listen` 和 `server_name` 匹配请求，`location` 再把 URI 分到不同处理方式。不同安装方式的配置文件位置不同：发行版包通常使用 `/etc/nginx/nginx.conf`，容器镜像中通常也是这个路径。修改前先确认改的是真正被加载的文件，例如容器场景下挂载进去的那一份。

改完配置后，先检查再重载：

```bash
sudo nginx -t              # 检查语法和部分路径
sudo nginx -s reload       # 通知正在运行的 Nginx 重载配置
sudo nginx -T | less       # 打印合并后的完整有效配置，适合确认 location 顺序
```

`nginx -t` 通过只代表配置能加载，不代表上游服务可达，也不代表 `server_name` 和 DNS 已对应正确。不同发行版可能用 `systemctl reload nginx` 管理服务；如果用 systemd，reload 前同样应先执行 `nginx -t`。

## 虚拟主机与静态站点

一个静态站点的最小配置：

```nginx
server {
    listen 80;
    server_name www.example.com;
    root /var/www/www.example.com;
    index index.html;
}
```

| 指令 | 作用 |
| --- | --- |
| `listen` | 监听的地址和端口 |
| `server_name` | 匹配的域名，可以有多个 |
| `root` | URI 对应的网站根目录 |
| `index` | 请求目录时默认返回的文件 |

多个域名各自使用一个 `server` 块。按需给站点单独配置日志，便于定位问题：

```nginx
server {
    listen 80;
    server_name www.example.com;
    root /var/www/www.example.com;
    index index.html;
    access_log /var/log/nginx/www.example.com.access.log;
    error_log  /var/log/nginx/www.example.com.error.log;
}

server {
    listen 80;
    server_name blog.example.com;
    root /var/www/blog.example.com;
    index index.html;
    access_log /var/log/nginx/blog.example.com.access.log;
}
```

同一个端口上，如果请求的 `Host` 不匹配任何 `server_name`，会交给该端口的默认 server。默认 server 通常是加载的第一个 `server`，也可以在 `listen 80 default_server;` 中显式指定。配置多个域名时，要同时检查 DNS 是否指向这台主机、防火墙是否放行端口，以及站点目录和 `index` 文件是否存在。

## location 的匹配顺序

`location` 决定一个 URI 交给哪段配置处理。常见修饰符如下：

| 写法 | 含义 |
| --- | --- |
| `location = /health` | 精确匹配，命中后立即采用 |
| `location ^~ /static/` | 前缀匹配，命中后不再检查正则 |
| `location ~ \.php$` | 正则匹配，区分大小写 |
| `location ~* \.css$` | 正则匹配，不区分大小写 |
| `location /api/` | 普通前缀匹配 |

实际选择顺序是：

1. `=` 精确匹配命中后立即结束。
2. 在所有普通前缀中找最长匹配，并先记住它；如果这个最长前缀带 `^~`，则不再检查正则。
3. 按配置文件中出现的顺序检查 `~` 和 `~*` 正则，第一个命中的即被采用。
4. 如果没有正则命中，使用第 2 步记住的最长前缀。

因此，「前缀越长越优先」只在普通前缀之间成立；正则一旦命中，会覆盖普通前缀（`^~` 除外）。排错时可以用 `sudo nginx -T` 查看最终生效的 location 顺序。能用普通前缀或精确匹配解决时，不要为了省事叠很多正则。

## 反向代理

反向代理把请求转发给另一个服务。下面的配置把 `api.example.com` 的所有请求转给本机 8000 端口：

```nginx
server {
    listen 80;
    server_name api.example.com;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

这些头的用途：

- `Host`：保留原始访问域名，避免后端生成错误的绝对 URL 或重定向。
- `X-Real-IP`、`X-Forwarded-For`：把客户端地址传给后端；`$proxy_add_x_forwarded_for` 会在已有的 `X-Forwarded-For` 后追加。
- `X-Forwarded-Proto`：告诉后端原始请求是 HTTP 还是 HTTPS。

只在 Nginx 是你信任的第一层入口时采信这些头；如果前面还有 CDN 或另一层代理，需要明确哪一层负责设置和清理它们，不要无条件相信客户端自带的 `X-Forwarded-For`。

`proxy_pass` 末尾是否带斜杠会改变转发的路径。对 `location /api/` 来说，请求 `/api/users` 时：

| `proxy_pass` 写法 | 上游收到的路径 |
| --- | --- |
| `http://127.0.0.1:8000` | `/api/users`（保留原来的 URI） |
| `http://127.0.0.1:8000/` | `/users`（把匹配到的 `/api/` 替换为 `/`） |

改完路径后，用 `curl -v` 看实际请求和响应，比只盯着配置猜更快。如果 Nginx 和上游都在 Docker Compose 中，`127.0.0.1` 指的是 Nginx 容器自身，应改用同一网络中的服务名，例如 `proxy_pass http://api:8000;`。

### WebSocket 代理

WebSocket 需要 HTTP/1.1 的升级头：

```nginx
location /ws/ {
    proxy_pass http://127.0.0.1:8000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
}
```

长连接可能因空闲被代理关闭，应按实际业务设置读取超时，并结合后端的 Ping/Pong 或心跳机制。排错时分别检查：握手请求的响应状态是不是 101、`Upgrade` 头是否传到上游、连接是被哪一层断开。

## 负载均衡

把多个后端放进 `upstream`，再由 `proxy_pass` 指向这个 upstream：

```nginx
upstream app_backend {
    # ip_hash;          # 与 least_conn 二选一；按客户端 IP 保持会话
    least_conn;         # 优先发给当前连接较少的后端

    server 127.0.0.1:8000 weight=2;
    server 127.0.0.1:8001;
}

server {
    listen 80;
    server_name api.example.com;

    location / {
        proxy_pass http://app_backend;
    }
}
```

| 方式 | 说明 |
| --- | --- |
| 默认轮询 | 不写方法时按顺序轮流分发 |
| `weight` | 给某个后端分配更大的权重，上例中 8000 与 8001 的权重是 2:1 |
| `ip_hash` | 按客户端 IP 做哈希，让同一 IP 尽量落到同一后端 |
| `least_conn` | 优先选择当前连接数较少的后端 |

`ip_hash` 依赖客户端 IP 的稳定性。经过 NAT、CDN 或多层代理时，Nginx 看到的地址可能都是代理地址，会话保持会失效或分布不均；应用最好把会话放在 Redis 等共享存储里，而不是只依赖某个后端的内存会话。

## HTTPS 与证书

启用 HTTPS 需要证书和私钥，并把 HTTP 请求跳转到 HTTPS。以下示例使用 Let's Encrypt 风格的证书路径，实际路径按签发位置替换：

```nginx
server {
    listen 80;
    server_name www.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name www.example.com;

    ssl_certificate     /etc/letsencrypt/live/www.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/www.example.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    root /var/www/www.example.com;
    index index.html;
}
```

`ssl_certificate` 通常应使用包含中间证书的 `fullchain.pem`，`ssl_certificate_key` 是私钥，只给 Nginx 运行账号最小必要权限。让 80 端口的请求跳转到 HTTPS 后，确认跳转目标使用的是用户实际访问的域名；如果有多个域名，可以按域名分别写跳转，或谨慎使用共享的 `server` 配置。

使用 Certbot 的常见流程：

```bash
sudo certbot --nginx -d www.example.com
sudo certbot renew --dry-run
```

如果 Certbot 自动修改配置不适合现有结构，可以用 `certbot certonly` 只申请证书，再把证书路径填进上面的 server 块。无论哪种方式，续期成功后都需要让 Nginx 重新加载配置；续期命令在 issue、部署或定时任务中的调用方式取决于安装来源，应以你所用发行版和 Certbot 的官方说明为准。

## 生产环境常用配置

### gzip 压缩

```nginx
gzip on;
gzip_types text/plain text/css application/json application/javascript application/xml;
gzip_min_length 1024;
```

`gzip_types` 只列需要压缩的响应类型；像图片、视频等已经压缩过的格式无需再压缩。`gzip` 和 `gzip_types` 通常写在 `http` 上下文。压缩会消耗 CPU，建议结合实际响应 Body 大小观察效果。

### 静态资源缓存

```nginx
location ~* \.(css|js|png|jpg|jpeg|gif|svg|woff2)$ {
    expires 30d;
}
```

`expires` 会让浏览器在一段时间内复用静态资源；文件名带内容哈希时可以使用更长的缓存时间，HTML 等会变化的入口文件则应短缓存或不缓存。先在开发者工具中确认响应头，再决定缓存时长。

### 限流与防刷

```nginx
# http 块内：定义按客户端 IP 划分的共享内存区和速率
limit_req_zone $binary_remote_addr zone=api_limit:10m rate=10r/s;

# server 或 location 内：应用限制
limit_req zone=api_limit burst=20 nodelay;
```

`limit_req_zone` 只能写在 `http` 中。`rate` 是平均速率，`burst` 给短时突发留出余量，`nodelay` 决定是否立即处理排队中的请求。默认超过限制返回 503，需要 429 时可以配置 `limit_req_status 429;`。基于 IP 的限流会误伤共享出口 IP 的用户，所以它只是基础防护；还要结合认证、应用层风控和日志监控，而不是以为加上限流就安全了。

### CORS

```nginx
location /api/ {
    add_header Access-Control-Allow-Origin "https://www.example.com" always;
    add_header Access-Control-Allow-Methods "GET, POST, OPTIONS" always;
    add_header Access-Control-Allow-Headers "Content-Type, Authorization" always;

    if ($request_method = OPTIONS) {
        return 204;
    }

    proxy_pass http://app_backend;
}
```

`Access-Control-Allow-Origin` 要写成明确的源，而不是在需要携带 Cookie 时使用 `*`。如果 `OPTIONS` 预检由后端处理，也可以把它代理给后端。CORS 是浏览器侧的跨域策略，不是身份认证或访问控制。

### 大文件上传

`client_max_body_size` 默认是 1m，超过会返回 413。它可以在 `http`、`server` 或 `location` 中设置，例如：

```nginx
client_max_body_size 100m;
```

客户端和 Nginx 之间通常还有应用框架、超时设置和磁盘空间等限制，别只改这一项。上传接口也可以单独放在一个 `location` 中，只对需要的路径放宽大小限制。

## 日志与故障排查

Nginx 最常用的两块日志是 `access.log` 和 `error.log`。`access.log` 记录每个请求的来源、状态码、路径和耗时等；`error.log` 记录配置加载、上游连接和超时的原因。可以在 `log_format` 中加入 `$request_time`、`$upstream_response_time`、`$upstream_status`，从而区分是客户端慢、Nginx 慢还是上游慢。

常用的检查顺序：

```bash
sudo nginx -t
sudo nginx -T | less
sudo tail -f /var/log/nginx/error.log
curl -I http://www.example.com/
curl -v https://www.example.com/
sudo ss -tlnp
sudo ss -tnp
sudo tcpdump -ni any port 443
```

DNS 还没生效、或不想改本地 hosts 时，可以用 `curl --resolve` 把域名指向测试服务器，例如：

```bash
curl -v --resolve www.example.com:443:203.0.113.10 https://www.example.com/
```

`203.0.113.10` 是 RFC 5737 的文档地址，只作为示例。抓包命令只应在你有权限排查的主机上执行。

| 现象 | 常见原因 | 先查什么 |
| --- | --- | --- |
| 403 Forbidden | 站点目录或文件权限不足、`index` 文件不存在、目录没有执行/遍历权限 | `error.log` 中的 `Permission denied`；用 `namei -l` 看路径权限，核对 `index` 和文件属主 |
| 404 Not Found | `root` 指错、请求路径不存在、location/rewrite 改写了 URI | `nginx -T` 里的 `root` 和 `location`；确认磁盘上文件实际路径 |
| 502 Bad Gateway | 上游没启动、地址或端口写错、上游返回了无效响应、容器网络不通 | `error.log` 中连接被拒绝等错误；从 Nginx 主机 `curl` 上游；检查 Docker 服务名与端口 |
| 504 Gateway Timeout | 上游响应太慢、超时设置过短、后端阻塞 | `error.log` 是否写 `upstream timed out`；看后端日志和耗时，不要只盲目增大 `proxy_read_timeout` |
| 413 Request Entity Too Large | 请求体超过 `client_max_body_size` | 根据上传需求调整对应 server/location 的限制，并核对后端限制 |
| 修改后不生效 | 配置语法错误导致重载失败，或改的不是正在加载的文件 | 重新执行 `nginx -t`，确认改的是当前实际使用的配置和容器挂载文件 |
| Nginx 启动失败 | 端口被占用、语法错误、证书文件不可读、上游域名解析失败 | `nginx -t` 的输出、`ss -tlnp`、`error.log` |
| 重定向循环 | 代理没有传 `Host` / `X-Forwarded-Proto`，后端仍认为自己在 HTTP 上；Cookie 域或安全设置不一致 | 用 `curl -v` 看 301/302 链；核对代理头和应用的信任代理配置 |

排错时先确认「请求有没有到达 Nginx」「有没有到达上游」，再判断是配置问题还是后端问题。`error.log` 通常比浏览器上的错误页给出更多线索；临时调高 `error_log` 级别时，排查结束后记得恢复，避免日志量和磁盘开销过大。

## 容器场景的注意事项

在 Docker Compose 中，Nginx 通过服务名访问同一网络中的容器，例如：

```nginx
location / {
    proxy_pass http://api:8000;
}
```

这里 `api` 是 Compose 里的服务名，不是 `127.0.0.1`。`depends_on` 只能表达启动顺序，不能保证上游已经就绪，通常还需要健康检查和足够的重试。Nginx 配置和证书要通过 volume 挂载进容器；修改宿主机上的文件后，要在容器内执行 `nginx -t` 并 reload，确认容器实际读取的是新文件。

更完整的 Compose 拓扑和学习阶段见 [Nginx 学习路线](/posts/knowledge/nginx-learning-roadmap/)。

## 参考资料

- [Nginx Beginner's Guide](https://nginx.org/en/docs/beginners_guide.html)
- [Alphabetical index of directives](https://nginx.org/en/docs/dirindex.html)
- [nginxconfig.io](https://nginxconfig.io/)
- [NGINX 中文社区（nginx.org.cn）](https://www.nginx.org.cn)
