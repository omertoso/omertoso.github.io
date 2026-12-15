---
title: 网络编程导读
published: 2026-12-15
updated: 2026-12-15
description: 从「会写代码」到「知道数据包在系统里怎么走」，这 6 篇是一条最短路径。
image: ''
tags:
- 入门
- 学习路线
category: 网络与安全
subcategory: 网络编程基础
draft: false
lang: zh_CN
---

> **一句话定位**：从「会写代码」到「知道数据包在系统里怎么走」，这 6 篇是一条最短路径。

## 这个领域在讲什么

网络编程不是背 API，而是理解三件事：

1. **应用如何把字节交给内核**：`send/recv` 背后发生了什么。
2. **内核如何把字节送到对端**：TCP/UDP 各自做了什么保证。
3. **程序如何同时处理多个连接与界面**：阻塞、线程、事件循环。

## 推荐顺序

| 顺序 | 文章 | 解决的问题 | 建议投入 |
| --- | --- | --- | --- |
| 1 | [01-TCP-Socket编程模型](/posts/sdn/tcp-socket-programming-model/) | 建立连接、收发字节、关闭连接 | 2 h |
| 2 | [02-UDP-Socket编程与TCP对比](/posts/sdn/udp-socket-vs-tcp/) | 什么时候该用无连接模型 | 2 h |
| 3 | [03-PyQt5网络应用界面开发](/posts/sdn/pyqt5-network-ui/) | 网络操作不卡界面 | 3 h |
| 4 | [04-手写简易Web浏览器](/posts/sdn/build-a-simple-web-browser/) | HTTP 与导航的真实闭环 | 2 h |
| 5 | [05-多客户端聊天室架构](/posts/sdn/multi-client-chat-architecture/) | 从单连接扩展到多客户端 | 4 h |
| 6 | [06-网络嗅探与抓包编程](/posts/sdn/packet-sniffing-programming/) | 在链路层验证前面所有结论 | 3 h |

## 三组容易混淆的概念

| 容易混淆 | 区别一句话 |
| --- | --- |
| TCP vs UDP | TCP 是可靠字节流，UDP 是不可靠数据报；可靠性可以上移到应用层。 |
| 阻塞 vs 非阻塞 | 阻塞让线程等，非阻塞让程序轮询或注册事件；前者简单，后者能撑并发。 |
| 抓包 vs 嗅探 | 抓包是技术手段，嗅探是带有「获取他人流量」意图的行为；前者中性，后者需授权。 |

## 学完能做到什么

- 独立写出一个支持多客户端、带图形界面的聊天室。
- 用 `tcpdump` 或自己写的抓包程序验证「消息到底发出去没有」。
- 看到一个网络程序，能判断它卡在连接、协议还是界面线程。

## 常见问题

**Q：一定要用 Python 吗？**
A：不必。文章用 Python 是为了减少语法噪音，`socket`、`bind`、`listen`、`accept` 的模型在 C/Java/Go 中完全一致。

**Q：需要先学计算机网络吗？**
A：至少要知道 IP、端口、TCP/UDP 的基本概念。没有的话，先读任意一本教材的前四章。

**Q：为什么抓包篇放在最后？**
A：抓包是「验证工具」。先有自己的程序，再用抓包去解释现象，学习效率最高。

## 相关阅读

- [知识地图](/posts/sdn/knowledge-map/)
- [学习路径](/posts/sdn/learning-path/)
- [工具速查表](/posts/sdn/tool-cheatsheet/)
