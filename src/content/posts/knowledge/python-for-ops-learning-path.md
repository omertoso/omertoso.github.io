---
title: "运维学 Python：核心场景、模块清单与学习路径"
published: 2026-12-15
updated: 2026-12-15
description: "面向运维场景的 Python 学习清单：常用标准库与第三方模块、四阶段实战路线和可直接参考的书目。"
image: ""
tags: ["Python", "DevOps", "运维自动化", "学习路径"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

在 DevOps 的日常工作里，Python 更像一把“运维军刀”：把重复操作写成脚本，把 API、命令行和配置文件串起来。入门时不必先追求 Web 框架、异步编程或机器学习，先围绕高频场景把基础打牢，再按需扩展。本文整理运维场景的学习清单、四阶段练习路线和一份精简书单，也可以配合[Python 到 DevOps 的 90 天学习计划](/posts/knowledge/python-to-devops-90-days/) 一起使用。

## 先看场景：Python 在 DevOps 中用在哪里

- **自动化脚本**：文件批量处理、日志解析、配置修改。
- **API 交互与云资源管理**：调用云厂商 API，动态查询或管理资源。
- **CI/CD 流程增强**：在 Jenkins、GitLab CI 等流水线中执行自定义步骤，或生成动态 Pipeline 配置。
- **监控与告警**：从监控系统取数据，二次加工后发送到企业 IM、邮件或 Webhook。
- **IaC 后置处理**：对 Terraform、Ansible 做逻辑增强，或验证执行结果。

先从场景出发，再决定该学哪些模块，会更容易知道哪些知识马上能用。

## 基础语法：够用就好

- 数据类型：字符串、列表、字典、元组，重点是字符串格式化和字典操作。
- 控制流：`if/else`、`for/while`、异常处理 `try/except`。
- 函数：定义与参数传递，包括 `*args`、`**kwargs`。
- 文件读写：`open`、`with`，以及 `json`、`yaml` 的处理。
- 正则表达式：`re` 模块，日志解析中常用。

## 运维常用模块

1. **os / sys**：操作文件路径、读取环境变量、处理系统相关操作。
2. **subprocess**：调用外部命令并获取输出，是运维脚本里最常用的模块之一。
3. **requests**：调用云 API、发送 Webhook、与各种 HTTP 接口打交道。
4. **json / yaml**：解析配置文件，动态生成 Pipeline 配置或 Ansible 变量文件。
5. **paramiko / fabric**：通过 SSH 远程执行命令、传输文件，批量管理服务器。
6. **云 SDK**：`boto3`（AWS）或阿里云、腾讯云 SDK，选一个平台练到能查询资源、修改标签。
7. **jinja2**：模板渲染，用来生成 Nginx 配置、Dockerfile 等文件。
8. **logging**：用日志记录脚本运行过程，替代散落的 `print`。

> 学习准则：每学一个模块，立刻带入一个真实运维场景写脚本，不要只看不写。

## 四阶段实战路线

### 阶段一：脚本入门（约 2 周）

- 任务：读取服务器列表 JSON 文件，逐个 ping 检查存活，将失败的 IP 记到日志，并发送通知。
- 涉及模块：`json`、`subprocess`、`logging`、`requests`。
- 验收标准：脚本能稳定运行，带异常处理，日志格式清晰。

### 阶段二：配置与编排（约 2 周）

- 任务：通过环境变量（dev / staging / prod）驱动 Jinja2 模板，生成不同 upstream 地址的 Nginx 反向代理配置。
- 涉及模块：`jinja2`、`os`、`yaml`。
- 进阶：用 `paramiko` 把生成的配置推到远端服务器，并 reload Nginx。

### 阶段三：云上自动化（约 3 周）

- 任务：使用云 SDK 扫描账号下未打标签的实例，生成 CSV 报表，并发送给负责人。
- 涉及模块：云 SDK、`csv`、`smtplib` 或邮件 API。
- 验收标准：脚本能放进 CI 或定时任务中运行，输出清晰可读。

### 阶段四：CI/CD 深度集成（持续进行）

在 Jenkins 或 GitLab CI 中加入 Python 步骤，例如：

- 部署前检查目标服务器的磁盘空间，不足则中断流水线并通知。
- 从代码中提取版本号，自动打 Git tag。

目标是把 Python 变成流水线里的“万能胶水”：它不必替代 CI 工具，而是补齐工具之间的空白。

## 参考书目与阅读策略

| 顺序 | 书目 | 定位 | 建议用法 |
| --- | --- | --- | --- |
| 1 | 《Python 编程快速上手——让繁琐工作自动化》（第 2 版，Al Sweigart） | 快速写出能解决实际问题的自动化脚本 | 跳读，不必求全；重点看第 7–12 章（正则、文件、调试、API、操作文档、邮件）和第 16 章（自动化任务），前 6 章遇到问题时回查。 |
| 2 | 《Python Linux 系统管理与自动化运维》（赖明星）；备选《Python 自动化运维：技术与最佳实践》（刘天斯） | 服务器批量管理、配置解析、监控等运维场景 | 当作工具手册查：需要批量 SSH 时翻 Paramiko，需要动态生成配置时翻 Jinja2，并亲手运行例子。 |
| 3 | 《Effective Python：编写高质量 Python 代码的 90 个有效方法》（第 2 版，Brett Slatkin） | 从“能跑就行”提升到可读、可维护 | 碎片化慢读，每次挑几条，用在手头脚本里。 |

如果主要使用 AWS，还可以补充《Python for DevOps》（Noah Gift），加强云和 CI/CD 方向的内容。

实践上，可以用 Paramiko 连接多台服务器执行 `df -h`，汇总磁盘使用率并标出超过 80% 的主机；也可以写脚本扫描日志目录，把 ERROR 行汇总成 CSV。这类小练习能把多个模块串起来，也能留下以后能复用的脚本。

## 继续往下走

当基础脚本练熟后，可以按[DevOps 与云原生系列导读](/posts/knowledge/devops-mlops-series-index/) 把 Python 用到 Docker、CI/CD 和 Kubernetes 项目中；底层的 Linux 文件系统、进程与网络知识，会直接决定脚本能否稳定运行。
