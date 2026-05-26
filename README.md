# Leadero

> **Leading open academic agent for Zotero**
> *与其从头造轮子，不如一起让它转得更好。*

一个轻量级 AI Agent 插件，为 Zotero 8 带来智能对话、Soul 人格系统和多渠道通讯能力

[![Zotero](https://img.shields.io/badge/Zotero-8.x-blue)](https://www.zotero.org/)
[![License](https://img.shields.io/badge/License-AGPL--blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue)](https://www.typescriptlang.org/)

## ✨ 特性

### 🤖 AI Agent 核心
- **ReAct 循环**：Think → Act → Observe 智能推理
- **工具调用**：支持 Zotero 数据查询、笔记创建、标注提取等
- **多 Provider**：OpenAI、Claude、智谱 GLM、Gemini、DeepSeek、Moonshot、Groq、Together、本地模型（Ollama/LM Studio）

### 🎭 Soul 系统
- **预设人格（20）**：Default（通用助手）、Academic（学术严谨）、Creative（创意发散）、Digest Agent（文献摘要）、Reader Copilot（阅读助手）、Synthesis Agent（综合分析）、User Memory（用户画像）、Research Advisor、Lab Senior、Peer Reviewer、Writing Coach、Grant Writer、Devil's Advocate、Methodology Consultant 等
- **自定义人格**：通过 Markdown 定义，支持 YAML frontmatter 配置
- **独立记忆**：每个 Soul 拥有独立的长期记忆和对话历史
- **动态切换**：无缝切换人格，保持上下文连贯性

### 🛠️ Skill 系统
- **TypeScript 定义**：技能以 TypeScript 文件定义，易于扩展和维护
- **内置技能（68 个）**：覆盖文献管理的全流程操作
  - **搜索与检索**：search-library, search-academic-literature, search-web, get-item, get-notes, get-annotations, get-pdf-text, get-collections
  - **笔记管理**：create-note, update-note, delete-note, append-to-note
  - **标签管理**：modify-tags (add/remove/replace)
  - **收藏夹管理**：create-collection, add-to-collection, list-collections, remove-from-collection, move-to-collection, delete-collection
  - **批量操作**：batch-update-item-fields
  - **导出功能**：export-notes (Markdown/JSON/文本), export-docx, format-citation, generate-bibliography
  - **分析技能**：analyze-paper, summarize-pdf, generate-notes, manage-citations, paper-gap-analysis, deep-literature-review
  - **PDF 处理**：get-pdf-text, analyze-paper-figures, extract-paper-images, extract-paper-keywords, extract-paper-references, summarize-section
  - **文献导入**：import-article, download-and-attach-pdf, download-pdf-from-url, attach-web-snapshot
  - **学术研究**：trace-citation-chain, rank-items-by-relevance, search-annotations, draft-review, find-research-gaps, generate-hypotheses
  - **RSS 订阅**：rss-subscribe, rss-list-feeds, rss-update-feed, rss-list-items, discover-rss-feeds
  - **任务管理**：task-create, task-list, task-get, task-update, task-delete, task-stats, task-search
  - **重复检测**：find-duplicates, merge-duplicates, merge-duplicate-sets
  - **撤稿检查**：check-retraction, scan-retractions
  - **记忆系统**：update-profile, get-memory, search-memory, remember, forget, set-rule, remove-rule
  - **工具类**：translate-text, read-clipboard, generate-image, execute-code, explain-text, visit-webpage
  - **跨论文分析**：qa-cross-papers, compare-papers, cluster-annotations, synthesize-notes, score-paper
- **功能说明文档（10 个）**：Markdown 格式的详细技能文档

### 📚 Memory 系统
- **双层架构**：
  - **Facts（长期记忆）**：用户偏好、重要决策、项目信息，支持漂移检测与自动过期
  - **History（短期记忆）**：对话日志，AI 自动生成会话摘要
- **Per-Soul 隔离**：不同人格的记忆完全隔离
- **持久化存储**：基于 Zotero.DB，可靠存储

### 🌐 多渠道通讯（10 个渠道）
- **Chat 面板**：Zotero 内置聊天界面
- **Telegram**：Bot API 长轮询
- **企业微信 / 飞书**：Webhook 集成
- **Discord**：WebSocket Gateway 实时通讯
- **Slack**：Socket Mode WebSocket
- **LINE / Matrix / DingTalk**：更多渠道支持

### 🔌 MCP Server
- **本地 TCP 服务**：在 localhost 启动 JSON-RPC 2.0 服务
- **工具桥接**：将 Zotero 工具暴露给外部 MCP 客户端
- **Claude 集成**：可被 Claude Desktop 等 MCP 客户端调用

---

## 🚀 快速开始

### 安装插件

1. **下载插件**
   ```bash
   git clone https://github.com/user/leadero.git
   cd leadero
   npm install
   npm run build
   ```

2. **在 Zotero 8 中安装**
   - 拖拽 `.scaffold/build/leadero.xpi` 到 Zotero 窗口
   - 或：Zotero → Tools → Add-ons → Install Add-on from File

3. **配置 AI Provider**
   - 打开 Zotero → Edit → Preferences → Leadero
   - 在 Provider 配置面板中选择 AI 提供商（OpenAI/Claude/智谱/本地模型等）
   - 点击 Provider 可弹出模态面板配置 API Key、Base URL、模型等
   - 支持动态添加/删除自定义 Provider 和模型

4. **功能级供应商分配**（新增）
   - 在同一偏好设置面板的 "AI Feature Assignment" 区域
   - 可为不同功能分配不同的 AI 提供商：
     - **Chat**：简单文本任务（翻译、解释、总结）
     - **Agent**：规划任务（复杂任务分解、执行计划）
     - **Vision**：图像分析
     - **Synthesize**：多论文综合分析
     - **Embedding**：语义搜索（预留）
   - 例如：Chat 用 Claude（对话质量高），Agent 用 GLM Coding（结构化输出强）

5. **自定义供应商**（高级）
   - 在 `ai.customProviders` JSON 配置中添加自定义供应商条目
   - 每个自定义供应商包含：`id`、`name`、`baseUrl`、`apiKey`、`defaultModel`
   - 自定义供应商会自动出现在各功能下拉菜单中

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

1. **选择默认 AI 提供商**：OpenAI、Claude (Anthropic)、Zhipu、Gemini、GLM Coding、DeepSeek、Moonshot、Groq、Together、Local (Ollama/LM Studio)
2. **配置 Provider**：点击 Provider 条目弹出模态面板，可设置 API Key、Base URL、模型等
3. **动态管理**：支持添加/删除自定义 Provider 和模型（ConfigManager 统一管理）

### 功能级供应商分配（多提供商支持）

在 **AI Feature Assignment** 区域，可为不同 AI 功能分配不同的提供商。每个功能独立选择，适应不同场景：

| 功能 | 用途 | 推荐提供商 |
|------|------|-----------|
| **Chat** | 简单文本任务（翻译、解释、总结） | Claude（对话质量）、OpenAI（速度快） |
| **Agent** | 规划任务（复杂任务分解、Execution Plan） | GLM Coding（结构化输出）、Claude（推理强） |
| **Vision** | 图像分析、OCR、图表识别 | OpenAI GPT-4o、Claude Sonnet |
| **Synthesize** | 多论文综合分析、跨论文问答 | Claude（200K 上下文） |
| **Embedding** | 语义搜索（预留，未来支持） | OpenAI text-embedding-3 |

**示例配置**：
- **学术研究模式**：Chat=Claude（深度对话），Agent=GLM Coding（复杂任务规划），Vision=OpenAI（图表分析），Synthesize=Claude（论文综合）
- **成本优化模式**：Chat=DeepSeek（低价），Agent=GLM Coding（专用），Vision=Gemini（免费额度），Synthesize=Claude（质量优先）

### 自定义 AI 提供商

如需添加未内置的 AI 服务（如 Together AI、自定义 Ollama 端点等），可通过 `ai.customProviders` JSON 配置：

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

添加后，自定义提供商会自动出现在各功能分配下拉菜单中，标识为 "(Custom)"。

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
│   │   ├── skills/           # 技能功能说明文档
│   │   ├── souls/            # 人格定义 (20 个)
│   │   └── prompts/          # 提示词模板
│   └── locale/               # 本地化 (zh-CN/zh-TW/en-US)
├── src/                     # TypeScript 源码
│   ├── react/                # React UI (iframe 模式)
│   ├── types/                # 类型定义
│   ├── core/                 # 核心系统
│   │   ├── agent/            # Agent 引擎 (ReAct 循环)
│   │   ├── ai/               # AI Provider (AIProviderRegistry 统一管理)
│   │   ├── brain/            # Brain 知识提取
│   │   ├── context/          # 上下文管理
│   │   ├── soul/             # Soul 人格系统
│   │   ├── skill/            # Skill 系统
│   │   │   └── builtin/      # 内置技能 (~50)
│   │   ├── memory/           # Memory 记忆系统
│   │   ├── channel/          # 通讯渠道
│   │   │   └── channels/     # Telegram/WeCom/Feishu/Discord/Slack/LINE/Matrix/DingTalk
│   │   ├── mcp/              # MCP Server
│   │   ├── research/         # 研究辅助
│   │   ├── vision/           # 视觉分析
│   │   ├── metadata/         # 元数据提取
│   │   ├── reading/          # 阅读调度
│   │   └── translate/        # 翻译管理
│   ├── ui/                   # XUL UI 组件
│   │   ├── brain/            # Brain 知识面板
│   │   ├── chat/             # 聊天窗口
│   │   ├── notification/     # 通知组件
│   │   ├── profile/          # 用户画像
│   │   ├── semantic/         # 语义搜索
│   │   └── shortcuts/        # 快捷键管理
│   ├── modules/              # Zotero 集成模块
│   ├── utils/                # 工具函数
│   ├── hooks.ts              # 应用钩子
│   └── addon.ts              # 插件类
└── tests/                   # 测试文件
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

### 项目结构说明

- **`addon/`**：Zotero 插件资源（manifest、bootstrap、内容文件）
- **`src/`**：TypeScript 源代码
- **`src/core/`**：核心系统实现
- **`src/ui/`**：用户界面组件
- **`src/modules/`**：Zotero 集成模块
- **`addon/content/skills/`**：技能功能说明文档（RSS、重复项、撤回、导出等），仅作文档用途
- **`addon/content/souls/`**：预设人格定义（Markdown，20 个）
- **`docs/skill-templates/`**：历史预设技能模板参考（已废弃，供创建自定义技能时参考）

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
- [ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629) - Agent 理论基础

---

## 📮 联系方式

- Issues: [GitHub Issues](https://github.com/user/leadero/issues)
- Discussions: [GitHub Discussions](https://github.com/user/leadero/discussions)

---

<div align="center">

**Built by researchers, for researchers.**

</div>
