export type ShowcaseProject = {
  slug: string
  title: string
  kicker: string
  tagline: string
  summary: string
  highlights: string[]
  tech: string[]
  href: string
  cover?: string
  coverAlt?: string
  icon: string
  accent: string
  featured?: boolean
}

// Facts here come from the public repositories and the knowledge base.
// Add richer case-study fields only when they can be verified — no invented metrics.
export const projects: ShowcaseProject[] = [
  {
    slug: 'lifeos',
    title: 'LifeOS',
    kicker: 'LOCAL-FIRST WORKBENCH',
    tagline: '本地优先的个人生活工作台',
    summary:
      '把任务、项目、记账、日记、习惯与监控放进同一个本地工作台。单用户、免登录，数据保存在自己的 SQLite 数据库里；在 ⌘K 里输入一条 # 指令，就能快速记下一件事。',
    highlights: [
      '今日、任务、项目、记账、日记与监控统一入口',
      '本地 SQLite + Docker，数据掌握在自己手里',
      '⌘K 指令面板；项目 → 里程碑 → 任务最多 6 层',
    ],
    tech: ['TypeScript', 'React', 'NestJS', 'Prisma', 'SQLite', 'Docker'],
    href: 'https://github.com/omertoso/LifeOS',
    cover: '/projects/lifeos-today.webp',
    coverAlt: 'LifeOS 今日工作台界面截图',
    icon: 'material-symbols:dashboard-rounded',
    accent: '#7c5cff',
    featured: true,
  },
  {
    slug: 'py-nmap-tool',
    title: 'py-nmap-tool',
    kicker: 'PYTHON · NETWORK TOOL',
    tagline: 'Tkinter + python-nmap 的图形化网络扫描工具',
    summary:
      '面向授权网络巡检的桌面工具：发现存活主机、扫描端口范围、调用 NSE 脚本检查常见漏洞，并在后台线程中执行扫描，界面保持响应。',
    highlights: [
      '主机 / 端口 / NSE 漏洞扫描',
      '异步执行与进度反馈，支持输入校验',
      '一键导出 JSON / CSV / TXT',
    ],
    tech: ['Python', 'Tkinter', 'python-nmap', 'Nmap'],
    href: 'https://github.com/omertoso/py-nmap-tool',
    icon: 'material-symbols:radar',
    accent: '#f59e0b',
    featured: true,
  },
  {
    slug: 'sdn-knowledge-base',
    title: '网络与安全知识库',
    kicker: 'KNOWLEDGE BASE',
    tagline: '把本地笔记整理成可独立阅读的 SDN 系列',
    summary:
      '把网络编程、软件定义网络与网络攻防的本地笔记重新组织为公开知识库：统一摘要与标签、转写站内链接、渲染 Mermaid 架构图，并提供学习路径和知识地图。',
    highlights: [
      '42 篇知识库文章已上线',
      '413 处 Obsidian 双链转为站内路由',
      '32 篇文档含 Mermaid 图',
    ],
    tech: ['Astro', 'Markdown', 'Obsidian', 'Mermaid'],
    href: '/posts/sdn/overview/',
    icon: 'material-symbols:lan-rounded',
    accent: '#38bdf8',
    featured: true,
  },
]
