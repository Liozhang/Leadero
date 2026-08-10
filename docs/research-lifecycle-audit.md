# 科研生命周期实现审计报告

> **审计定位**：对 `research-lifecycle-implementation-guide.md` 中所有"已实现"声明的代码级核验，并对未实现缺口给出有证据支撑的实现路径。
> **审计方法**：6 个并行子代理深入代码库逐文件核验 + 网络调研外部资源可行性。每条结论附 `file:line` 证据或 URL 来源。
> **状态**：V1 审计完成，2026-08-01
> **审计范围**：工具系统、验证体系、Deep Research 管线、Soul 系统、追踪系统、Hub/Brain/Memory、未实现缺口

---

## 目录

1. [审计结论速览](#1-审计结论速览)
2. [稳定实现（后续不必大改）](#2-稳定实现后续不必大改)
3. [需要优化的实现（设计正确，工程有缺陷）](#3-需要优化的实现设计正确工程有缺陷)
4. [实现错误（代码与文档/设计不符）](#4-实现错误代码与文档设计不符)
5. [未实现且应有实现路径](#5-未实现且应有实现路径)
6. [文档本身的错误（必须修正）](#6-文档本身的错误必须修正)
7. [修正后的实施优先级](#7-修正后的实施优先级)

---

## 1. 审计结论速览

### 统计总览

| 类别 | 数量 | 说明 |
|------|------|------|
| ✅ 稳定实现 | 21 项 | 代码与设计一致，生产可用，后续不必大改 |
| ⚠️ 需要优化 | 11 项 | 设计正确但工程实现有缺陷（死代码、未接通、超长文件等） |
| ❌ 实现错误 | 9 项 | 代码与文档/设计声明不符，属于实质性错误 |
| 🆕 未实现 | 4 类 | 有明确实现路径，见第 5 节 |
| 📝 文档错误 | 14 项 | `research-lifecycle-implementation-guide.md` 本身的事实性错误 |

### 核心发现

> **三个最重大的发现**：
> 1. **`AgentRouter.resolve()` 是死代码**——所有路由绑定的优先级匹配从未在运行时执行，实际 agent 选择是 `sendMessage.ts:651` 的硬编码三元表达式。这意味着文档中关于"priority 20 自动路由"的所有描述都是配置数据，不是实际行为。
> 2. **Facts 记忆不是 per-soul 隔离**——`MemoryManager` 将所有 facts/rules/profile 写入全局 `__global__`，文档中"15 个 Soul × 独立记忆空间"的架构图与代码不符。
> 3. **BeliefRevisor 只检测不降级**——虽然 brain schema v6 增加了 `status` 列（active/deprecated/superseded），但 `BeliefRevisor` 从不写入该列，代码注释明确声明"never mutates Brain concepts"。

---

## 2. 稳定实现（后续不必大改）

以下能力经代码核验，实现与设计一致，生产可用。

### 2.1 四层验证体系（核心反幻觉能力）

| 组件 | 状态 | 证据 | 备注 |
|------|------|------|------|
| **Layer 1 CitationVerifier** | ✅ 稳定 | `src/core/verification/CitationVerifier.ts:191-310` | `[[itemId:N]]` 正则 + `(Author, Year)` 解析 + Zotero DB 查询。三种警告类型（invalid/unverified/resolved）。 |
| **Layer 2 ClaimSourceVerifier** | ✅ 稳定 | `src/core/verification/ClaimSourceVerifier.ts:35` | Jaccard 阈值确为 0.25（`SIMILARITY_THRESHOLD = 0.25`）。**额外发现**：有未公开的 embedding 二次校验（阈值 0.55，`EMBEDDING_SIMILARITY_THRESHOLD`，line 41），仅在 Jaccard 失败时触发，优雅降级。 |
| **Layer 3 MetadataVerifier** | ✅ 稳定 | `src/core/verification/MetadataVerifier.ts:105,125,157` | Trigram 标题相似度 + 年份直接比较。**零 LLM 成本**（全同步，仅 `Zotero.Items.get`）。标记带为 0.1–0.7；年份容忍 ±1。 |
| **Layer 4 CrossSoulValidator** | ✅ 机制稳定 | `src/core/validation/CrossSoulValidator.ts:17-26,74` | 确实用 peer-reviewer soul；只读工具白名单 enforced by set-filter (`AgentEngine.ts:462-465`)。 |
| **CorrectionLoop** | ✅ 稳定 | `src/core/validation/CorrectionLoop.ts:19-25,93-109` | 6 种操作确为关键词匹配（非 AI）。**不自动回送写作 agent**——代码注释揭示这其实是 bug 修复（之前会污染输出），不只是成本取舍。 |

### 2.2 Deep Research 管线（核心产出能力）

| 组件 | 状态 | 证据 | 备注 |
|------|------|------|------|
| **5 阶段管线** | ✅ 稳定 | `src/core/pipeline/presets/research-task.ts:72-231` | exploration → investigation → outline → section-writing → review。 |
| **MAX_DIMENSIONS=10 / MAX_SECTIONS=10** | ✅ 稳定 | `dimensions.ts:13`, `shared-hooks.ts:33-34`, `shared-helpers.ts:17` | 多处定义一致，作为 cap 强制执行。 |
| **EvidenceStore 异步持久化** | ✅ 稳定 | `src/core/research/EvidenceStore.ts:1043-1053` | `new Zotero.Item("note")` + `saveTx()`；`pendingSaves` + `flush()` 在阶段间刷盘（`research-task.ts:298,875`）。 |
| **EvidenceChain 双向链接 + 矛盾检测** | ✅ 稳定 | `src/core/research/EvidenceChain.ts:36,76,92,109-146,157,172-219` | `direct` + `medium_conflict` 矛盾类型；netConfidence 公式 `(supporting - contradicting) / evidenceCount`；实际接入 `shared-helpers.ts:98-112`。 |
| **CognitiveResumeBuilder** | ✅ 稳定 | `src/core/pipeline/CognitiveResumeBuilder.ts:46` | 模块（`build()` 函数），非类。接入 `research-task.ts:249-251,803-804`。 |
| **PipelineProgressManager 语义进度** | ✅ 稳定 | `src/core/pipeline/PipelineProgressManager.ts:46-51,153-183` | 5 种 hint：`on_track`/`exploring`/`narrowing`/`stuck`/`pivoting`（注意代码用下划线 `on_track`，非文档的 `on-track`）。有测试 `tests/core/pipeline/PipelineProgressManager.test.ts`。 |
| **ResearchGraphTracker** | ✅ 稳定 | `src/core/research/ResearchGraphTracker.ts:55,105,124-146,161` | 论文→维度归因，含术语重叠 fallback。 |
| **CitationNetwork** | ✅ 稳定 | `src/core/research/CitationNetwork.ts:34,35,234,312` | 注：基于 Zotero 元数据/tag 派生，非解析参考文献列表。 |
| **Pipeline Engine 三模块拆分** | ✅ 稳定 | `PipelineEngine.ts`(1639) + `PipelineStateBuilder.ts`(179) + `PipelinePersistence.ts`(187) | `Persistence.ts:1-9` 说明拆分目的；Engine 同时 import 两者 (`:31-40`)。 |

### 2.3 工具系统

| 组件 | 状态 | 证据 | 备注 |
|------|------|------|------|
| **242 个内置工具** | ✅ 稳定 | `definitions.ts:33-58` 汇总，`ToolManager.ts:234-241` 注册 | 逐文件计数验证为恰好 242。 |
| **ToolConfig 接口** | ✅ 稳定 | `src/types/tool.ts:4-15` | 含 id/name/description/category/parameters/handler/isPreset/createdAt/updatedAt/model。 |

### 2.4 Soul 系统

| 组件 | 状态 | 证据 | 备注 |
|------|------|------|------|
| **15 个 Soul（14 可见 + 1 隐藏 user-memory）** | ✅ 稳定 | `addon/content/souls/` 恰好 15 个 `.md`；`SoulManager.ts:9-11,67-76,164-166` | `HIDDEN_SOUL_IDS = new Set(["user-memory"])`。 |
| **interrogator 仅为 soul 定义，未注册为 agent** | ✅ 稳定 | grep `interrogator` 仅命中 `SoulManager.ts:75` 和 locale key | 无工具白名单、无权限矩阵。 |
| **SoulManager + SoulParser 驱动** | ✅ 稳定 | `SoulManager.ts`(singleton `:275`) + `SoulParser.ts` | 自建轻量 YAML 解析器（`SoulParser.ts:4-8,29-55`），仅支持 `key: value`，无嵌套/数组。 |

### 2.5 追踪系统与 Hub

| 组件 | 状态 | 证据 | 备注 |
|------|------|------|------|
| **统一追踪（12 个 source）** | ✅ 稳定 | `tracking/types.ts:48-62`；后端 `AcademicIncrementalBackends.ts`/`ExternalBackends.ts`/`CustomLlmBackends.ts` | 实际支持 12 个 source（超出文档声明的 8 个）。**注**：`PatentBackend.check()` 是 no-op stub (`ExternalBackends.ts:136-146`)。 |
| **EventStore 持久化** | ✅ 稳定 | `tracking/EventStore.ts:44`，表 `leadero_tracking_events`，FK + 索引完备（`TrackingSchema.ts:77-104`） | |
| **T7 证据注入** | ✅ 稳定 | `tracking/injectIncrementalEvidence.ts:52,138,147`；消费 `research-task.ts:598-628` | 60s `Promise.race` 超时；**gated on `themeId`**——无 themeId 则不回流。 |
| **Academic Brain L1-L5** | ✅ 稳定 | `types/brain.ts:7`；`ConceptExtractor.ts:35-39,740-757`；`schema.ts:47,69-70` | L5 Meta-Paradigm → L1 Instance；默认 L2。 |
| **SemanticMemoryRetriever 证据扩展（P2）** | ✅ 稳定 | `memory/SemanticMemoryRetriever.ts:1-8,46-47,184-195` | 两阶段：Jaccard bigram 预筛 + embedding cosine 重排。接入 `research-task.ts:254-263,333`。 |
| **chat.open 携带上下文** | ✅ 稳定 | `HubWindowBridge.ts:1538-1555`（**实际行号 1538，非文档的 1511**） | `ChatWindowManager.ts:80,120,132-146` 下游消费。 |
| **saveAsNote 传 parentId** | ✅ 稳定 | `useSessionManager.ts:800-808`（line 808 确为该调用） | **但**：`MessageList.tsx:143` 的另一调用路径仍未传 parentId。 |

### 2.6 验证体系中的 HuggingFace embedding fallback（未公开的加分项）

`ClaimSourceVerifier.ts:41` 有一个文档未提及的 **embedding 二次校验**：当 Jaccard < 0.25 时，不立即标记，而是用 embedding cosine 相似度（阈值 0.55）复检。这显著降低了改写/翻译导致的误报率。优雅降级（embedding 失败则回退纯 Jaccard）。

---

## 3. 需要优化的实现（设计正确，工程有缺陷）

### 3.1 AgentRouter.resolve() 是死代码（严重）

**现状**：`AgentRouter.ts:332-375` 的 `resolve()` 方法定义了基于 priority 的绑定匹配，但**全代码库无任何调用方**。所有 6 个 RouteBinding（reader p20、collection p15、synthesis commands p20、digest commands p20、organization commands p20、chat p5）被持久化到 DB 并通过 `LeaderoAPI` 只读暴露，但运行时从不解析。

**实际路由**：硬编码在 `src/bridge/handlers/sendMessage.ts:651`：
```ts
resolveAgentConfig(ctx, isReaderWithItem ? "reader-copilot" : agentId || "")
```
以及 `:941-944` 的 sidebar 检查。`resolveAgentConfig` 只做 `agentRouter.getAgent(agentId)` 的直接 map 查找，不评估任何绑定。

**影响**：
- 文档声称的"synthesis-agent 在 collection 上下文自动路由"、"digest-agent 在 digest 命令自动路由"**在运行时都不发生**——只有 reader-copilot 通过硬编码生效。
- 8 个无绑定 soul（peer-reviewer/writing-coach 等）确实只能手动切换，这部分文档正确。
- 但"命令关键词自动路由"是**未实现的能力**，而非已实现。

**优化建议**：
- 短期：在 `sendMessage.ts` 接入 `agentRouter.resolve()`，或显式删除死代码以免误导。
- 长期：实现真正的 binding 评估（context + command 关键词 → priority 排序），让 synthesis/digest/organization agent 可被发现。

### 3.2 Per-session 并发是假并发

**现状**：`PipelineEngine.ts:76` 确实用 `runningSessions = new Map<string, boolean>()` 替换了单布尔标志，`isRunning(sessionId?)` (`:94-97`) 支持按 session 查询。

**但**：`startPipeline` (`:114-121`) 和 `resumePipeline` (`:302-310`) 仍检查 `this.runningSessions.size > 0` 即返回 `already_running`。引擎头注释 (`:13`) 仍声明 "Singleton: one pipeline at a time globally"。

**影响**：Map 提供了 per-session 的取消令牌隔离和簿记，但**不支持任何并发执行**——任何时候全局只能跑一个 pipeline。

**优化建议**：若要支持并发（如 peer-reviewer 与 writing-coach 同时运行），需移除 `size > 0` 全局门控，改为 per-session 状态机。否则应修正文档"并发支持"的表述。

### 3.3 HypothesisTree 的 fork/abandon/complete 从未被调用

**现状**：`HypothesisTree.ts:106,138,150` 定义了 `fork()`/`abandon()`/`complete()`，checkpoint 序列化真实工作（`PipelineStateBuilder.ts:112-126` → `PipelinePersistence.ts:47-61` → SQLite）。

**但**：`fork`/`abandon`/`complete` 在 `src/` 全代码库**无任何调用方**。仅有的触点是构造（`research-task.ts:570-573`）、恢复（`:810-815`）、只读 summary（`:1066-1073`）。代码自身声明这是 "P2-#8 basic version"（`HypothesisTree.ts:4`），"A tree with only the root node (0 forks) is the normal basic-version state"（`research-task.ts:1062-1064`）。无测试。

**影响**：文档描述的"假设分支树主动探索多个解释路径"在当前版本不发生——agent 始终是单分支。

**优化建议**：要么在 Phase 2 investigation 中真正调用 fork/abandon（让 agent 主动探索假设分支），要么修正文档明确这是"P2 骨架，未接入"。

### 3.4 useHubResource 只迁移了 3/5 个面板

**现状**：hook 本身完整（`hooks/useHubResource.ts:1-23`，含 stale-request 防护、mount-once 逻辑）。

**但**：其 docstring 声称服务 5 个面板（GraphPane/HomePane/UsageDashboard/BrainPane/FollowingPane），实际只有 3 个消费它（HomePane/FollowingPane/BrainPane）。仍手动 fetch 的：
- `GraphPane.tsx:205-225`（自己的 data/loading state + 手写 stale 防护）
- `UsageDashboard.tsx:198-272`（自己的 usageRequest）
- 额外：`TrackingEventsSection.tsx:31-48` 也手写

**优化建议**：完成剩余 2-3 个面板的迁移，消除重复 fetch 逻辑。

### 3.5 PipelineEngine.ts 仍 1639 行，未达拆分目标

**现状**：`PipelinePersistence.ts:3` 声称拆分是为"keep file under 1000 lines"，但 `PipelineEngine.ts` 仍 1639 行。

**优化建议**：进一步抽取 phase 调度逻辑、错误恢复逻辑到独立模块。

### 3.6 CrossSoulValidator 的只读保证有 MCP 漏洞

**现状**：`AgentEngine.ts:462-465` 用 set-filter 限制 reviewer 工具，但 `:465` **总是追加 MCP 工具**，无视 `allowedTools`。

**影响**：若用户配置了带写工具的 MCP server，reviewer 仍可调用这些写工具，破坏"只读审核"保证。

**优化建议**：对 reviewer session 也过滤 MCP 工具的副作用类型，或显式禁止 MCP 写工具。

### 3.7 Deep Research 的 Jaccard 实现重复且阈值不一致

**现状**：
- `ClaimSourceVerifier.ts:251-268` 有 Jaccard 实现，阈值 0.25，上下文 ±300 字符。
- `citation-verification.ts:35-53` 有**另一份重复的 Jaccard 实现**，阈值 **0.1**（10 倍宽松），上下文 ±50 字符。

**影响**：同一概念两套实现，维护负担；阈值差异未文档化，易致混淆。

**优化建议**：抽取公共 `jaccardSimilarity` 工具函数；文档化两处阈值的差异化理由。

### 3.8 Hub search 未从导航降级为 overlay

**现状**：`HubSideNav.tsx:30-31` 注释声称"search 从导航移除，仅 palette 可达"，但 `hubCommands.ts:55` 给 search **未设 `hideFromNav`**，`navGroups()` 实际渲染它。`hub-design-spec.md:353` 的"⌘K 搜索从一级导航降级为 overlay"与实际不符。

**优化建议**：要么真正降级（设 hideFromNav），要么修正文档与注释。

### 3.9 ⌘K 是导航面板，非文献检索

**现状**：`CommandPalette.tsx:19` 明确"命令集仅 8 项，子串匹配"，只过滤 8 个 Hub 命令，**不执行文献/语义检索**。

**影响**：文档"⌘K 搜索用于 A1 找文献"准确说只是"⌘K 路由到 search 面板"，并非直接检索。

**优化建议**：若要 ⌘K 直达检索，需扩展 palette 支持搜索 provider；否则修正表述。

### 3.10 追踪 Feed 仅 Work 模式有，Review 模式无；无未读 badge

**现状**：`FollowingPane.tsx` 已接入统一事件流（`TrackingEventsSection.tsx`），但 `HomePane.tsx:10` 明确"不显示活动 feed"，无任何 `unifiedTrack` 引用。`HubSideNav.tsx`/`HubTopBar.tsx`/`HubRoot.tsx` 均无 unreadCount 引用。

**影响**：`hub-design-spec.md:698` 声称"事件流接入回顾 Feed + 行动 Feed"，`:381` 声称"行动图标显示未读 badge"——均未实现。

**优化建议**：在 HomePane 增加今日追踪事件摘要；在 Work 导航图标加 unread badge。

### 3.11 PatentBackend 是 no-op stub

**现状**：`ExternalBackends.ts:136-146` 的 `PatentBackend.check()` 直接返回 `{ changed: false }`，注释"Minimal stub: patent APIs require keys"。但 `TrackingSourceRegistry.ts:174` 注释 overstate 为"all sources implemented"。

**优化建议**：要么接入真实专利 API（USPTO/EPO 免费可用），要么在 UI 明确标注"专利追踪未启用"。

---

## 4. 实现错误（代码与文档/设计不符）

### 4.1 ❌ Facts 记忆不是 per-soul 隔离（重大架构错误）

**文档声明**（`research-lifecycle-implementation-guide.md:920-936`）：每个 Soul 有独立的 Facts + History 记忆，"Soul 之间记忆完全隔离"。

**代码实际**：
- `src/utils/constants.ts:7`：`GLOBAL_SOUL_ID = "__global__"`
- `MemoryManager.ts:73,88,95,101,128,165,175`：所有 facts/rules/summary 读写**硬编码 `GLOBAL_SOUL_ID`**
- `ProfileManager.ts:262,343,366`：profile 同样全局
- `MemoryManager.getFacts/addFact` 的公开 API **不接受 soulId 参数**，调用方无法按 soul 作用域
- 存储层 schema 本身支持 per-soul（`MemoryStore.ts:25,36` 有 `soul_id` 列），但应用层只用 `__global__`

**实际 per-soul 的只有**：chat history（`ChatHistoryStore.ts:60-77` 的 `soul_id` 列 + `clearSoulHistory`）。

**`"history"` tier 完全无人写入**——grep 整个 `src/` 无 `tier: "history"` 的写操作，仅出现在类型联合和 stats 聚合。

**影响**：文档的"peer-reviewer 不会记住你写综述时的偏好"在 facts 层面**不成立**——所有 soul 共享同一份 facts/rules/profile。这违背了 Soul 隔离的核心设计意图。

**修正路径**：
1. 修正文档，明确当前 facts 是全局共享的。
2. 若要实现真正的 per-soul facts，需让 `MemoryManager.getFacts/addFact` 接受 `soulId` 参数，并在调用处传入当前 soul。
3. `user-memory` soul 的"共享偏好层"机制需要重新设计——当前它只是另一个全局写入者。

### 4.2 ❌ BeliefRevisor 不执行信念降级（声明的能力未实现）

**文档声明**（`§4.5`、`architecture.md`）：BeliefRevisor 消费矛盾结果，触发 brain schema v6 信念降级（active → deprecated/superseded）。

**代码实际**：
- `brain/schema.ts:15,136`：schema v6 确实加了 `status TEXT NOT NULL DEFAULT 'active'` 列。
- `types/brain.ts:24`：status 联合 `'active' | 'deprecated' | 'superseded'` 存在。
- **但** `BeliefRevisor.ts` 只有 `detectConflicts` (`:102`) 和 `formatConflictReport` (`:142`)，**零 DB 访问、零 UPDATE**。
- `schema.ts:134-135` 注释："BeliefRevisor basic version only READS this column (does not write)"。
- `types/brain.ts:20-23`："Status transitions are a P4 concern."
- `research-task.ts:1079-1080`："Basic version only FLAGS conflicts — it never mutates Brain concepts."
- `detectConflicts` 永远返回 `conceptIds: []` (`:126`)，矛盾甚至未关联到 Brain concept。

**影响**：文档描述的"矛盾被检测后信念自动降级"不发生。矛盾被检测并持久化到 Domain Lens 表（`research-task.ts:1102-1119` 的 `ContradictionSync`），但 Brain concept 的 status 永远是 `active`。

**修正路径**：在 `BeliefRevisor` 增加 `downgradeBelief(conceptId)` 方法，当同一 concept 关联的矛盾数超阈值时执行 `UPDATE ... SET status='deprecated'`。

### 4.3 ❌ 工具域名与计数错误

**文档声明**（`§7.2`）：22 个工具域，含 content(8)/metadata(7)/text(4)/visual(4) 等。

**代码实际**：
- 实际有 **24** 个域文件。
- **content/metadata/text/visual 这 4 个域不存在**——无定义文件，无此类 `category` 值。
- 真实存在的、文档遗漏的 6 个域：**read(13)/annotations(13)/reader(6)/tasks(6)/chat-history(7)/agent(1)** = 46 个工具。
- 文档虚构的 content+metadata+text+visual = 23 个工具，实际由上述 46 个工具承担。
- §7.2 表格行加总 = 219，非声明的 242（219 − 23 + 46 = 242）。

**真实 category 分布**：write(25, 含 create-note 等)、analysis(23)、search(18)、maintenance(13)、read(12)、memory(12)、discovery(12)、brain(8)、batch(8)、feeds(7)、chat-history(7)、annotation(7)、tasks(6)、synthesis(6)、export(6)、collections(6)、datasource(5)、cron(5)、tracking(5)、reader(4)、utility(3)、tags(1)、datasource-write(1)、agent(1)。

### 4.4 ❌ 工具 ID 命名规范错误（文档用点号，代码用 kebab-case）

**文档**通篇用点号命名：`semantic.search`、`literature.search`、`brain.add`、`memory.store`、`citation.buildGraph`、`track-scholar` 等。

**代码实际**全部 kebab-case：`semantic-search-library`、`search-online-papers`、`brain-extract-concepts`、`remember-fact`、`discover-search-domain`、`track-item` 等。grep 整个 `definitions/` 无任何点号命名工具 ID。

**影响**：文档示例的任何工具调用代码都是无效的。

### 4.5 ❌ reader-copilot 白名单是 68 个工具，非 17 个

**文档声明**（`§7.2`、`chat-entry-purpose-spec.md:64`）：reader-copilot 有 17 工具白名单。

**代码实际**（`AgentRouter.ts:68-148`）：`READER_COPILOT_TOOLS` 数组含 **68** 个工具。文档的 17 与 autoApprove 的数字疑似互换/混淆。

**额外**：`chat-entry-purpose-spec.md:64` 引用 `AgentRouter.ts:273-298`，该行范围实际是 `updateAgent()`，不含任何工具列表。该文档还声称"白名单没有 score-paper/format-review"——两者**实际都在**白名单中（`:137,138`）；声称"唯二的写操作"——实际白名单含约 20 个写工具（delete-note/delete-annotation/mark-pdf-text/update-item-field/modify-tags/import-missing-references 等，`:101-124`）。`reader-copilot.md` soul 文件**不含任何工具列表**。

### 4.6 ❌ autoApprove 是 10 个工具，非 68 个

**代码实际**（`AgentRouter.ts:425-435`）：reader-copilot 的 autoApprove 列表为 **10** 个只读工具：get-item/get-annotations/get-item-notes/get-note-sections/get-pdf-text/read-section/get-pdf-body-text/extract-paper-images/extract-pdf-tables/translate-text。

### 4.7 ❌ ToolDefinition 接口不存在；字段大量错误

**文档声明**（`§7.4`）：工具接口为 `ToolDefinition`，含 returns/sideEffects/autoApprove(boolean)/soulWhitelist 字段。

**代码实际**（`types/tool.ts:4-15`）：接口名 **`ToolConfig`**，**无** returns、**无** sideEffects、**无** soulWhitelist。autoApprove 不在工具上，而在 **agent** 权限上（`routing/types.ts:28` 为 `autoApprove?: string[]`，`types/agent.ts:30`）。实际字段：category/handler/isPreset/createdAt/updatedAt/model。

写操作门控不是 per-tool 字段，而是硬编码 ID 集合 `ToolManager.WRITE_TOOL_IDS`（`ToolManager.ts:265+`）。

### 4.8 ❌ CrossSoulValidator 的工具列表错误

**文档声明**（`§4.5`、`verification.md:100`）：reviewer 限定 `get-item-notes`/`get-pdf-text`/`search-items`/`semantic-search`。

**代码实际**（`CrossSoulValidator.ts:17-26`）：白名单是 8 个：`get-item-notes`/`get-pdf-text`/`get-pdf-body-text`/`get-annotations`/`qa-paper-fulltext`/`search-library`/`get-item`/`get-related-items`。`search-items` 和 `semantic-search` 都不是真实工具 ID（真实的是 `search-library` 和 `semantic-search-library`）。且 `get-related-items` 在 `definitions/` 无匹配定义，是死条目。

### 4.9 ❌ CorrectionLoop 关键词是英文，文档列的是中文

**文档**（`§4.6`）：触发关键词列为中文（"证据不足"/"结构问题"/"表述不清"等）。

**代码实际**（`CorrectionLoop.ts:97-107`）：只匹配英文子串（`'evidence'`/`'citation'`/`'restructure'`/`'clarif'`/`'remove'`/`'strength'` 等）。中文审稿发现会全部 fall through 到 `general`。

**影响**：若 reviewer soul 用中文输出 findings（很可能，因用户多为中文研究者），CorrectionLoop 的分类基本失效。

---

## 5. 未实现且应有实现路径

基于代码核验与网络调研，以下是 P0/P1 缺口的实现路径。

### 5.1 系统综述专用管线（PRISMA）— P0

**可行性**：**高**。所有标准（PRISMA 2020 / PICO / GRADE / RoB 2）都是完全可编码的。Leadero 现有的 `PipelinePreset` + `MethodologyManager` + 工具注册模式无需新基础设施。

**实现架构**（三层）：

**Layer 1 — Pipeline 预设**（`src/core/pipeline/presets/systematic-review.ts`，注册于 `presets/index.ts`）：

| Phase | 标签 | 目的 | 关键工具 |
|-------|------|------|---------|
| 1 | protocol | 捕获 PICO 问题、纳排标准、信息源、检索式 | LLM 辅助起草 |
| 2 | identify | 检索 PubMed/Crossref/OpenAlex/ClinicalTrials.gov，导入 RIS，去重 | `search-online-papers`，新增 `ctgov-search`、`deduplicate-records` |
| 3 | screen | 标题/摘要筛选，AI 排序 + 双人评审 + 冲突 | 新增 `screen-record`、`resolve-conflict` |
| 4 | eligibility | 全文评审，结构化排除理由 | `get-pdf-text`、`qa-paper-fulltext`，新增 `eligibility-decide` |
| 5 | extract | PICO + 结局 + 研究特征提取 | 新增 `extract-pico`、`extract-outcomes` |
| 6 | appraise | RoB 2（每研究）+ GRADE（每结局） | 新增 `assess-rob2`、`assess-grade` |
| 7 | synthesize | 制表、meta 综合、证据摘要 | `cross-analyze-papers` |
| 8 | report | PRISMA 流程图 + 结果摘要表 + Zotero note | 新增 `generate-prisma-diagram` |

**Layer 2 — 方法论片段**（`addon/content/methodology/`）：`sr-prisma-flow.md`、`sr-pico.md`、`sr-rob2.md`、`sr-grade.md`，通过 `MethodologyManager` 注入为系统提示词规则。

**Layer 3 — 工具**：`deduplicate-records`（DOI/标题哈希）、`extract-pico`、`assess-rob2`、`assess-grade`、`ctgov-search`、`generate-prisma-diagram`（SVG/HTML，固定 ~12 盒 schema）。

**关键设计原则（混合 AI + 确定性）**：对于 GRADE 和 RoB 2，**LLM 提议判断（回答信号问题），TypeScript 代码应用已发表的算法产出最终评级**。这保证输出可审计，防止 LLM 虚构违反规则的评级。

**可用的免费 API**：
- **ClinicalTrials.gov v2**：`GET https://clinicaltrials.gov/api/v2/studies`，无需认证，~50 req/min/IP，返回结构化 PICO（`eligibilityModule`/`armsInterventionsModule`/`outcomesModule`），**无需 LLM 提取**。
- **Epistemonikos API**：`api.epistemonikos.org`，免费但需邮件 dev@epistemonikos.org 注册 token。
- **PRISMA2020 R 包**：流程图生成器的固定 schema 可在插件中用 SVG 重实现。
- **Cochrane Library**：无公开 API，设计时绕过（链接外跳，让有订阅的用户手动导入）。

**PICO 提取**：LLM 零样本单字段提取可达 **98% 完整度**（GPT-4，680k 摘要研究）。对 ClinicalTrials.gov 记录直接用结构化 API 字段，无需 LLM。

**GRADE 编码**：RCT 起步 High，观察性起步 Low；5 个降级因素（各 -1/-2），3 个升级因素（各 +1/+2，仅观察性）；确定性决策树可编码为 TS 函数。

**RoB 2 编码**：5 个域，每域 ~10-15 个信号问题（Yes/Probably yes/.../No info）；LLM 从方法学 section 提议答案，代码应用已发表的 per-domain + overall 算法（Low = 全域 low；Some concerns = ≥1 some concerns 且无 high；High = ≥1 high 或多域 some concerns）。

**参考开源实现**：ASReview LAB（主动学习筛选）、Colandr（四阶段门控）、SRDR+（双提取 + 裁决）。

**产品决策点**：v1 是否支持双人盲评 + 冲突解决（Rayyan/Covidence 式），还是先发单人 AI 辅助流。这影响数据模型（per-reviewer 决策 vs 单决策），是实现前需确认的主要范围分叉。

---

### 5.2 国自然基金本子（NSFC）专用 — P0

**关键发现：2026 年 NSFC 改革**。2026 起提案结构改为三部分：**立项依据 / 研究内容（不再预设提纲）/ 研究基础**，正文 ≤ 30 页。旧指南的多子标题（研究目标/关键科学问题/研究方案/技术路线）不再是强制独立标题，但评审者仍期望看到这些逻辑。

**实现路径**：

| 组件 | 可行性 | 方案 |
|------|--------|------|
| **2026 格式模板** | 高 | 硬编码三段式结构 + 30 页限制；提供可选"详细"子标题模式 |
| **立项依据管线** | 高 | Prompt 模板：研究空白（基于文献库分析）→ 立项依据 → 研究内容 |
| **已立项项目查询** | 低（官方）/ 中（第三方） | 官方 kd.nsfc.cn 有内部 JSON 端点（`baseQuery/data/supportQueryResultsDataForNew`）但反爬严格（验证码/封 IP）。推荐"用户已登录浏览器"模式而非爬虫。第三方 LetPub 聚合 1997-2026 数据。 |
| **本子查重** | 不可能（对 NSFC 语料） | NSFC 内部相似度系统 + 语料私有。只能提供对公开文献的原创性检查（OpenAlex/Crossref 文本）。 |
| **AI 检测** | 关注 | NSFC 正在集成 LLM（如 DeepSeek）检测 AI 生成文本，2026 通知要求披露 AI 工具使用。 |

**NIH RePORTER（美国基金，已验证可用）**：`POST https://api.reporter.nih.gov/v2/projects/search`，无需认证，1 req/s，返回丰富字段（project_num/award_amount/PI/organization/abstract 等）。可作为"同类项目检索"的参考实现，服务于 US 导向用户。

**NSF Awards API**（美国国家科学基金会，不同于 NIH）：GET 式，rpp 上限 25，无认证。

---

### 5.3 中国文献集成 — P1（可行性分层）

**核心结论：OpenAlex 不能作为中国文献后端**。两项 2025-2026 同行评审研究量化了缺口：
- Zhang et al. 2026（*Scientometrics*）：OpenAlex 仅索引 ~37% 的中文核心期刊（GCJC），仅 ~24% 的文章；91% 的样本期刊文章覆盖率 < 50%；语言元数据常错（中文文章误标为英文）。
- Zheng et al. 2025（*JASIST*）：2003-2011 约 60-70% 中国出版物来自 CNKI feed，该 feed 随后骤降；~14.7% 语言误标。

**CNKI**：无公开 API。唯一可行模型是**假设用户已通过机构（CARSI/WebVPN/校园 IP）获得访问**，插件在用户已认证的会话上增值（更好的元数据提取、一键导入）。直接爬取 CNKI 技术上敌对、法律上危险（CNKI 以诉讼闻名）。**不要代理 CNKI**。

**万方（唯一有真正开放 API 的中文学术源）**：
- 平台：`apps.wanfangdata.com.cn/open`
- 认证：AppKey + APPCODE
- 官方 SDK：`github.com/wanfangdata/wfdata-open-skills`，暴露 `wfdata_query`（跨库检索：期刊/学位论文/会议/专利/标准）、`wfdata_get_doc`、`wfdata_vector_search`（全文向量检索）
- 按调用计费 → 付费功能候选，非免费默认

**维普/百度学术**：无自助 API，仅机构合作。

**COCI/OpenCitations 对中文**：因依赖 Crossref DOI-to-DOI，而许多中文期刊不入 Crossref，覆盖远差于 CSCD/CSSCI（后者付费、无 API）。

**中科院分区 + 预警名单（最可行的部分）**：
- 官方：`fenqubiao.com`（机构订阅）；预警名单 `earlywarning.fenqubiao.com`（2020/2021/2023/2024/2025 版）
- **2025 起每年 3 月发布**（非 12 月；跳过了 2024 周期）
- **开源数据集**：`github.com/hitfyd/ShowJCR`（GPL-3.0），CSV 编译为 SQLite `jcr.db`，内含 2025 分区表 + 2020-2025 预警名单 + JCR + CCF。可直接嵌入本地查表，无 API 依赖。**需注意 GPL-3.0 合规（署名 + 再分发须开源）**。

---

### 5.4 IMRaD 论文写作管线 — P0

**实现路径**：扩展现有 `writing-coach` soul + 新增工具，无需新基础设施：
- `draft-outline` 工具：根据研究类型生成 IMRaD 大纲
- 扩展 writing-coach prompt：段落级引导（背景→方法→结果→讨论）
- `insert-citation` 工具：自动插入 `[[itemId:N]]`
- 与 Deep Research 联动：报告完成后自动生成 IMRaD 大纲建议
- 完成后触发 MetadataVerifier + ClaimSourceVerifier

---

## 6. 文档本身的错误（必须修正）

`research-lifecycle-implementation-guide.md` 含以下事实性错误，需修正：

| 位置 | 错误 | 正确 |
|------|------|------|
| §7.2 | "68 handler modules" | 实际 34 imports / 54 handler files / 86 含 atomic |
| §7.2 | "22 tool domains" 含 content/metadata/text/visual | 实际 24 域；无此 4 域；遗漏 read/annotations/reader/tasks/chat-history/agent |
| §7.2 | 域计数表加总 | 表加总 219，非 242 |
| §7.2 | reader-copilot "17-tool whitelist" | 实际 68 工具 |
| §7.2 | "68 tools autoApprove" | 实际 10 工具 |
| §7.2 | 工具 ID 用点号（semantic.search 等） | 全部 kebab-case |
| §7.4 | `ToolDefinition` 接口 + returns/sideEffects/autoApprove(boolean)/soulWhitelist | 实际 `ToolConfig`，无这些字段 |
| §4.5 | CrossSoulValidator 工具含 search-items/semantic-search | 实际 8 工具，无此两者 |
| §4.6 | CorrectionLoop 关键词为中文 | 实际只匹配英文 |
| §9.4 | "15 个 Soul × Facts + History 记忆完全隔离" | Facts 全局共享（__global__），仅 chat history per-soul |
| §4.5 | BeliefRevisor 触发信念降级 | 只检测不降级 |
| §9.5 | "并发支持 runningSessions Map 按 sessionId 隔离" | Map 存在但 size>0 仍全局阻塞 |
| §2.1 | "chat.open (HubWindowBridge.ts:1511)" | 实际行号 1538 |
| §4.7 | HypothesisTree "fork/abandon/complete 主动探索" | 方法存在但从未被调用 |

**额外**：`architecture.md:27` 称 "194 builtin tools" 是陈旧错误（实际 242）；`chat-entry-purpose-spec.md:64` 的 17 工具白名单 + 行号引用 + score-paper/format-review 声明均错。

---

## 7. 修正后的实施优先级

基于审计，重新排序优先级（标注与原指南的差异）：

### P0（核心，且实现路径清晰）

| 任务 | 改造量 | 修正说明 |
|------|--------|---------|
| **修正文档错误**（§6 所列 14 项） | 小 | 先修正，避免后续开发基于错误认知 |
| **接通或删除 AgentRouter.resolve()** | 中 | 死代码消除 / 真正实现命令路由 |
| **实现 per-soul Facts 隔离**（或修正文档） | 中 | 当前全局共享违背设计意图 |
| **接通 HypothesisTree fork/abandon**（或降级文档为"P2 骨架"） | 中 | 让假设分支真正工作或诚实标注 |
| **系统综述管线（PRISMA）** | 大 | 见 §5.1，三层架构，标准全可编码 |
| **IMRaD 写作管线** | 中 | 扩展 writing-coach + draft-outline 工具 |
| **国自然 2026 格式模板** | 中 | 注意 2026 三段式改革 |
| **中科院分区/预警名单** | 小 | 用 ShowJCR 开源数据集（GPL-3.0），每年 3 月刷新 |

### P1（重要）

| 任务 | 改造量 | 修正说明 |
|------|--------|---------|
| **BeliefRevisor 实现降级** | 小 | 增加 UPDATE status 逻辑 |
| **CrossSoulValidator MCP 写工具过滤** | 小 | 修补只读保证漏洞 |
| **CorrectionLoop 支持中文关键词** | 小 | 增加中文匹配，否则中文 findings 全失效 |
| **统一 Jaccard 实现** | 小 | 抽取公共函数 |
| **万方 API 集成**（付费功能） | 中 | 唯一有开放 API 的中文源 |
| **ClinicalTrials.gov API 集成** | 小 | 免费，结构化 PICO |
| **NIH RePORTER API 集成** | 小 | 免费，已验证可用 |
| **PatentBackend 真实实现或显式禁用** | 小到中 | 当前是 no-op stub |
| **追踪 Feed 接入 Review 模式 + 未读 badge** | 小 | HomePane 增加事件摘要 |
| **完成 useHubResource 迁移（GraphPane/UsageDashboard）** | 小 | 消除剩余手写 fetch |
| **CNKI 增值**（基于用户已认证会话） | 中 | 不爬取，仅辅助已授权访问 |

### P2（优化）

| 任务 | 改造量 |
|------|--------|
| PipelineEngine 进一步拆分（<1000 行） | 中 |
| ⌘K palette 扩展为文献检索 | 中 |
| 真正的 pipeline 并发（移除 size>0 门控） | 中 |
| 答辩模拟 / 求职辅助 / 术语词典 | 小 |

---

## 附录 A：审计方法与证据强度

本次审计采用 6 个并行子代理：
1. 工具系统核验（50 tool_uses，逐文件计数）
2. 验证体系核验（26 tool_uses，含未公开 embedding fallback 发现）
3. Deep Research 管线核验（33 tool_uses，retry 后成功）
4. Soul 系统核验（34 tool_uses，发现 resolve() 死代码）
5. 追踪/Hub/Brain/Memory 核验（61 tool_uses，发现 Facts 全局共享）
6. PRISMA + 国自然 + CNKI 网络调研（74 tool_uses，含 2026 NSFC 改革、OpenAlex 中文覆盖率硬数据）

**证据强度**：
- ✅ CONFIRMED：有 `file:line` 直接证据，代码逻辑与声明一致。
- ⚠️ PARTIAL：核心机制存在，但有未接通/未达目标/部分错误。
- ❌ REFUTED：代码与声明实质不符。

所有结论可经独立重跑核验——每条附 `file:line` 或 URL。

## 附录 B：外部资源可行性矩阵（基于网络调研）

| 资源 | 可行性 | 集成方式 | 来源 |
|------|--------|---------|------|
| ClinicalTrials.gov v2 | ✅ 高 | 免费 API，结构化 PICO | clinicaltrials.gov/data-api |
| NIH RePORTER | ✅ 高 | 免费 API，已验证 | api.reporter.nih.gov |
| Epistemonikos | ✅ 高 | 免费 API（需注册 token） | api.epistemonikos.org |
| 中科院分区/预警名单 | ✅ 高 | ShowJCR 开源数据集（GPL-3.0） | github.com/hitfyd/ShowJCR |
| 万方 | ⚠️ 中（付费） | 开放 API + 官方 SDK | apps.wanfangdata.com.cn/open |
| Cochrane Library | ❌ 低 | 无公开 API，绕过 | — |
| CNKI | ❌ 不可行（无 API） | 仅用户已认证会话增值 | — |
| OpenAlex 中文覆盖 | ❌ 不足 | 缺 63-76% 中文核心期刊 | Zhang 2026, Zheng 2025 |
| NSFC 已立项项目 | ⚠️ 低 | 官方反爬严，建议"用户浏览器"模式 | kd.nsfc.cn |
| COCI 中文引用 | ❌ 不足 | 依赖 Crossref，中文覆盖差 | — |
| PRISMA 流程图生成 | ✅ 高 | 固定 schema，SVG 重实现 | PRISMA2020 R 包 |
| PICO 提取（LLM） | ✅ 高 | 零样本 98% 完整度 | Reason et al. 2024 |
| GRADE 编码 | ✅ 高 | 确定性决策树 | gradepro.org |
| RoB 2 编码 | ✅ 高 | 固定算法，LLM 提议 + 代码判定 | riskofbias.info |
