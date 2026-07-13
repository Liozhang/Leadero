# Leadero 全面代码审计报告

**日期**: 2026-06-23
**规模**: 627 文件, ~103K 行代码
**方法**: 7 个 Opus/Sonnet agent 并行分析

---

## 总览

| # | 模块 | 规模 | 严重 | 中等 | 轻微 | 状态 |
|---|------|------|------|------|------|------|
| 1 | Tool 系统 | 28K行, 105文件 | 4 | 8 | 5 | Done |
| 2 | Bridge + 基础设施 | ~16K行 | 4 | 6 | 4 | Done |
| 3 | Pipeline/Research | ~7.7K行 | 4 | 6 | 2 | Done |
| 4 | AI/Provider + Agent | ~11K行 | 6 | 5 | 4 | Done |
| 5 | Search/Discovery | ~10K行 | 2 | 6 | 2 | Done |
| 6 | PDF/文献 + 记忆 | ~18.5K行 | 2 | 4 | 4 | Done |
| 7 | React UI + 类型 | ~28K行 | 0 | 3 | 7 | Done |
| **合计** | | **~103K行** | **22** | **38** | **28** | |

---

## 跨模块全局问题

### G1. `any` 类型泛滥 (384处 Record<string,any> + 96处 as any)
**影响模块**: Tool, Pipeline, Search/Discovery, React UI
**热点**: ToolManager (12), captureUndo (25), discovery handlers (23), academic-search sources (25), patent-search sources (25)

### G2. 大文件超过 1000 行规范上限
**文件清单**:
| 文件 | 行数 | 所属模块 |
|------|------|----------|
| PipelineEngine.ts | 1194 | Pipeline |
| AIProviderRegistry.ts | 1185 | AI |
| research-task.ts | 1103 | Pipeline |
| DiscoveryEngine.ts | 1101 | Search |
| AgentEngine.ts | 1080 | Agent |
| EvidenceStore.ts | 1034 | Research |
| ToolManager.ts | 1021 | Tool |

### G3. `parseJSON` 重复 4 次 (Search/Discovery + Pipeline 模块)
**文件**: DiscoveryEngine.ts, SearchPipeline.ts, SearchLearning.ts, AcademicQueryAdapter.ts

### G4. IN 子句 ≤999 未全面覆盖 (Bridge+基础设施模块)
**遗漏**: AcademicBrainStore.getKnowledge() (L145, L862), getProcessedItemIds() (L550), getRelationsForEntity() (L409)

### G5. 重复代码 ≥3 处未提取
- `computeGlobalBodyFontSize` 3 处 (PDF 模块)
- `validFields` 4 处 (Tool 模块)
- `STOP_WORDS` 2 处 (Search 模块)
- `researchProgressAtom` 重置字面量 7 处 (React UI)
- `stripHtml`/`htmlToText` 3 处 (PDF/记忆)
- `DOI/arXiv/URL` 提取函数 2 处 (PDF 模块)
- `findBestContent` 2 处 (Search 模块)
- `ZoteroFetch` 2 处 (AI 模块)
- `MAX_DIMENSIONS` 4 处 (Pipeline)

---

## 模块详细发现

### 1. Tool 系统 (P0)

**严重问题:**
- [T1] ToolParser YAML 解析器三重重复 (L10, L206, L328)
- [T2] executeTool `as any` 调度无编译时保护 (ToolManager L788,802,810,835,837)
- [T3] captureUndo.ts 896行 30+ case switch 需按 domain 拆分
- [T4] validFields 数组 4 处重复 + TX_CHUNK 2 处重复

**中等问题:**
- [T5] ToolManager 1021行职责过重 (初始化+CRUD+门控+schema+执行+undo+experience)
- [T6] academic-search/sources.ts 796行 9个搜索源应配置驱动
- [T7] brain.ts 837行 18处 Record<string,any>
- [T8] toAITools/toReadOnlyTools schema 构建重复
- [T9] search sources 返回值全部 any
- [T10] isToolEnabled 每次调用 JSON.parse
- [T11] dynamic import 模式不统一
- [T12] parseAllowedTools/ParsedPromptTool 零外部引用

**死代码:**
- atomic/html-storage.ts (33行, 零引用)
- listToolsByCategory (ToolManager L316)

### 2. Bridge + 基础设施 (P0)

**严重问题:**
- [B1] AcademicBrainStore 4处 IN 子句无批处理 (L145, L550, L409, L862)
- [B2] AICache.cache public 字段绕过 TTL/大小限制
- [B3] (跨模块) 7个 WindowBridge ~600行完全重复代码
- [B4] ChatWindowBridge LOCALE_KEYS 内联未提取为常量

**中等问题:**
- [B5] ShortcutManager Ctrl+Shift+C 冲突 (chat.open vs copyItemFiles)
- [B6] ShortcutManager context 检测在 iframe 模式下不工作
- [B7] WebDAV MKCOL 失败后标记存在阻止重试
- [B8] ToolResultCache TTL=Infinity 导致新条目不刷新
- [B9] CodeExecutor 注入 setTimeout/setInterval 可绕过超时

**通过项:**
- setTimeout 包裹一致性: 全部合规
- listener 泄漏: 无
- 事务包裹: 全部合规
- 消息节流: 高频 Bridge 有节流

### 3. Pipeline/Research (P1)

**严重问题:**
- [P1] PipelineEngine agent.execute 参数构造三处重复 (L758, L847, L916)
- [P2] writingHooks.onToolResult 与 shared-hooks ~90行重复
- [P3] Pre-search 逻辑重复, shared-hooks runPreSearch 零调用
- [P4] PipelineEngine 1194行需拆分

**中等问题:**
- [P5] EvidenceStore 4个零引用方法 (hydrateFromEntries, buildEvidenceIndexNote, archiveKeywordsIndex, dedupKeyForEntry)
- [P6] ProjectEvidenceAdapter 15方法中12个是 no-op
- [P7] research-project onResume 未 await init() — 潜在 data loss
- [P8] getSession O(N) + saveSession O(N^2)
- [P9] RunState.mutable: Record<string,any> 30+内部字段无类型
- [P10] section-writing hasSubTasks:false 与实际行为不符

### 4. AI/Provider + Agent (P1)

**严重问题:**
- [A1] AgentSessionStore 659行几乎全部死代码 (CRUD 零调用)
- [A2] AgentRouter.resolve() 死代码 + 路由硬编码在 sendMessage
- [A3] ModelRouter `|| "chat"` fallback 违反禁止降级规则
- [A4] AgentRouter 5级优先级实现与文档不符 (缺失2级)
- [A5] ZoteroFetch 重复实现 (AIProviderRegistry + EmbeddingsManager)
- [A6] AIProviderRegistry 1185行职责过载

**中等问题:**
- [A7] AgentEngine.executeInternal 单方法 600+行
- [A8] require() 在 ESM 项目中是反模式
- [A9] RequestQueue 全局单例无 per-feature 公平性
- [A10] AIProviderHealthChecker 只做静态检查, 命名误导
- [A11] ConfigManager 与 AIProviderRegistry 循环依赖通过 globalThis 规避

**死代码:**
- AgentSessionStore 全部 CRUD
- AgentRouter.resolve()
- AgentRouter.defaultBindings (写入 DB 但不读取)
- FollowerConfig/FollowerResult/FollowerLogEntry 类型

### 5. Search/Discovery (P2)

**严重问题:**
- [S1] parseJSON 重复 4 处
- [S2] DiscoveryEngine 1101行混合 4个不相关职责

**中等问题:**
- [S3] Academic scorer 实际输出 0-25, 声称 0-100, fuseScores 期望不匹配
- [S4] WebSearchProvider 663行 12个搜索源高度重复
- [S5] filterBlacklisted() 私有方法无调用 (死代码)
- [S6] Legacy 维度(16) 与新维度(7) 双套并存
- [S7] findBestContent 重复 2 处
- [S8] STOP_WORDS 重复定义
- [S9] citationCount || 0 应改为 ?? 0

### 6. PDF/文献 + 记忆 (P2)

**严重问题:**
- [D1] computeGlobalBodyFontSize 三处重复
- [D2] FulltextManager 多处 Zotero.Items.getAll() 全库加载 (L124, L374, L414, L497)

**中等问题:**
- [D3] DOI/arXiv/URL 提取函数在两个 ReferenceExtractor 中重复
- [D4] makeCitation/previewCitation async/sync 大量重复
- [D5] stripHtml/htmlToText 三处重复
- [D6] ExperienceStore CREATE TABLE SQL 重复
- [D7] AcademicBrainStore 接近 1000 行阈值

### 7. React UI (P3)

**中等问题:**
- [R1] researchProgressAtom 重置字面量重复 7 次 (3个文件)
- [R2] useProgressEvents 590行 switch/case 状态机过大
- [R3] i18n LOCALE_KEYS 无自动化验证 (6个Bridge)

**轻微问题:**
- [R4] AgentStatusBar.tsx 死代码 (85行零引用)
- [R5] PromptTemplate 类型定义重复
- [R6] (window as any).__bridge 无类型声明 (12处)
- [R7] PaperGraph + DomainMap + ForceGraph 重复 d3-force 交互
- [R8] useSessionManager:239 `||` 应改为 `??`
- [R9] chartConstants.ts 硬编码颜色
- [R10] (api as any).context.getInfo() 不安全类型转换

**通过项:**
- var(--xxx, fallback): 0处
- 模块顶层 getString(): 0处
- 渐变/毛玻璃效果: 0处 (1处功能性图表渐变除外)
- runningInIframe() 使用一致 (35处)
- hooks 无条件顶层调用: 全部合规

---

## 综合优先修复清单 (Top 30)

### P0 — 安全/数据风险 (立即修复)

| # | 问题 | 模块 | 影响 |
|---|------|------|------|
| 1 | AcademicBrainStore 4处 IN 子句无批处理 | B | >900 ID 时 SQLite 崩溃 |
| 2 | ModelRouter `|| "chat"` fallback 违反禁止降级 | A | 可能用错误 provider 执行 |
| 3 | research-project onResume 未 await init() | P | 潜在 evidence data loss |
| 4 | FulltextManager Zotero.Items.getAll() 全库加载 | D | 大库内存溢出 |

### P1 — 架构风险 (高优先)

| # | 问题 | 模块 | 影响 |
|---|------|------|------|
| 5 | AgentSessionStore 659行死代码 | A | 维护负担, 误导开发者 |
| 6 | AgentRouter.resolve() 死代码 + 路由硬编码 | A | 路由逻辑不清晰 |
| 7 | executeTool `as any` 无编译时保护 | T | handler 拼错运行时才报错 |
| 8 | PipelineEngine 1194行 agent.execute参数三处重复 | P | 改一处漏三处 |
| 9 | writingHooks.onToolResult 与 shared-hooks ~90行重复 | P | 逻辑漂移风险 |
| 10 | ToolParser YAML 解析器三重重复 | T | bug 修复易遗漏 |

### P2 — 维护性 (中优先)

| # | 问题 | 模块 | 影响 |
|---|------|------|------|
| 11 | 7个 WindowBridge ~600行重复代码 | B | 新 Bridge 需复制大量样板 |
| 12 | AIProviderRegistry 1185行职责过载 | A | 难以定位修改点 |
| 13 | AgentEngine.executeInternal 600+行 | A | 可维护性差 |
| 14 | ToolManager 1021行 7类职责 | T | 违反单一职责 |
| 15 | captureUndo.ts 896行 30+ case switch | T | 新增工具时易遗漏 |
| 16 | DiscoveryEngine 1101行混合4个职责 | S | 职责不清 |
| 17 | WebSearchProvider 663行 12源重复 | S | 新搜索源需写大量样板 |
| 18 | ZoteroFetch 2处重复实现 | A | 修改需同步两处 |
| 19 | researchProgressAtom 重置字面量7处重复 | R | 字段变更需改7处 |
| 20 | useProgressEvents 590行 switch状态机 | R | 可维护性差 |
| 21 | Academic scorer 输出范围0-25而非0-100 | S | 评分被 heuristic 掩盖 |
| 22 | EvidenceStore 4个零引用方法 | P | 死代码 |
| 23 | parseJSON 4处重复 (跨模块) | S+P | 违反≥3处提取规则 |
| 24 | computeGlobalBodyFontSize 3处重复 | D | 修改需同步3处 |

### P3 — 清理 (低优先)

| # | 问题 | 模块 | 影响 |
|---|------|------|------|
| 25 | AgentStatusBar.tsx 死代码 | R | 85行零引用 |
| 26 | filterBlacklisted() 死代码 | S | 被 filterByDomain 替代 |
| 27 | Pre-search shared-hooks runPreSearch 零调用 | P | 死代码 |
| 28 | ShortcutManager Ctrl+Shift+C 冲突 | B | chat.open 永远无法触发 |
| 29 | validFields/STOP_WORDS/TX_CHUNK 多处重复 | T+S+P | 修改需同步 |
| 30 | citationCount `||` → `??` 规范修正 | S+R | 违反编码规范 |

---

## 建议的重构执行顺序

**第一批 (安全修复, 1-2天)**:
1. AcademicBrainStore IN 子句批处理
2. ModelRouter fallback 修复
3. research-project onResume await init
4. FulltextManager 分批查询替代 getAll

**第二批 (死代码清理, 1天)**:
5. AgentSessionStore 死代码删除
6. AgentRouter.resolve() 清理或重构
7. EvidenceStore 零引用方法删除
8. AgentStatusBar/filterBlacklisted/runPreSearch 删除

**第三批 (重复代码提取, 2-3天)**:
9. parseJSON → utils/parseJSON.ts
10. computeGlobalBodyFontSize → pdf/shared/pdfUtils.ts
11. validFields/TX_CHUNK → tool/_shared/constants.ts
12. ZoteroFetch → ai/zoteroFetch.ts
13. researchProgressAtom → atoms/research.ts INITIAL_RESEARCH_PROGRESS
14. stripHtml → utils/htmlUtils.ts
15. STOP_WORDS → search/shared/constants.ts
16. MAX_DIMENSIONS → pipeline/constants.ts

**第四批 (大文件拆分, 3-5天)**:
17. PipelineEngine → PipelineExecutor + PipelinePersistence + PipelineStateBuilder
18. AIProviderRegistry → 拆分为4个模块
19. ToolManager → ToolFilter + ToolSchemaBuilder + ToolExecution
20. captureUndo → 按 domain 拆分
21. AgentEngine → 提取 ContextTimelineManager + AgentErrorHandler
22. DiscoveryEngine → query-expander + query-decomposer + query-utils
23. EvidenceStore → EvidenceQueryCollector + EvidenceNoteBuilder

**第五批 (类型安全 + 架构, 2-3天)**:
24. executeTool handler 类型接口定义
25. RunState.mutable 类型接口
26. 7个 WindowBridge → BaseWindowBridge 基类
27. WebSearchProvider → 配置驱动通用搜索
28. academic-search sources → 配置驱动
29. AgentRouter 路由逻辑重构
30. RequestQueue 前后台队列分离
