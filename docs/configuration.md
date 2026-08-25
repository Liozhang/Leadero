# Configuration

打开 **Zotero → 工具 → LeadeRo → 打开 Hub**。所有设置集中在 Hub 的 Settings 面板（旧的原生偏好面板已移除）。

## AI Configuration

### AI Provider

Leadero 支持多种 AI Provider，通过统一的模型管理面板配置：

1. **添加 Provider**：设置 Name、Base URL、API Key（支持 Anthropic、OpenAI、Google Gemini、DeepSeek、Moonshot、Qwen、Groq、Together、智谱 GLM、本地模型等）
2. **添加 Model**：为每个 Provider 配置一个或多个模型，指定 Temperature、Context Window 等参数
3. **Feature Assignment**：为不同功能分配不同模型——Chat、Agent、Vision、Translation、Metadata、Embedding
4. **自定义 Provider**：通过 JSON 配置添加任意 OpenAI 兼容 API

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

> **注意**：大多数用户只需配置默认 Provider 即可使用。自定义 Provider 通常用于自部署模型（Ollama、LM Studio 等）。

### AI Advanced Settings

| 配置项           | Pref Key              | 默认值   | 说明                                  |
| ---------------- | --------------------- | -------- | ------------------------------------- |
| Temperature      | `ai.temperature`      | `0.7`    | 全局默认温度，模型和 Agent 级别可覆盖 |
| Tool Concurrency | `ai.toolConcurrency`  | `3`      | Agent 同时执行的工具数上限            |
| Max Iterations   | `ai.maxIterations`    | `100`    | Agent 单次执行最大迭代次数            |
| Max Context      | `ai.model.maxContext` | `128000` | 上下文窗口 Token 上限                 |

### Deep Thinking

Chat 模式可启用扩展思考（Extended Thinking / Reasoning）。Leadero 按请求将思考开关透传给所配模型（如 Anthropic extended thinking、Google Gemini thinkingBudget），无需单独配置思考模型；是否生效取决于所选模型本身的能力。

## Chat & Interaction

### Soul Personality

在 Soul 标签页配置系统提示词模板：

- **14 个预设 Soul**（对用户可见）：default、peer-reviewer、devils-advocate、rebuttal-strategist、writing-coach、organization-master、reader-copilot、digest-agent、synthesis-agent、lab-senior、translation-bridge、datasource-manager、design-advisor、interrogator。另有 `discussion-facilitator`、`user-memory` 两个系统内部 Soul，不在选择器中显示
- **自定义 Soul**：点击 "+ Add" 创建，设置 Name、Style & Habits、Knowledge & Boundaries
- **导入**：支持导入 `.md` 文件作为自定义 Soul

### Agent Configuration

在 Agent 标签页配置代理：

- 绑定 Soul 人格、选择可用 Skills、设置参数
- 支持 System / Preset / Custom 三个级别
- 可在 Chat 窗口工具栏切换 Agent

### Prompt Templates

在 `prompts.customDir` 指定的目录中放置 `.md` 文件，即可作为 Chat Prompts 下拉菜单中的可选模板。

### Skills

- **内置 Skills**：随插件提供的功能（当前静态定义约 167 个，见 [skills.md](skills.md)）
- 可批量启用/禁用，支持导入

## Translation & Clipboard

| 配置项             | Pref Key             | 默认值  | 说明               |
| ------------------ | -------------------- | ------- | ------------------ |
| Enable Translation | `translate.enabled`  | `false` | 启用翻译功能       |
| Auto Translate     | `translate.auto`     | `false` | 自动翻译选中文本   |
| Max Characters     | `translate.maxChars` | `10000` | 单次翻译最大字符数 |

可在阅读器侧边栏中显示翻译面板，并指定专用的 Translation Model。

## Search & Integration

### Search Engine

| 配置项                | Pref Key                     | 默认值       | 说明                 |
| --------------------- | ---------------------------- | ------------ | -------------------- |
| Default Search Engine | `search.web.defaultProvider` | `duckduckgo` | 默认网络搜索引擎     |
| AI Query Rewrite      | `search.queryRewrite`        | `true`       | 使用 AI 改写搜索查询 |

支持的搜索引擎：DuckDuckGo（免费）、Serper.dev、Brave Search、Tavily、Google Custom Search、Bing、Perplexity、Exa.ai、SearXNG、Wikipedia、archive.org

### Search API Keys

在 Hub 设置中配置各搜索引擎的 API Key。DuckDuckGo 和 Wikipedia 无需 Key。

学术搜索 API：SerpAPI、CORE、Semantic Scholar、OpenAlex、Dimensions、PubMed、GitHub Token。

### Sci-Hub Settings

配置 Sci-Hub 镜像列表（逗号分隔），留空使用内置默认列表。

### Custom PDF Sources

通过 JSON 配置自定义 PDF 解析源。

## MCP Server

| 配置项               | Pref Key              | 默认值  | 说明                   |
| -------------------- | --------------------- | ------- | ---------------------- |
| Enable MCP Client    | `mcp.client.enabled`  | `false` | 启用 MCP 客户端        |
| Server Configuration | `mcp.client.servers`  | `""`    | MCP 服务器配置（JSON） |
| Relay URL            | `mcp.client.relayUrl` | `""`    | MCP 中继服务器地址     |

支持 stdio、SSE、HTTP 连接方式。

## Automation & Advanced

### Auto Analysis

| 配置项                   | Pref Key                 | 默认值  | 说明               |
| ------------------------ | ------------------------ | ------- | ------------------ |
| Auto Analyze New Item    | `autoAnalyze.new`        | `false` | 新条目自动分析     |
| Re-analyze on Tag Change | `autoAnalyze.tagChange`  | `false` | 标签变更时重新分析 |
| Analyze on Annotation    | `autoAnalyze.annotation` | `false` | 添加标注时触发分析 |
| Analysis Delay           | `autoAnalyze.delay`      | `2000`  | 分析延迟（ms）     |

### Auto Scan

| 配置项             | Pref Key              | 默认值  | 说明               |
| ------------------ | --------------------- | ------- | ------------------ |
| Auto-scan Metadata | `autoScan.enabled`    | `false` | 自动扫描条目元数据 |
| Auto-create Notes  | `autoScan.createNote` | `true`  | 自动创建扫描笔记   |

### Auto Actions（无需 AI Token）

| 配置项              | Pref Key                        | 默认值  | 说明                 |
| ------------------- | ------------------------------- | ------- | -------------------- |
| Retraction Check    | `autoActions.retractionCheck`   | `false` | 检查新条目的撤稿状态 |
| Annotation Tag Sync | `autoActions.annotationTagSync` | `false` | 同步标注标签到父条目 |
| Duplicate Check     | `autoActions.duplicateCheck`    | `false` | 新条目查重           |
| Action Delay        | `autoActions.delay`             | `3000`  | 操作延迟（ms）       |

### Academic Brain

AI 驱动的学术知识提取和管理：

| 配置项               | Pref Key                    | 默认值  | 说明                           |
| -------------------- | --------------------------- | ------- | ------------------------------ |
| Enable Brain         | `brain.enabled`             | `false` | 启用学术知识图谱               |
| Manual Only          | `brain.manualOnly`          | `true`  | 仅手动触发（不自动学习）       |
| Batch Limit          | `brain.batchLimit`          | `5`     | 批量提取上限                   |
| Confidence Threshold | `brain.confidenceThreshold` | `0.5`   | 最低置信度                     |
| Abstraction Level    | `brain.abstractionLevel`    | `L3`    | 最低抽象层级（L1-L5）          |
| Infer Relations      | `brain.inferRelations`      | `false` | 推断概念关系（消耗额外 Token） |

知识来源：论文全文 (`brain.source.papers`)、标注与高亮 (`brain.source.annotations`)、用户笔记 (`brain.source.notes`)。

> **注意**：Brain 功能消耗大量 AI Token，启用前请确保 Token 预算充足。

### Discovery & Recommendations

| 配置项                | Pref Key                | 默认值  | 说明                          |
| --------------------- | ----------------------- | ------- | ----------------------------- |
| Auto-extract Concepts | `discovery.autoExtract` | `false` | 分析论文时自动提取概念        |
| Search Blacklist      | `discovery.blacklist`   | `{}`    | 排除低质量来源（按域名/期刊） |

### Vision

Vision 无独立总开关：将一个具备视觉能力（`capabilities` 含 `vision`）的模型分配到 Vision 功能位即可使用；`ai.selection.vision` 指定默认视觉模型。

| 配置项               | Pref Key                | 默认值  | 说明               |
| -------------------- | ----------------------- | ------- | ------------------ |
| Vision Model Route   | `ai.selection.vision`   | `""`    | 默认视觉模型路由   |

### PDF 解析后端

解析后端由 `pdfParser.backend` 选择（`opendataloader` | `mineru`，默认 `opendataloader`），MinerU 不可用时自动级联回退。

**OpenDataLoader（本地 JVM 引擎）**：更精确的文本提取、表格解析和结构识别：

| 配置项                    | Pref Key                                | 默认值    | 说明                     |
| ------------------------- | --------------------------------------- | --------- | ------------------------ |
| Enable OpenDataLoader     | `pdfParser.opendataloader.enabled`      | `true`    | 启用 ODL 解析            |
| Table Recognition         | `pdfParser.opendataloader.tableEnable`  | `default` | 表格识别模式 default/cluster |
| Extract Images            | `pdfParser.opendataloader.returnImages` | `false`   | 提取图片并嵌入 Markdown  |
| Timeout                   | `pdfParser.opendataloader.timeout`      | `300`     | 超时（秒）               |

**MinerU（远程 VLM 引擎）**：公式/表格质量更优，适合复杂版面：

| 配置项        | Pref Key                   | 默认值                   | 说明                              |
| ------------- | -------------------------- | ------------------------ | --------------------------------- |
| Mode          | `pdfParser.mineru.mode`    | `cloud`                  | cloud（官方 API）/ local（自部署）|
| API Token     | `pdfParser.mineru.apiToken`| `""`                     | cloud 模式的 Bearer Token         |
| Server URL    | `pdfParser.mineru.serverUrl`| `http://127.0.0.1:8000` | local 模式自部署端点              |
| Model         | `pdfParser.mineru.model`   | `vlm`                    | vlm / pipeline                    |
| Language      | `pdfParser.mineru.language`| `en`                     | OCR / 文档语言                    |

**PDF Layout Analysis**：内置分析引擎，检测多栏布局、表格、公式、图表、引用标记等（`pdfAnalysis.*` 系列，默认全部启用）。

### Code Execution

| 配置项                | Pref Key                            | 默认值   | 说明                     |
| --------------------- | ----------------------------------- | -------- | ------------------------ |
| Enable Code Execution | `security.codeExec.enabled`         | `false`  | 允许 AI 执行代码         |
| Execution Timeout     | `security.codeExec.timeout`         | `300000` | 执行超时（ms）           |
| Whitelist             | `security.codeExec.whitelist`       | `[]`     | 允许的命令白名单（JSON） |
| Max Output Length     | `security.codeExec.maxOutputLength` | `100000` | 输出长度上限             |

> 代码执行支持 JavaScript、Python、R、Node.js、Bash 等。可通过白名单自动批准，或逐次手动确认。

### Shortcuts

在 Hub 设置的 Shortcuts 部分自定义快捷键。涵盖：

- **Chat 操作**：打开聊天、快速提问、新建会话、搜索、清空、导出、切换侧边栏、聚焦输入框
- **Soul 操作**：切换 Soul 人格
- **Item 操作**：摘要、生成笔记、查找相关、查找 PDF、语义搜索、导入文章、推荐标签

留空使用默认快捷键。

### Advanced

| 配置项                | Pref Key                        | 默认值   | 说明                 |
| --------------------- | ------------------------------- | -------- | -------------------- |
| Debug Logging         | `advanced.debugLog`             | `false`  | 启用调试日志         |
| Request Timeout       | `advanced.timeout`              | `300000` | 请求超时（ms）       |
| Context Budget Items  | `context.budget.maxItems`       | `5`      | 上下文预算最大条目数 |
| Context Budget Tokens | `context.budget.abstractTokens` | `500`    | 摘要 Token 预算      |
| Cron Enabled          | `cron.enabled`                  | `false`  | 启用定时任务         |
| Cron Poll Interval    | `cron.pollInterval`             | `60000`  | 轮询间隔（ms）       |

### Data Management

在 Hub 设置的 Data Management 部分：

- **Clear AI Cache**：清除 AI 响应缓存
- **Reset All Data**：删除所有 Leadero 数据库表和配置（不可逆，需输入 "RESET" 确认）

---

> API Key 存储在本地 Zotero Profile 中。请确保 Zotero 数据目录受系统访问控制保护。详细实现见 `addon/prefs.js` 和 `src/core/ai/` Provider 注册系统。
