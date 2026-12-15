---
title: "Prompt 工程入门：从结构化提示到 AI 工作流"
published: 2026-12-15
updated: 2026-12-15
description: "梳理 Prompt 的基本结构、少样本、思维链、结构化输出、RAG 与 Agent 工作流，并给出分阶段练习路线。"
image: ""
tags: ["Prompt Engineering", "LLM", "AI 工作流", "RAG"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

Prompt 的作用是把任务需求写清楚：让模型知道扮演什么角色、要解决什么问题、有哪些背景和约束、输出成什么格式。把一条指令写好只是起点；再往前一步，是把提示词放进检索、工具调用和流程编排里，组成可复用的 AI 工作流。下面按“基础写法 → 结构化输出 → 工作流 → Agent”的顺序展开。

## CRISPE：记住一条 Prompt 的五个方面

CRISPE 是一个便于记忆的 Prompt 框架（参考 [ChatGPT3-Free-Prompt-List](https://github.com/mattnigh/ChatGPT3-Free-Prompt-List)）：

- **CR — Capacity and Role（能力与角色）**：你希望模型扮演什么样的角色。
- **I — Insight（洞察）**：背景信息和上下文。也有资料直接把它理解为 Context。
- **S — Statement（指令）**：你希望模型具体做什么。
- **P — Personality（个性）**：希望模型以什么风格、语气或方式回答。
- **E — Experiment（尝试）**：要求模型给出多个答案或多个思路。

## Prompt 的基础结构

经典结构是：角色、任务、上下文、约束、输出格式。下面是一个 DevOps 场景的示例：

```text
你是一名资深 DevOps 工程师。

请分析下面的 Docker 日志问题：

<context>
（在这里粘贴报错日志、相关配置和已经尝试过的操作）
</context>

要求：
1. 找到可能的原因
2. 给出排查步骤
3. 给出对应的 Linux 命令
4. 用 Markdown 表格整理结果

输出格式：
问题 | 原因 | 解决方案
```

这个模板的重点是：先明确角色和任务，再把上下文放进独立区块，最后用要求和输出格式收束结果。上下文不清楚时，模型很难给出可用的回答；把日志、配置和已经做过的尝试写全，通常比追加一句“请准确一点”更有用。

## Few-shot：用示例说明想要的输出

Few-shot 是在 Prompt 中放入若干“输入—输出”示例，让模型参照示例的格式和判断方式。例如：

```text
输入：CPU 使用率 100%
输出：
可能原因：
1. ...

输入：Memory Leak
输出：
可能原因：
1. ...
```

示例最好能覆盖你关心的格式和粒度，并且前后保持一致。如果示例本身质量参差，模型也会学到不一致的模式。Few-shot 通常比只用文字描述格式更直观，但并不是数量越多越好。

## Chain of Thought：让模型分步分析

对需要多步推理的任务，可以在提示中要求模型一步一步分析：

```text
请一步一步分析这个问题的可能原因，并说明每一步的依据。
```

这就是 Chain of Thought（CoT）式的提示。它通常对复杂推理任务有帮助，但不是准确性的保证，也不是所有任务都需要。简单的格式转换或固定字段的提取，直接把输出格式说清楚往往就够了。推理过程也可能出现错误，关键结论仍然要用日志、测试或官方文档验证。

## 结构化 Prompt 与输出约束

把角色、任务和约束用标签分开，可以减少指令之间的干扰。很多模型对 XML 风格的标签比较敏感，也可以使用 Markdown 标题或 JSON。示例如下：

```xml
<role>
DevOps Engineer
</role>

<task>
分析 Kubernetes Pod 的 CrashLoopBackOff
</task>

<constraints>
- 输出可执行的 kubectl 命令
- 回答不超过 300 字
</constraints>
```

输出格式也可以被约束为 JSON、YAML、Markdown 表格、SQL 或 Shell 等。例如：

```text
请以下面的 JSON 输出：
{
  "problem": "",
  "root_cause": "",
  "solution": ""
}
```

把常用的角色、约束和输出格式保存下来，就形成了 Prompt Template（提示模板）。模板便于复用，也让不同批次的输出更容易比较；如果后面要接入程序，先约定结构化输出通常会让解析更省事。

## 从 Prompt 到 AI 工作流

### RAG：先检索，再回答

检索增强生成（RAG）的常见流程是：

```text
用户问题
→ 检索知识库
→ 拼接上下文
→ 模型回答
```

先根据问题从知识库中找相关内容，再把内容放进上下文交给模型。它适合需要依据内部资料回答的场景，但最终效果取决于检索是否命中、文档怎么切分，以及上下文是否足够清晰。

### Function Calling / Tool Calling：让模型调用外部能力

Tool Calling 让模型按约定调用外部工具，例如 API、Shell、数据库、Jira、CMDB 或 Grafana。模型负责选择工具和生成参数，实际执行仍由外部系统完成。对运维场景来说，这为“查状态、读日志、生成变更建议”提供了接入路径；涉及修改系统的命令和接口，应加上权限控制、审批和回滚设计。

### Multi-step Prompt：把任务拆成几步

复杂任务可以拆成多个步骤：

```text
Step 1：分析日志
Step 2：判断问题
Step 3：生成修复命令
Step 4：输出变更方案
```

每一步的输出都可以单独检查，必要时把上一步的结果作为下一步的输入。拆步骤的好处是能把模糊的问题变成可验证的中间结果，而不是一次性要一个最终答案。

## Agent：把 Prompt、工具与流程放进同一个系统

Agent（智能体）是在模型之外加上工具、状态和流程控制，让它围绕目标执行多步任务。下面几个框架常出现在相关讨论中：

- **LangChain**：围绕 Prompt Template、Memory、RAG、Agent 和 Tool Calling 提供组件，参考 [LangChain](https://www.langchain.com/) 与 [官方文档](https://docs.langchain.com/oss/python/langchain/overview)。
- **LangGraph**：适合多步骤 Agent、AI 流程控制等场景，参考 [LangGraph](https://www.langchain.com/langgraph)。
- **AutoGen**：微软的多 Agent 框架，参考 [Microsoft AutoGen](https://microsoft.github.io/autogen/stable/)。

这些框架更新较快，具体 API 以官方文档为准。相比记住某个版本的写法，更值得先理解的是：工具有哪些权限，状态如何保存，失败后怎么重试，以及哪些步骤需要人来确认。这些边界决定了 Agent 是否能用得稳妥。

## Prompt 工程在解决什么问题

| 本质 | 对应领域 |
| --- | --- |
| 信息组织 | NLP |
| 上下文控制 | 软件工程 |
| 输出稳定性 | 测试工程 |
| 工作流设计 | 系统设计 |
| Agent 控制 | AI 工程 |

可以看到，Prompt 工程不只是措辞技巧。它和上下文管理、输出评测、工作流设计以及 AI 系统工程都有交叉。当应用从单条提示走向多步骤流程时，评测、日志和权限控制通常比措辞本身更难，也更值得投入。

## 学习节奏与参考资料

一个可参考的练习顺序是：

- **结构化 Prompt（1~2 周）**：XML / JSON 标签、输出约束、Prompt Template。
- **AI 工作流（2~3 周）**：RAG、Function Calling、Multi-step Prompt。
- **Agent 编排**：在掌握前面的内容后，再练习 LangChain、LangGraph、AutoGen 等工具。

周数只是建议，可以按基础调整。进一步阅读：

- [CRISPE 框架与免费 Prompt 列表](https://github.com/mattnigh/ChatGPT3-Free-Prompt-List)
- [LangGPT](https://github.com/langgptai/LangGPT)
- [LangChain](https://www.langchain.com/)
- [LangGraph](https://www.langchain.com/langgraph)
- [Microsoft AutoGen](https://microsoft.github.io/autogen/stable/)
- [LangChain 文档](https://docs.langchain.com/oss/python/langchain/overview)
