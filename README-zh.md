<p align="center">
  <img src="addon/content/icons/icon.svg" width="96" alt="Leadero" />
  &nbsp;+&nbsp;
  <img src="addon/content/icons/zotero-z.svg" width="64" alt="Zotero" />
</p>

<h1 align="center">Leadero</h1>

<p align="center">
  <strong>Leading open academic agent for Zotero</strong><br>
  <em>与其从头造轮子，不如一起让它转得更好。</em>
</p>

<p align="center">
  <a href="https://www.zotero.org/"><img src="https://img.shields.io/badge/Zotero-8.x-blue" alt="Zotero" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--blue.svg" alt="License" /></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5.8-blue" alt="TypeScript" /></a>
</p>

<p align="center">
  <a href="README.md">English</a>
</p>

## ✨ 特性

### 🤖 AI Agent 核心
- **ReAct 循环**：Think → Act → Observe 智能推理
- **工具调用**：支持 Zotero 数据查询、笔记创建、标注提取等
- **多 Provider**：Anthropic (Claude)、OpenAI、Google (Gemini)，以及任意 OpenAI 兼容 API（DeepSeek、GLM、Ollama 等）

### 🎭 Soul 系统
- **预设人格（13）**：Default（通用助手）、Academic（学术严谨）、Creative（创意发散）、Digest Agent（文献摘要）、Reader Copilot（阅读助手）、Synthesis Agent（综合分析）、User Memory（用户画像）、Lab Senior（实验室前辈）、Peer Reviewer（同行评审）、Writing Coach（写作教练）、Devil's Advocate（魔鬼代言人）、Methodology Consultant（方法论顾问）、Rebuttal Strategist（反驳策略师）
- **自定义人格**：通过 Markdown 定义，支持 YAML frontmatter 配置
- **独立记忆**：每个 Soul 拥有独立的长期记忆和对话历史
- **动态切换**：无缝切换人格，保持上下文连贯性

### 🛠️ Skill 系统
- **TypeScript 定义**：技能以 TypeScript 文件定义，易于扩展和维护
- **内置技能（163 个）**：覆盖文献管理的全流程操作
  - **搜索** (11)：search-library, search-online-papers, search-web, deep-search, search-annotations, get-item, check-missing-pdfs, trace-citation-chain, rank-items-by-relevance, discover-related-papers, generate-research-suggestions
  - **读取** (11)：get-item, get-annotations, get-pdf-text, parse-pdf-to-markdown, get-note-sections, extract-paper-images, extract-paper-keywords, extract-paper-references, list-item-notes, get-reading-progress, update-reading-status
  - **写入** (13)：create-note, update-note, delete-note, append-to-note, replace-in-note, insert-at-heading, import-article, download-and-attach-pdf, download-pdf-from-url, attach-web-snapshot, update-item-field, delete-item, link-citations
  - **分析** (21)：summarize-paper, analyze-domain-trends, suggest-tags, score-paper, suggest-citations, check-citations, recommend-papers, recommend-journals, analyze-paper-figures, qa-paper-fulltext, build-relationship-graph, list-citing-papers, recommend-reading-list, parse-paper-structure, analyze-pdf-structure, extract-pdf-tables, get-pdf-body-text, analyze-journal-fit, format-review, list-format-templates, analyze-image-deep
  - **综合** (6)：draft-review, find-research-gaps, qa-cross-papers, cluster-annotations, cross-analyze-papers, synthesize-notes
  - **标注** (12)：create-annotation, update-annotation, delete-annotation, sync-annotation-tags, export-annotations-plain, export-annotations-grouped, export-annotations-structured, export-annotated-images, detect-external-annotations, auto-annotate-sections, summarize-highlights, batch-annotate-comments
  - **收藏夹** (7)：create-collection, add-to-collection, list-collections, remove-from-collection, move-to-collection, delete-collection, modify-tags
  - **批量** (8)：batch-update-item-fields, batch-replace-field, batch-format-creators, batch-normalize-metadata, batch-validate-attachments, batch-rename-attachments, batch-move-attachments, batch-merge-duplicates
  - **导出** (6)：export-notes, export-docx, export-formatted-docx, format-citation, generate-bibliography, export-bibtex
  - **维护** (10)：find-duplicates, merge-duplicates, merge-duplicate-sets, check-retraction, scan-retractions, diagnose-tools, analyze-tags, merge-tags, get-library-stats, library-health-report
  - **记忆** (16)：record-profile-dimension, extract-user-profile, remember-fact, get-user-memory, search-user-memory, forget-fact, clear-user-profile, save-rule, delete-rule, get-recent-summaries, get-skill-stats, get-failure-patterns, diagnose-tool-health, get-experience-insights, record-knowledge, query-knowledge
  - **大脑** (9)：brain-extract-concepts, brain-search-concepts, brain-get-network, brain-extract-from-conversation, brain-explain-concept, brain-forget-concept, brain-find-gaps, brain-generate-digest, brain-cleanup-data
  - **任务** (6)：task-create, task-list, task-get, task-update, task-delete, task-stats
  - **订阅** (6)：rss-subscribe, rss-list-feeds, rss-update-feed, rss-list-items, discover-rss-feeds, rss-score-relevance
  - **定时** (5)：cron-list, cron-create, cron-update, cron-delete, cron-run
  - **对话历史** (7)：chat-list-sessions, chat-get-session, chat-get-messages, chat-search-sessions, chat-search-messages, chat-search-exchange, chat-get-stats
  - **阅读器** (5)：explain-text, summarize-section, read-clipboard, translate-text, execute-code
  - **技能管理** (4)：get-skill, create-skill, update-skill, delete-skill

### 📚 Memory 系统
- **双层架构**：
  - **Facts（长期记忆）**：用户偏好、重要决策、项目信息，支持漂移检测与自动过期
  - **History（短期记忆）**：对话日志，AI 自动生成会话摘要
- **Per-Soul 隔离**：不同人格的记忆完全隔离
- **持久化存储**：基于 Zotero.DB，可靠存储

### 🔌 MCP 客户端
- **连接外部工具**：连接 MCP 服务器（stdio、SSE、HTTP），将外部工具引入 Leadero
- **工具桥接**：MCP 工具与内置技能并列出现在 Agent 工具列表中
- **中继支持**：通过中继连接远程 MCP 服务器

---

## 🚀 快速开始

### 安装插件

1. **下载插件**
   ```bash
   git clone https://github.com/Liozhang/leadero.git
   cd leadero
   npm install
   npm run build
   ```

2. **在 Zotero 8 中安装**
   - 拖拽 `.scaffold/build/leadero.xpi` 到 Zotero 窗口
   - 或：Zotero → Tools → Add-ons → Install Add-on from File

3. **配置 AI Provider**
   - 打开 Zotero → Edit → Preferences → Leadero
   - 选择 AI 提供商（Anthropic、OpenAI、Google 或自定义 OpenAI 兼容 API）
   - 配置 API Key、Base URL、模型

4. **自定义供应商**
   - 在 `ai.customProviders` JSON 配置中添加自定义供应商条目
   - 支持任意 OpenAI 兼容 API（DeepSeek、GLM、Ollama、LM Studio 等）

### 使用聊天面板

1. 选中任意文献条目
2. 在右侧 ItemPane 找到 "Leadero Chat"
3. 输入消息并发送
4. AI 将基于 Soul 人格和 Memory 记忆进行回复

### 使用右键菜单

1. 右键点击文献条目
2. 选择 Leadero 子菜单：
   - **Ask Leadero** - 打开聊天面板询问关于此条目
   - **Summarize this item** - AI 生成摘要
   - **Generate notes** - AI 创建阅读笔记
   - **Find related items** - 查找相关文献

---

## ⚙️ 配置

### AI 提供商设置

打开 Zotero → Edit → Preferences → Leadero 标签页：

1. **选择 AI 提供商**：Anthropic (Claude)、OpenAI、Google (Gemini) 或 Custom (OpenAI 兼容)
2. **配置 Provider**：设置 API Key、Base URL、模型等参数
3. **自定义 Provider**：通过 JSON 配置添加任意 OpenAI 兼容 API

### 自定义 AI 提供商

如需添加未内置的 AI 服务（DeepSeek、GLM、Ollama、Together AI 等），可通过 `ai.customProviders` JSON 配置：

```json
[
  {
    "id": "my-provider",
    "name": "My Custom Provider",
    "baseUrl": "https://api.example.com/v1",
    "apiKey": "your-api-key",
    "defaultModel": "model-name",
    "enabled": true
  }
]
```

---

## 🏗️ 项目结构

```
leadero/
├── addon/                    # 插件资源
│   ├── manifest.json         # 插件清单
│   ├── bootstrap.js          # 生命周期脚本
│   ├── prefs.js              # 默认偏好设置
│   ├── content/
│   │   ├── icons/            # 图标资源
│   │   ├── css/              # 样式文件
│   │   ├── skills/           # 技能功能说明文档 (10)
│   │   ├── souls/            # 人格定义 (13)
│   │   ├── prompts/          # 提示词模板 (27)
│   │   └── format-templates/ # 引用格式模板 (5)
│   └── locale/               # 本地化 (zh-CN/zh-TW/en-US)
├── src/                      # TypeScript 源码
│   ├── react/                # React UI (iframe 模式)
│   ├── types/                # 类型定义
│   ├── bridge/               # PostMessage 桥接 (iframe ↔ XUL)
│   ├── core/                 # 核心系统
│   │   ├── agent/            # Agent 引擎 (ReAct 循环)
│   │   ├── ai/               # AI Provider (AIProviderRegistry)
│   │   ├── brain/            # Brain 知识提取
│   │   ├── context/          # 上下文管理
│   │   ├── soul/             # Soul 人格系统
│   │   ├── skill/            # Skill 系统
│   │   │   └── builtin/      # 内置技能 (163)
│   │   ├── memory/           # Memory 记忆系统
│   │   ├── mcp/              # MCP 客户端
│   │   ├── research/         # 研究辅助
│   │   ├── search/           # 搜索管线
│   │   ├── vision/           # 视觉分析
│   │   ├── metadata/         # 元数据提取
│   │   ├── reading/          # 阅读进度追踪
│   │   ├── pdf/              # PDF 处理
│   │   ├── export/           # 文档导出
│   │   ├── cron/             # 定时任务
│   │   ├── task/             # 任务管理
│   │   ├── experience/       # 经验学习
│   │   ├── verification/     # 声明验证
│   │   ├── citation/         # 引用格式化
│   │   ├── security/         # 代码执行沙箱
│   │   ├── routing/          # Agent 路由
│   │   ├── state/            # 状态管理
│   │   └── ...               # 更多模块
│   ├── ui/                   # XUL UI 组件
│   │   ├── brain/            # Brain 知识面板
│   │   ├── chat/             # 聊天窗口
│   │   ├── notification/     # 通知组件
│   │   ├── profile/          # 用户画像
│   │   ├── semantic/         # 语义搜索
│   │   ├── shortcuts/        # 快捷键管理
│   │   ├── research/         # 研究 UI
│   │   ├── usage/            # 用量展示
│   │   ├── graph/            # 图谱仪表板
│   │   └── extract/          # 文献提取
│   ├── modules/              # Zotero 集成模块
│   ├── utils/                # 工具函数
│   ├── hooks.ts              # 应用钩子
│   └── addon.ts              # 插件类
└── tests/                    # 测试文件
```

---

## 🔧 开发

### 环境要求

- Node.js 18+
- npm 或 yarn
- Zotero 8.0+
- TypeScript 5.8+

### 构建命令

```bash
# 安装依赖
npm install

# 开发模式（自动重载）
npm start

# 生产构建
npm run build

# 运行测试
npm test

# 发布新版本
npm run release
```

---

## 📖 文档

- [Zotero 8 开发指南](https://www.zotero.org/support/dev/zotero_8_for_developers)
- [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template)

---

## 🤝 贡献与支持

Leadero 凝聚了开源社区的集体智慧——每一行代码背后，都有全球开发者的心血。

### 开源承诺

本项目基于 [AGPL-3.0](LICENSE) 协议开源。任何基于本项目的二次开发必须同样开源。
你可以 fork、修改、再分发，但源代码必须保持开放。知识应当自由流通。

### 支持我们

与其默默 fork 从头来过，不如成为贡献者：

- 💬 **提 Issue 和功能需求** —— 每一条都会被认真对待
- 🔧 **提 Pull Request** —— 代码、文档、翻译均可
- ☕ **[赞助](FUNDING.md)** —— 帮助项目持续发展

赞助者的功能需求会被优先考虑。我们不承诺全部实现，但承诺认真倾听。

### 加入讨论

Leadero 服务于全球研究者。我们欢迎：

- 需要更好研究工具的学者
- 想要塑造学术 AI 未来的开发者
- 任何有想法、有反馈、有问题的人

让我们一起把它做好。

### 开发规范

- 使用 TypeScript 编写代码
- 遵循 ESLint 规则
- 添加必要的注释
- 更新相关文档

---

## 📄 许可证

本项目采用 [AGPL-3.0](LICENSE) 开源许可证。

---

## 🙏 致谢

- [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template) - 插件脚手架
- [Zotero 8 for Developers](https://www.zotero.org/support/dev/zotero_8_for_developers) - 官方开发文档
- [Vercel AI SDK](https://sdk.vercel.ai/) - AI 对话与 Agent 框架
- [ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629) - Agent 理论基础

---

## 📮 联系方式

- Issues: [GitHub Issues](https://github.com/Liozhang/leadero/issues)
- Discussions: [GitHub Discussions](https://github.com/Liozhang/leadero/discussions)

---

<div align="center">

**Built by researchers, for researchers.**

</div>