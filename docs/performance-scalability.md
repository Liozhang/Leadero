---
name: performance-scalability
description: Leadero 规模化性能瓶颈与结构性风险分析（2026-07-31 代码审核）
---

# Leadero 规模化性能瓶颈分析

> 审核日期：2026-07-31 | 逐项核实源码后编写
> 状态：截至 2026-08-21 尚未复审；期间新增讨论室、Bibliometric graph、批量翻译等功能，部分条目可能已演变。

## 数据架构概览

所有数据存储在 Zotero 核心 SQLite 数据库（`zotero.sqlite`）中，无独立数据库或外部存储。使用 `Zotero.DB.queryAsync()` 执行原始 SQL。两套 schema 管理并存：`VersionedStore`（新）和 `createSchema()`（旧）。

---

## 🔴 致命级（文献量 ~1000 时明显退化）

### 1. 全文搜索无 FTS5

**核实：** 源码（`*.ts`/`*.js`/`*.tsx`/`*.sql`）中无 FTS5 使用。所有文本搜索使用 `LIKE '%xxx%'` 全表扫描。

**关键位置：**
- `src/core/brain/AcademicBrainStore.ts:220` — `concept LIKE ? OR description LIKE ? OR keywords LIKE ?`
- `src/core/brain/RelationBuilder.ts:185` — `concept LIKE ?`
- `src/core/memory/chat/ChatSearch.ts:70, :121` — 消息搜索 LIKE
- 领域实体搜索 — 同样 LIKE 模式

**影响：** 概念数破万后每次搜索 > 500ms。`keywords` 是 JSON 字符串，LIKE 搜索尤其脆弱。

### 2. 向量索引纯内存常驻

**核实：** `src/core/search/VectorIndex.ts:160-217` — 搜索算法**已实现固定大小最小堆（min-heap）**，为 O(N log K) 而非全排序（第 200 行注释明确："This is O(N log K) instead of O(N log N) full-sort"）；真正的 `sort()` 仅对 ≤K 个幸存结果排序（`:217`）。算法本身高效，瓶颈在于**全量向量以 Float32Array 常驻内存**，无落盘/分片机制，重启后需全量重建。

**影响：** 200k 向量 × 1536 维 ≈ 1.2GB Float32Array 常驻内存，规模化后内存压力显著。

### 3. PDF 索引串行处理

**核实：** `src/core/search/PdfChunkIndexer.ts:192` — `for (let i = 0; i < itemIds.length; i++)` 逐条。第 49 行 `BATCH_DELAY_MS = 50`，第 248 行 `Zotero.Promise.delay(BATCH_DELAY_MS)`。

**影响：** 500 篇论文 = 8+ 分钟。`embedBatch()` 内部也是串行。

### 4. `getRecentConceptGraph()` 全表扫描

**核实：** `src/core/brain/AcademicBrainStore.ts:551-574` — 查询所有 active 概念，无 LIMIT。`created_at` 列存在但无索引（schema 仅建了 concept/domain/level/confidence/knowledge_type 索引）。

**代码路径：** 全表 → 每行 JSON.parse(`source_item_ids`) → 批量 `Zotero.Items.getAsync` → 应用层日期过滤 → 排序取 topN。

**影响：** 概念数增长时线性退化。

### 5. `source_item_ids` 为 JSON 字符串

**核实：** `src/core/brain/schema.ts:127` — `source_item_ids TEXT`，concept 与 source item 之间无标准化关联表（注：concept→concept 的 `leadero_knowledge_relations` 关系表存在，见 `schema.ts:78-102`）。

**影响：** 无法建索引。`searchKnowledge()`（第 210-211 行注释）、`cleanupForItems()`、`getRecentConceptGraph()` 均需全量加载后 JSON.parse。

### 6. `chunk_text` / `memory.content` / `chat_messages.content` 无大小限制

**核实：**
- `src/core/search/PdfChunkStore.ts:63` — `chunk_text TEXT NOT NULL`
- `src/core/memory/MemoryStore.ts:24` — `content TEXT NOT NULL`
- `src/core/memory/ChatHistoryStore.ts:79` — `content TEXT NOT NULL`

三处均无长度约束、无归档策略。

**影响：** 千篇论文 ≈ 30MB+ 文本挤压在 zotero.sqlite，影响同步/备份。

---

## 🟠 高危级

### 7. MemoryStore.getFacts() 无分页

**核实：** `src/core/memory/MemoryStore.ts:214-224` — `getFacts()` 无 LIMIT。`getStats()` 第 263 行全量 GROUP BY。

**影响：** Soul 千级 fact 时全部加载到内存。

### 8. Chat 消息无大小限制

`getMessages()` 默认 LIMIT 50（`src/core/memory/chat/MessageRepo.ts:77`），非全量加载历史。但 `content TEXT NOT NULL` 无上限，单条消息可包含完整报告，50 条 × 大量内容仍有风险。

### 9. Bridge 无数据压缩

**核实：** `src/bridge/PostMessageBridge.ts` / `BridgeTransport.ts` — 图谱数据 (nodes+edges)、FusionPaper 数组、全文文本以原始 JSON 传输。

**影响：** 大数据量传输延迟，postMessage/CustomEvent 带宽受限。

### 10. `scanLibraryForDuplicates()` O(N²)

**核实：** `src/core/search/SemanticSearch.ts:421-528` — 三层嵌套：批间 × 批内 × 余批，逐对余弦计算。

**影响：** 5000 条目 = 12.5M 次余弦。

### 11. Memory 无主动过期清理

**核实：** `MemoryStore.ts` — `expires_at` 仅在查询时过滤（第 189 行），无后台清理。

**影响：** 过期条目永驻数据库。

---

## 🟡 中危级

### 12. AICache 淘汰 O(n)

`src/core/cache/AICache.ts` — `evictOne()` 线性扫描 Map 找最旧条目。

### 13. 流式事件无节流

`notify('stream', event)` 每个 LLM token 触发一次 CustomEvent 分发。

### 14. 启动时 schema 并行初始化

~26 个 Store 在 `src/hooks/servicesInit.ts` Phase 1（`:172`）经 `Promise.allSettled` 并行初始化，潜在 SQLite 写锁竞争（需实测确认）。

---

## 非性能结构性风险

| 风险 | 说明 |
|---|---|
| **单文件耦合** | 所有数据在 zotero.sqlite 核心库，无备份/归档，PDF chunks 混入影响同步 |
| **两套 schema 管理** | `VersionedStore`（新）与 `createSchema()`（旧）并存，迁移逻辑分散 |
| **JSON 内嵌无验证** | `keywords`、`source_item_ids`、`metadata` 等 JSON 字段无类型约束 |
| **无数据生命周期管理** | 无保留时间配置/自动清理/归档策略 |

---

## 架构亮点

- ✅ 版本化 schema + 事务迁移 + 自愈逻辑
- ✅ 批量大小遵守 SQLite 999 变量限制（`SAFE_BATCH_SIZE = 900`）
- ✅ PdfChunkStore 双写一致性（DB 先提交，再更新索引）
- ✅ 缓存分层（AICache + ToolResultCache + InMemoryVectorIndex）
- ✅ `isIndexFresh()` mtime 检查避免无效重建

---

## 改进优先级

| 优先级 | 项目 | 复杂度 |
|---|---|---|
| 🔴 P0 | 关键表添加 FTS5 全文索引 | 中 |
| 🟠 P1 | 向量索引落盘/分片（降低 1.2GB 常驻内存；搜索算法已用 min-heap，无需 HNSW） | 高 |
| 🟠 P1 | `created_at` 索引 → 消除 `getRecentConceptGraph` 全表扫描 | 低 |
| 🟠 P1 | MemoryStore 分页 + 查询限制 | 低 |
| 🟠 P1 | PDF 索引并行化 | 中 |
| 🟡 P2 | `source_item_ids` 标准化为关联表 | 中 |
| 🟡 P2 | Bridge 消息压缩 | 低 |
| 🟡 P2 | 过期 Memory 定期清理 | 低 |
| 🟢 P3 | 数据增长监控面板 | 中 |
| 🟢 P3 | 归档/备份策略 | 中 |
