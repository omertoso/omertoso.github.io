---
title: "Python 到 DevOps 的 90 天学习计划"
published: 2026-12-15
updated: 2026-12-15
description: "一份 12 周的 Python 到 DevOps 学习计划，覆盖编码恢复、运维自动化、容器化、CI/CD 与作品集。"
image: ""
tags: ["Python", "DevOps", "学习计划", "CI-CD"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

如果已经学过 Python 但一段时间没写代码，或者想从 IT 支持岗位转向基础设施自动化，这份 90 天计划可以作为一个可执行的自学框架。它分成三个阶段：恢复编码手感、补齐运维自动化、再把项目工程化。周次与时长只是建议，可以按基础与可用时间调整；目标不是读完多少内容，而是持续产出可运行的小项目。

## 计划总览

```text
Week 1–4   Python 恢复期
Week 5–8   运维自动化
Week 9–12  DevOps 工程化
```

第三阶段建立在 `Linux → Docker → Nginx → CI/CD → Kubernetes` 这条基础路线上；如果其中一些主题还不熟，可以先读[DevOps 与云原生系列导读](/posts/knowledge/devops-mlops-series-index/)，边做项目边补。

## 阶段一：Python 恢复期（第 1–4 周）

目标：重新找回编码手感，能够独立编写小型运维脚本。

建议节奏：每天 30 分钟学习，加上 30 分钟编码。

### 第 1 周：基础语法

- 内容：变量、list、dict、函数、类、异常。
- 练习：用列表和字典管理资产清单、服务器列表、用户信息。
- 产出：`server_inventory.py`。

### 第 2 周：文件与日志

- 内容：`open()`、`json`、`yaml`、`csv`。
- 练习：读取 Nginx 日志，统计访问次数，统计错误日志。
- 产出：`log_analyzer.py`。

### 第 3 周：API

- 内容：`requests`、GET / POST、Token。
- 练习：调用企业 IM、Grafana、GitHub 等 API。
- 产出：`api_toolkit.py`。

### 第 4 周：数据处理

- 内容：`pandas`、`openpyxl`。
- 练习：资产导入、工单统计、设备统计。
- 产出：`asset_report.py`。

## 阶段二：运维自动化（第 5–8 周）

目标：能把网络巡检、批量操作和告警串起来。

### 第 5 周：网络巡检

- 练习：Ping、Traceroute、DNS 检测、端口检测。
- 产出：`network_checker.py`。

### 第 6 周：Linux 自动化

- 学习：`subprocess`、`os`、`paramiko`。
- 练习：批量执行命令、批量巡检服务器。
- 产出：`linux_audit.py`。

### 第 7 周：告警系统

- 练习：SMTP、企业 IM 机器人、Webhook。
- 产出：`alert_manager.py`。

### 第 8 周：综合项目

- 项目：IT Infrastructure Monitor。
- 功能：Ping 检测、端口检测、日志分析、告警推送。
- 部署：Docker、Linux。

## 阶段三：DevOps 工程化（第 9–12 周）

这一阶段把脚本变成服务，再放进自动化流程。

### 第 9 周：FastAPI

- 项目：资产管理 API、巡检 API。
- 学习：FastAPI、Swagger、REST API。

### 第 10 周：Docker 化

- 目标：把 Python 项目容器化。
- 产出：`Dockerfile`、`docker-compose.yml`。

### 第 11 周：GitHub Actions

- 目标：代码提交后自动构建、自动部署。
- 产出：`.github/workflows/deploy.yml`。

### 第 12 周：DevOps 作品集

- 把第 8 周的项目扩展成一个 Infrastructure Monitoring Platform。
- 整合：FastAPI、Docker、Nginx、PostgreSQL、GitHub Actions。
- 为作品集补上架构图、运行说明、部署步骤和已知问题，让别人能照着跑起来。

## 每天的最低标准

与其追求某一天学 3 小时，不如设定一个更容易坚持的最低标准：把目标从“今天学 Python 3 小时”改成“每天至少提交一次代码”；哪怕只是一个 `print("hello")` 也算。

每周尽量完成一个可运行的小项目，并把它写进当周的 README。如果某一周中断了，回到最后一次可运行的提交继续即可，不必从头再来。

## 90 天之后

走完这个安排，通常会积累下面这些学习产出：

- 能读日志、处理 JSON / YAML / CSV，并写出带异常处理和日志的脚本。
- 能通过 SSH 批量巡检，并把结果通过 Webhook 或邮件发出去。
- 能把 FastAPI 服务容器化，并用 GitHub Actions 完成构建与部署。
- 有一个整合脚本、API、容器和流水线的可演示项目。

这些是练习产出，并不构成对求职结果的承诺。如果从 IT 支持岗位出发，常见的岗位发展方向包括 IT Infrastructure Engineer、Infrastructure & Automation Engineer、DevOps Engineer、Platform Engineer；每一步仍需要真实项目和岗位经验来支撑。
