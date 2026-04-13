# Leadero

> **Leading open academic agent for Zotero**

一个轻量级 AI Agent 插件，为 Zotero 8 带来智能对话、Soul 人格系统和多渠道通讯能力

[![Zotero](https://img.shields.io/badge/Zotero-8.x-blue)](https://www.zotero.org/)
[![License](https://img.shields.io/badge/License-AGPL--blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue)](https://www.typescriptlang.org/)

## ✨ 特性

### 🤖 AI Agent 核心
- **ReAct 循环**：Think → Act → Observe 智能推理
- **工具调用**：支持 Zotero 数据查询、笔记创建、标注提取等
- **多 Provider**：OpenAI、Claude、智谱 GLM、本地模型（Ollama/LM Studio）

### 🎭 Soul 系统
- **预设人格**：Default（通用助手）、Academic（学术严谨）、Creative（创意发散）
- **自定义人格**：通过 Markdown 定义，支持 YAML frontmatter 配置
- **独立记忆**：每个 Soul 拥有独立的长期记忆和对话历史
- **动态切换**：无缝切换人格，保持上下文连贯性

### 🛠️ Skill 系统
- **Markdown 定义**：技能以 Markdown 文件定义，易于扩展
- **内置技能（20+）**：
  - **搜索与检索**：search-items, get-item, get-notes, get-annotations, get-pdf-text, get-collections
  - **笔记管理**：create-note, update-note, delete-note, append-to-note
  - **标签管理**：add-tags, remove-tags, set-tags
  - **收藏夹管理**：create-collection, add-to-collection
  - **字段修改**：update-item-field
  - **批量操作**：batch-update-tags
  - **导出功能**：export-notes (Markdown/JSON/文本)
  - **分析技能**：analyze-paper, summarize-pdf, generate-notes, manage-citations

### 📚 Memory 系统
- **双层架构**：
  - **Facts（长期记忆）**：用户偏好、重要决策、项目信息
  - **History（短期记忆）**：对话日志，超过 20 条自动整合
- **Per-Soul 隔离**：不同人格的记忆完全隔离
- **持久化存储**：基于 Zotero.DB，可靠存储

### 🌐 多渠道通讯
- **Chat 面板**：Zotero 内置聊天界面
- **Telegram**：Bot API 长轮询
- **企业微信/飞书**：Webhook 集成
- **Discord**：WebSocket Gateway 实时通讯
- **Slack**：Socket Mode WebSocket

### 🔌 MCP Server (预留功能)
> ⚠️ **注意：MCP 功能当前默认关闭，暂未启用。未来版本中将支持通过 MCP 协议连接外部 AI 工具。**
- **本地 TCP 服务**：在 localhost 启动 JSON-RPC 2.0 服务
- **工具暴露**：search_items、get_item、get_notes、list_collections、ask_claw
- **Claude 集成**：可被 Claude Desktop 等 MCP 客户端调用

### 🎯 命令模式（规划中）
- **智能意图分析**：结合规则和 LLM，准确理解用户命令
- **可视化执行计划**：清晰展示操作步骤，支持用户确认
- **渐进式执行反馈**：实时进度显示，执行状态透明
- **错误恢复机制**：支持重试、暂停、恢复、取消
- 详细设计文档：`docs/COMMAND_MODE_DESIGN.md`

---

## 🚀 快速开始

### 安装插件

1. **下载插件**
   ```bash
   git clone https://github.com/user/zotero-claw.git
   cd zotero-claw
   npm install
   npm run build
   ```

2. **在 Zotero 8 中安装**
   - 拖拽 `.scaffold/build/zotero-claw.xpi` 到 Zotero 窗口
   - 或：Zotero → Tools → Add-ons → Install Add-on from File

3. **配置 AI Provider**
   - 打开 Zotero → Edit → Preferences → Claw → AI Provider
   - 选择默认 AI 提供商（OpenAI/Claude/智谱/本地模型等）
   - 输入对应的 API Key
   - 配置 Base URL（如使用自定义端点）
   - 选择模型名称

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
2. 在右侧 ItemPane 找到 "Claw Chat"
3. 输入消息并发送
4. AI 将基于 Soul 人格和 Memory 记忆进行回复

### 使用右键菜单

1. 右键点击文献条目
2. 选择 Claw 子菜单：
   - **Ask Claw** - 打开聊天面板询问关于此条目
   - **Summarize this item** - AI 生成摘要
   - **Generate notes** - AI 创建阅读笔记
   - **Find related items** - 查找相关文献

---

## ⚙️ 配置

### AI 提供商设置

打开 Zotero → Edit → Preferences → Claw → AI Provider 标签页：

1. **选择默认 AI 提供商**：OpenAI、Claude (Anthropic)、Zhipu、Gemini、GLM Coding、DeepSeek、Moonshot、Groq、Together、Local (Ollama/LM Studio)
2. **输入 API Key**：根据所选提供商填写对应的密钥
3. **配置 Base URL**（可选）：如需使用自定义端点或代理
4. **设置模型名称**：如 `gpt-4o`、`claude-sonnet-4-20250514`、`glm-4` 等
5. **调整参数**：Temperature、Max Tokens、流式响应等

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
zotero-claw/
├── addon/                    # 插件资源
│   ├── manifest.json         # 插件清单
│   ├── bootstrap.js          # 生命周期脚本
│   ├── prefs.js              # 默认偏好设置
│   ├── content/
│   │   ├── icons/            # 图标资源
│   │   ├── css/              # 样式文件
│   │   ├── skills/           # 技能定义
│   │   └── souls/            # 人格定义
│   └── locale/               # 本地化
├── src/                     # TypeScript 源码
│   ├── types/                # 类型定义
│   ├── core/                 # 核心系统
│   │   ├── agent/            # Agent 引擎
│   │   ├── ai/               # AI Provider 集成
│   │   │   └── providers/    # 各提供商实现
│   │   ├── soul/             # Soul 人格系统
│   │   ├── skill/            # Skill 系统
│   │   │   └── builtin/      # 内置技能
│   │   ├── memory/           # Memory 记忆系统
│   │   ├── channel/          # 通讯渠道
│   │   │   └── channels/     # 各渠道实现
│   │   ├── command/          # 命令模式（ExecutionPlanner）
│   │   ├── vision/           # 视觉分析
│   │   ├── metadata/         # 元数据提取
│   │   ├── mcp/              # MCP Server
│   │   └── ...               # 其他核心模块
│   ├── ui/                   # UI 组件
│   │   ├── chat/             # 聊天窗口
│   │   ├── command/          # 命令输入
│   │   ├── semantic/         # 语义搜索
│   │   └── ...               # 其他 UI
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
- **`addon/content/skills/`**：内置技能的 handler 注册（由 `SkillManager.registerBuiltinSkills()` 硬编码加载）
  - 注意：`addon/content/skills/` 下的 markdown 文件（RSS、重复项、撤回等）仅作为功能说明文档，不直接加载为技能定义
- **`addon/content/souls/`**：预设人格定义（Markdown）
- **`docs/skill-templates/`**：历史预设技能模板参考（已废弃，供创建自定义技能时参考）

---

## 📖 文档

- [开发文档](./TESTING_GUIDE.md) - 测试指南
- [Zotero 8 开发指南](https://www.zotero.org/support/dev/zotero_8_for_developers)
- [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template)

---

## 🤝 贡献

欢迎贡献！请随时：

1. 提交 Issue 报告 Bug
2. 提交 Pull Request 贡献代码
3. 分享您创建的 Soul 或 Skill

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

- Issues: [GitHub Issues](https://github.com/user/zotero-claw/issues)
- Discussions: [GitHub Discussions](https://github.com/user/zotero-claw/discussions)

---

<div align="center">

**Made with ❤️ for the Zotero community**

</div>
