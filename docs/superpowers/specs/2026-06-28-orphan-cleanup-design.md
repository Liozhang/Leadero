# 孤儿引用清理与统计保留设计

**日期**: 2026-06-28
**作者**: Claude Code + 用户协作设计
**状态**: 待审核

## 背景

分析 Leadero 在 Zotero 删除条目/集合时的清理逻辑,发现三个问题:

1. **Discovery 与 Chat 的孤儿引用未清理** — 删除 item 时,`leadero_domain_entities.related_item_ids`、`leadero_entity_evidence.parent_item_id`、`leadero_chat_sessions.context` 中的 itemID 引用变成悬空指针,导致 UI 跳转失败、显示"未知条目"。
2. **笔记版本清理时序竞争** — `basic.ts:111-124` 在 `item delete` 事件里调用 `getNotes()` 与 `getAsync()`,但 Zotero 删除 regular item 时**先递归删除子 notes 再触发父 item 的 delete 通知**(`zotero/xpcom/data/item.js:5538-5548`),此时 `getAsync` 返回 false、`getNotes()` 返回空,`leadero_note_versions` 累积孤儿记录。第 124 行 `catch` 静默吞掉错误。
3. **Token/Reading 统计被追溯删除** — `basic.ts:89-90` 调用 `deleteByItemIds` 物理删除 `leadero_token_usage` 和 `leadero_reading_time` 行,而 `getStats` 用 `SELECT SUM(...)` 实时聚合现存记录(`TokenUsageStore.ts:347-353`、`ReadingTimeStore.ts:243-247`)。用户删一篇 item → 历史月份的统计与热力图被改写,与一般"账单"软件的"只追加"预期相悖。

## 设计原则

- **清理指针,保留内容** — itemID 引用设为 NULL/移除,所有内容字段(excerpt、description、消息、token 数)完整保留
- **不引入新 schema 字段** — 不加 deleted_flag、original_item_id 等审计列(YAGNI)
- **沿用现有模式** — 复用 `AcademicBrainStore.cleanupForItems`、`PdfChunkStore.deleteOrphans` 的成熟模式
- **失败容错** — 单个 Store 清理失败不阻塞其他清理(`Promise.allSettled` + `.catch`)
- **时机仅 delete** — 不监听 `trash` 事件,与 basic.ts 现有策略一致(避免"移到垃圾桶→清理→恢复"导致数据丢失)

---

## 修复 1:Discovery 与 Chat 孤儿引用清理

### 1.1 新增 API

#### `src/core/discovery/DomainEntityStore.ts`
```ts
/**
 * 从所有实体的 related_item_ids JSON 数组中移除被删 itemID。
 * 模式参照 AcademicBrainStore.cleanupForItems:
 *   1. SELECT id, related_item_ids 一次性拉所有非空行
 *   2. 应用层 JSON 过滤(避免 LIKE '%id%' 误判)
 *   3. 批量 UPDATE,空数组置 NULL
 */
async removeItemReferences(itemIds: number[]): Promise<void>
```

#### `src/core/discovery/EntityEvidenceStore.ts`(若不存在则新建,或在 DomainSchema 内提供 module 函数)
```ts
/**
 * 把指向被删 item 的 evidence.parent_item_id 设为 NULL。
 * 保留 excerpt/title/source/note_id 等证据内容。
 * 分批 ≤999(Leadero IN 子句上限)。
 */
async clearParentItemIds(itemIds: number[]): Promise<void>
```

#### `src/core/memory/chat/SessionRepo.ts`
```ts
/**
 * 从 chat_sessions.context JSON 中删除 itemId/paperItemId 字段,
 * 保留 selectedText、customInstructions、summaryExtracted 等其他字段。
 * 候选筛选用 `WHERE context LIKE '%itemId%'`(只过滤,不做最终判断),
 * 应用层 JSON 解析后逐字段判断,UPDATE 写回。
 */
async removeItemFromContext(itemIds: number[]): Promise<void>

/**
 * 同上,清理 collectionId 字段。集合删除时调用。
 */
async removeCollectionFromContext(collectionIds: number[]): Promise<void>
```

### 1.2 集成到 `src/modules/basic.ts`

**Item delete**(扩展现有 `Promise.allSettled`,第 86-94 行):
```ts
await Promise.allSettled([
  // ...现有清理...
  domainEntityStore.removeItemReferences(itemIDs),
  entityEvidenceStore.clearParentItemIds(itemIDs),
  sessionRepo.removeItemFromContext(itemIDs),
]);
```

**Collection delete**(扩展第 143-146 行):
```ts
await Promise.allSettled([
  tokenUsageStore.deleteByCollectionIds(collectionIDs),  // 注:修复 3 会改成 clearCollectionIds
  readingTimeStore.deleteByCollectionIds(collectionIDs), // 注:修复 3 会改成 clearCollectionIds
  sessionRepo.removeCollectionFromContext(collectionIDs),
]);
```

---

## 修复 2:笔记版本 orphan sweep

### 2.1 现状分析

- `basic.ts:111-124` 现有 per-note 清理依赖 `getNotes()`/`getAsync()`,Zotero 时序使其大概率失效
- Zotero 删除 regular item 时,子 notes 的 `delete` 通知先于父 item 到达,但每个子 note 已从 DB 删除,Leadero 的 `getAsync(noteId)` 返回 false → 跳过清理
- **保留现有 per-note 逻辑**:成功时减少 orphan sweep 工作量(无副作用,catch 已静默)

### 2.2 新增 API

#### `src/core/notes/NoteVersionStore.ts`
```ts
/**
 * 兜底清理:删除 note_id 不在 Zotero itemNotes 表中的孤儿记录。
 * 模式参照 PdfChunkStore.deleteOrphans。
 * 返回删除行数(用于 debug log)。
 */
async deleteOrphans(): Promise<number>
```

SQL:
```sql
DELETE FROM leadero_note_versions
WHERE note_id NOT IN (SELECT itemID FROM itemNotes)
```

### 2.3 集成到 `src/modules/basic.ts`

在 item delete 处理块末尾(basic.ts:131 之后)加一次 orphan sweep:
```ts
// Orphan sweep: covers timing-race failures from per-note cleanup above
// (Zotero deletes child notes before parent's delete notification fires,
//  so getNotes() returns empty — versions leak without this sweep).
try {
  const removed = await noteVersionStore.deleteOrphans();
  if (removed > 0) {
    Zotero.debug(`[Leadero] note version orphan sweep removed ${removed} rows`);
  }
} catch (e) {
  Zotero.debug(`[Leadero] note version orphan sweep failed: ${e}`);
}
```

---

## 修复 3:Token/Reading 统计保留(改为 UPDATE 设 NULL)

### 3.1 设计变更

将"物理删除"改为"清除 itemID 关联,保留行":

| 原方法 | 新方法 | 行为变化 |
|--------|--------|---------|
| `TokenUsageStore.deleteByItemIds` | `TokenUsageStore.clearItemIds` | `UPDATE ... SET item_id = NULL WHERE item_id IN (...)` |
| `TokenUsageStore.deleteByCollectionIds` | `TokenUsageStore.clearCollectionIds` | `UPDATE ... SET collection_id = NULL WHERE collection_id IN (...)` |
| `ReadingTimeStore.deleteByItemIds` | `ReadingTimeStore.clearItemIds` | 同上 |
| `ReadingTimeStore.deleteByCollectionIds` | `ReadingTimeStore.clearCollectionIds` | 同上 |

**保留旧方法名作 alias**(避免大量调用点同步修改),内部实现改为 UPDATE。或者一刀切重命名 + 全局替换——视代码调用点数量决定,实施时确认。

### 3.2 Schema 迁移

**`leadero_token_usage`**: `item_id` 已是 nullable(`TokenUsageStore.ts:118`)— **无需迁移**。

**`leadero_reading_time`**: `item_id INTEGER NOT NULL`(`ReadingTimeStore.ts:101`)— **需要迁移**。

SQLite 不能直接去除 NOT NULL,需要表重建。`SCHEMA_VERSION` 从当前值 +1 触发迁移:

```ts
// ReadingTimeStore.ts initialize() 内,SCHEMA_VERSION 提升至 (当前+1)
if (currentVersion < NEW_SCHEMA_VERSION) {
  // SQLite 标准 NOT NULL → NULL 迁移:重建表
  await Zotero.DB.queryAsync(`CREATE TABLE leadero_reading_time_new (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id          INTEGER,
    collection_id    INTEGER,
    duration_minutes INTEGER NOT NULL DEFAULT 1,
    started_at       INTEGER NOT NULL,
    recorded_at      INTEGER NOT NULL
  )`);
  await Zotero.DB.queryAsync(`INSERT INTO leadero_reading_time_new
    SELECT * FROM leadero_reading_time`);
  await Zotero.DB.queryAsync(`DROP TABLE leadero_reading_time`);
  await Zotero.DB.queryAsync(`ALTER TABLE leadero_reading_time_new RENAME TO leadero_reading_time`);
  // 重建索引
  await Zotero.DB.queryAsync("CREATE INDEX IF NOT EXISTS idx_rt_item ON leadero_reading_time(item_id)");
  await Zotero.DB.queryAsync("CREATE INDEX IF NOT EXISTS idx_rt_collection ON leadero_reading_time(collection_id)");
  await Zotero.DB.queryAsync("CREATE INDEX IF NOT EXISTS idx_rt_recorded ON leadero_reading_time(recorded_at)");
  await Zotero.DB.queryAsync("CREATE INDEX IF NOT EXISTS idx_rt_started ON leadero_reading_time(started_at)");
}
```

迁移在 `executeTransaction` 内,失败回滚。新建表 `item_id` 改为 nullable,旧数据原样保留。

### 3.3 统计降级行为

修改后:
- `byItem` breakdown:被删 item 的记录归入"未知条目"分桶(item_id IS NULL)
- `byCollection` breakdown:同上
- 其他维度(byFeature/byModel/byDate/热力图)**完全不变**

是否需要在 UI 标注"已删除条目"——**本次不做**,等用户反馈再加(YAGNI)。

---

## 集成点汇总

### `src/modules/basic.ts` 改动清单

| 位置 | 改动 |
|------|------|
| 第 86-94 行 (item delete `Promise.allSettled`) | 新增 3 行:`removeItemReferences`、`clearParentItemIds`、`removeItemFromContext` |
| 第 89-90 行 | `deleteByItemIds` → `clearItemIds`(改名或保留 alias) |
| 第 131 行后 | 新增 note version orphan sweep |
| 第 143-146 行 (collection delete `Promise.allSettled`) | `deleteByCollectionIds` → `clearCollectionIds`;新增 1 行 `removeCollectionFromContext` |

### Schema 版本 bump

| Store | 当前版本 | 新版本 | 迁移内容 |
|-------|---------|--------|---------|
| `leadero_token_usage` | (现值) | 不变 | item_id 已 nullable |
| `leadero_reading_time` | (现值) | +1 | item_id NOT NULL → NULL(表重建) |
| `leadero_note_versions` | 1 | 不变 | 仅新增 deleteOrphans 方法 |
| `leadero_domain_entities` / `leadero_entity_evidence` | (现值) | 不变 | 仅新增清理方法 |
| `leadero_chat_sessions` | 2 | 不变 | 仅新增清理方法 |

---

## 测试策略

### 单元测试(每个新方法)

参照 `tracking/ChangeTracker.integration.test.ts` 模式:

1. **DomainEntityStore.removeItemReferences**
   - 注入 3 个实体,related_item_ids 分别含 [101, 102]、[102, 103]、[101, 103]
   - 调用 removeItemReferences([102])
   - 断言:实体 1 变 [101]、实体 2 变 [103]、实体 3 不变;实体行未被删除;description 等内容字段完整保留

2. **EntityEvidenceStore.clearParentItemIds**
   - 注入 3 条 evidence,parent_item_id 分别为 101、102、NULL
   - 调用 clearParentItemIds([101, 102])
   - 断言:前两条 parent_item_id 变 NULL;第三条保持 NULL;excerpt/title/source 完整保留

3. **SessionRepo.removeItemFromContext**
   - 注入 3 个 session,context 分别含 itemId=101 + selectedText="foo"、paperItemId=102、collectionId=5 + customInstructions="bar"
   - 调用 removeItemFromContext([101, 102])
   - 断言:session 1 的 itemId 字段删除,selectedText 保留;session 2 的 paperItemId 删除;session 3 不变;消息内容、summary 完整保留

4. **NoteVersionStore.deleteOrphans**
   - 注入 2 条版本:note_id=200(存在)、note_id=999(不存在)
   - 调用 deleteOrphans()
   - 断言:返回 1;note_id=200 的版本保留;note_id=999 的被删除

5. **TokenUsageStore.clearItemIds / ReadingTimeStore.clearItemIds**
   - 注入 3 条记录:item_id 分别为 101、102、NULL
   - 调用 clearItemIds([101])
   - 断言:第 1 条 item_id 变 NULL、第 2/3 条不变;total_tokens/duration_minutes 等字段完整保留;**getStats 总量不变**

### 集成测试(端到端)

```
1. 创建测试 Zotero 条目(parent)+ 子 note
2. 触发 AI 操作产生 token 用量、阅读时间
3. 创建 domain entity + evidence(关联该 item)
4. 创建 chat session(关联该 item 作为 context)
5. AI 修改 note 产生版本历史
6. Zotero.Items.erase(parent)  # 真正删除(不是 trash)
7. 等待 notifier 异步清理
8. 断言:
   - related_item_ids 不再含该 ID(空则 NULL)
   - entity_evidence.parent_item_id 为 NULL,excerpt 保留
   - chat_sessions.context.itemId/paperItemId 字段删除,消息保留
   - leadero_note_versions 无孤儿(note_id 不在 itemNotes)
   - leadero_token_usage/reading_time 行仍在,item_id 为 NULL
   - getStats() 总量与删除前一致
   - getHeatmapData() 与删除前一致
9. 触发 Zotero.Items.trash() 路径验证:不清理(沿用 delete-only)
```

### 回归测试

- 现有的 tracking/brain/embedding/chunks 清理逻辑**不应受影响**——跑现有相关测试
- schema 迁移测试:在已有数据的旧 schema DB 上跑 initialize(),验证数据不丢失

---

## 风险评估

| 风险 | 概率 | 影响 | 缓解 |
|------|------|------|------|
| ReadingTimeStore 表重建迁移失败 | 低 | 中(数据无法迁移回滚) | 在 executeTransaction 内,失败回滚;实施时先 dump 一份小样本验证 |
| JSON 解析异常导致清理中断 | 低 | 低(单条跳过) | 沿用 cleanupForItems 的 try/catch per-row |
| orphan sweep 性能(note_versions 表大) | 低 | 低 | DELETE ... NOT IN 子查询有索引,且只在删除时触发 |
| UI 误显示"已删除条目"分桶 | 中 | 低 | byItem breakdown 中显示"(已删除)"或类似——本次先不加,看反馈 |
| 用户期望"账单"语义改变 | 中 | 中(行为变化) | 在 CHANGELOG/release notes 显著标注;考虑加 toast 提示"已保留 N 条历史统计" |

---

## 实施顺序建议

按风险与依赖关系:

1. **修复 2(note version orphan sweep)** — 独立、低风险、立即生效,先做
2. **修复 3(统计保留)** — schema 迁移有风险,单独提交便于回滚
3. **修复 1(Discovery + Chat 清理)** — 多个 Store 协作,最后做

每步独立 commit,便于二分定位回归。

---

## 范围澄清

- **集合删除不影响 Discovery 实体** — `related_item_ids` 关联的是 itemID 不是 collectionID,集合删除时 items 仍在库中,引用不会悬空。所以修复 1 的集合处理只针对 chat context.collectionId。
- **不处理 entity_evidence.note_id 孤儿** — note 删除时 `entity_evidence.note_id` 字段也会悬空,但这与 item delete 是不同的触发链,本次留作后续。

## 非目标(本次不做)

- 不加 deleted_flag / original_item_id 等审计字段
- 不修改 i18n / UI 显示(除可能加 toast 提示)
- 不重构 token/reading 表结构(仅最小迁移)
- 不处理 `leadero_domain_entities.metadata` 内可能含的 itemID 引用(语义不清,留作后续)
- 不处理 `entity_evidence.note_id` 的孤儿清理(留作后续,见上)
- 不监听 trash 事件(沿用 delete-only 策略)
- 不修改 `AcademicBrainStore.cleanupForItems` 现有逻辑(已正确)

---

## 待确认决策点

实施前需明确:

1. **`deleteByItemIds` 是否保留作 alias?** — 取决于 Leadero 代码库内调用点数量。如果只 `basic.ts` 一处,直接重命名为 `clearItemIds`;如果多处,先做 alias,后续渐进迁移。
2. **是否在 UI 加"已删除条目"分桶提示?** — 默认不加(YAGNI),等用户反馈。
3. **toast 提示文案?** — 实施时由 i18n 三层同步原则确定(FTL + i10n.d.ts + LOCALE_KEYS)。
