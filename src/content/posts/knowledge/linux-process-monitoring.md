---
title: "Linux 进程管理与系统监控：从 ps、top 到负载与端口排查"
published: 2026-12-15
updated: 2026-12-15
description: "梳理进程状态与生命周期，讲清 ps、top、htop、信号与 nice 的用法，并给出负载、内存、磁盘 I/O 和端口占用的排查命令。"
image: ""
tags: ["Linux", "进程管理", "系统监控", "性能排查", "运维"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

进程和系统监控要解决两类问题：一是「这个服务还在不在、为什么退出」，二是「机器为什么变慢」。前者关心进程状态、父子关系和信号，后者关心 CPU、内存、磁盘 I/O、网络与内核日志。

本文先解释进程与线程、状态和信号，再整理常用观测命令，最后用几个常见故障串起排查顺序。示例中的 `demo` 用户仅作演示。文件系统和权限相关问题可参考 [Linux 文件系统与权限管理](/posts/knowledge/linux-filesystem-permissions/)。

## 进程基础概念

**进程（Process）** 是程序的一次执行实例，也是系统分配资源的基本单位。Linux 内核以任务（task）为单位调度，线程是进程内可被调度的执行单元。

| 概念 | 说明 |
| --- | --- |
| 程序 | 磁盘上的静态文件（二进制或脚本） |
| 进程 | 加载到内存中正在运行的程序的实例 |
| PID | Process ID，进程唯一标识号 |
| PPID | Parent Process ID，父进程 ID |
| 线程 | 进程内的轻量级执行单元（LWP） |

### 进程状态

```text
R (Running)               正在运行或可运行（在运行队列中）
S (Sleeping)              可中断睡眠，等待某个事件
D (Uninterruptible Sleep) 不可中断睡眠，通常是在等待 I/O
T (Stopped)               已停止（收到 SIGSTOP / SIGTSTP）
Z (Zombie)                僵尸进程：已退出但未被父进程回收
I (Idle)                  空闲的内核线程
```

**僵尸进程**并不在执行代码：子进程已经终止，但父进程没有调用 `wait()` 获取退出状态，进程表项因此残留。少量僵尸通常是短暂现象；大量持续存在时，应排查父进程是否忘记回收。

按与终端和启动方式的关系，进程还可以分为前台进程、后台进程和守护进程：前台进程占用终端并等待交互；后台进程在后台运行（命令后加 `&`）；守护进程通常是 systemd 等在后台管理的服务。

## 查看与查找进程

### `ps`：进程快照

```bash
ps aux                                        # 所有进程（BSD 风格）
ps -ef                                        # 所有进程（标准风格）
ps -eo pid,ppid,cmd,%mem,%cpu --sort=-%mem    # 自定义字段并按内存排序
```

`ps aux` 的常见字段：

```text
USER       PID  %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND
root         1   0.0  0.3 168256 13700 ?        Ss   Jul10   0:05 /sbin/init
demo      1234   0.2  1.5 785432 61200 ?        Sl   Jul10   0:12 python3 app.py
```

| 字段 | 含义 |
| --- | --- |
| USER | 进程所有者 |
| PID | 进程 ID |
| %CPU | CPU 使用率 |
| %MEM | 内存使用率 |
| VSZ | 虚拟内存大小（KB） |
| RSS | 常驻物理内存大小（KB） |
| TTY | 关联终端；`?` 表示没有终端，常见于守护进程 |
| STAT | 进程状态，附加字符可表示会话首进程、多线程等 |
| START | 启动时间 |
| TIME | 累计占用 CPU 的时间 |
| COMMAND | 命令名和参数 |

### `top`：实时监控

```bash
top                       # 交互式监控
top -u demo               # 只看 demo 用户的进程
top -p 1234,5678          # 只看指定 PID
```

进入 `top` 后的常用按键：

| 按键 | 功能 |
| --- | --- |
| `1` | 展开或折叠每个 CPU 核心的使用情况 |
| `P` | 按 CPU 使用率排序 |
| `M` | 按内存使用率排序 |
| `k` | 向指定进程发送信号（会提示输入 PID 和信号） |
| `r` | 调整进程的 nice 值（renice） |
| `u` | 筛选特定用户 |
| `c` | 显示完整命令行 |
| `H` | 切换线程视图 |
| `q` | 退出 |

### `htop`：更直观的增强版

```bash
sudo apt install htop      # Debian/Ubuntu
sudo dnf install htop      # Fedora/RHEL

htop
```

`htop` 相比 `top` 的优势是彩色界面、可上下左右滚动、支持鼠标操作，以及树形视图（F5）和过滤/搜索（F3/F4）。

### `pgrep` / `pkill`：按名称查找与终止

```bash
pgrep nginx                # 查找 nginx 的 PID
pgrep -u demo              # 查找指定用户的进程
pgrep -f "python.*server"  # 按完整命令行匹配

pkill nginx                # 向所有 nginx 进程发送 TERM
pkill -9 -f "my_script"    # 强制杀死匹配的进程
pkill -u demo              # 杀死 demo 的所有进程（慎用）
```

`pkill` 的匹配范围可能比你预想的大。特别是 `pkill -u` 会结束该用户的全部进程，可能包括当前会话；执行前用 `pgrep` 确认匹配结果，并优先发送 `SIGTERM`。

## 作业控制与信号

### 前后台作业

```bash
command &                  # 放到后台
nohup command &            # 忽略 SIGHUP，退出终端后仍继续运行
nohup python train.py > output.log 2>&1 &

Ctrl + Z                   # 暂停当前前台进程
jobs                       # 查看后台作业
bg %1                      # 让作业 1 在后台继续
fg %1                      # 把作业 1 调回前台
kill %1                    # 终止后台作业
disown                     # 将作业从当前 shell 的作业表中移除
```

`nohup` 只处理 `SIGHUP`，并不是完整的进程守护方案；长期运行的服务应交给 systemd、容器编排或其他进程管理器。`disown` 只是不再由当前 shell 管理该作业，不能保证所有断线场景下进程都可靠存活。

### `kill`：发送信号

```bash
kill -l                   # 列出所有信号
kill -15 PID              # 优雅终止（SIGTERM，默认）
kill -9 PID               # 强制终止（SIGKILL，无法捕获）
kill -2 PID               # 中断（SIGINT，类似 Ctrl+C）
kill -1 PID               # 重载配置（SIGHUP，常见于 nginx、sshd）
kill -19 PID              # 暂停（SIGSTOP）
kill -18 PID              # 继续（SIGCONT）
```

| 信号 | 编号 | 典型用途 |
| --- | --- | --- |
| SIGHUP | 1 | 重新加载配置，或终端断开 |
| SIGINT | 2 | 中断当前程序 |
| SIGKILL | 9 | 立即强制终止，进程无法捕获或忽略 |
| SIGTERM | 15 | 请求进程优雅清理后退出 |
| SIGSTOP | 19 | 暂停进程，无法捕获 |
| SIGCONT | 18 | 继续被暂停的进程 |

发送信号的原则是：先用 `SIGTERM`（`-15`）让进程有机会清理、保存和关闭连接，不行再考虑 `SIGKILL`（`-9`）。强制终止可能导致临时文件残留或数据未落盘。信号编号在不同架构上可能有差异，脚本中优先写信号名。

## 进程优先级：nice 与 renice

Linux 用 **nice 值**影响进程获得 CPU 的权重，取值范围是 `-20` 到 `19`。数值越低，nice 值越小，优先级越高；`0` 是默认值。

```bash
nice -n 10 ./slow_task &          # 启动时设置为低优先级
sudo nice -n -20 ./urgent_task &  # 负数需要 root 权限

renice -n -5 -p 1234              # 运行时调整，改为 -5 需要适当权限
renice -n 10 -u demo              # 调整 demo 用户的所有进程

ps -eo pid,ni,cmd                 # 查看 nice 值
top                               # 看 NI 列
```

普通用户只能调高 nice 值（降低优先级），调低到负数通常需要 root 或相应权限。`nice` 是调度权重而不是实时优先级保证；对延迟敏感的服务还应考虑 CPU 隔离、实时调度策略或容器资源限制。

## 进程的创建与回收

### fork、exec 与 wait

```text
fork()  → 复制当前进程，创建子进程
exec()  → 用新程序替换当前进程的内存映像
wait()  → 父进程等待子进程结束并回收资源
```

以在 shell 中执行 `ls` 为例：

1. shell 调用 `fork()` 创建子进程；
2. 子进程调用 `exec()` 加载 `/usr/bin/ls`；
3. `ls` 执行结束后通过 `exit()` 通知父进程；
4. 父进程通过 `wait()` 回收子进程。

### 孤儿进程与僵尸进程

- **孤儿进程**：父进程先于子进程退出，子进程通常由 PID 1（或启用了 subreaper 的祖先进程）收养并继续运行。
- **僵尸进程**：子进程已退出，但父进程尚未调用 `wait()` 回收，进程表项仍然存在。

查看僵尸进程：

```bash
ps -eo pid,ppid,stat,cmd | awk '$3 ~ /^Z/'
top                       # 顶部摘要中也会显示 zombie 计数
```

清理僵尸进程的思路是让父进程回收子进程，而不是直接对僵尸发信号。因为僵尸已经退出，`kill -9` 对它无效。可以按以下顺序处理：

1. 修复或重启父进程，使其调用 `wait()`；这是根本解决办法。
2. 让父进程退出（例如 `kill -15 <parent_pid>`），子进程会被 init 或 subreaper 收养并回收；但这可能中断服务，应评估影响。
3. 向父进程发送 `SIGCHLD`（常见编号 17），前提是父进程有相应的处理逻辑；不能保证对所有程序有效。
4. 重启机器是最后手段，不建议作为常规操作。

## 系统监控

### 系统负载

```bash
uptime
# 输出示例：10:00:00 up 10 days, 3 users, load average: 0.75, 0.60, 0.50
```

三个 load average 数字通常分别表示最近 1、5、15 分钟的平均值。粗略判断时，可以把单核的 1 当作一个参考单位：4 核机器上持续接近 4 说明 CPU 基本跑满，持续明显大于 4 说明有任务在排队。但 load 不只统计 CPU 使用率，还包含处于不可中断睡眠（D）的任务，因此磁盘 I/O 卡住时也可能出现高 load。

所以不要只凭「load 低于核数」下结论，应结合 `top` 里的 `%us`、`%sy`、`%wa`，以及 `vmstat`、`iostat` 判断瓶颈在 CPU、内存还是 I/O。短时间的负载尖峰也未必代表故障。

```bash
nproc                              # 逻辑 CPU 数量
lscpu                              # 详细 CPU 信息
grep 'model name' /proc/cpuinfo    # CPU 型号
```

### 内存：`free`

```bash
free -h       # 人类可读格式
free -w -h    # 宽格式，分别显示 buffers 和 cache
```

输出示例：

```text
              total        used        free      shared  buff/cache   available
Mem:            15G        4.2G        6.3G        456M        5.1G        10G
Swap:          2.0G        128M        1.9G
```

| 字段 | 含义 |
| --- | --- |
| total | 总内存 |
| used | 已使用的内存（不同 procps 版本的统计口径略有差异） |
| free | 完全未使用的内存 |
| shared | tmpfs 等共享内存 |
| buff/cache | 内核缓冲区与页缓存，其中大部分可被回收 |
| available | 估算的可供新程序使用的内存（不包含 swap），最值得关注 |

Linux 会用空闲内存做磁盘缓存，`buff/cache` 高并不等于内存泄漏；判断是否真的紧缺要看 `available` 以及是否开始频繁使用 swap、触发 OOM。`free` 反映的是瞬时快照，需要趋势时看监控系统或 `/proc/meminfo`。

### 磁盘 I/O：`iostat` 与 `iotop`

```bash
sudo apt install sysstat    # 提供 iostat

iostat -x 1                 # 每 1 秒刷新扩展统计
iostat -x 1 5               # 每 1 秒刷新，共 5 次

sudo iotop                 # 查看各进程的 I/O，通常需要 root
sudo iotop -o              # 只显示活跃的 I/O 进程
```

`iostat -x` 可以重点看 `%util`、`await`、`r/s`、`w/s` 等列；`await` 升高、`%util` 接近饱和时，再结合 `iotop -o` 找到具体进程。

### 网络与端口

```bash
ss -tuln                   # 查看监听端口，netstat 的替代
ss -tup                    # 查看 TCP/UDP 连接及关联进程
ss -s                      # 连接统计

sudo nload                 # 按网卡显示实时流量
sudo iftop                 # 实时带宽监控

ip addr                    # 查看地址，ifconfig 的替代
ip link                    # 查看链路状态
```

### `/proc`：内核提供的窗口

`/proc` 是虚拟文件系统，内核的实时信息通过它暴露给用户空间：

```text
/proc/cpuinfo           CPU 详细信息
/proc/meminfo           内存详细信息
/proc/loadavg           系统负载
/proc/uptime            运行时间
/proc/version           内核版本
/proc/PID/              每个进程对应一个目录
/proc/PID/cmdline       进程的完整命令行
/proc/PID/status        进程状态、内存等信息
/proc/PID/fd/           进程打开的文件描述符
/proc/PID/environ       进程的环境变量
```

例如：

```bash
cat /proc/loadavg
ls -l /proc/$(pgrep -o nginx)/fd/     # 查看最老的那个 nginx 进程打开的文件
tr '\0' '\n' < /proc/1234/environ     # 1234 为示例 PID；环境变量以 NUL 分隔
```

读取其他用户进程的 `environ`、`fd` 等可能被权限拒绝；这些文件是内核生成的实时视图，不是普通文件。

### 内核日志：`dmesg`

```bash
dmesg                          # 所有内核日志
dmesg -T                       # 人类可读时间戳
dmesg | tail -20               # 最新 20 条
dmesg -w                       # 实时跟踪
dmesg | grep -i error           # 搜索错误
dmesg | grep "Out of memory"   # 查找 OOM Killer 记录
dmesg | grep "segfault"        # 查找段错误
```

`dmesg` 的内容可能受内核参数限制而只对 root 可见。带 `-T` 的时间是内核的转换结果，在长时间运行或休眠场景下可能与挂钟时间有偏差，必要时用 `journalctl -k` 等系统日志交叉验证。

## 常见故障的排查顺序

### CPU 负载过高

```bash
# 1. 看负载和运行时间
uptime

# 2. 找到 CPU 占用高的进程
top -bn1 | head -20
ps -eo pid,%cpu,%mem,cmd --sort=-%cpu | head -10

# 3. 如果是某个进程，查看它的线程
top -H -p <PID>

# 4. 观察上下文切换
vmstat 1 5
# cs 列过高时，可能是锁竞争、线程过多或频繁唤醒

# 5. 查看 I/O 等待
iostat -x 1
# %iowait 高时，磁盘可能是瓶颈

# 6. 查看网络连接概况
ss -s
```

### 内存不足

```bash
free -h
cat /proc/meminfo

ps -eo pid,%mem,rss,cmd --sort=-%mem | head -15

dmesg -T | grep -i "out of memory"
dmesg -T | grep -i "killed process"

swapon --show
```

如果 `dmesg` 中出现 OOM Killer 记录，说明系统曾因内存不足杀死进程；还需确认是业务正常增长、进程内存泄漏，还是容器或缓存没有设置上限。

### 端口被占用

```bash
sudo ss -tlnp | grep :8080   # 查看谁在监听 8080
sudo lsof -i :8080           # 另一种方式

# 确认需要释放该端口后，先尝试优雅终止
kill -15 <PID>
```

`ss` 的 `-p` 选项通常需要 root 才能显示进程名；如果只看到监听而看不到进程，先确认权限。

## 常用命令速查表

| 命令 | 用途 | 常用参数 |
| --- | --- | --- |
| `ps` | 进程快照 | `aux`、`-ef`、`-eo pid,cmd` |
| `top` | 实时进程监控 | `-u user`、`-p PID`、`-H` |
| `htop` | 增强版 top | 交互式，F5 树形视图 |
| `pgrep` | 按名称查 PID | `-u user`、`-f pattern` |
| `pkill` | 按名称发送信号 | `-9`、`-f` |
| `kill` | 发送信号 | `-15`、`-9`、`-1` |
| `nice` | 以指定优先级启动 | `nice -n 10 cmd` |
| `renice` | 修改已有进程优先级 | `renice -n -5 -p PID` |
| `uptime` | 负载和运行时间 | — |
| `free` | 内存使用 | `-h`、`-w` |
| `iostat` | 磁盘 I/O | `-x 1` |
| `ss` | socket 统计 | `-tuln`、`-tup` |
| `dmesg` | 内核日志 | `-T`、`-w` |
| `vmstat` | 系统综合统计 | `1 5`（每 1 秒，共 5 次） |
| `lsof` | 查看打开的文件和端口 | `-i :port`、`-u user` |
| `lscpu` | CPU 信息 | — |

## 参考与延伸

- `man ps`、`man top`、`man kill`、`man nice`
- [Linux 内核管理文档](https://www.kernel.org/doc/html/latest/admin-guide/index.html)
- 相关阅读：[Linux 文件系统与权限管理](/posts/knowledge/linux-filesystem-permissions/)
