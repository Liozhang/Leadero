# Architecture

## 项目目录结构

```
leadero/
├── addon/                    # 插件资源
│   ├── manifest.json         # 插件清单
│   ├── bootstrap.js          # 生命周期脚本
│   ├── prefs.js              # 默认偏好设置
│   ├── content/
│   │   ├── icons/            # 图标资源
│   │   ├── css/              # 样式文件
│   │   ├── souls/            # Soul 定义 (15)
│   │   ├── prompts/          # 提示词模板 (25)
│   │   └── format-templates/ # 引用格式模板 (5)
│   └── locale/               # 本地化 (zh-CN/zh-TW/en-US)
├── src/                      # TypeScript 源码
│   ├── react/                # React UI (iframe 模式)
│   ├── types/                # 类型定义
│   ├── bridge/               # PostMessage 桥接 (React ↔ 特权侧)
│   ├── core/                 # 核心系统
│   │   ├── agent/            # Agent 引擎 (ReAct 循环)
│   │   ├── ai/               # AI Provider 注册
│   │   ├── context/          # 上下文管理
│   │   ├── soul/             # Soul 人格系统
│   │   ├── tool/             # 工具系统 (213 builtin tools, 120 handler modules)
│   │   ├── memory/           # 双层记忆系统
│   │   ├── mcp/              # MCP 客户端
│   │   ├── research/         # Deep Research 任务管线
│   │   ├── pipeline/         # Pipeline Engine + StateBuilder + Persistence
│   │   ├── brain/            # 知识提取与图谱（含 BeliefRevisor/EvidenceChain）
│   │   ├── validation/       # 验证系统 (CrossSoulValidator, CorrectionLoop, parseReview)
│   │   └── ...               # 其他 40+ 个功能模块
│   ├── ui/                   # XUL UI 组件
│   │   ├── chat/             # 聊天窗口
│   │   ├── brain/            # 知识面板
│   │   ├── graph/            # 图谱仪表板
│   │   ├── notification/     # 通知组件
│   │   └── ...               # 其他 UI 模块
│   ├── modules/              # Zotero 集成模块
│   ├── utils/                # 工具函数
│   ├── hooks.ts              # 应用钩子
│   └── addon.ts              # 插件入口类
└── tests/                    # 测试文件
```

## 核心架构决策

### 双模式运行：iframe + XUL

- **iframe 模式**：React UI 在 HTML iframe 中运行，通过 `PostMessageBridge` 与 Zotero XUL 主进程通信
- **Legacy 模式**：侧边栏等旧 UI 可直接嵌入 XUL 窗口
- 所有新 hook/组件必须通过 `runningInIframe()` 兼容双模式

### Bridge 通信

- 统一协议层 `PostMessageBridge`（`leadero-req` / `leadero-res` / `leadero-notify`），窗口桥继承 `BaseWindowBridge`：`SidebarBridge`（主窗口侧栏，XUL 直挂非 iframe）、`ChatWindowBridge`、`HubWindowBridge`；React 侧另有轻量 client（`hubBridge` / `trackingBridge` / `backgroundTasksBridge` 等）
- `postMessage` 必须节流/批量处理
- 每个 Bridge 的 `handleIframeMessage` 使用 `setTimeout(() => {}, 0)` 包裹异步请求，防止 Promise 拒绝被 Gecko 消息事件处理器静默吞掉
- 组件销毁时必须清理所有 listener 和定时器

### Provider 路由

- 使用 feature-specific 查找，禁止 fallback 降级
- 用户选择 → 命令关键词 → 通道 → 上下文 → 默认

### Academic Agent Harness

学术 agent 的执行框架，覆盖 18 项 P0-P3 改进，目标是让研究过程具备可验证性、可追溯证据链、跨会话认知连续性：

- **P0 验证**：CrossSoulValidator 实现跨 soul 交叉审核（peer-reviewer 灵魂）；CorrectionLoop 将审核结果转为结构化修订建议（以 warning 呈现，当前不自动回送写作 Agent）；parseReview 解析评审结构化结果；MetadataVerifier 检测捏造标题/年份（同步、只读、零 LLM 成本）
- **P0 证据管理**：EvidenceChain 维护声明-证据双向链接，支持矛盾检测（direct / medium_conflict）与 netConfidence 计算；BeliefRevisor 消费矛盾结果并触发 brain schema v6 信念降级（active → deprecated/superseded）
- **P0 认知连续性**：SessionSummarizer 在会话结束时生成摘要并写入 MemoryStore；MemoryManager 跨会话检索长期记忆，为后续任务提供上下文 continuity
- **P1 Pipeline 工程**：Pipeline Engine 拆分为 Engine + StateBuilder + Persistence 三模块（详见下节），PipelineState 支持 checkpoint 序列化
- **P1 Per-session 并发**：runningSessions Map 替换单布尔标志，支持同任务多 session 并行；session-level 取消与状态隔离
- **P2 证据检索**：SemanticMemoryRetriever 扩展为证据搜索后端（详见记忆系统节）
- **P3 自适应**：根据 netConfidence 与 contradiction 密度动态调整下一阶段的探索深度

### Pipeline Engine 重构

将原单文件 pipeline 拆分为三个职责清晰的模块：

- **Engine**：负责 phase 调度、phase 间数据流转、错误恢复；不持有具体业务逻辑
- **StateBuilder**：根据任务类型（research-task vs research-project）构建初始 PipelineState，注入 DimensionRegistry/EvidenceAdapter/CitationNetwork 等依赖
- **Persistence**：负责 PipelineState 序列化/反序列化、checkpoint 落盘、恢复点索引；EvidenceChain 也通过此模块持久化

收益：Engine 专注调度可独立测试；新增任务类型只需扩展 StateBuilder；持久化格式变更不波及引擎。

### Per-session 并发基础

替换原 `isRunning: boolean` 标志：

- `runningSessions: Map<string, boolean>` 按 sessionId 隔离执行上下文
- 每个 SessionState 持有独立的 AbortController、EvidenceChain、PipelineState 引用
- 取消操作按 sessionId 精确执行，不影响其他并发会话
- Bridge 层通过 sessionId 路由 live progress、phase 完成事件

为后续多 agent 协同（如 peer-reviewer 与 writing-coach 同时运行）奠定基础。

### 记忆系统

- **双层架构**：Facts（长期记忆）+ History（短期记忆）
- Per-Soul 隔离：不同 Soul 记忆完全隔离
- 基于 Zotero.DB 持久化存储
- **SemanticMemoryRetriever 证据搜索扩展**（P2 改进）：除原有的语义回忆检索外，新增 evidence 模式——根据 claim 反查支持/反对证据，返回证据片段及来源 item id，供 BeliefRevisor 与 CrossSoulValidator 复用；LRU 缓存与原有检索共享，避免重复 embedding 计算

### Mermaid 渲染

- Mermaid 独立打包为 `mermaid-standalone.js`（`scripts/build-mermaid.cjs`）
- 原因：Mermaid 初始化时闭包捕获 `document`，XUL document 不兼容

---

> 更详细的技术决策和修复历史见 `memory/` 目录下的记忆文件。