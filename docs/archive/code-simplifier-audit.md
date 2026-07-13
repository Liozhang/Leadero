# Leadero 代码简化审计报告

> **生成方式**:12 个 `code-simplifier` agent 并行分模块分析,**完整代码(非 diff)**
> **日期**:2026-07-06
> **范围**:`src/` 全量约 15.5 万行 TS/TSX(跳过 `*.generated.*`)
> **复核**:主控对高风险 P0 断言(bug、批量删除)抽样回溯源码验证,见 §0

---

## 执行进度(2026-07-06 更新)

已提交 6 个清理 commit(均在 master,各自独立可回滚),合计 26 文件净减 284 行:

| commit | 内容 | 文件 | 行 |
|---|---|---|---|
| `9d02b658` | 死代码 + 违规 Zotero.debug | 4 | +6/−76 |
| `0492669e` | buildHandlerMap 被取代的 6 handler 链式删(React 走 PipelineWindowBridge) | 3 | +3/−79 |
| `423c7c63` | safeJsonParse 提取到 `src/utils/json`(消 6 处) | 7 | +21/−54 |
| `fa28be88` | computeGlobalBodyFontSize 提取到 `src/core/pdf/utils/fontSize`(消 2 处,ReferenceExtractor 无加权版保留) | 3 | +63/−105 |
| `af368dec` | parseJSON 提取到 `parseJsonFromMarkdown`(消 3 处,AcademicQueryAdapter 保留) | 4 | +48/−73 |
| `0d77fea6` | 工具下沉 normalizeISSN/normalizeJournalName/csvEscape 到 `utils/normalize` | 5 | +29/−67 |

每批均经 `tsc --noEmit` + 独立 code-reviewer agent 审核通过。

**剩余子项**(下次会话):
- `writeAuditAndSnapshot` 合并(零风险,~280 行,4 个 write 工具;Plan 研究 + code-reviewer 审核已完成,6 断言全确认,可直接实施)
- `BaseSingleTableStore<T>` 基类迁移(中风险,~500 行;JCR/CASS/Warning 3 家同构,Bealls 不进基类;JCR `_latestYear` 缓存钩子是关键风险,需 `onAfterMutation` 钩子)
- 已排除:executeInChunks 高阶抽象(过度工程,常量已统一);csvEscape/parseJSON(已做)

**C8 模块需补扫**(首次 agent 只扫 416 行,实际 ~12k,结论不可信)。

## 0. 复核纠偏(务必先读)

分析结论在落锤前必须区分"已验证"与"待复核"。本次抽样复核发现 **1 处 agent 误判**:

| agent 断言 | 复核结果 | 处置 |
|---|---|---|
| P1:`src/shortcuts/tracking.ts:30` 用 `Services` 未声明 → 运行时 `ReferenceError`,untrackItem 快捷键失效 | **误判**。`Services` 在 Zotero/Gecko 是全局注入:全仓 **21 个文件**直接用 `Services.` 不声明,仅 5 个写了局部 `const Services =`;`node_modules/zotero-types/internal.d.ts:34` 有 `readonly Services: JSServices` 全局类型。 | **不构成 bug**。反而 `batch.ts:59/151` 的局部声明是冗余防御。报告内降级为 P2(一致性微调)。 |
| P1:bridge 6 个 handler(protocolVersionRestore/pipelineVersionRestore/protocolVersionList/pipelineVersionList/pipelineSerialize/pipelineValidate)零引用 | **确认真**(Grep 全仓仅 `bridge/handlers/index.ts`)。 | 维持 P0 死代码。 |
| P1:bridge 另 2 个(protocolSearchParams/protocolRelateToPaper)零引用 | **部分**:还在 `protocols.ts` 出现,可能被 React 调用。 | 标"待复核",不列入死代码清单。 |

> 标注约定:下文每条标注 **[已验证]**(主控或 agent 已 Grep 验证引用数/行号)或 **[待复核]**(agent 单方面观察,建议动手前再确认)。

---

## 1. 执行摘要

| Agent | 模块 | 文件 | 行 | P0 | P1 | P2 |
|---|---|---|---|---|---|---|
| C1 | Tool·内核+原子+定义 | ~40 | ~14000 | 2 | 2 | 1 |
| C2 | Tool·handlers | 54 | 6719 | 7 | 14 | 5 |
| C3 | AI 执行层(pipeline/agent/brain) | 59 | 17719 | 4 | 7 | 6 |
| C4 | 检索发现层 | 42 | 14775 | 4 | 6 | 3 |
| C5 | 文献/PDF 处理层 | 30 | 13070 | 2 | 6 | 4 |
| C6 | 记忆/研究/AI 核心 | 30 | 9850 | 3 | 4 | 3 |
| C7 | 安全/同步/通信 | 24 | 7083 | 2 | 5 | 3 |
| C8 | core 中小模块汇总 | 66 | ⚠️416¹ | 0 | 0 | 4 |
| R1 | React·大组件 | 78 | 12430 | 0² | 5 | 12 |
| R2 | React·中小组件+hooks | 84 | 14385 | 1 | 2 | 2 |
| U1 | 集成 UI + modules | 42 | 9038 | 3² | 2 | 7 |
| P1 | 外围基础 | 60 | 9791 | 10³ | 7 | 8 |
| **合计** | | **649** | **~138k** | **38** | **60** | **58** |

¹ C8 agent 自报 416 行,实际该组约 12k 行——**扫描不充分**,结论"无问题"不可信,建议重跑。
² R1/U1 的部分 P0 是"已确认符合规范的正例",非缺陷。
³ P1 含 1 处已纠偏误判(tracking.ts),实际可执行 P0 为 9。

**去除误判和正例后,真实可执行发现约:P0 ≈ 30 / P1 ≈ 60 / P2 ≈ 58。**

---

## 2. 全局 Top 建议(按 ROI:收益/风险 排序)

这 8 件是最值得先做的——低风险、高收益、多为跨模块系统性问题。

1. **提取 `safeJsonParse` 到 `src/utils`** [已验证] — 重复分布于 C3(research-task.ts 10+ 处)、C4(DiscoveryEngine/SearchPipeline/SearchLearning/AcademicQueryAdapter 4 文件)、C7(protocol 4 文件)、C6(ProfileManager)。全仓级重复,提取一处消除 ~15 处。**预估节省 80+ 行**。
2. **删除 bridge 6 个零引用 handler** [已验证] — `bridge/handlers/index.ts` 的 protocol/pipeline version 系列 + serialize/validate。零风险,直接删。
3. **提取 datasource Store 公共基类** [已验证] — C1 的 `write-{jcr,cass,warning,bealls}.ts` 的 `writeAuditAndSnapshot`(4 处)与 C5 的 `CASSStore/JCRStore/WarningListStore/BeallsListStore`(95% 相同)是**同族问题**。提取 `BaseDataSourceStore<T>`,**预估节省 600–800 行**。这是全仓最大单笔收益。
4. **提取 `executeInChunks<T>` 批处理工具** [已验证] — C2(TX_CHUNK=50/500/999/200 多种)、C3(chunkArray)、C5、C7。批次大小混乱是次生问题,统一为常量 + 工具函数。
5. **提取 `rowTo*` / DB 行→对象转换** [已验证] — C7 报 30+ 文件重复 `rowToMachine/rowToPipeline/rowToProtocol/rowToSession`。考虑通用 mapper 或 codegen。
6. **删除 DiscoveryEngine 死代码** [已验证] — `filterBlacklisted`(被 `filterByDomain` 取代)、静态 `getFilterConfig`(与实例方法重复)。
7. **修 AIProviderRegistry 两处缓存问题** [待复核] — `languageModelOverrides` 永不清理(内存泄漏)、`embedText` 失败永久缓存(临时故障需重启)。涉及 provider 单例,改前需读全文确认作用域。
8. **清理新增的 `Zotero.debug`** [已验证] — R1 `Input/Toolbar.tsx:75,104`、U1 多处。违反 CLAUDE.md "禁止新增 Zotero.debug"(参见 `memory/no-new-zotero-debug.md`)。

---

## 3. 跨模块系统性发现(最高价值——单 agent 看不到的全局模式)

分模块 agent 各自只看到一个角落,以下是把 12 份结果拼起来才浮现的全仓级重复。**这些比任何单条 P0 都值得做**,因为一次提取消除几十处。

### 3.1 JSON 解析(`safeJsonParse` / `parseJSON`)
- 出现:C3 `research-task.ts`(10+ 处 `typeof _args === 'string' ? JSON.parse...`)、C4 四个文件、C7 `protocol/{ProtocolStore,PipelineStore,ProtocolVersionStore,PipelineVersionStore}.ts`、C6 `ProfileManager.extractWithProvider`
- 共同形态:处理 markdown 代码块包裹 → fallback `JSON.parse` → 正则兜底
- **建议**:`src/utils/json.ts` 统一 `safeJsonParse<T>(v, fallback): T` + `parseJsonFromMarkdown(text): unknown`

### 3.2 DB 行 → 对象映射(`rowTo*`)
- 出现:C7 报 30+ 文件(`rowToMachine/Pipeline/Protocol/Session/Message`)
- 共同形态:`(row) => ({ id: row.id, ... })` 手写映射,字段重命名/JSON 反序列化散落
- **建议**:评估通用 `createMapper<T>(spec)` 或 codegen;短期至少按域(C7 的 protocol、C6 的 memory/chat)各抽一个

### 3.3 批处理循环(`for i += CHUNK`)
- 出现:C2(batch/undo/items/tracking 四种不同 chunk 大小:50/500/999/200)、C3(`chunkArray`)、C5(`_withDbLock`)、C7
- 次生问题:chunk 大小不统一,magic number
- **建议**:`src/utils/collection.ts` 的 `chunk<T>(arr, size)` + `executeInChunks<T>(items, size, fn)`;统一 `SQL_CHUNK_SIZE = 999`(对应 CLAUDE.md "IN 子句 ≤999")

### 3.4 datasource 期刊数据源 Store(同族,跨 C1+C5)
- 出现:
  - C1:`atomic/datasource/write-{jcr,cass,warning,bealls}.ts` 的 `writeAuditAndSnapshot`(4 份)+ Insert/Update/Delete/Clear/Export/DryRun/ImportRows
  - C5:`data/{CASSStore,JCRStore,WarningListStore,BeallsListStore}.ts`(95% 相同,`normalizeISSN/normalizeJournalName/csvEscape` 各定义 4 次)
- **建议**:`BaseDataSourceStore<T>`(泛型,内嵌共享 normalize/csv 工具)+ datasource handlers 工厂。**全仓最大单笔节省 ~800 行**。

### 3.5 文本/字体工具散落
- `computeGlobalBodyFontSize`:C5 报 3 处(`PdfAnalyzerPipeline`/`SectionTreeBuilder`/`ReferenceExtractor`)完全相同 → `src/core/pdf/utils/fontSize.ts`
- `.replace(/\s+/g,' ').trim()` 文本规范化:C5 报 12 处 → `src/core/utils/text.ts`
- `csvEscape`:C5 报 4 处 → `src/core/data/utils/csv.ts`
- Jaccard bigram 相似度:C6 `textSimilarity.ts` + 可能 C4 重复 → 统一

### 3.6 通信/认证样板
- OAuth Device Flow:C7 `CodexAuth.ts` 与 `CopilotAuth.ts` 结构相似(token 持久化/device flow/轮询/refresh)→ `OAuthDeviceFlowBase<T>`
- HTTP headers:`authHeaders()`/`buildCopilotHeaders()`/`buildHeaders()` 散落(C7)→ 统一 HTTP client 工具
- `buildMessage` 的 `parts.push(...); return parts.join('\n\n')`:C3 pipeline/agent 间 → `buildPhaseMessage(config)`

### 3.7 Handler 内 Item 获取样板(C2)
- `const item = await Zotero.Items.getAsync(args.itemId); if (!item) return {...}`:C2 报 ≥50 处
- **建议**:`handlers/_shared/item-utils.ts` 的 `requireItem(itemId)` + `getItemOrError(itemId)`

### 3.8 聚合工具(C2)
- Map 计数/TopN:C2 报 ≥6 处 → `countBy<T>()` + `topN()`

### 3.9 React 硬编码色值(design tokens 红线)
- R1:`Discovery/constants.ts` `TYPE_COLORS_FALLBACK`(15 色)+ 颜色获取过度工程 + `#94a3b8` 回退
- R2:`Usage/chartConstants.ts` `HEATMAP_COLORS`/`SUMMARY_PALETTE`
- R1:`Discovery/DomainMap.ts` 魔法数字 `6`/`6px`
- **建议**:移到 CSS 变量(tokens 文件),`getEntityColor` 直接读变量。注意 CLAUDE.md 禁止 `var(--x, fallback)` 写法——变量必须先在 tokens 文件定义。

---

## 4. P0 清单(可直接动手,低风险高收益)

### 死代码(零风险删除)
- **[已验证]** `src/core/search/DiscoveryEngine.ts:544-566` — `filterBlacklisted` 被 `filterByDomain` 取代,全仓无调用。删。
- **[已验证]** `src/core/search/DiscoveryEngine.ts:650-652` — 静态 `getFilterConfig` 与实例方法(600-605)重复,仅转发。删静态。
- **[已验证]** `src/bridge/handlers/index.ts` — `protocolVersionRestore`/`pipelineVersionRestore`/`protocolVersionList`/`pipelineVersionList`/`pipelineSerialize`/`pipelineValidate` 6 个 handler 零引用。删。
- **[已验证]** `src/bridge/types.ts:185-218` — `BridgeEventType`/`BridgeEvents` 类型零引用。删。
- **[已验证]** `src/core/research/EvidenceChain.ts:331-333` — `const removed =` 仅用 `void removed` 抑制,直接调 `splice`。删声明。
- **[待复核]** `src/core/pdf/NoteLinker.ts` — agent 称仅 `modules/basic.ts` import,需确认是否实际调用。确认无活跃使用则删。
- **[待复核]** `src/core/search/DiscoveryEngine.ts:506-543` — blacklist 系列方法,可能与 whitelist 形成接口冗余。

### 风险/误用(需读上下文确认再改)
- **[待复核]** `src/core/ai/AIProviderRegistry.ts:162` — `languageModelOverrides` Map 永不清理,模型配置变更累积废弃 LanguageModel 实例(内存泄漏)。改前读全文确认 `invalidateProvider` 作用域。
- **[待复核]** `src/core/ai/AIProviderRegistry.ts:843-890` — `embedText` 失败时静默返回 null,成功路径永久缓存无 TTL;临时故障恢复后需重启。结合负缓存 TTL 统一。
- **[已验证]** `src/react/components/Input/Toolbar.tsx:75,104` — 新增 `Zotero.debug`,违反 CLAUDE.md。移除或改 `addToast`。
- **[已验证]** U1 多处 `Zotero.debug`(catch/非关键路径)——按 `memory/no-new-zotero-debug.md` 清理。

### 大文件必拆(>1000 行红线)
| 文件 | 行 | 来源 |
|---|---|---|
| `core/pipeline/presets/research-task.ts` | 1787 | C3 |
| `core/pipeline/PipelineEngine.ts` | 1559 | C3 |
| `core/ai/AIProviderRegistry.ts` | 1182 | C6 |
| `core/search/DiscoveryEngine.ts` | 1101 | C4 |
| `core/research/EvidenceStore.ts` | 1034 | C6 |
| `core/sync/WebDAVBackupManager.ts` | 912 | C7 |
| `core/tool/builtin/handlers/undo/captureUndo.ts` | 845 | C2 |
| `core/security/CodeExecutor.ts` | 865 | C7 |
| `core/discovery/DomainEntityStore.ts` | 974 | C4 |
| `core/agent/AgentEngine.ts` | 1083(含 700+ 行 `executeInternal`) | C3 |

---

## 5. 分模块详细报告

### C1 — Tool·内核+原子+定义(~14000 行)
**总评**:结构清晰,但 datasource write 工具严重重复。
- **[P0][重复]** `atomic/datasource/write-{jcr,cass,warning,bealls}.ts` 的 `writeAuditAndSnapshot`(4 处)+ CRUD 函数结构一致。→ 提取 `datasource/audit-common.ts`。节省 ~200 行。
- **[P0][重复]** `ToolParser.ts:10-286` 三个函数(`parseRawYaml`/`parseToolFrontmatter`/`parseWorkflowFrontmatter`)YAML 解析逻辑高度相似。→ 提取通用 frontmatter 解析或引入 YAML 库。节省 ~120 行。
- **[P1][复杂度]** `ToolManager.ts`(802 行)职责过多(注册/过滤/分派/provider/undo/缓存)。→ 拆 ToolRegistry/ToolFilter/ToolExecutor/ToolMapper。
- **[P1][重复]** `write-*.ts` 的 Insert/Update/Delete/Clear/Export/DryRun/ImportRows 在 jcr/cass/warning 三文件结构完全相同。→ 工厂/泛型包装。节省 ~400 行。

### C2 — Tool·handlers(54 文件 / 6719 行)★ 全仓最严重重复区
**总评**:`academic-search` 与 `patent-search` 高度同构,handler 间样板代码重复数十次,多个 >150 行巨型函数。**P0 一次提取可省 ~650 行**。
- **[P0][重复]** `academic-search/sources.ts` + `patent-search/sources.ts`:API 密钥检查重复 13 处、错误处理 16 处、倒排索引重建重复 2 次。→ `_shared/{api-keys,error-handler,openalex}.ts`。省 ~350 行。
- **[P0][过度工程]** `undo/captureUndo.ts`(845 行):主函数 825 行,50+ 处事务处理模式。→ 提取 `executeInChunks<T>()` + 注册表模式替 switch。省 ~200 行。
- **[P0][复杂度]** `maintenance.ts` `libraryGetStats`(205 行,8 个 SQL)/`libraryHealthReport`(212 行)。→ 拆独立统计函数。
- **[P0][重复]** 跨 handler Item 获取模式 ≥50 处。→ `_shared/item-utils.ts` `requireItem`。省 ~100 行。
- **[P1]** TX_CHUNK 事务模式 ≥20 处且 chunk 大小不一(50/500/999/200)。→ `_shared/transaction.ts`。
- **[P1][复杂度]** `items/citations.ts:importMissingReferences`(204 行,5 层嵌套)、`brain.ts:brainGenerateDigest`(147 行)、`brain.ts:brainExtractConcepts`(138 行)、`notes.ts:addCitationToNote`(159 行)。→ 各自拆分。
- **[P1][重复]** DOI 标准化 ≥3 处(`items/{citations,crud,pdf}.ts`)、Map 计数聚合 ≥6 处、错误处理 `catch(e){return{success:false,error:e.message}}` ≥30 处、Search 条件构建 ≥5 处。→ 各提取 shared util。
- **[P2]** 批次大小不一致(TX_CHUNK=50/BATCH=500/IN_BATCH_SIZE=999/EMBED_BATCH_SIZE=50/MAX_BATCH=200)。

### C3 — AI 执行层(59 文件 / 17719 行)
**总评**:复杂度偏高,跨引擎重复 + 巨型文件 + 大量空 catch。`shared-hooks.ts` 命名误导。
- **[P0][死代码/注释误导]** `research-task.ts` 多处注释称 `MAX_SECTIONS` 是 "single source of truth",实际仅 research-task.ts 引用。→ 移回内部或确保 ≥2 处引用。
- **[P0][可观测性]** `research-task.ts` 43 个 try/catch 中 26 处空 `catch(()=>{})`,关键路径失败静默。→ 关键路径(flush/reportNote)保留日志,副作用路径降级为计数器。
- **[P0][健壮性]** `research-task.ts:324-336` `Zotero.Items.get(existingNoteId)` 后无 null 检查直接 `.isNote()`。→ 加守卫。
- **[P1][过度工程]** `research-task.ts:1186-1427` `buildResult` 240+ 行,7 种职责,26 处嵌套 try/catch。→ 拆 5 个子函数。
- **[P1][重复]** `research-task.ts` buildMessage 与 `shared-hooks.ts` 共用 `parts.push(...).join('\n\n')`。→ `buildPhaseMessage(config)`。
- **[P1][命名误导]** `shared-hooks.ts` 实际仅 pipeline/presets 引用,agent 层零引用。→ 更名 `pipeline-preset-hooks.ts`。
- **[P1][复杂度]** `AgentEngine.ts:307-1014` `executeInternal` 700+ 行,5-6 层嵌套。→ 按状态阶段拆。
- **[P1][过度工程]** `research-task.ts:1439-1527` `verifyCitations` 三重循环重复正则替换。→ 单次遍历 + 累积过滤。
- **[P1][复杂度]** `PipelineEngine.ts`(1559 行)。→ 仅移纯函数(`createReportFn/emitPhase/checkCancel`)到 utils,核心保留。
- **[P2]** cancel 检查模式在 PipelineEngine/AgentEngine 重复。→ `CancellationToken` 工具。

### C4 — 检索发现层(42 文件 / 14775 行)
**总评**:三个大文件职责过重,模块边界模糊;DB 已做分批和 N+1 优化。
- **[P0][死代码]** `DiscoveryEngine.ts:544-566` `filterBlacklisted`、静态 `getFilterConfig`、blacklist 系列方法。→ 删/整合。
- **[P1][重复]** `parseJSON` 在 DiscoveryEngine/SearchPipeline/SearchLearning/AcademicQueryAdapter 4 文件。→ `src/utils/json.ts`。
- **[P1][重复]** `float32ToBlob`/`blobToFloat32` 在 EmbeddingStore/PdfChunkStore。→ `src/utils/blobConversion.ts`。
- **[P1][复杂度]** `SearchPipeline.ts:140-389` `run()` 249 行。→ 按阶段拆。
- **[P1][过度工程]** `DiscoveryEngine.ts`(1101)承担三层 AI 职责 + 辅助功能。→ 拆策略类,保留门面。
- **[P1][过度工程]** `DomainEntityStore.ts`(974)DB 操作与业务逻辑混合。→ 提取 `DomainRepository`。
- **[P2]** 命名不符行为(`listDomains` 返回带统计、`getStats` vs `getDomainStats`)。

### C5 — 文献/PDF 处理层(30 文件 / 13070 行)
**总评**:数据层 Store 高度重复(4 个共享 95%),PDF 层函数重复(computeGlobalBodyFontSize ×3)。**提取后可减 800-1000 行(~6-8%)**。
- **[P0][重复]** `data/{CASSStore,JCRStore,WarningListStore,BeallsListStore}.ts` 共享 normalizeISSN/normalizeJournalName/csvEscape(各 4 次)+ CRUD 包装 + 空壳 initialize。→ `BaseDataSourceStore<T>`。省 ~600 行。
- **[P1][重复]** `computeGlobalBodyFontSize` 在 PdfAnalyzerPipeline/SectionTreeBuilder/ReferenceExtractor 三处完全相同。→ `core/pdf/utils/fontSize.ts`。省 ~60 行。
- **[P1][重复]** 文本规范化 `.replace(/\s+/g,' ').trim()` 12 处、`csvEscape` 4 处。→ `core/utils/text.ts` + `core/data/utils/csv.ts`。
- **[P1][过度工程]** `files/FileManager.ts`(663)混合 I/O + UI 对话框 + 路径工具 + 监听 + 批量。→ 拆 FileIO/FileDialogs/PathUtils。
- **[P1][复杂度]** `pdf/layout/TableDetector.ts`(793)辅助函数过长。
- **[P0][死代码][待复核]** `NoteLinker.ts` 疑似仅 basic.ts import。

### C6 — 记忆/研究/AI 核心(30 文件 / 9850 行)
**总评**:质量中等偏上,memory/context/knowledge 概念边界模糊,空 catch 22 处。
- **[P0][风险]** `AIProviderRegistry.ts:162` `languageModelOverrides` 永不清理(内存泄漏)。
- **[P0][风险]** `AIProviderRegistry.ts:843-890` `embedText` 失败永久缓存(需重启恢复)。
- **[P0][死代码]** `EvidenceChain.ts:331-333` `const removed =` + `void removed`。
- **[P1][过度工程]** `knowledge/KnowledgeSystem.ts`(60 行)薄代理,`injectSessionContext` 存而不用,自称"渐进迁移"但无实际功能。→ 实现 or 移除。
- **[P1][重复]** Jaccard bigram 相似度(`textSimilarity.ts`)可能在搜索模块重复。
- **[P1][复杂度]** `EvidenceStore.ts:760-848` `archiveWebpage` 职责过重(4 个 Zotero API + 双重异步 fallback)。→ 拆。
- **[P1][复杂度]** `AIProviderRegistry.ts:533-657` `executeStreaming`(125 行)与 `execute`(165 行)双路径。→ 提取 header/body 构造。
- **[P2]** `ProfileManager.ts:394-422` `extractWithProvider` JSON fallback 与 `AIProviderRegistry.generateObjectViaPrompt` 几乎相同。

### C7 — 安全/同步/通信(7083 行)
**总评**:架构合理,`safeJsonParse` 5 文件重复、`rowTo*` 30+ 文件重复是主要问题,两个 900 行单文件需拆。
- **[P0][重复]** `safeJsonParse` 在 protocol 4 文件(ProtocolStore/PipelineStore/ProtocolVersionStore/PipelineVersionStore)。
- **[P0][重复]** `rowTo*` 模式 30+ 文件。
- **[P1][复杂度]** `security/CodeExecutor.ts`(865)→ 拆 JsExecutionStrategy/ProcessSpawner/TempFileManager。
- **[P1][复杂度]** `sync/WebDAVBackupManager.ts`(912)→ 拆 WebDAVClient/BackupSerializer/VersionManager。
- **[P1][一致]** `auth/CodexAuth.ts` 与 `CopilotAuth.ts` OAuth Device Flow 结构相似。→ `OAuthDeviceFlowBase<T>`。
- **[P1][重复]** `resolveExecutable`/`resolveNodePath`(CodeExecutor + RemoteExecManager)。→ `core/utils/executableResolver.ts`。
- **[P2]** verification 命名/方法风格不一、`parseStepLine` 数值解析方式不一。

### C8 — core 中小模块汇总 ⚠️
**总评**:agent 自报仅 416 行(实际 ~12k),**扫描不充分,结论"无问题"不可信**。
- 仅给出 4 条 P2(zotero/dates 与 formatTime 重叠、单例销毁一致、VersionedStore 文档、extractYear 正则)。
- **建议**:重跑此组(可拆为 8a/8b,或强制 agent 读全部文件)。

### R1 — React·大组件(78 文件 / 12430 行)
**总评**:质量较高,已用 hooks + 子组件拆分。主要问题:颜色回退过度工程、硬编码色值、runningInIframe 样板重复。**无死代码、无 i18n 裸 id、无顶层 getString()**(均为已验证正例)。
- **[P1][过度工程]** `Discovery/constants.ts:92-133` 颜色获取:嵌套 try-catch + Map 缓存 + 双重回退。→ 单层 getComputedStyle + 单一灰回退。精简 ~25 行。
- **[P1][硬编码]** `Discovery/constants.ts:92-108` `TYPE_COLORS_FALLBACK` 15 个 hex。→ CSS 变量。
- **[P1][重复]** `if (runningInIframe()) {...} else {...}` 样板在 10+ 文件(Toolbar/useInputAttachments/ImageResultDisplay/PaperImagesDisplay)。→ `useBridgeRequest()` hook。省 ~80 行。
- **[P0→P2][已纠偏]** `Input/Toolbar.tsx:75,104` 是新增 Zotero.debug(违规),非 agent 误判,确属问题。
- **[P2]** TaskOverviewView/ResearchDashboard/BrainInsightsTab/useInputAttachments/DiffDisplay/ForceGraph 各有可提取 hook/常量。
- **[P2]** `DomainMap.tsx:55` 魔法数字 `6`/`6px`。

### R2 — React·中小组件+hooks(84 文件 / 14385 行)
**总评**:质量优秀,拆分合理,无死代码/重复/顶层 getString。
- **[P0][硬编码]** `Usage/chartConstants.ts:3-14` `HEATMAP_COLORS`/`SUMMARY_PALETTE` 硬编码 hex。→ design tokens 或文档标注为 intentional 色板。
- **[P1][复杂度]** `hooks/useProgressEvents.ts`(542 行,20+ 事件类型)、`useSessionManager.ts`(538 行)。→ 按事件族/功能拆(但属核心路由,谨慎)。
- **[P2]** atoms(512 行)是否被广泛复用——agent 未给引用数结论,**建议 Grep 验证**,若零星引用则是过度设计死系统。

### U1 — 集成 UI + modules(42 文件 / 9038 行)
**总评**:XUL/HTML 事件分离正确、iframe 兼容 OK、破坏性操作有 confirm、用户操作有反馈(均为已验证正例)。可简化点集中在 Bridge locale 重复和通知函数双套实现。
- **[P0][重复]** 10 个 WindowBridge 文件重复 `case 'locale.getString'`/`'locale.getAll'`(~8 行 ×10)。→ 提到 BaseWindowBridge。
- **[P0][重复]** `MenuRegistration.ts:106-116` 与 `readerContextMenu.ts:110-120` `showNotification` 几乎相同。→ `modules/ui.ts`。
- **[P1][过度工程]** `shortcuts/ShortcutManager.ts:383-691` `defaultShortcuts` 300+ 行内联。→ 外部配置。
- **[P1][复杂度]** `modules/sidebar.ts:179-320` `togglePane` 140 行。→ 拆 openPane/closePane。
- **[P2]** menuManager 创建 separator+menu+menupopup 模式重复、菜单图标设置重复、`prefsEventHandler.ts:53-61` async handler 缺 setTimeout 包裹(见 P1 报告,标注[待复核])。

### P1 — 外围基础(60 文件 / 9791 行)
**总评**:架构清晰,死代码集中在 bridge(9 处),`||`/??、listener 清理、setTimeout 包裹基本正确。utils 工具函数均有引用(无死代码)。
- **[P0][死代码]** 见 §4:bridge 6 handler + `BridgeEventType`/`BridgeEvents` 类型。
- **[P0→P2][已纠偏]** `shortcuts/tracking.ts:30` Services 非 bug(全局可用)。
- **[P1][重复]** `bridge/handlers/sendMessage.ts` 两段重复(saveContent+timeline 构建、会话上下文解析)与 `handleRegenerateMessage`。→ 提取辅助函数。省 ~130 行。
- **[P1][重复]** `shortcuts/analysis.ts` findBacklinks 与 `chat.ts` 功能重复。
- **[P1][重复]** `hooks/servicesInit.ts` `recoverMiningState` 与 `shutdownSequence.ts` 镜像。→ `DomainEntityStore.resetMiningState()`。
- **[P1][命名冲突]** `ui/shortcuts/ShortcutManager.ts:21` `ShortcutContext`(字符串字面量联合)与 `shortcuts/types.ts:6-12` `ShortcutContext`(interface)同名不同义。→ 重命名其一为 `ShortcutScope`。
- **[P1][Bridge 规范][待复核]** `hooks/prefsEventHandler.ts:53-61` import().then() 缺 `setTimeout(…,0)` 包裹。
- **[P1]** `shortcuts/` 21 处 `await new Promise(r => setTimeout(r, 500))` 内联。→ `CHAT_READY_DELAY` 常量 + 复用 `openChatAndReady`。
- **[P2]** HandlerMap 类型不统一、correlationId/id 命名不一、`hooks.ts:80-86` 空函数、addon.ts `locale.current: any`。

---

## 6. 建议执行顺序

按"低风险 → 高收益"分三批,每批做完可独立提交:

**第 1 批·零风险清扫**(纯删除,不改逻辑)
- 删 DiscoveryEngine 死代码(filterBlacklisted + 静态 getFilterConfig)
- 删 bridge 6 个零引用 handler + BridgeEventType/BridgeEvents 类型
- 删 EvidenceChain `const removed`
- 清理新增 Zotero.debug(Toolbar.tsx、U1)

**第 2 批·跨模块公共工具提取**(一次提取,多处复用)
- `src/utils/json.ts` `safeJsonParse` + `parseJsonFromMarkdown`(消除 ~15 处)
- `src/utils/collection.ts` `chunk` + `executeInChunks` + `SQL_CHUNK_SIZE`(消除 C2/C3/C5/C7 批处理重复)
- `src/core/data/utils/csv.ts` + `BaseDataSourceStore<T>`(C1+C5 同族,~800 行)
- `src/core/pdf/utils/fontSize.ts` + `src/core/utils/text.ts`

**第 3 批·谨慎重构**(需读全文 + 测试)
- AIProviderRegistry 两处缓存问题(C6 P0)
- 大文件拆分(research-task/PipelineEngine/AgentEngine/CodeExecutor/WebDAVBackupManager)
- 颜色 design tokens 化(R1/R2 硬编码色值)
- C8 重跑补扫

**未列入但建议跟进**:
- C8 模块补扫(本次扫描不充分)
- R2 atoms 引用数验证(是否过度设计)
- bridge `protocolSearchParams`/`protocolRelateToPaper` 是否真死代码(需追 React 调用)

---

*本报告由 12 个并行 code-simplifier agent 产出 + 主控复核整合。所有 [待复核] 项建议动手前再 Grep/Read 确认;涉及破坏性删除(bridge handler、死代码)按 CLAUDE.md 需 confirm。*
