---
title: "Microsoft 系统管理员学习路线：从 PowerShell 到 MD-102、MS-102 与 AZ-802"
published: 2026-12-15
updated: 2026-12-15
description: "面向 Windows 与 Microsoft 365 系统管理员的学习路线：用 PowerShell 和本地实验打底，再深入 MD-102、MS-102 与 AZ-802。"
image: ""
tags: ["Microsoft", "系统管理员", "MD-102", "MS-102", "AZ-802", "学习路线"]
category: "IT 服务与运维"
draft: false
lang: "zh_CN"
---

Microsoft 系统管理员的工作通常横跨两块：一边是本地 Windows Server、Active Directory、组策略、文件服务等传统基础设施，另一边是 Microsoft 365、Entra ID、Intune、Defender 与 Purview 等云服务。想把这条线学扎实，比较自然的顺序是：先用 PowerShell 和一个小型实验环境打底，再按 MD-102 学习终端管理，按 MS-102 学习租户、身份、安全与合规，最后根据岗位需要决定是否深入 Windows Server 的 AZ-802 方向。

## 一、路线总览

| 阶段 | 重点 | 完成后应具备的能力 |
| --- | --- | --- |
| 阶段 0：打底 | PowerShell、AD DS 基础、本地实验环境 | 能搭建并操作一个小型域环境，能用 PowerShell 做查询和批量操作 |
| 阶段 1：MD-102 | 终结点管理：Intune、Autopilot、设备合规、应用管理 | 理解一台终端从注册到合规、应用交付的完整流程 |
| 阶段 2：MS-102 | Microsoft 365 租户、Entra ID、Defender XDR、Purview 合规 | 理解企业租户中的身份、安全与合规治理 |
| 阶段 3：AZ-802（可选） | Windows Server、混合环境、存储与高可用 | 在岗位需要本地或混合服务器能力时继续深入 |

这不是唯一的顺序，也不要求一次把三门认证都考完。阶段 0 的基础越扎实，后面在 Intune 和 Entra ID 中越不容易迷失在界面里；如果目标是 Microsoft 365 管理，MD-102 与 MS-102 是主线；如果岗位明确要求本地服务器或混合环境，再把 AZ-802 的方向补上。

## 二、阶段 0：PowerShell 与本地实验环境

### 2.1 PowerShell：Windows 管理员的通用工具

如果只能先学一项技能，PowerShell 通常是回报最高的一项。它既是 Windows Server 的日常管理语言，也是 Intune、Microsoft 365 和 Entra ID 自动化的基础。

官方入门路径是 [Microsoft Learn 的 PowerShell 学习路径](https://learn.microsoft.com/zh-cn/training/paths/get-started-with-powershell/)，覆盖命令发现、管道、对象、变量、函数与脚本等内容。验收标准不是“看完了”，而是能独立写出一段能查询、筛选、处理异常并输出报表的脚本：

```powershell
Get-Command *ADUser*
Get-Help Get-ADUser -Examples
Get-ADUser -Filter * -SearchBase "OU=Users,DC=example,DC=com" |
  Select-Object Name, SamAccountName, Enabled
```

需要理解的是，PowerShell 的管道传递的是对象而不是文本。掌握 `Where-Object`、`Select-Object`、`ForEach-Object`、`try`/`catch` 和导出 CSV，比背住大量命令名更重要。学习时先读后写：先练习查询与导出，确认无误后，再在实验环境里做批量修改。任何脚本都不要硬编码密码或令牌，可以用 `Read-Host -AsSecureString` 临时读取，或使用更正规的密钥管理方式。

### 2.2 本地实验环境

一套够用的域环境通常需要三台虚拟机：

```text
DC01      域控制器：AD DS、DNS，可选 DHCP
FS01      文件服务器：共享、DFS，可选 WSUS
CLIENT    客户端：加入域，用于测试组策略和客户端管理
```

虚拟化平台可以选择 Hyper-V、VMware Workstation、Parallels 或 UTM 等，取决于本机环境。Windows Server 评估版可以从 [Microsoft 官方评估中心](https://www.microsoft.com/en-us/evalcenter/download-windows-server-2025) 下载；版本、许可与有效期以官方页面为准。

推荐的练习顺序：

1. 新建林和域（例如 `lab.example.com`），安装 AD DS 与 DNS，确认域控工作正常。
2. 创建 OU、用户和组，练习 `New-ADUser`、`Get-ADUser` 与 `Set-ADUser`。
3. 把 Windows 11 客户端加入域，配置并验证组策略：密码策略、驱动器映射、启动脚本。
4. 配置文件服务器，理解 NTFS 权限与共享权限的差异；练习 DFS 命名空间与复制；需要时再配置 WSUS 的补丁流程。
5. 每次改动前保留虚拟机快照，记录做了什么、预期是什么、如何回滚。

AD DS 的官方入门材料在 [Active Directory Domain Services 入门](https://learn.microsoft.com/zh-cn/windows-server/identity/ad-ds/ad-ds-getting-started-home)。在实验里，可以用 PowerShell 批量创建一批测试用户，以检验循环、参数和错误处理：

```powershell
1..20 | ForEach-Object {
    $name = "labuser{0:D2}" -f $_
    New-ADUser -Name $name -SamAccountName $name `
      -UserPrincipalName "$name@lab.example.com" `
      -Path "OU=Lab Users,DC=lab,DC=example,DC=com" `
      -AccountPassword (Read-Host -AsSecureString "Password for $name") `
      -Enabled $true
}
```

这类脚本只适合在实验环境使用，也不要在示例或代码中写死密码。

### 2.3 云端测试环境

本地实验环境之外，建议准备一个与工作环境隔离的 Microsoft 365 测试租户。可以从 [Microsoft 365 Developer Program](https://developer.microsoft.com/en-us/microsoft-365/dev-program) 了解开发测试租户；申请资格、许可证数量、有效期和续期政策都以官网说明为准。租户中只使用虚构数据，重要配置要记录或导出，以便到期后重建。

学习 Azure Arc、Azure 虚拟机等内容时，可以再开通 [Azure 免费账户](https://azure.microsoft.com/free)。免费额度和使用期限以官方页面为准，不要把它当成长期运行的生产环境。[Microsoft 365 高级部署指南](https://learn.microsoft.com/zh-cn/microsoft-365/enterprise/setup-guides-for-microsoft-365) 可以作为租户配置的实践参考。

## 三、阶段 1：MD-102 终结点管理员

### 3.1 认证与覆盖范围

MD-102 对应 **Microsoft 365 Certified: Endpoint Administrator Associate** 认证，官方页面是 [MD-102 认证页](https://learn.microsoft.com/zh-cn/credentials/certifications/modern-desktop/)。它关注现代终端管理，主要内容包括：

- 准备设备基础设施：Entra 加入或注册、Intune 注册、Autopilot、设备分组等。
- 管理和保护设备：合规策略、配置配置文件、BitLocker、Defender for Endpoint、更新通道等。
- 管理应用：Win32 与 Microsoft Store 应用部署、应用保护策略等。
- 自动化运维：PowerShell、Microsoft Graph、Endpoint Analytics、修复脚本等。

考试大纲、模块名称与权重会更新，应以官方页面的 study guide 为准；是否有前置认证要求也以认证页的最新说明为准。

### 3.2 知识块与实验

| 主题 | 学什么 | 可以在测试租户里做什么 |
| --- | --- | --- |
| 设备准备 | Entra 注册与加入、Intune 注册、Autopilot、设备组 | 注册一台测试 Windows 设备，建立动态组，尝试分配部署配置 |
| 设备保护 | 合规策略、配置配置文件、BitLocker、Defender for Endpoint、更新通道 | 创建合规策略，观察设备状态变化，检查条件访问如何依据合规状态做判断 |
| 应用管理 | Win32 应用、Microsoft Store 应用、应用保护策略、应用配置 | 打包并部署一个简单的测试应用，检查安装结果与失败原因 |
| 自动化 | PowerShell、Microsoft Graph、Endpoint Analytics、修复脚本 | 先做只读查询，再写一个修复脚本，查看执行结果与日志 |

每做一项配置，都记录“策略目的—适用范围—预期状态—验证方法”。这种记录比单纯看视频更有助于应对情景题，也便于日后排查策略冲突。

### 3.3 学习与检验

官方学习路径、模块和考试大纲都可以从 MD-102 认证页进入。学习过程中建议使用官方的 [MD-102 练习评估](https://learn.microsoft.com/en-us/credentials/certifications/modern-desktop/practice/assessment) 检查缺口，并关注 [Exam Readiness Zone](https://learn.microsoft.com/zh-cn/shows/exam-readiness-zone/) 的官方讲解。

练习评估的作用是发现问题，而不是背答案。每道错题都应回到官方文档和实验环境确认原因：是概念没理解，还是某个配置项的作用记混了。完成阶段 1 后，应该能够解释一台设备从注册、合规到应用交付的完整流程，并能定位“设备不合规”的可能原因。

## 四、阶段 2：MS-102 管理员专家

### 4.1 认证与覆盖范围

MS-102 对应 **Microsoft 365 Certified: Administrator Expert** 认证，官方考试页面是 [MS-102 考试页](https://learn.microsoft.com/zh-cn/credentials/certifications/exams/ms-102)。该认证通常要求先取得一项符合要求的关联认证作为先决条件，例如 MD-102、MS-700 或 SC-300 等；具体要求以官方页面为准。

常见考试主题包括：

- 部署和管理 Microsoft 365 租户。
- 实现和管理 Entra ID 身份与访问。
- 使用 Defender XDR 进行安全与威胁防护。
- 使用 Purview 进行合规管理。

### 4.2 知识块与实验

| 主题 | 重点 | 可在测试租户中练习的内容 |
| --- | --- | --- |
| 租户管理 | 域名、许可证、角色与 RBAC、租户健康 | 分配管理员角色与许可证，查看服务健康与使用报告 |
| 身份与访问 | Entra Connect 或云同步、MFA、条件访问、SSPR、PIM、访问评审 | 在隔离环境中配置同步与条件访问，验证登录行为 |
| 安全 | Defender for Office 365、Defender for Endpoint、Defender XDR | 启用测试策略，查看告警并了解事件调查流程 |
| 合规 | Purview 的 DLP、敏感度标签、保留策略 | 创建标签和 DLP 策略，用测试文件验证效果 |

MS-102 的难点通常不在于命令，而在于把身份、安全和合规放在同一个租户里理解。例如，设备合规状态会参与条件访问决策，Defender 的告警可能需要结合身份和邮件数据调查，Purview 的标签与 DLP 又会影响数据的流转。只记住单个产品的界面，很难形成完整的判断。

### 4.3 与 MD-102 的衔接

MD-102 以设备为中心，MS-102 以租户为中心；两者在 Entra ID、Intune 和 Defender 上有交叉。建议的衔接思路是：先理解终端如何加入或注册，再理解条件访问如何基于设备合规状态做决策，最后理解数据如何被 Purview 分类和保护。

混合身份配置会直接影响登录，任何变更都应先备份、准备回滚，在测试租户验证后再考虑生产环境；同时确认紧急访问账号可用，避免把自己锁在管理界面之外。

## 五、阶段 3：AZ-802 Windows Server 管理员（可选）

### 5.1 是否要学

AZ-802 是 Windows Server 管理员方向的认证，面向本地与混合服务器环境。相关考试组合在微软认证体系中会调整；AZ-802 的现行状态、是否替代 AZ-800/801、考试语言、大纲和模拟题情况，应以官方最新页面为准，请查看 [Windows Server 管理员认证官方页面](https://learn.microsoft.com/en-us/credentials/certifications/windows-server-administrator-associate/)。

如果工作重点是 Intune 与 Microsoft 365，MD-102 加 MS-102 已经覆盖多数日常场景；如果岗位还要求本地 AD DS、文件服务、故障转移群集、Azure Arc 等能力，再安排 AZ-802 的学习就更贴合需要。即使暂时不打算考认证，也可以把它的主题当作学习地图来补齐本地服务器能力。

### 5.2 主题范围

| 主题 | 关注内容 |
| --- | --- |
| AD DS | 域控制器部署、DNS 集成、站点与复制、账户与组、组策略、权限委派 |
| 混合管理 | Azure Arc、Azure Update Manager，以及本地与云环境中的管理能力 |
| 虚拟机与容器 | Hyper-V、Windows Server 虚拟机、Windows 容器与镜像管理 |
| 网络与存储 | 本地与混合网络、存储、文件服务与权限 |
| 高可用与灾难恢复 | 故障转移群集、Azure Site Recovery 等方案 |
| 监控与排障 | 事件日志、性能信息、更新与服务健康问题的定位 |

具体考试领域及占比以官方 study guide 为准。

### 5.3 学习建议

AZ-802 的实验室更偏向服务器：至少准备两台 Windows Server 虚拟机和一台客户端，练习域控安装、DNS、文件共享、组策略、故障转移群集、Azure Arc 注册以及 Azure Site Recovery 的基本流程。所有练习都使用虚构域名和测试账号，并避免在生产环境中试验。每学完一个主题，写一页总结：适用场景、依赖条件、常见故障与验证方式。

## 六、学习节奏与资源

### 6.1 一种可持续的节奏

把学习分成“读官方路径—做实验—复盘”三段。工作日的短时间可以用于阅读模块和记笔记，周末集中做实验；每次实验都先保留快照，再修改配置。不要只停在阅读：系统管理员的知识大多需要在“配置—报错—修正”的循环中才真正建立起来。

每个阶段设少量可验收的目标就够，例如：阶段 0 能建域并验证组策略；阶段 1 能在测试租户注册设备、配置合规策略并解释结果；阶段 2 能配置身份与合规策略并说明其影响；阶段 3 能搭建与主题相关的实验环境。把错题、实验步骤和官方文档链接记在普通 Markdown 笔记里，持续更新即可。

### 6.2 官方资源

**学习平台与路径**

- [Microsoft Learn 中文站](https://learn.microsoft.com/zh-cn)
- [PowerShell 学习路径](https://learn.microsoft.com/zh-cn/training/paths/get-started-with-powershell/)
- [AD DS 入门](https://learn.microsoft.com/zh-cn/windows-server/identity/ad-ds/ad-ds-getting-started-home)
- [Microsoft 365 高级部署指南](https://learn.microsoft.com/zh-cn/microsoft-365/enterprise/setup-guides-for-microsoft-365)

**认证与练习**

- [MD-102 认证页](https://learn.microsoft.com/zh-cn/credentials/certifications/modern-desktop/)
- [MD-102 练习评估](https://learn.microsoft.com/en-us/credentials/certifications/modern-desktop/practice/assessment)
- [MS-102 考试页](https://learn.microsoft.com/zh-cn/credentials/certifications/exams/ms-102)
- [MS-102 练习评估](https://learn.microsoft.com/en-us/credentials/certifications/exams/ms-102/practice/assessment)
- [AZ-802 Windows Server 管理员认证页](https://learn.microsoft.com/en-us/credentials/certifications/windows-server-administrator-associate/)
- [Microsoft 认证练习评估总入口](https://learn.microsoft.com/zh-cn/credentials/certifications/practice-assessments-for-microsoft-certifications)
- [Exam Readiness Zone](https://learn.microsoft.com/zh-cn/shows/exam-readiness-zone/)

**实验与社区**

- [Microsoft 365 Developer Program](https://developer.microsoft.com/en-us/microsoft-365/dev-program)
- [Azure 免费账户](https://azure.microsoft.com/free)
- [Windows Server 评估版](https://www.microsoft.com/en-us/evalcenter/download-windows-server-2025)
- [Microsoft Tech Community](https://techcommunity.microsoft.com)
- [John Savill 的技术视频](https://www.youtube.com/@NTFAQGuy)

中文社区内容可以作为补充，但应回到官方文档核对版本与时效。第三方模拟题是否值得使用需自行判断，优先使用官方练习评估，避免依赖来源不明的所谓真题。

### 6.3 报名与费用

考试的语言、日期、预约方式、费用和可用练习资源，以 Microsoft Learn 与报名页面的最新信息为准，本文不列具体价格或日期。部分认证可能有前置条件、有效期与续期或更新要求，报名前应确认清楚，并把认证记录绑定到自己能长期使用的账号上。

## 七、常见误区

- **只看视频不动手。** 系统管理员的很多概念只有在配置和排错中才会真正理解。
- **先背命令，不学对象与权限。** 这样很难迁移到新版本或新平台。
- **直接在生产租户练习。** 策略变更可能让用户无法登录或无法访问数据；应使用测试租户、快照和最小权限。
- **把认证当成唯一目标。** 认证是能力的旁证，不能替代实际排障和方案设计。
- **迷信固定价格和题库。** 考试政策、版本和题目范围都会变化，以官方最新页面为准。
- **忽略本地基础。** 混合身份、组策略、DNS 和 AD DS 的问题，往往需要同时理解本地和云端。

## 八、结语

这条路线的主线可以概括为：PowerShell 与本地实验打底，MD-102 建立终端管理能力，MS-102 补上租户、身份、安全和合规，AZ-802 则在岗位需要时提供 Windows Server 与混合环境的纵深。学习过程中，实验记录、官方文档和真实问题比收藏夹里的链接更重要。

如果你还在考虑从桌面支持转向系统管理员，可以先读一读 [IT Ops 与桌面运维：岗位全景、能力模型与成长路线](/posts/knowledge/what-is-it-ops-career-guide/)，把岗位版图和自己的方向对齐。
