# Leadero 项目分层架构、核心类/函数结构综合解读

## 一、整体分层架构

Leadero 是一个 Zotero 7/8+ 开放学术智能体插件，采用 **四层架构**：

```
┌─────────────────────────────────────────────────────────────┐
│ Layer 4: React UI 层                                        │
│   src/react/ (独立 webpack 构建，运行在 iframe 中)            │
│   ~200+ .tsx 组件 + Jotai 状态管理 + hooks                  │
├─────────────────────────────────────────────────────────────┤
│ Layer 3: 桥接 / Host 集成层                                 │
│   src/bridge/   (host ↔ React RPC)                         │
│   src/ui/       (XUL 窗口管理器 + 桥接路由器)                │
│   src/modules/  (Zotero 原生集成：菜单/侧边栏/阅读器)        │
├─────────────────────────────────────────────────────────────┤
│ Layer 2: 核心引擎层                                         │
│   src/core/     (~100+ 单例类，按功能域组织)                 │
│   agent/ ai/ memory/ search/ pdf/ brain/ soul/ tool/ ...   │
├─────────────────────────────────────────────────────────────┤
│ Layer 1: 插件入口 / 生命周期层                               │
│   src/index.ts → src/addon.ts → src/hooks.ts               │
│   (Zotero 生命周期：onStartup / onShutdown / ...)           │
└─────────────────────────────────────────────────────────────┘
```

**数据流向**：用户操作 → React UI (iframe) → `PostMessageBridge` / `BridgeTransport` → `LeaderoAPI` 实现 → Core 引擎 → Zotero API / SQLite

---

## 二、Layer 1 — 插件入口

| 文件 | 关键类/函数 | 职责 |
|------|------------|------|
| `src/index.ts` | — | 入口文件：先加载 `polyfills/streams`，再实例化 `Addon` 并挂载到 `Zotero[config.addonInstance]` |
| `src/addon.ts` | `class Addon` | 插件总对象，持有 `data`（alive/config/env/initialized/locale/prefs/dialog）、`hooks`、`api`（暴露给 cross-module 的单例） |
| `src/hooks.ts` | `onStartup()` / `onShutdown()` / `onMainWindowLoad()` / `onMainWindowUnload()` / `onPrefsEvent()` / `onShortcuts()` | Zotero 生命周期钩子，启动时按顺序初始化 locale、captcha、services、主窗口；关闭时清理所有单例 |

---

## 三、Layer 2 — 核心引擎层 (`src/core/`)

### 3.1 Agent 执行引擎 (`core/agent/`)

这是插件的“大脑”，实现 ReAct 循环与多智能体调度。

| 类 / 函数 | 文件 | 核心职责 |
|-----------|------|---------|
| `AgentEngine` | `AgentEngine.ts` | **核心 ReAct 循环**：`execute(input)` → `_executeInternal()` → `_reactLoop()`，循环执行“LLM推理 → 工具调用 → 结果观察”，内置重试、紧急压缩、上下文溢出恢复、取消机制 |
| `AgentEngineFactory` | `AgentEngineFactory.ts` | 管理多个 Engine 实例（按 session 隔离），提供 `getMain()` / `create(sessionId)` / `get(sessionId)` / `cancelSession()` / `cancelAll()` / `destroy()` |
| `AgentOrchestrator` | `AgentOrchestrator.ts` | 子 Agent 调度器：创建子 Engine → 注册 Task → 通过 `ConcurrencyQueue` 控制并发，公开 `dispatch(input)` / `cancel(taskId)` |
| `AgentStateMachine` | `AgentStateMachine.ts` | 状态机：`idle → thinking → executing → error`，带严格校验的状态转换 |
| `AgentApprovalManager` | `AgentApprovalManager.ts` | 跨窗口安全的审批/继续 Promise 解析器（`requestApproval` / `resolveApproval` / `requestContinuation` / `resolveContinuation`） |
| `AgentEventBus` | `AgentEventBus.ts` | 自定义事件总线（替代 Zotero 8 不可用的 `Zotero.on/off/notify`），公开 `on()` / `off()` / `emit()` |
| `AgentSessionManager` | `AgentSessionManager.ts` | 会话上下文 + Leader-ID 路由，公开 `initialize()` / `setCurrentLeaderId()` / `getCurrentLeaderId()` / `cleanupOldSessions()` / `destroy()` |
| `AgentSessionStore` | `AgentSessionStore.ts` | SQLite 持久化多 Agent 会话 + 权限请求（创建/查询/更新/依赖管理/权限决策/清理过期） |
| `ConcurrencyQueue` | `ConcurrencyQueue.ts` | 全局子 Agent 并发门控，公开 `enqueue(taskId, run)`，受 `getSubAgentMaxConcurrent()` 控制 |
| `TaskRegistry` | `TaskRegistry.ts` | 全局任务表 + 订阅机制，公开 `register()` / `get()` / `update()` / `getByParentSession()` / `listAll()` / `subscribe()` |
| `UndoStore` | `UndoStore.ts` | 每会话撤销栈（MAX_DEPTH=10），存储写操作回滚闭包，公开 `push()` / `pop()` / `peek()` / `clear()` |

**上下文管理子模块**：

| 类 / 函数 | 文件 | 核心职责 |
|-----------|------|---------|
| `ContextBuilder` | `ContextBuilder.ts` | 构建系统提示词和消息数组（支持 Anthropic `cache_control` 块），公开 `buildSystemPrompt()` / `buildSystemPromptStructured()` / `buildMessages()` |
| `ContextTruncator` | `ContextTruncator.ts` | 基于评分的渐进式旧工具结果截断（纯规则，无 AI 调用），公开 `compact(messages, options)`；模块级导出 `HIGH_VALUE_TOOLS` / `buildCompactBoundary()` / `applyRoundBudget()` |
| `ContextBudgetManager` | `ContextBudgetManager.ts` | 跨多篇附加论文的上下文窗口预算分配，公开 `allocateBudget()` / `resolveItemContext()` / `buildBudgetedContext()` / `buildSectionLevelContext()` |
| `TokenBudgetEstimator` | `TokenBudgetEstimator.ts` | 自校准字符/Token 估算器（EMA 算法，初始值 2.5），公开 `calibrate()` / `estimate()` / `getCharsPerToken()` / `reset()` |
| `ConversationCompactor` | `ConversationCompactor.ts` | 函数模块：`compactSession(sessionId)` / `generateResearchSummary()`，用于 `/compact` 命令 |
| `initialContextBuilder` | `initialContextBuilder.ts` | 函数模块：`buildInitialMessages()` / `appendUserMessageWithContext()`，处理聊天历史截断与上下文注入 |
| `toolExecutor` | `toolExecutor.ts` | 函数模块：`runToolCallsConcurrently()`，批量并行工具执行 + 截断 + 权限检查，常量 `ROUND_TOOL_BUDGET` |
| `errorRecovery` | `errorRecovery.ts` | 函数模块：`emergencyCompact()` / `summarizeConversation()` / `recoverPaperReferences()`，用于上下文溢出后的恢复 |

**执行流程核心逻辑**（`AgentEngine._executeInternal`）：

```
1. 重置状态机、审批器、撤销栈、用量统计
2. 解析 verification flags（决定是否启用 CitationVerifier / ClaimSourceVerifier / MetadataVerifier）
3. 读取当前 Soul 配置 + 工具定义 + 自定义指令
4. buildInitialMessages() 构建初始上下文
5. _reactLoop(messages, tools, feature, input) 进入 ReAct 循环：
   - 调用 LLM（通过 AIProviderRegistry）
   - 解析 AI 返回的 tool_calls
   - runToolCallsConcurrently() 批量执行工具
   - 根据工具结果决定继续推理 or 结束
   - 支持 steering / approval / continuation 中断
6. 构建最终输出 + verification results + cost summary
```

### 3.2 AI 提供者 (`core/ai/`)

| 类 / 对象 | 文件 | 核心职责 |
|-----------|------|---------|
| `AIProviderRegistry` | `AIProviderRegistry.ts` | **多 AI 提供者注册表**：基于 Vercel AI SDK，内部包含 `ZoteroFetch`（Zotero.HTTP 适配器）和 `UnifiedAIProvider`（统一提供者实现），公开 `register()` / `setActive()` / `getActive()` / `getProviderForFeature()` / `listModels()` / `invalidateAll()` |
| `ModelRouter` | `ModelRouter.ts` | 任务→模型路由映射：`TASK_FEATURE_MAP` 将任务 key 映射到 `AIFeature`，公开 `resolve(taskKey)` / `resolveModelId(taskKey)` |
| `RequestQueue` | `RequestQueue.ts` | 并发 + 速率限制重试门控，公开 `enqueue(execute)` / `getQueueSize()` / `getActiveCount()` / `clear()` |
| `CostTracker` | `CostTracker.ts` | 每会话 Token 累计（输入/输出/缓存/推理），公开 `recordUsage(sessionId, usage, modelId)` / `getTotal(sessionId)` / `resetSession()` / `cleanup()` |
| `TokenUsageStore` | `TokenUsageStore.ts` | SQLite 持久化用量 + 内存缓冲 + 定期刷新，驱动 Usage Dashboard，公开 `record()` / `flush()` / `getHeatmapData()` / `getStats()` / `cleanup()` |
| `StreamingFetch` | `StreamingFetch.ts` | SSE 流式请求 + 工具调用组装，类型 `StreamCallback` / `ToolCallResult` / `StreamingFetchResult` |
| `EmbeddingsManager` | `EmbeddingsManager.ts` | 本地 ONNX 嵌入（transformers.js），纯设备端，公开 `embedText()` / `embedBatch()` / `findSimilarItems()` / `storeItemEmbedding()` / `clearCache()` |
| `AIProviderHealthChecker` | `AIProviderHealthChecker.ts` | 启动时 AI 提供者连通性检查（对象字面量单例 `aiHealthChecker`），公开 `runCheck()` / `checkStatic(feature)` / `getStatus(feature)` |

### 3.3 记忆系统 (`core/memory/`)

| 类 / 函数 | 文件 | 核心职责 |
|-----------|------|---------|
| `MemoryManager` | `MemoryManager.ts` | **分层记忆 API**：规则/事实/知识/摘要的增删查改，公开 `addRule()` / `addFact()` / `getFactsByCategory()` / `addKnowledge()` / `queryKnowledge()` / `buildRulesContext()` / `addSummary()` / `getRecentSummaries()` |
| `MemoryStore` | `MemoryStore.ts` | 继承 `VersionedStore`，SQLite 表 `leadero_memory` + `leadero_souls`，公开 `create()` / `get()` / `update()` / `delete()` / `query()` / `getRules()` / `getFacts()` / `getSummaries()` / `getStats()` |
| `ChatHistoryStore` | `ChatHistoryStore.ts` | **聊天历史门面**：委托给 `chat/` 子模块（SessionRepo / MessageRepo / ChatSearch / ChatExport / ChatCleanup / TitleGenerator），公开 ~40 个方法 |
| `SessionRepo` | `chat/SessionRepo.ts` | 无状态会话 CRUD（`createSession` / `getSession` / `listSessionsPaged` / `updateSessionTitle` / `toggleSessionPin` 等） |
| `MessageRepo` | `chat/MessageRepo.ts` | 消息 CRUD（`addMessage` / `getMessages` / `getMessagesAround` / `deleteMessage` / `updateMessage` 等） |
| `ChatSearch` | `chat/ChatSearch.ts` | FTS5（三元分词器）搜索：`searchMessages` / `searchMessagesAdvanced` / `searchSessions` / `searchSessionsWithSnippets` |
| `ChatExport` | `chat/ChatExport.ts` | 导出/导入（JSON/Markdown/TXT/HTML），公开 `exportSession()` / `exportAllSessions()` / `importSessions()` |
| `ChatCleanup` | `chat/ChatCleanup.ts` | 级联删除（`agent_sessions` / reflections / summary memory / token_usage），公开 `deleteSession()` / `clearSoulHistory()` / `clearAllHistory()` |
| `ProfileManager` | `ProfileManager.ts` | 统一用户模型管理（跨 `PROFILE_DIMENSIONS` 维度），公开 `buildFromAllSessions()` / `getModel()` / `addObservation()` / `buildProfileSummary()` / `clearProfile()` |
| `SemanticMemoryRetriever` | `SemanticMemoryRetriever.ts` | 两阶段语义检索：Jaccard bigram 预过滤 → 可选嵌入余弦重排，公开 `search()` |
| `SessionSummarizer` | `SessionSummarizer.ts` | 10 节学术摘要生成（`generateObject` + Zod），含启发式回退 |
| `SessionSummaryBackfiller` | `SessionSummaryBackfiller.ts` | 后台补摘要：`extractMissingSummaries()` 补齐 ProfileManager 遗漏的会话 |
| `DriftDetector` | `DriftDetector.ts` | 过期事实检测（30 天 TTL，不自动删除），公开 `detectDrift()` |
| `textSimilarity` | `textSimilarity.ts` | 纯函数：`textSimilarity(a, b)` — Jaccard 词 bigram 相似度 |

### 3.4 搜索系统 (`core/search/`)

| 类 / 函数 | 文件 | 核心职责 |
|-----------|------|---------|
| `SearchPipeline` | `SearchPipeline.ts` | **多轮迭代深度搜索**（从 Python CrawlerScheduler 移植），公开 `run(): Promise<PipelineResult>`，流程：查询扩展 → 多引擎检索 → 质量过滤 → 评分融合 → 去重 |
| `DiscoveryEngine` | `DiscoveryEngine.ts` | AI 论文发现：概念提取 → 多查询生成 → 相关性评估 → 黑/白名单管理，公开 `extractConceptsWithAI()` / `discoverRelated()` / `storeDiscovery()` / `expandQueryWithAI()` |
| `SemanticSearch` | `SemanticSearch.ts` | 语义搜索门面，公开 `searchByQuery()` / `searchFullText()` / `findSimilarItems()` / `findSimilarNotes()` / `scanLibraryForDuplicates()` / `createItemSearchText()` |
| `FulltextSearch` | `FulltextSearch.ts` | 封装 Zotero 全文搜索 API，公开 `searchText()` / `searchInItem()` / `getItemContent()` / `findSimilar()` |
| `AcademicQueryAdapter` | `AcademicQueryAdapter.ts` | LLM 主 + 规则（MeSH）回退的跨引擎查询适配，公开 `adapt(query)` / `adaptForReview(query)` / `extractKeywords(query)` |
| `QueryRewriter` | `QueryRewriter.ts` | 轻量 LLM 关键词改写（带缓存），公开 `rewriteQuery()` / `clearQueryCache()` |
| `SearchLearning` | `SearchLearning.ts` | 跨会话搜索效果学习（有效/无效查询、高质量域名），公开 `recordSearchResult()` / `getEffectiveQueries()` / `discoverFromHighQuality()` / `persist()` / `hydrate()` |
| `SearchQualityFilter` | `SearchQualityFilter.ts` | 持久化低/高质量域名记忆（单例 `qualityMemory`），公开 `recordLowQuality()` / `recordHighQuality()` / `getExcludedDomains()` / `prune()` |
| `EmbeddingStore` | `EmbeddingStore.ts` | SQLite BLOB（Float32Array）嵌入存储（items + notes），公开 `storeEmbedding()` / `getEmbedding()` / `getAllEmbeddings()` / `rebuildIndex()` / `getUnembeddedItemCount()` |
| `VectorIndex` / `InMemoryMatrixIndex` | `VectorIndex.ts` | 暴力矩阵余弦向量索引接口/实现 |
| `IVFIndex` | `IVFIndex.ts` | 倒排文件 ANN 索引（`IVF_MIN_VECTORS = 2000`），大库自动切换 |
| `PdfChunkStore` | `PdfChunkStore.ts` | PDF 全文块持久化 + 内存索引，自动在 `InMemoryMatrixIndex` 和 `IVFIndex` 间切换 |
| `PdfChunkIndexer` | `PdfChunkIndexer.ts` | PDF 块索引构建，公开 `buildIndexForItem(itemId)` / `buildIndexBatch()` / `buildFullLibraryIndex()` |
| `CollectionIndexer` | `CollectionIndexer.ts` | 集合级嵌入索引（摘要+注释），用于跨论文问答，公开 `buildIndex()` / `retrieve()` |
| `WebSearchProvider` | `WebSearchProvider.ts` | 统一网页搜索（SerpAPI/Brave/Tavily/DuckDuckGo/Google CSE），公开 `search(options)` |
| `ProviderHealthChecker` | `ProviderHealthChecker.ts` | API-key 提供者运行时健康检查（单例 `providerHealthChecker`），公开 `runAllTests()` / `getAvailableWebProviders()` / `getUnavailableAcademicProviders()` |
| `FetchWithBrowser` | `FetchWithBrowser.ts` | 通过 Zotero HiddenBrowser 抓取 SPA 页面，公开 `fetchWithBrowser(url)` / `needsJsRendering()` |
| `JournalSearchService` | `JournalSearchService.ts` | 聚合本地期刊库 + OpenAlex，3 种模式搜索，公开 `search(payload)` |

**评分子模块**（`search/scoring/`）：

| 函数 | 文件 | 职责 |
|------|------|------|
| `scoreAcademicArticle()` | `academic-scorer.ts` | 4 维学术评分（影响因子/分区/预警/OA），公开 `prefetchJCRQuartiles()` / `prefetchMetrics()` |
| `heuristicScoreSearchResult()` | `search-result-scorer.ts` | 启发式搜索结果评分（域名权威度 `DOMAIN_AUTHORITY`） |
| `fuseScores()` | `score-fusion.ts` | AI 评分 + 启发式评分融合 |
| `fetchFullText()` / `fetchFullTextWithMetadata()` | `web-content-fetcher.ts` | HTML 预清洗 + 网页全文抓取 |

### 3.5 PDF 处理 (`core/pdf/`)

这是插件最复杂的子系统之一，支持多种 PDF 解析与翻译后端。

| 类 / 函数 | 文件 | 核心职责 |
|-----------|------|---------|
| `PdfAnalyzerPipeline` | `PdfAnalyzerPipeline.ts` | **PDF 分析总管道**：`analyzePdf(...)` 按顺序执行 PDF.js 加载 → 文本提取 → 版面分析 → 结构化提取 |
| `PdfJsEngine` | `PdfJsEngine.ts` | pdf.js 加载器（fake-worker 模式 + LRU 缓存），公开 `loadDocument()` / `getPage()` / `getPageCount()` / `unloadDocument()` / `clearCache()` |
| `PdfPageAnalyzer` | `PdfPageAnalyzer.ts` | 单页分析：`analyzePage(pageProxy)` / `getRawTextItems(pageProxy)`，输出 `PdfTextBlock[]` |
| `PdfTextProvider` | `PdfTextProvider.ts` | 三层回退文本提取：`Zotero.PDFWorker.getFullText` → `item.attachmentText` → 自定义提取，公开 `getPdfFullText()` / `getPdfPageText()` |
| `PageExtractor` | `PageExtractor.ts` | 当前阅读页文本提取，公开 `getCurrentPageText()` / `isPdfReaderActive()` |
| `SectionTreeBuilder` | `SectionTreeBuilder.ts` | 构建章节树：`buildSectionTree(itemId)` / `findSectionByHeading()` / `listAllHeadings()` |
| `ReferenceExtractor` | `ReferenceExtractor.ts` | 坐标感知参考文献提取（`extractPositionalReferences()`）+ 纯文本回退 |
| `PDFRecognizer` | `PDFRecognizer.ts` | 封装 Zotero 8 内置元数据识别器，公开 `recognizePDF()` / `recognizeBatch()` / `needsRecognition()` / `cancelRecognition()` |
| `PdfStructAnalyzer` | `PdfStructAnalyzer.ts` | 结构化树 + 操作符列表提取（`getStructElements()` / `extractLineSegments()` / `detectDrawingClusters()`） |

**版面检测子模块**（`pdf/layout/`）：

| 函数 | 文件 | 职责 |
|------|------|------|
| `detectColumns()` | `ColumnDetector.ts` | 多栏检测（x-center 密度直方图 → 阅读顺序） |
| `detectTables()` | `TableDetector.ts` | 表格检测（线段边缘交集 + 对齐双策略） |
| `detectFormulas()` | `FormulaDetector.ts` | 公式检测（三信号融合：数学字体名/符号/结构） |
| `detectCharts()` | `ChartDetector.ts` | 图表检测（密集绘制簇分类） |
| `detectHeadersAndFooters()` | `HeaderFooterDetector.ts` | 页眉页脚检测（跨页重复） |
| `detectScanPage()` | `ScanDetector.ts` | 扫描页检测 |
| `detectSections()` | `SectionDetector.ts` | 章节检测（`classifyBlock()` 分类 BlockRole） |

**PDF 翻译子系统**（`pdf/translation/`）— 三阶段流水线：

```
Stage A: assembleParagraphs()  → ParagraphAssembler.ts  字符分组 → 段落 + 公式组
Stage B: translateParagraphs() → translateParagraphs.ts  LLM 翻译（保留 {vn} 公式占位符）
Stage C: renderLayoutPreserving() → LayoutPreservingRenderer.ts  pdf-lib 回写（保留原布局）
```

两个后端实现：
- **ONNX/DocLayout-YOLO 路径**：`splitTranslateOrchestrator.ts`（内置，使用 `DocLayoutOnnxDetector`）
- **JVM OpenDataLoader 路径**：`opendataloaderSplitAdapter.ts`（外部 JAR，`OpenDataLoaderPdfClient` 调用 `java -jar opendataloader-pdf-cli.jar`）

**Split View**（`pdf/splitview/`）：
- `splitViewFactory.ts`：在标签页中注入双阅读器 `<browser>`，实现滚动/缩放同步
- `readerPaneAdapter.ts`：`ReaderPane` 类实现 `ReaderPaneAdapter` 接口

### 3.6 Brain 知识图谱 (`core/brain/`)

| 类 / 函数 | 文件 | 核心职责 |
|-----------|------|---------|
| `BrainSchema` | `schema.ts` | 创建/迁移 3 张表（knowledge / relations / processing_log），版本化管理 |
| `AcademicBrainStore` | `AcademicBrainStore.ts` | **Brain 全部 CRUD**，复用 `EmbeddingStore` 存储向量（负 ID 区分 Zotero item），公开 `storeKnowledge()` / `searchKnowledge()` / `verifyConcept()` / `getStaleConcepts()` / `storeRelation()` / `getNetworkGraph()` / `getCollectionStats()` / `exportKnowledge()` |
| `ConceptExtractor` | `ConceptExtractor.ts` | AI 五层抽象提取（使用最强 "agent" 模型），公开 `extractFromPaper(itemId)` / `extractFromNote(noteId)` / `extractFromConversation()` |
| `RelationBuilder` | `RelationBuilder.ts` | 关系存储 + 推断，公开 `storeExtractedRelations()` / `inferRelations(conceptIds)` / `expandNetwork()` |
| `BrainTriggers` | `BrainTriggers.ts` | 钩子 Zotero Notifier（item-add / annotation-add / note-modify）触发提取，公开 `initialize()` / `destroy()` / `processItem()` / `extractItems()` / `cancelExtraction()` |
| `BrainContextBuilder` | `BrainContextBuilder.ts` | 质量门控的 Brain 知识注入（供 Discovery 和 Research 使用），公开 `build(query): Promise<BrainContext>` |
| `BeliefRevisor` | `BeliefRevisor.ts` | 函数模块：`detectConflicts()` / `formatConflictReport()`，检测并标记冲突（不自动修订） |

**Domain Lens 子模块**（`brain/domainLens/`）— 研究主题审视：

| 类 | 文件 | 职责 |
|----|------|------|
| `LensSchema` | `schema.ts` | 创建 4 张 Lens 表（inquiries / external_sources / contradictions / annotations） |
| `DomainLensStore` | `DomainLensStore.ts` | Lens 数据 CRUD |
| `LensAggregator` | `LensAggregator.ts` | Lens 实时聚合统计（`getAggregateCounts()` / `getContradictions()` / `getConsensus()` / `getOpenIssues()` / `getCrossDomain()`） |
| `LensExternalSourceAdapter` | `LensExternalSourceAdapter.ts` | 将粘贴/导入文本接入 ConceptExtractor 管线 |
| `ContradictionSync` | `ContradictionSync.ts` | 将 EvidenceChain 内存矛盾持久化到 `leadero_brain_contradictions` |

### 3.7 Soul 人格系统 (`core/soul/`)

| 类 / 函数 | 文件 | 核心职责 |
|-----------|------|---------|
| `SoulManager` | `SoulManager.ts` | Soul 注册表（预设 + 自定义），公开 `initialize()` / `loadSouls()` / `getSoulConfig()` / `setActiveSoul()` / `reload()` |
| `SoulParser` | `SoulParser.ts` | 解析 Markdown frontmatter 格式 Soul 定义，公开 `parseSoulMarkdown()` / `soulFromParsed()` |

内置预设 Souls：`default.md` / `reader-copilot.md` / `synthesis-agent.md` / `digest-agent.md` / `peer-reviewer.md` / `writing-coach.md` / `devils-advocate.md` / `rebuttal-strategist.md` / `lab-senior.md` / `translation-bridge.md` / `organization-master.md` / `design-advisor.md` / `datasource-manager.md` / `interrogator.md`

### 3.8 工具系统 (`core/tool/`)

| 类 / 函数 | 文件 | 核心职责 |
|-----------|------|---------|
| `ToolManager` | `ToolManager.ts` | **工具注册表 + 执行门面**，公开 `getToolDefinition(id)` / `getPublicToolDefinitions()` / `executeTool(id, args)` / `validateToolArgs()` / `formatToolResult()` |
| `ToolParser` | `ToolParser.ts` | 解析 Markdown frontmatter 工具定义，公开 `parseWorkflow()` |

内置工作流（`core/tool/builtin/workflows/`）：
`translateAndSummarize` / `deepLiteratureReview` / `citationChainAnalysis` / `batchAnnotate` / `paperGapAnalysis` / `autoTagging` / `draftPeerReview` / `formatReview`

### 3.9 状态管理 (`core/state/`)

| 类 / 函数 | 文件 | 核心职责 |
|-----------|------|---------|
| `AppState` / `createStore` | `AppState.ts` | 通用 Pub/Sub 存储（引用相等性优化 + Prefs 持久化），公开 `getState()` / `setState()` / `subscribe()` / `subscribeSelector()` |
| `AppStateManager` | `AppStateManager.ts` | 门面：统一管理 AI / Soul / Chat / UI / Service 状态，公开 `getCurrentSessionId()` / `setCurrentSession()` / `addSession()` / `getActivePanel()` / `toggleSidebar()` / `registerService()` / `setServiceStatus()` / `getFailedServices()` / `isCriticalReady()` |

### 3.10 其他核心子系统

| 域 | 关键类 / 函数 | 文件 | 职责 |
|----|--------------|------|------|
| **Pipeline 分析** | `PipelineEngine` / `DimensionRegistry` / `PipelinePersistence` | `core/pipeline/` | 多维度论文分析流水线 |
| **Cross-Domain** | `CrossDomainEngine` / `CrossDomainMatcher` / `CrossDomainStore` | `core/crossdomain/` | 跨学科研究分析 + 概念抽象 |
| **Citation** | `CitationResolver` / `CiteManager` / `DOIIndex` / `PendingRefStore` / `InlineCitationFormatter` | `core/citation/` | DOI 解析 / 引用图 / 内联引用格式化 |
| **Verification** | `CitationVerifier` / `ClaimSourceVerifier` / `MetadataVerifier` | `core/verification/` | 生成后事实核查（引用验证 / 声明溯源 / 元数据一致性） |
| **Security** | `PermissionManager` / `InputSanitizer` / `CodeExecutor` | `core/security/` | 工具权限门控 / 输入净化 / 沙箱代码执行 |
| **Research** | `EvidenceChain` / `EvidenceStore` / `CitationNetwork` / `ResearchGraphTracker` / `ClaimEvidenceLinkParser` | `core/research/` | 证据链管理 / 研究知识图谱 |
| **Cron** | `CronScheduler` / `CronParser` / `CronStore` | `core/cron/` | 定时任务调度（crontab 解析 + Zotero alarm） |
| **Tracking** | `ChangeTracker` / `TrackingStore` / `ItemDeleteObserver` / `NotificationHelper` | `core/tracking/` | 条目变更追踪 + 通知 |
| **Data** | `JCRStore` / `CASSStore` / `BeallsListStore` / `WarningListStore` / `ItemMetricsStore` / `OpenAlexJournalCacheStore` | `core/data/` | 期刊质量数据库（JCR/CASS/Beall/OpenAlex）SQLite 持久化 |
| **Export** | `AcademicDocConverter` / `MarkdownToDocConverter` | `core/export/` | Markdown → DOCX 学术格式转换 |
| **MCP** | `MCPClient` / `MCPManager` | `core/mcp/` | Model Context Protocol 客户端（外部工具扩展） |
| **Remote** | `RemoteExecManager` / `RemoteExecutor` / `DaemonClient` / `MachineRegistry` | `core/remote/` | 远程执行 / 守护进程通信 |
| **Vision** | `ImageAnalyzer` | `core/vision/` | 图像分析（AI 视觉） |

---

## 四、Layer 3 — 桥接 / Host 集成层

### 4.1 Bridge 层 (`src/bridge/`) — Host ↔ React RPC

这是宿主环境与 React iframe 之间的**唯一契约层**。

| 模块 | 核心职责 |
|------|---------|
| `bridge/types.ts` | **`LeaderoAPI` 接口**：命名空间化 API（`chat, agent, research, soul, session, config, model, tool, prompt, render, toast, zotero, prefs, settings, cost, locale, progress, image, note, translate, brain, citation, tasks, protocol, pipeline, datasource, crossDomain`），是 host 与 React 之间的唯一契约 |
| `bridge/LeaderoAPI.ts` | `buildLeaderoAPI(): LeaderoAPI`：`LeaderoAPI` 的具体实现，暴露为 `window.leaderoAPI`，依赖面最广的模块 |
| `bridge/PostMessageBridge.ts` | `PostMessageBridge` 类：iframe `postMessage` 传输层（解决 `structured-clone undefined` 问题） |
| `bridge/BridgeTransport.ts` | `BridgeTransport` 类：同窗口 `CustomEvent` 通知层（用于 sidebar 模式） |
| `bridge/BaseWindowBridge.ts` | `BaseWindowBridge` 抽象类：iframe 生命周期 + postMessage 路由 + locale 委托 |
| `bridge/SidebarBridge.ts` | `createSidebarBridge(win)`：侧边栏模式桥接（`BridgeTransport` + handler 注册 + Zotero 监控） |
| `bridge/zoteroMonitors.ts` | `startZoteroMonitors()`：推送 item/collection 选中状态（Chat + Sidebar 共享） |
| `bridge/shortcutBridge.ts` | 快捷键管理器注册间接层（打破 `ShortcutManager` ↔ `bridge` 循环依赖） |
| `bridge/broadcastPrefChanged.ts` | `broadcastPrefChanged()`：通知所有打开窗口 prefs 变更 |
| `bridge/hubPrefWriter.ts` | Hub 设置写入 + 副作用复制（API key / provider / model / shortcut / embedding 等） |
| `bridge/localeBatch.ts` | `resolveAllLocaleKeys()`：批量解析 `locale-keys.generated.ts` 中的所有 key（2290 个） |
| `bridge/itemInfo.ts` | `fetchItemInfo()`：提取条目信息（从 `LeaderoAPI` 拆分为独立可测试函数） |

**Handlers**（`bridge/handlers/`）— Chat + Sidebar 共享：

| 模块 | 核心职责 |
|------|---------|
| `sendMessage.ts` | **核心聊天路径**：`handleSendMessage()` / `handleRegenerateMessage()` / `executeAgent()` / `loadSessionContext()` / `requestApproval()` / `requestContinuation()` / `requestSteering()` |
| `session.ts` | 会话管理：`handleLoadSession()` / `handleDeleteSession()` / `handleUpdateTitle()` / `handleExportChat()` / `handleEditMessage()` / `handleCompactSession()` |
| `approval.ts` | 审批流：`handleCancelExecution()` / `handleApproval()` / `handleContinuation()` |
| `research.ts` | 研究工作流：`handleResearchStart()` / `handleResearchCancel()` / `handleResumeResearch()` / `handleDeleteResearchSession()` |
| `grill.ts` | 深度访谈/红队流程：`handleGrillStart()` / `handleGrillAnswer()` / `handleGrillEnd()`（批量问题，`GRILL_BATCH_SIZE`） |
| `sharedActions.ts` | 通用操作：`handleSwitchSoul()` / `handleAttachItems()` / `handleSaveAsNote()` / `handleImportArticles()` / `handleCancelReview()` / `handleExecuteUndo()` / `handleListNoteVersions()` / `handleRestoreNoteVersion()` |
| `crossDomain.ts` | 跨学科会话：7 个 handler（create/start/send/get history/delete/save entity） |
| `protocols.ts` | 协议管理：`handleProtocolList/Get/Create/Update/Delete` |
| `pipelines.ts` | 流水线管理：`handlePipelineList/Get/Create/Update/Delete/ParseMarkdown` |

### 4.2 UI 层 (`src/ui/`) — XUL 窗口管理器

| 类 / 模块 | 文件 | 核心职责 |
|-----------|------|---------|
| `ChatWindowManager` / `ManagedChatWindow` | `ui/chat/ChatWindowManager.ts` | OS 级 XUL 聊天窗口管理（`nsIWindowMediator`），单例 `chatWindowManager` |
| `ChatWindowBridge` | `ui/chat/ChatWindowBridge.ts` | 双模式宿主桥接（iframe `PostMessageBridge` +  legacy `BridgeTransport`），路由所有 `agent.*` / `chat.*` / `session.*` 等请求 |
| `HubWindowManager` | `ui/hub/HubWindowManager.ts` | Hub 窗口管理（`windowtype=leadero:hub`，单例 + focus guard） |
| `HubWindowBridge` | `ui/hub/HubWindowBridge.ts` | **Hub 巨型路由器**（1513 行）：处理 `hub.getHomeStats` / `brain.*` / `citation.buildGraph` / `discovery.*` / `research.*` / `usage.*` / `profile.*` / `tracking.*` / `semantic.*` / `literature.*` / `journal.search` / `chat.open` + 委托 ~40 个 `prefs.*`/`config.*`/`soul.*` 到 `LeaderoAPI` |
| `ShortcutManager` | `ui/shortcuts/ShortcutManager.ts` | 快捷键注册/持久化，公开 `registerDefaultShortcuts()` / `updateShortcut()` / `resetShortcut()` |
| `ReaderIntegrationManager` | `ui/ReaderIntegration.ts` | PDF 阅读器文本选择弹窗（explain/ask/translate/summarize） |
| `brainHandlers` | `ui/brain/brainHandlers.ts` | 共享 `brain.*` / `lens.*` 路由（Hub + Brain 桥接共用） |
| `MenuRegistration` | `ui/MenuRegistration.ts` | 收藏夹上下文子菜单注册 |

### 4.3 Modules 层 (`src/modules/`) — Zotero 原生集成

| 模块 | 核心职责 |
|------|---------|
| `basic.ts` | `registerPrefs` / `registerNotifier` / `unregisterNotifierObserver` — 基础预ference 与通知注册 |
| `menuManager.ts` | `registerMenus` / `registerToolsMenu` — 通过原生 XUL DOM 注册右键菜单（绕过 buggy `MenuManager` API） |
| `itemTree.ts` | Zotero 8 `ItemTreeManager` 自定义列（AI 状态 / 指标），公开 `setItemAIStatus()` / `getItemAIData()` / `setMetricsCacheProvider()` |
| `sidebar.ts` | `registerSidebar` / `toggleSidebar` / `ensureSidebarVisible` — 将 React sidebar 挂载到 `#zotero-item-pane` / `#zotero-context-pane` |
| `readerSections.ts` | `registerReaderSections` — 原生 item-pane sections（Translate / Paper Graph） |
| `readerContextMenu.ts` |  annotation 右键菜单操作（如 Generate Citation） |
| `ui.ts` | `registerStyleSheet` / `registerToolbarButton` — 样式表 + 工具栏按钮 |
| `noteTemplate.ts` | `NoteTemplateManager` — AI 笔记模板管理 |
| `preferenceScript.ts` | 整个原生 prefpane 脚本入口，聚合 `modules/prefs/*` 24 个子模块 |
| `modules/prefs/*` | 原生 DOM 绑定层（provider/model/agent/feature/tool/embedding/backup 等配置） |

---

## 五、Layer 4 — React UI 层 (`src/react/`)

独立 webpack 构建，运行在 iframe 中，通过 `useLeaderoAPI()` 与 host 通信。

### 5.1 状态管理（Jotai Atoms）

| Atom 文件 | 关键 Atoms | 用途 |
|-----------|-----------|------|
| `atoms/chat.ts` | `messagesAtom` / `activeSessionIdAtom` / `activeSoulIdAtom` / `inputTextAtom` / `isExecutingAtom` / `progressStepsAtom` / `toastsAtom` / `streamingContentAtom` | 聊天核心状态 |
| `atoms/agent.ts` | `executionStateAtom` / `approvalStateAtom` / `continuationStateAtom` / `reviewCardStateAtom` / `undoStateAtom` | Agent 执行/审批/继续状态 |
| `atoms/sidebar.ts` | `sessionsAtom` / `soulsAtom` / `toolsAtom` / `promptTemplatesAtom` / `agentsAtom` / `sidebarViewAtom` | 侧边栏会话/模型/工具列表 |
| `atoms/research.ts` | `researchStateAtom` / `researchProgressAtom` | 研究工作流状态 |
| `atoms/grill.ts` | `grillCardStateAtom` | 深度访谈卡片状态 |
| `atoms/crossDomain.ts` | `cdSessionsAtom` / `cdCurrentSessionIdAtom` / `cdReportAtom` / `cdAnalysisPhaseAtom` | 跨学科会话状态 |
| `atoms/messageUIState.ts` | `thinkingExpandedAtom` / `toolExpandedAtom` / `errorExpandedAtom` | 消息 UI 展开状态 |
| `atoms/search.ts` | `searchQueryAtom` / `searchResultsAtom` / `searchHistoryAtom` | 聊天内搜索状态 |

### 5.2 核心 Hooks

| Hook | 职责 |
|------|------|
| `useLeaderoAPI` | 自动检测运行模式（iframe/legacy/direct），iframe 模式下生成 Proxy 转发 `postMessage` |
| `useSessionManager` | **最大 hook**：会话 CRUD / send/regenerate/edit / slash-command dispatch，依赖几乎所有 atoms |
| `useProgressEvents` | 订阅后端 `progress` 通道，扇出到 chat/research/sidebar atoms |
| `useResearchWorkflow` | 研究状态 + reader pending actions + pause/resume |
| `useForceGraphInteraction` | 力导向图交互（pan/drag/zoom/hover/tooltip） |
| `useDragDrop` | Zotero item / file / image 拖放 |
| `useReaderTextSelection` | 推送阅读器文本选择到 `pendingQuotesAtom` |
| `usePref` | 动态 prefs 响应式 hook（适配三种运行时模式） |

### 5.3 组件分组（`.tsx`）

| 分组 | 用途 |
|------|------|
| `Hub/` | 主控制台（`home, graph, brain, search, research, following, stats, settings` 8 个 tab） |
| `Hub/settings/` | ~28 个设置 subsection（provider / model / agent / tool / prompt / shortcut / embedding / pdf / backup 等） |
| `Hub/graph/` | 统一知识图谱（brain/paper/cross 三层，D3 力导向） |
| `Hub/research/` | 研究工作流（FlowCard / StageWall / ConfigCard / DetailPanel） |
| `Sidebar/` | Zotero 侧边栏聊天面板 |
| `Input/` | 聊天输入框（slash 命令 / 附件 / 发送） |
| `MessageList/` | 消息列表 + AgentRun 分组 |
| `AgentRun/` / `ToolCallDisplay/` | Agent 执行步骤展示（12 种工具结果渲染器） |
| `Markdown/` | Markdown 渲染（KaTeX / Mermaid / 代码高亮 / citation preprocessing） |
| `Cards/` | 论文卡片 / ReviewCard |
| `Research/` | 研究工作流详情 |
| `Brain/` | Brain 知识图谱 / Lens 视图 |
| `CrossLink/` | 跨论文链接 |
| `Tracking/` | 条目追踪面板 |
| `Usage/` | 用量仪表盘（热力图 + 统计） |
| `Semantic/` / `Search/` / `LiteratureSearch/` / `JournalSearch/` | 语义搜索 / 网页搜索 / 文献搜索 / 期刊搜索 |
| `Graph/` | 通用图组件 |
| `Agent/` | Agent 审批/继续 UI |
| `Toast/` | 消息提示 |
| `ui/` | ~24 个基础 UI 组件（Button / Badge / Chip / Toggle / Tab / Spinner / EmptyState / ErrorBoundary / ConfirmDialog / ContextMenu / SearchableSelect / TagInput / Donut / GlobeSpinner 等） |

### 5.4 双设置体系设计

| 设置入口 | 技术栈 | 共享逻辑 |
|---------|--------|---------|
| 原生 Zotero prefpane | `modules/prefs/*`（DOM 操作） | `utils/apiKeySchema.ts`（单例 truth） / `bridge/hubPrefWriter.ts`（副作用复制） |
| Hub React Settings | `react/components/Hub/settings/*` | 同上 |

---

## 六、关键执行流程

### 6.1 Agent 执行流程（ReAct Loop）

```
用户输入 → handleSendMessage()
  → loadSessionContext() 加载历史
  → AgentEngineFactory.create(sessionId) 获取/创建 Engine
  → AgentEngine.execute(input)
      → _executeInternal()
          → buildInitialMessages()        # 构建初始上下文
          → _reactLoop(messages, tools)
              ↓
              ┌─ 1. LLM 调用 (AIProviderRegistry.execute())
              │    → ModelRouter.resolve("agent") 选模型
              │    → RequestQueue.enqueue() 排队
              │    → StreamingFetch.streamChatCompletion() SSE 流式
              │    → 流式产出：thinking + tool_calls + content
              │
              ├─ 2. 解析 tool_calls
              │    → resolveVerificationFlags() 决定验证层
              │
              ├─ 3. 工具执行 (runToolCallsConcurrently)
              │    → PermissionManager.checkPermission() 权限检查
              │    → ToolManager.executeTool() 执行
              │    → ContextTruncator.compact() 必要时截断历史
              │
              ├─ 4. 观察结果
              │    → 是否需要继续？ → 回到步骤 1
              │    → 是否审批中断？ → AgentApprovalManager
              │    → 是否上下文溢出？ → errorRecovery.emergencyCompact()
              │    → 是否取消？ → cancelToken.aborted
              │
              └─ 5. 结束
                  → 可选 verification（CitationVerifier / ClaimSourceVerifier / MetadataVerifier）
                  → costTracker.recordUsage()
                  → buildTimeline() 构建 UI timeline
```

### 6.2 深度搜索流程 (`SearchPipeline.run`)

```
runSearchPipeline(config)
  → 1. 查询扩展
      → DiscoveryEngine.extractConceptsWithAI() 提取概念
      → AcademicQueryAdapter.adapt() 适配多引擎查询
      → QueryRewriter.rewriteQuery() 关键词改写
  → 2. 多引擎检索
      → WebSearchProvider.search() 网页搜索
      → SemanticSearch.searchByQuery() 语义搜索
      → FulltextSearch.searchText() 全文搜索
  → 3. 质量过滤
      → SearchQualityFilter.getExcludedDomains() 排除低质量域名
      → SearchLearning.getEffectiveQueries() 优先有效查询
  → 4. 评分融合
      → heuristicScoreSearchResult() 启发式评分
      → scoreAcademicArticle() 学术评分（JCR/CASS/Beall）
      → fuseScores() AI + 启发式融合
  → 5. 去重与排序
      → deduplicateQueriesJaccard()
      → DiscoveryEngine.storeDiscovery() 持久化发现结果
  → 返回 PipelineResult（论文列表 + 统计）
```

### 6.3 PDF 分析流程 (`PdfAnalyzerPipeline.analyzePdf`)

```
analyzePdf(itemId, options)
  → 1. PDF 加载
      → PdfJsEngine.loadDocument() 加载 PDF（LRU 缓存）
  → 2. 文本提取
      → PdfTextProvider.getPdfFullText() 三层回退提取全文
  → 3. 版面分析（可选，根据 options）
      → 对每页调用 PdfPageAnalyzer.analyzePage()
      → layout/ 子模块并行检测：
          ColumnDetector / TableDetector / FormulaDetector / ChartDetector
          HeaderFooterDetector / ScanDetector / SectionDetector
      → DocLayoutOnnxDetector（YOLO DocStructBench，可选用）
  → 4. 结构化提取
      → PdfStructAnalyzer.getStructElements() 结构化树
      → SectionTreeBuilder.buildSectionTree() 章节树
  → 5. 参考文献提取（可选）
      → ReferenceExtractor.extractPositionalReferences() 坐标感知提取
  → 返回 PdfDocumentAnalysis（PdfPageAnalysis[] + 全局元数据）
```

### 6.4 Brain 知识提取流程

```
BrainTriggers.processItem(itemId)  [由 Zotero Notifier 触发]
  → 1. 检查是否已处理 (AcademicBrainStore.isProcessed)
  → 2. 概念提取
      → ConceptExtractor.extractFromPaper(itemId)
          → AI 五层抽象（L1-L5）
          → 返回 ExtractedConcept[] + ExtractedRelation[]
  → 3. 持久化
      → AcademicBrainStore.storeKnowledge() 存储概念
      → RelationBuilder.storeExtractedRelations() 存储关系
      → AcademicBrainStore.logProcessing() 标记已处理
  → 4. 冲突检测（可选）
      → BeliefRevisor.detectConflicts() 检测矛盾
      → ContradictionSync.syncFromRecords() 持久化矛盾
```

### 6.5 聊天会话启动流程（Sidebar / Chat Window）

```
用户打开聊天
  → sidebar.ts / ChatWindowManager.createChatWindow()
  → Bridge 初始化（PostMessageBridge / BridgeTransport）
  → React iframe 加载
      → useLeaderoAPI() 建立 RPC 通道
      → handleLoadSession() 加载/创建会话
      → loadSessionContext() 恢复历史消息
  → 用户输入 → handleSendMessage()
      → 进入 Agent 执行流程（见 6.1）
```

---

## 七、设计模式与关键约定

| 模式 / 约定 | 说明 |
|------------|------|
| **单例默认** | 几乎所有 `core/*` 类默认导出 `new X()`，通过 `getInstance()` 或直接导入单例访问 |
| **Facade 门面** | `ChatHistoryStore` 委托给 `chat/SessionRepo` / `MessageRepo` / `ChatSearch` 等子模块 |
| **Bridge 契约** | `LeaderoAPI` 接口（`bridge/types.ts`）是 host 与 React 的唯一契约，两侧各有一份实现 |
| **三种运行时模式** | iframe（`PostMessageBridge`）、同窗口 legacy（`BridgeTransport`）、直接（`window.leaderoAPI`），React utils 通过 `runningInIframe()` 分支 |
| **循环依赖打破** | `agent/agentTypes.ts`（`IAgentEngine` 接口）、`search/searchTypes.ts`（`FusionPaper`）、`bridge/shortcutBridge.ts`（快捷键注册间接层） |
| **双 PDF 后端并存** | ONNX/DocLayout-YOLO（`splitTranslateOrchestrator.ts`）与 JVM OpenDataLoader（`opendataloaderSplitAdapter.ts`），最终都汇聚到 `LayoutPreservingRenderer` + `pdfMerge` + `translatedAttachment` |
| **双向量索引** | `InMemoryMatrixIndex`（暴力，小库）与 `IVFIndex`（ ANN，大库，阈值 `IVF_MIN_VECTORS = 2000`） |
| **双设置体系** | 原生 prefpane（`modules/prefs/*`）与 Hub React（`react/components/Hub/settings/*`）并存，共享 `utils/apiKeySchema.ts`，通过 `bridge/hubPrefWriter.ts` 复制副作用 |
| **TypeScript 双声明** | 每个 `.ts` 文件都有构建时生成的 `.d.ts` 兄弟文件（`tsc` 输出） |
| **Pref 版本迁移** | `utils/prefMigrations.ts` 管理 `CURRENT_PREF_VERSION`，`migratePrefs()` 处理 pref 结构变更（`prefs.js` 只填充缺失默认值） |

---

## 八、项目级入口与构建

| 文件 | 职责 |
|------|------|
| `src/index.ts` | 插件 JS 入口：加载 streams polyfill → 实例化 `Addon` → 挂载到 `Zotero[config.addonInstance]` |
| `src/hooks.ts` | 导出 Zotero 生命周期钩子（`onStartup` / `onShutdown` / `onMainWindowLoad` / `onMainWindowUnload` / `onNotify` / `onPrefsEvent` / `onShortcuts` / `prefsScripts`） |
| `src/hooks/servicesInit.ts` | `servicesInit()`：按拓扑顺序启动 ~45 个核心单例 |
| `webpack.config.js` | 主 bundle 构建（host 侧） |
| `zotero-plugin.config.ts` | Zotero 插件构建配置（XUL/React 双输出） |
| `src/react/index.tsx` | React iframe bundle 入口 |

---

## 九、总结

Leadero 的代码结构呈现出**高度工程化**的特征：

1. **分层清晰**：入口 → Core → Bridge → React，每层职责单一，通过接口（`LeaderoAPI`）通信。
2. **核心层密度高**：`src/core/` 约 100+ 个类，覆盖 Agent 循环、多模态记忆、语义搜索、PDF 深度理解、知识图谱、跨学科分析等完整学术工作流。
3. **双运行时**：Zotero 宿主（XUL + Node-like）+ React iframe，通过 `PostMessageBridge` / `BridgeTransport` 透明通信。
4. **可扩展性**：工具系统（Markdown frontmatter 定义 + `ToolParser`）、Soul 系统（Markdown frontmatter 定义 + `SoulParser`）、MCP 协议支持外部工具扩展。
5. **学术垂直深度**：从 PDF 版面分析 → 章节提取 → 参考文献解析 → 语义搜索 → 知识图谱 → 证据链 → 引用验证 → 同行评审草稿，形成完整的学术研究辅助闭环。
