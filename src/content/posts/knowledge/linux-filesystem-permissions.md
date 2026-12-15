---
title: "Linux 文件系统与权限管理：FHS、chmod、用户组与 ACL"
published: 2026-12-15
updated: 2026-12-15
description: "从 FHS 目录结构讲到 chmod、chown、用户组、umask、SUID 与 ACL，结合 demo 示例说明权限判断、路径排查与安全配置。"
image: ""
tags: ["Linux", "文件系统", "权限管理", "FHS", "运维"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

Linux 上大量「服务起不来」「能读不能写」「SSH 拒绝私钥」的问题，最终都落在文件系统路径和权限位上。理解目录职责、权限位的判断顺序、属主与属组的继承规则，比背命令更重要。

文中的 `demo` 用户、`/home/demo`、用户与组记录以及命令输出都只用于演示，请替换为你的实际账号和路径。进程与系统资源相关的内容可参考 [Linux 进程管理与系统监控](/posts/knowledge/linux-process-monitoring/)。

## FHS：Linux 目录结构的约定

FHS（Filesystem Hierarchy Standard）定义了 Linux 文件系统各目录的用途。它不强制每个发行版完全相同，但主流发行版的目录布局大体遵循这套约定。

| 目录 | 用途 | 说明 |
| --- | --- | --- |
| `/` | 根目录 | 整个文件系统的起点 |
| `/bin` | 用户命令 | 常用命令（`ls`、`cp`、`mv` 等）；现代发行版通常是指向 `/usr/bin` 的符号链接 |
| `/sbin` | 系统管理命令 | 系统管理员使用的命令（`fdisk`、`fsck` 等） |
| `/etc` | 配置文件 | 系统和服务的静态配置通常放在这里 |
| `/home` | 普通用户家目录 | 每个用户一个目录，例如 `/home/demo` |
| `/root` | root 用户家目录 | 超级管理员的家目录 |
| `/var` | 可变数据 | 日志（`/var/log`）、缓存（`/var/cache`）、数据库等 |
| `/tmp` | 临时文件 | 重启后通常会被清理 |
| `/usr` | 共享的系统资源 | `/usr/bin`、`/usr/lib`、`/usr/share` 等 |
| `/opt` | 可选软件包 | 第三方软件的独立安装目录 |
| `/mnt` | 临时挂载点 | 手动挂载文件系统 |
| `/media` | 可移除媒体 | 自动挂载的 USB、光盘等 |
| `/proc` | 进程虚拟文件系统 | 内核和进程信息的窗口，位于内存中 |
| `/sys` | 系统虚拟文件系统 | 设备和内核对象信息，位于内存中 |
| `/dev` | 设备文件 | 磁盘、终端等设备文件 |
| `/boot` | 引导文件 | 内核、initrd 等启动所需文件 |
| `/lib` | 库文件 | 共享库和内核模块；UsrMerge 后通常指向 `/usr/lib` |

一个常见的目录树大致如下：

```text
/
├── bin -> usr/bin
├── sbin -> usr/sbin
├── boot/
├── dev/
├── etc/
│   ├── nginx/
│   ├── ssh/
│   └── systemd/
├── home/
│   └── demo/
├── root/
├── run/
├── tmp/
├── usr/
│   ├── bin/
│   ├── lib/
│   └── share/
├── var/
│   ├── log/
│   └── www/
├── proc/
├── sys/
├── mnt/
├── media/
└── opt/
```

现代发行版（如 Fedora、Ubuntu）趋向于把 `/bin`、`/sbin`、`/lib` 作为 `/usr` 下对应目录的符号链接，这种布局称为 **UsrMerge**。另外，`/proc`、`/sys`、`/dev` 是内核呈现的虚拟文件系统，并不占用普通磁盘目录。

## 基本权限模型

Linux 为每个文件和目录保存三组权限，分别对应三类用户：

| 类别 | 标识 | 说明 |
| --- | --- | --- |
| User（u） | 文件所有者 | 创建文件的用户，之后可通过 `chown` 修改 |
| Group（g） | 所属组 | 文件所属的用户组 |
| Others（o） | 其他用户 | 既不是所有者、也不在所属组中的用户 |

每种身份有读、写、执行三种权限：

| 权限 | 符号 | 数值 | 对文件的意义 | 对目录的意义 |
| --- | --- | --- | --- | --- |
| 读取 | `r` | 4 | 查看文件内容 | 列出目录内容（`ls`） |
| 写入 | `w` | 2 | 修改文件内容 | 在目录中创建、删除、重命名文件 |
| 执行 | `x` | 1 | 把文件当作程序或脚本执行 | 进入目录（`cd`）或访问其中的文件 |

目录的 `x` 权限很容易被忽略：即使目录有 `r` 能列出文件名，没有 `x` 也进不去，也读不到文件内容。

### 用 `ls -l` 读权限

```bash
$ ls -l
-rw-r--r--  1 demo demo 1234 Jul 11 10:00 file.txt
drwxr-xr-x  2 demo demo   64 Jul 11 10:00 mydir/
```

每行开头的 10 个字符，第 1 位是文件类型，后面每 3 位一组：

| 位置 | 示例 | 含义 |
| --- | --- | --- |
| 第 1 位 | `-` | 普通文件；`d` 是目录，`l` 是符号链接，`c` 是字符设备，`b` 是块设备 |
| 第 2–4 位 | `rwx` | 所有者权限 |
| 第 5–7 位 | `r-x` | 所属组权限 |
| 第 8–10 位 | `r--` | 其他用户权限 |

权限组里的 `-` 表示没有该权限。后面的 `demo demo` 分别是所有者和所属组，再往后是大小、修改时间和文件名。

### 用 `chmod` 修改权限

符号模式按「对象 + 操作 + 权限」书写：

```bash
chmod u+x file.sh       # 给所有者添加执行权限
chmod g-w file.txt      # 移除所属组的写入权限
chmod o=r file.txt      # 把其他用户设为只读
chmod u+rwx,g+rx,o-rwx script.sh   # 组合设置
chmod a+x file.sh       # 给 u、g、o 全部添加执行权限
```

数字模式把三组权限写成三位八进制数，每一位是 4（读）、2（写）、1（执行）之和：

| 数值 | 权限 | 说明 |
| --- | --- | --- |
| 7 | rwx | 读、写、执行 |
| 6 | rw- | 读、写 |
| 5 | r-x | 读、执行 |
| 4 | r-- | 只读 |
| 3 | -wx | 写、执行 |
| 2 | -w- | 只写 |
| 1 | --x | 只执行 |
| 0 | --- | 无权限 |

```bash
chmod 755 script.sh     # rwxr-xr-x
chmod 644 file.txt      # rw-r--r--
chmod 700 private/      # rwx------
chmod 777 file.txt      # rwxrwxrwx，极不安全，避免使用
```

常见组合及其用途：

- `644`：普通文件，所有者可读写，其他人只读。
- `755`：可执行文件或目录，所有者有全部权限，其他人可读、可执行。
- `700`：私密文件或目录。
- `600`：SSH 私钥等敏感文件。
- `400`：只读配置文件。

递归修改时，可以用大写 `X` 区分文件与目录：它只对目录，或已经有某个执行位的文件添加执行权限，避免把普通文本文件也变成可执行文件。

```bash
chmod -R 755 directory/              # 递归修改，简单但需要确认没有误伤普通文件
chmod -R u+rwX,go+rX directory/      # 所有者可读写；目录和已有执行位的文件才加 x
```

### 修改所有者和所属组

```bash
chown user file.txt                    # 修改文件所有者
chown user:group file.txt              # 同时修改所有者和所属组
chown :group file.txt                  # 只修改所属组
chown -R user:group directory/         # 递归修改

chgrp group file.txt                   # 只修改所属组
chgrp -R group directory/              # 递归修改
```

递归修改目录前，先用 `ls -lR` 或 `find` 确认目标范围，避免把系统文件或软链接一起改掉。

### 特殊权限位

| 权限 | 符号与数值 | 说明 |
| --- | --- | --- |
| SUID | `s`（所有者执行位），4xxx | 程序运行时临时以文件所有者的身份执行，例如 `/usr/bin/passwd` |
| SGID | `s`（组执行位），2xxx | 在目录中新建的文件继承目录的属组；在文件上则以文件所属组的身份运行 |
| Sticky Bit | `t`（其他人执行位），1xxx | 目录中的文件只有其所有者（以及目录所有者或 root）能删除或重命名 |

```bash
chmod u+s program          # 设置 SUID
chmod g+s shared_dir/      # 设置 SGID
chmod +t /tmp              # 设置 Sticky Bit
chmod 4755 program         # 数字设置：SUID + rwxr-xr-x
chmod 2770 shared_dir/     # 数字设置：SGID + rwxrwx---
chmod 1777 /tmp            # 数字设置：Sticky Bit + rwxrwxrwx
```

设置后可以在 `ls -l` 中看到对应位置变成 `s` 或 `t`：

```text
-rwsr-xr-x 1 root root ... /usr/bin/passwd
drwxrwxrwt 10 root root ... /tmp
```

SUID 程序拥有额外的提权能力，配置不当可能带来权限提升风险。系统中应尽量少用 SUID，并定期审计是否出现了来历不明的 SUID 文件。

## umask：新建文件的默认权限

`umask` 决定新建文件和目录的默认权限。新目录从 `777` 出发，新文件从 `666` 出发，把 `umask` 中置位的权限去掉，就是最终权限；这不是简单的十进制减法，而是按位屏蔽。

```bash
umask             # 查看当前值，常见如 022
umask 0027        # 只对当前 shell 及其子进程临时生效
```

| umask | 文件默认权限 | 目录默认权限 |
| --- | --- | --- |
| 022 | 644（rw-r--r--） | 755（rwxr-xr-x） |
| 002 | 664（rw-rw-r--） | 775（rwxrwxr-x） |
| 027 | 640（rw-r-----） | 750（rwxr-x---） |
| 077 | 600（rw-------） | 700（rwx------） |

`umask` 只在创建文件时生效，不会改变已有文件。要让设置长期生效，可以在 shell 启动文件（例如 `~/.bashrc`、`~/.zshrc`）中写入，系统级配置则因发行版和登录方式而异。生产环境常把 umask 收紧到 `027` 或更严格，但要以应用确实需要哪些组权限为前提。

## 用户与组管理

### 核心概念与关键文件

- **用户（User）**：拥有唯一的 UID 和用户名。
- **组（Group）**：拥有唯一的 GID 和组名。
- **主组（Primary Group）**：用户创建文件时默认所属的组。
- **附加组（Supplementary Groups）**：用户额外加入的其他组。

| 文件 | 用途 | 示例 |
| --- | --- | --- |
| `/etc/passwd` | 用户账号信息，所有人可读 | `demo:x:1000:1000:Demo User:/home/demo:/bin/bash` |
| `/etc/shadow` | 用户密码哈希，通常只有 root 可读 | `demo:<hash>:19700:0:99999:7:::` |
| `/etc/group` | 组信息 | `developers:x:1001:demo` |
| `/etc/sudoers` | sudo 权限配置 | `demo ALL=(ALL:ALL) ALL` |

`/etc/passwd` 的字段顺序是：

```text
用户名:密码占位符:UID:GID:描述信息:家目录:登录Shell
```

UID 0 是 root；UID 1–999 通常预留给系统账号；普通用户一般从 1000 开始，具体起点以发行版的 `/etc/login.defs` 等配置为准。

`/etc/shadow` 的字段顺序是：

```text
用户名:密码哈希:最后修改日:最小天数:最大天数:警告天数:宽限天数:过期日:保留字段
```

上面的 `<hash>` 只是哈希字段的占位符，不是可用的密码。真实系统中该字段应以 `$` 等前缀标识算法，并由 `passwd` 等工具生成；不要手工伪造一个看起来像哈希的字符串，也不要复制网上的示例值。

### 用户管理命令

```bash
# 创建用户：-m 创建家目录，-s 指定登录 Shell，-G 指定附加组
sudo useradd -m -s /bin/bash -G docker newuser
# Debian/Ubuntu 上也可以用交互式包装命令
sudo adduser newuser

# 修改用户
sudo usermod -aG sudo demo    # 把 demo 加入 sudo 组；-a 表示追加，避免覆盖其他组
sudo usermod -s /bin/bash user
sudo usermod -L user          # 锁定用户
sudo usermod -U user          # 解锁用户

# 删除用户：-r 同时删除家目录和邮件池，执行前确认数据已备份
sudo userdel -r username

# 密码管理
sudo passwd username          # 设置或修改密码，root 可修改任何用户
sudo passwd -l username       # 锁定账号
sudo passwd -u username       # 解锁账号
sudo passwd -S username       # 查看密码状态
```

`sudo` 组的名字因发行版而异：Debian/Ubuntu 常见为 `sudo`，RHEL 系常见为 `wheel`。附加组必须已经存在，`-G docker` 才能成功。

### 组管理命令

```bash
sudo groupadd developers
sudo groupmod -n devs developers    # 重命名组
sudo groupdel developers

sudo gpasswd -a username groupname  # 把用户加入组
sudo usermod -aG groupname username # 另一种写法
sudo gpasswd -d username groupname  # 把用户从组中移除

groups username                     # 查看用户所属组
id username
# 输出类似：uid=1000(demo) gid=1000(demo) groups=1000(demo),4(adm),27(sudo)
```

### sudo 权限配置

使用 `visudo` 编辑 sudoers，它会在保存前检查语法。也可以把独立规则放到 `/etc/sudoers.d/`，但该目录和文件的所有者、权限必须正确。

```bash
sudo visudo
```

常见规则示例：

```text
# 用户拥有全部 sudo 权限
demo ALL=(ALL:ALL) ALL

# 该用户无需密码执行 sudo（只在受控场景下使用）
demo ALL=(ALL) NOPASSWD: ALL

# 组拥有 sudo 权限（Debian/Ubuntu 常为 sudo，RHEL 系常为 wheel）
%sudo ALL=(ALL:ALL) ALL

# 只允许执行特定命令
user ALL=(ALL) /usr/bin/systemctl, /usr/bin/journalctl
```

### 一个协作目录的完整示例

```bash
# 创建新用户并加入 docker 组
sudo useradd -m -s /bin/bash developer
sudo passwd developer
sudo usermod -aG docker developer

# 创建项目组和目录，设置 SGID 让新文件继承项目组
sudo groupadd project-team
sudo mkdir /opt/project
sudo chown root:project-team /opt/project
sudo chmod 2770 /opt/project
```

这样，`project-team` 组的成员可以进入并读写该目录，新建文件的属组会继承为 `project-team`。需要注意：SGID 只保证新文件继承属组，新文件是否对同组可写还受 umask 影响。如果希望组内成员默认能互相修改新建文件，可以把协作成员的 umask 设为 `002`，或为目录设置默认 ACL。随后把成员加入项目组：

```bash
sudo gpasswd -a developer project-team
sudo gpasswd -a alice project-team
```

## 用 ACL 做更细的权限控制

基础权限只有所有者、所属组、其他人三档。当需要「只给某个额外用户读写」或「给某个额外组只读」时，可以使用 ACL（访问控制列表）。文件系统需要支持 ACL（常见的 ext4、xfs 一般支持），部分工具需要安装 `acl` 包。

```bash
setfacl -m u:alice:rwx file.txt          # 给特定用户设置权限
setfacl -m g:developers:rx file.txt      # 给特定组设置权限
setfacl -m o::--- file.txt               # 移除其他用户权限
setfacl -x u:alice file.txt              # 移除 alice 的 ACL 条目
getfacl file.txt                         # 查看 ACL

setfacl -R -m u:alice:rx dir/            # 递归设置
setfacl -d -m g:developers:rwx dir/      # 设置默认 ACL，新建文件自动继承
```

`ls -l` 在 ACL 生效时会在权限字符串末尾显示 `+`，这时应以 `getfacl` 的输出为准。修改权限后，用 `getfacl` 确认默认 ACL 和访问 ACL 都符合预期。

## 常见场景与权限排查

### SSH 相关权限

```bash
chmod 700 ~/.ssh
chmod 600 ~/.ssh/id_rsa        # 私钥必须是 600
chmod 644 ~/.ssh/id_rsa.pub    # 公钥
chmod 600 ~/.ssh/config        # 配置文件也建议收紧到 600
```

目录或私钥权限过宽时，SSH 客户端可能直接拒绝使用密钥。这里说的是本地私钥文件的权限，和服务器端 `authorized_keys`、`known_hosts` 的权限检查不是一回事。

### Web 服务器目录权限

```bash
# 假设 Web 服务以 www-data 用户运行；RHEL 系常见为 nginx 用户
sudo chown -R www-data:www-data /var/www/
sudo find /var/www/ -type d -exec chmod 755 {} \;
sudo find /var/www/ -type f -exec chmod 644 {} \;
```

让 Web 进程只对必要的目录有写权限（例如上传目录），不要把整个站点目录设为 `777`。如果应用需要写缓存或日志，按最小范围单独授权。

### 排查命令

```bash
ls -l                       # 查看文件权限和所有者
namei -l /path/to/file      # 逐级查看路径上每个目录的权限
stat file.txt               # 查看完整状态信息
getfacl file.txt            # 查看 ACL
id                          # 查看当前用户和所属组
```

排查「某个用户能不能访问文件」时，要沿路径逐级检查：每一级目录是否都有 `x`（以及需要列目录时的 `r`），目标文件对最终生效的身份是否有对应权限。`namei -l` 能把这条路径一次展开。

## 安全原则速记

1. **最小权限**：只授予完成工作所需的最低权限。
2. **避免 777**：它让任何用户都能读、写、执行，几乎总是错误的选择。
3. **SSH 私钥用 600**：目录用 700，否则 SSH 可能拒绝连接。
4. **谨慎使用 SUID**：只保留必要的 SUID 程序并定期审计。
5. **定期审计**：检查 `/etc/passwd`、`/etc/shadow`、`/etc/sudoers` 和可疑的权限变更。
6. **统一 umask**：生产环境常把 umask 收紧到 `027`，但要同时验证应用和协作需求。

## 参考与延伸

- [FHS 3.0 规范](https://refspecs.linuxfoundation.org/FHS_3.0/fhs/index.html)
- `man chmod`、`man chown`、`man useradd`、`man sudoers`、`man setfacl`
- 相关阅读：[Linux 进程管理与系统监控](/posts/knowledge/linux-process-monitoring/)
