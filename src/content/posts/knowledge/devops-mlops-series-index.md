---
title: "DevOps 与云原生系列导读"
published: 2026-12-15
updated: 2026-12-15
description: "DevOps 与云原生系列的文章地图：按 Linux、Docker、Nginx、CI/CD、Kubernetes 与 AI 基础设施整理阅读顺序。"
image: ""
tags: ["DevOps", "云原生", "Kubernetes", "系列导读"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

这是一份 DevOps 与云原生系列的学习地图。内容从 Linux 基础出发，经过容器、Web 入口、CI/CD 和 Kubernetes，再延伸到 Python 自动化与 AI 基础设施。每篇文章都可以单独阅读，也可以按下面的顺序串成一条学习路线。

## 一条主线

```text
Linux 基础
   ↓
Docker 与容器网络
   ↓
Nginx 与入口
   ↓
CI/CD 与身份认证
   ↓
Kubernetes
   ↓
Python 自动化 / AI 基础设施
```

`Linux → Docker → Nginx → CI/CD → Kubernetes` 是一条经典的入门路线。Python 自动化更像贯穿其中的一条支线，用来把脚本、配置生成和流水线步骤串起来；AI 基础设施则建立在容器与 Kubernetes 之上，需要额外理解模型推理与训练的并行方式。

## 阶段一：Linux 基础

- [Linux 文件系统与权限管理](/posts/knowledge/linux-filesystem-permissions/)：从 FHS 层次结构到权限模型，梳理日常文件操作的基础。
- [Linux 进程管理与系统监控](/posts/knowledge/linux-process-monitoring/)：理解进程状态、进程管理和常见的系统监控手段。
- [Docker 网络命名空间](/posts/knowledge/docker-network-namespaces/)：用 `ip netns` 等命令观察网络命名空间，为后续理解容器网络打基础。

## 阶段二：Docker 与容器

- [Docker 架构框架](/posts/knowledge/docker-architecture-framework/)：容器化要解决的问题、核心思想与基本组成。
- [DevOps 常用 Docker CLI](/posts/knowledge/docker-cli-guide/)：按使用场景整理的高频 Docker 命令。
- [Docker L4 能力清单](/posts/knowledge/docker-level-4-checklist/)：用分级清单检查自己在镜像、容器、Compose、卷和网络上的掌握程度。
- [Docker 镜像笔记](/posts/knowledge/docker-images-guide/)：镜像查看与清理、镜像分层以及容器存储层的生命周期。
- [Docker 阅读笔记](/posts/knowledge/docker-reading-notes/)：关于镜像分层、构建缓存和清理顺序的阅读整理。
- [FastAPI + Redis + PostgreSQL 实战](/posts/knowledge/fastapi-redis-postgres-docker/)：用一个 Web 服务练习多容器应用的组织方式。

## 阶段三：Web 入口与身份

- [Nginx 配置笔记](/posts/knowledge/nginx-configuration-notes/)：Nginx 的配置结构、反向代理与常用指令。
- [Nginx 学习阶段](/posts/knowledge/nginx-learning-roadmap/)：分阶段理解 Web Server、Master/Worker 模型和事件驱动。
- [OAuth 与 MFA 自托管](/posts/knowledge/oauth-and-mfa-selfhosted/)：自托管 OAuth 2.0 / OIDC 与多因素认证的基本架构。

## 阶段四：CI/CD

- [CI/CD 流水线指南](/posts/knowledge/ci-cd-pipeline-guide/)：CI、CD、Pipeline、Artifact 等核心概念，以及常见工具与部署流程。

## 阶段五：Kubernetes

- [CKA 三周备考计划](/posts/knowledge/cka-three-week-plan/)：三周备考节奏、学习循环与 kubectl 命令清单，适合作为 Kubernetes 的系统练习入口。

## 阶段六：Python 自动化

- [运维学 Python：核心场景、模块清单与学习路径](/posts/knowledge/python-for-ops-learning-path/)：面向运维的模块清单、四阶段实战路线与书目。
- [Python 到 DevOps 的 90 天学习计划](/posts/knowledge/python-to-devops-90-days/)：12 周从编码恢复、运维自动化到 DevOps 作品集的实践计划。

## 阶段七：AI 基础设施

- [Prompt 工程入门](/posts/knowledge/prompt-engineering-basics/)：CRISPE、少样本、思维链、结构化输出与 AI 工作流。
- [AI 分布式计算、训练与推理](/posts/knowledge/ai-distributed-computing-layers/)：从网关、推理集群、训练集群到 GPU 资源池，理解并行策略与网络约束。

## 从哪条路径开始

| 目标 | 建议顺序 |
| --- | --- |
| 打基础 | Linux 两篇 → Docker 架构框架 → Docker CLI → Docker L4 能力清单 → Nginx → CI/CD → CKA |
| 面向运维自动化 | Python 学习路径 → Python 到 DevOps 的 90 天计划 → 在 CI/CD、FastAPI 与 Docker 项目中练手 |
| 准备 CKA | Linux 两篇 → Docker 架构与 CLI → CKA 三周备考计划 |
| 理解模型基础设施 | Docker 架构 → Kubernetes 与 CKA → AI 分布式计算 → Prompt 工程 |

## 使用说明

每篇文章按主题独立组织，可以按需跳读。命令和配置会随工具版本变化，执行前请以官方文档为准；涉及删除、重启和配置变更的操作，建议先在测试环境中验证。
