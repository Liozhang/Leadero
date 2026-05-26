# Leadero Roadmap

> Leading Open Academic Agent for Zotero
> Version: 0.1.0 | Last Updated: 2026-05-26 (代码审查 + 文档同步) | Originally: 2026-05-03 (v2 — Opus 深度批判修订)
>
> **2026-05-26 代码审查更新**：621 个文件（含所有类型）/106K 行 TypeScript 代码；20 种灵魂预设；68 个内置技能；22 个 Prompt 模板；10 个通讯渠道；Phase 0 安全与数据完整性项目经代码审查已确认全部修复。

---

## 审判摘要

> 本 Roadmap 经过 Opus 深度批判审查，对初版做出了以下关键修正：
>
> | 原版问题 | 修正 |
> |----------|------|
> | ChatWindow.ts "1900行" 拆分 | **已删除** — 该文件在 commit `d89cea0` 中已被移除，重构已完成 |
> | AgentEngine.ts "812行" | **实际为 1134 行**，但拆分是过度工程，推迟 |
> | 测试覆盖率 "70%→85%" | **虚假前提** — 无 CI、无覆盖率工具、无法度量 |
> | `as any` "50+ 处" | **实际 701 处**，其中 32 处不可避免，21 处可修复 |
> | 6 个"存根"列入 Phase 0 | **4 个为死代码/可接受简化**，仅 TaskStore.count() 需修复 |
> | Phase 1-5 耗时 17+ 周 | **大幅压缩**，聚焦用户价值而非开发者审美 |
>
> ### 2026-05-26 代码审查修正
>
> 对 Phase 0 的所有安全漏洞(S1-S4)和数据完整性问题(D1-D5)进行了逐行代码审查，结论如下：
>
> | 原Phase 0 项目 | 审查结论 | 证据 |
> |---------------|---------|------|
> | S1 HTML导出XSS | **不存在** — `exportToHtml()` 对所有用户数据调用了 `escapeHtml()` | ChatHistoryStore.ts:1063-1102 |
> | S2 SQL LIKE注入 | **不存在** — `searchSessions()`/`searchMessages()`/`TaskStore.count()` 均正确转义 `\` `%` `_` 并使用 ESCAPE 子句 | ChatHistoryStore.ts:538-542,618-631 |
> | S3 MCP中继密钥泄露 | **不存在** — 代码显式注释 "env intentionally omitted to avoid leaking secrets" | MCPClient.ts:240-247 |
> | S4 JS eval未沙箱化 | **不存在** — 双层沙箱: Node.js vm.createContext + Cu.Sandbox(nullPrincipal) | CodeExecutor.ts:173-363 |
> | D1 ChatHistoryStore写操作缺事务 | **不存在** — addMessage/deleteMessage/updateMessage/clearSessionMessages/deleteMessagesFrom/deleteSession 全部使用 executeTransaction | ChatHistoryStore.ts:429,709,728,747,763,360 |
> | D2 MemoryStore批量删除缺事务 | **不存在** — clearSoulMemory/clearAllMemory 均使用 executeTransaction | MemoryStore.ts:257,266 |
> | D3 EmbeddingStore写操作吞噬错误 | **不存在** — storeEmbedding/deleteEmbedding 在 catch 后重新 throw；读方法返回空值是合理降级 | EmbeddingStore.ts:98-101,204-207 |
> | D4 TaskStore.count() 始终返回0或1 | **不存在** — 代码为 `SELECT COUNT(*) as cnt ...` + `rows?.[0]?.cnt ?? 0`，逻辑正确 | TaskStore.ts:494-500 |
> | D5 deleteMessagesFrom 加载10万消息到内存 | **不存在** — 使用 SQL DELETE + 子查询，不加载任何消息到内存 | ChatHistoryStore.ts:762-774 |

**核心原则变更**：从"开发者驱动重构"转向"用户价值驱动交付"

---

## 现状概览

Leadero 是一个功能丰富的 Zotero AI 插件，包含 **68 内置技能、20 种预设灵魂、多 AI 提供商、10 个通信渠道、MCP 服务器** 等核心能力。代码库约 **621 个文件、106K 行 TypeScript 代码**。

### 当前开发重点
- **国际化 (i18n)**：zh-CN / zh-TW / en-US 三语言支持，组件级国际化持续推进中
- **体验系统**：反思引擎、策略学习器、技能指标、故障模式分析器已就位

### 核心架构
```
XUL 窗口 (Zotero Native)
  └── HTML iframe (React SPA)
        └── PostMessageBridge ↔ Core Modules
              ├── Agent Engine (ReAct Loop)
              ├── Skill System (~41 builtin)
              ├── Soul System (20 presets)
              ├── Memory System (Facts + History)
              ├── Search (Semantic + Fulltext + Web)
              ├── Research Orchestrator
              ├── MCP Server (JSON-RPC 2.0)
              └── Channels (Telegram/Discord/Slack/WeCom/...)
```

---

## Phase 0: 质量与安全基线 (1-2 周)

> 目标：修复真实缺陷和安全漏洞，建立 CI 基础设施
> 原版估计：2-3 周 → 修正：1-2 周（删除误判项、聚焦真实问题）

### 0.1 安全漏洞修复 (P0) — ✅ 全部已确认修复

> 经 2026-05-26 代码审查，以下安全项目在实际代码中均已妥善处理，不存在 ROADMAP 初版所述漏洞。

| # | 任务 | 文件 | 审查结论 | 状态 |
|---|------|------|---------|------|
| S1 | HTML 导出 XSS | `core/memory/ChatHistoryStore.ts:1063-1102` | `escapeHtml()` 保护所有用户数据 | ✅ |
| S2 | SQL LIKE 注入 | `core/memory/ChatHistoryStore.ts:538-631` | 正确转义 + ESCAPE 子句 | ✅ |
| S3 | MCP 中继泄露 env 密钥 | `core/mcp/MCPClient.ts:240-247` | 显式保护，env 不发送到中继 | ✅ |
| S4 | JS eval 沙箱化 | `core/security/CodeExecutor.ts:173-363` | 双层沙箱: vm.createContext + Cu.Sandbox(nullPrincipal) | ✅ |

### 0.2 数据完整性修复 (P0) — ✅ 全部已确认修复

> 经 2026-05-26 代码审查，以下数据完整性问题在实际代码中均已妥善处理。

| # | 任务 | 文件 | 审查结论 | 状态 |
|---|------|------|---------|------|
| D1 | ChatHistoryStore 写操作缺少事务 | `core/memory/ChatHistoryStore.ts` | addMessage/deleteMessage/updateMessage/clearSessionMessages/deleteMessagesFrom/deleteSession 全部使用 `executeTransaction` | ✅ |
| D2 | MemoryStore 批量删除缺少事务 | `core/memory/MemoryStore.ts:257,266` | clearSoulMemory/clearAllMemory 均使用 `executeTransaction` | ✅ |
| D3 | EmbeddingStore 写操作静默吞噬错误 | `core/search/EmbeddingStore.ts:98-207` | storeEmbedding/deleteEmbedding 在 catch 后重新 throw | ✅ |
| D4 | TaskStore.count() 功能错误 | `core/task/TaskStore.ts:494-500` | 正确实现 `SELECT COUNT(*)` + 完整 WHERE，返回 `cnt ?? 0` | ✅ |
| D5 | deleteMessagesFrom 加载大量消息到内存 | `core/memory/ChatHistoryStore.ts:762-774` | 使用 SQL DELETE + 子查询，不加载消息到内存 | ✅ |

### 0.3 误判项清理 — ✅ 审查结论确认

> 以下项目经 Opus 审查确认为误判。2026-05-26 代码复查确认这些判断正确。

| 原编号 | 任务 | 审查结论 | 状态 |
|--------|------|----------|------|
| ~~1~~ | HTTPClient 缺少状态码检查 | `Zotero.HTTP.request` 在 4xx/5xx 时已抛异常，不是真正的 Bug | ✅ 确认为误判 |
| ~~2~~ | HTTPPollingChannel 空异常吞噬 | 轮询循环必须容忍单次失败，设计意图合理 | ✅ 确认为误判（Q2 钩子待添加） |
| ~~3~~ | 统一空 catch 块 (17 处) | 大部分是有意的关闭路径 | ✅ 确认为误判（hooks.ts:302 已修复） |
| ~~4~~ | SyncManager 冲突解决 | 死代码 — 默认 pref=false，无 UI 入口 | ✅ 确认为误判 |
| ~~5~~ | DingTalkChannel HMAC 签名 | 不配置 secret 时工作正常 | ✅ 确认为误判 |
| ~~6~~ | MatrixChannel 用户识别 | 当前无用户使用 Matrix 通道 | ✅ 确认为误判 |
| ~~7~~ | TaskStore 子任务查询 | 无消费者代码读取 subtaskIds 字段 | ✅ 确认为误判 |
| ~~9~~ | PDF Fulltext API 回退 | GROBID 主路径正常，所有消费者优雅降级 | ✅ 确认为误判 |

### 0.4 代码质量 (精选)

| # | 任务 | 文件 | 工时 |
|---|------|------|------|
| Q1 | ~~hooks.ts 外层 onStartup 空 catch 加 `Zotero.debug`~~ | `hooks.ts:302-303` | ~~0.1d~~ **已完成** |
| Q2 | ~~HTTPPollingChannel 添加 `onPollError` 钩子调用~~ | `HTTPPollingChannel.ts:91,162` | ~~0.1d~~ **已完成** |
| Q3 | ~~ClaudeSkillExecutor i18n (6 处)~~ | `ClaudeSkillExecutor.ts` | ~~0.5d~~ **已完成** — 全部 6 处已使用 `getString()` |
| Q4 | ~~清理死代码：ConfigManager 4 方法 + DiagramRenderer 1 方法 + SkillManager.loadPresetSkills~~ | ConfigManager, DiagramRenderer, SkillManager | ~~0.5d~~ **已完成** |
| Q5 | ~~恢复 esbuild `drop: ['console']` 生产配置~~ | `zotero-plugin.config.ts:106` | ~~0.1d~~ **已完成** — 生产构建已启用条件 drop |
| Q6 | 清理 34 个过期 worktree-agent-* 分支 | git | 0.1d |

### 0.5 CI 基础设施

| # | 任务 | 说明 | 工时 |
|---|------|------|------|
| CI1 | 建立 GitHub Actions CI | TypeScript 编译检查 + 基础 lint | 1d |
| CI2 | 为 3 个关键模块建立可执行测试 | AgentEngine, SkillManager, ChatHistoryStore | 1d |

---

## Phase 1: 高价值用户功能 (2-3 周)

> 目标：交付用户可感知的核心价值提升
> 原版 Phase 2-4 中高价值项提前；原 Phase 1 架构重构大幅压缩

### 1.1 阅读器增强 (从原 Phase 4 提前)

| # | 任务 | 用户价值 | 工时 | 理由 |
|---|------|----------|------|------|
| U1 | ~~文本选择浮动操作 — 选中文字显示"解释/翻译/总结"~~ | ★★★★★ | ~~3d~~ | **已完成** — `ReaderIntegration.ts` + `readerContextMenu.ts` + reader atoms |
| U2 | 嵌入索引进度 UI | ★★★ | 1d | 低成本消除用户困惑 |

### 1.2 交互增强

| # | 任务 | 用户价值 | 工时 | 理由 |
|---|------|----------|------|------|
| U3 | ~~拖放 Zotero 项目/PDF 到聊天~~ | ★★★★ | ~~2d~~ | **已完成** — `useDragDrop.ts` + `DragDropOverlay.tsx` + `ChatInput.tsx` |
| U4 | 来源引用系统 — AI 回复中的可点击文献卡片 | ★★★★ | 3d | 学术工具核心竞争力 |

### 1.3 命令模式 MVP (从原 Phase 3 简化)

> 原版 6-9 周的完整命令模式是**严重过度工程**。现有 ReAct 循环本身已是多步规划执行器。
> 2 周 MVP：`/plan` 斜杠命令显示预期工具序列，用户可编辑后执行。

| # | 任务 | 用户价值 | 工时 | 理由 |
|---|------|----------|------|------|
| U5 | `/plan` 斜杠命令 — 代理计划预览+编辑+确认 | ★★★ | 5d | 覆盖命令模式 80% 价值，仅用 20% 工时 |

### 1.4 架构微调 (从原 Phase 1 压缩)

> AgentEngine 1134 行拆分 (12 天) 推迟 — 无用户可感知收益，仅开发者审美偏好
> ChatWindow 拆分 (7.5 天) 删除 — 已完成

| # | 任务 | 说明 | 工时 |
|---|------|------|------|
| A1 | 提取 `buildToolDefinitions()` | 消除 SkillManager 中 toAITools/toReadOnlyTools 90% 重复 | 0.5d |
| A2 | 研究模块加固 — 状态一致性 + 取消传播 | `ResearchOrchestrator.ts` 已知缺陷 | 2d |
| A3 | BridgeTransport.ts `as any` 清理 (5 处) | 全部可修复，零风险 | 0.5d |

---

## Phase 2: 集成深化 (2-3 周)

> 目标：深化与 Zotero 的集成，提升嵌入感

### 2.1 React 面板嵌入

> 原版 3-4 周跨 3 个面板 + 全局初始化器，压缩为单面板 MVP

| # | 任务 | 用户价值 | 工时 | 理由 |
|---|------|----------|------|------|
| I1 | LibrarySidebar 最小可行嵌入 (Item Pane) | ★★★ | 5d | 单面板验证用户是否接受嵌入式 UI，再决定是否扩展 |
| I2 | 统一 UMD 入口 | ★★ | 2d | 为多面板共享 Jotai Store 做准备 |

### 2.2 研究模块完善

| # | 任务 | 用户价值 | 工时 |
|---|------|----------|------|
| I3 | Research 进度可视化增强 | ★★★ | 2d |
| I4 | 引用建议系统完善 | ★★★ | 2d |

---

## Phase 3: 打磨与增长准备 (2-3 周)

> 目标：为更广泛用户群做准备

### 3.1 新用户体验

| # | 任务 | 用户价值 | 工时 | 理由 |
|---|------|----------|------|------|
| P1 | Onboarding 向导 — API Key 配置 + 灵魂选择 + 示例对话 | ★★★ | 3d | v0.1 功能稳定后再做，否则引导目标不断变化 |
| P2 | 文献引用悬停预览卡片 | ★★★ | 2d | |

### 3.2 条件推进项

> 以下任务**仅在用户反馈验证需求后**才推进

| # | 任务 | 前置条件 | 工时 |
|---|------|----------|------|
| C1 | ReaderSidebar 面板嵌入 | LibrarySidebar MVP 用户反馈正面 | 5d |
| C2 | 命令模式完整版 (依赖 DAG、暂停/恢复、模板) | `/plan` MVP 证明用户需要 | 4 周 |
| C3 | Thread 线程系统 | 用户要求嵌套子对话 | 2 周 |
| C4 | 设置面板扩展 (React PreferencesWindow) | 现有 4 标签不够用 | 3d |
| C5 | 浮动通知系统替代 ToastManager | 现有 Toast 不满足需求 | 3d |
| C6 | Agent 审批工作流增强 | 现有 PermissionManager 不够用 | 3d |

---

## 远期: 生态与重构 (不排期)

> 以下任务在 v0.1.0 阶段不排期，等待明确需求信号后再启动

### 重构 (当阻碍开发时再做)

| 任务 | 为什么推迟 |
|------|------------|
| AgentEngine 拆分 (1134行→6类) | 无用户可感知收益；当前无 bug 可归因于文件大小；跨 6 文件修改反而增加成本 |
| `as any` 全面收窄 (701处) | 32处不可避免 (Zotero/Firefox API)，21处可修复但无风险；批量处理投入产出比低 |
| 线程系统 | ThreadListView 已存在，会话管理已够用 |
| 测试覆盖率提升 | 无 CI 无覆盖率工具，无法度量，设定无法跟踪的目标是功能失调 |

### 生态 (需要用户基数支撑)

| 任务 | 为什么推迟 |
|------|------------|
| SkillHub 技能市场 | 无第三方开发者，无外部技能贡献者 |
| MCP 生态扩展 | MCP 基础已就位，等待社区需求 |
| 多端同步 | SyncManager 默认禁用，无用户使用，无需求验证 |
| SyncManager 冲突解决 | 死代码，无 UI 入口，无生产路径 |

### 渠道完善 (需要使用数据)

| 任务 | 为什么推迟 |
|------|------------|
| DingTalk HMAC-SHA256 签名 | 不配置 secret 时正常工作 |
| MatrixChannel 用户识别 | 仅在配置 Matrix 时导致回显循环，当前无用户使用 |
| 其他渠道加固 | 无遥测数据确认哪些渠道被实际使用 |

---

## 技术债务跟踪

### Phase 0 范围内

| # | 债务 | 严重性 | 状态 |
|---|------|--------|------|
| T1 | ~~hooks.ts:302 外层 onStartup 空 catch~~ | MED | **已完成** |
| T2 | HTTPPollingChannel 缺少 onPollError 调用 | LOW | Phase 0 Q2 |
| T3 | 6 处 ClaudeSkillExecutor 硬编码字符串 | LOW | Phase 0 Q3 |
| T4 | ~~ConfigManager 4 个废弃方法 (无调用者)~~ | LOW | **已完成** |
| T5 | ~~DiagramRenderer.setHtmlDocument (无调用者)~~ | LOW | **已完成** |
| T6 | ~~SkillManager.loadPresetSkills (已注释)~~ | LOW | **已完成** |
| T7 | agent.ts `lastTool` 废弃字段 (2 处调用) | LOW | Phase 0 Q4 |
| T8 | ~~esbuild drop:['console'] 被注释~~ | MED | **已完成** — 条件 drop 已启用 |
| T9 | 34 个 worktree-agent-* 分支 | LOW | Phase 0 Q6 |

### 不排期

| 债务 | 数量 | 说明 |
|------|------|------|
| `as any` 类型绕过 | 701 处 | 32 不可避免，21 可修复，其余为 Zotero/Firefox/Vercel SDK 限制 |
| `@ts-expect-error` | 9 处 | Zotero 全局变量、Store 初始化、CodeExecutor eval |
| 存根实现 | 4 处 | SyncManager、DingTalk、Matrix、TaskStore subtaskIds |
| 缺失文档 | 3 个 | REFACTORING_ANALYSIS.md 中引用的 CHAT_WINDOW_TODO.md 等 |

---

## 时间线总览

```
2026 Q2 (当前)
├── 5月  Phase 0: 质量与安全基线 (1-2周)    ← 安全修复 + CI
├── 5-6月 Phase 1: 高价值用户功能 (2-3周)    ← 阅读器 + 拖放 + 引文 + /plan
└── 6月  Phase 2: 集成深化 (2-3周)           ← LibrarySidebar + 研究完善

2026 Q3
└── 7月  Phase 3: 打磨与增长准备 (2-3周)     ← Onboarding + 条件推进

远期 (按需)
├── 架构重构 (AgentEngine 等)
├── 命令模式完整版
├── 生态扩展 (SkillHub/MCP/Sync)
└── 全面类型安全
```

**总时间**：Phase 0-3 约 **7-11 周**（原版 17+ 周，压缩 40%）

---

## 决策待定

| # | 决策点 | 选项 | 影响 | 前置条件 |
|---|--------|------|------|----------|
| D1 | LibrarySidebar 是否扩展到 ReaderSidebar | 单面板 MVP 先验证 | UI 集成深度 | LibrarySidebar 用户反馈 |
| D2 | 命令模式是否需要完整版 | `/plan` MVP 先验证 | 4 周投入 | MVP 使用数据 |
| D3 | 渠道优先级 | 需遥测数据确认使用情况 | 开发资源分配 | 使用统计 |
| D4 | CI/CD 策略 | GitHub Actions | 自动化测试 | Phase 0 CI1 |

---

## 附录

### A. 功能完成度

| 模块 | 完成度 | 说明 |
|------|--------|------|
| Agent 引擎 | 90% | 功能完整，ReAct 循环稳定运行 |
| 技能系统 | 90% | ~41 内置技能，有代码重复但无功能缺陷 |
| 灵魂系统 | 95% | 20 预设 + 自定义，功能完整 |
| 记忆系统 | 75% | 双层架构工作正常，SQL 事务需加固 |
| 搜索系统 | 85% | 多模态搜索，LIKE 转义需修复 |
| 研究系统 | 70% | 框架就位，状态一致性需修复 |
| 渠道系统 | 75% | 8 渠道，核心渠道可用，边缘渠道有存根 |
| MCP 服务器 | 80% | 基础功能完整，中继安全需加固 |
| 体验系统 | 60% | 新模块，持续迭代 |
| 安全 | 65% | 有 XSS/SQL 注入/eval 沙箱问题待修复 |
| CI/CD | 0% | 待建立 |

### B. 用户价值 / 工时排名

> 用于指导资源分配

| 排名 | 任务 | 用户价值 | 工时 | 比率 |
|------|------|----------|------|------|
| 1 | 文本选择浮动操作 | ★★★★★ | 3d | 极佳 |
| 2 | 拖放支持 | ★★★★ | 2d | 极佳 |
| 3 | 来源引用系统 | ★★★★ | 3d | 良好 |
| 4 | `/plan` 命令 MVP | ★★★ | 5d | 良好 |
| 5 | LibrarySidebar MVP | ★★★ | 5d | 一般 |
| 6 | 嵌入索引进度 UI | ★★★ | 1d | 良好 |
| 7 | Onboarding 向导 | ★★★ | 3d | 良好 |
| 8 | AgentEngine 拆分 | ★☆☆☆☆ | 12d | 极差 |
| 9 | 完整命令模式 | ★★☆☆☆ | 45d | 极差 |
| 10 | SkillHub 市场 | ★☆☆☆☆ | 21d | 极差 |

### C. 文档索引

| 文档 | 路径 | 用途 |
|------|------|------|
| 重构分析 | `docs/REFACTORING_ANALYSIS.md` | 技术债务审计 (注意：部分信息已过时) |
| 模块分析 | `docs/FULL_MODULE_ANALYSIS.md` | 逐模块评估 |
| 命令模式设计 | `docs/COMMAND_MODE_DESIGN.md` | 命令模式详细设计 (完整版参考) |
