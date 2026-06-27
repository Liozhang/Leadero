# 孤儿引用清理与统计保留 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 修复 Leadero 在 Zotero 删除条目/集合时的三类清理问题:Discovery/Chat 孤儿引用未清理、笔记版本时序竞争、Token/Reading 统计被追溯删除。

**Architecture:** 沿用现有 `AcademicBrainStore.cleanupForItems` 与 `PdfChunkStore.deleteOrphans` 的成熟模式——清理指针(UPDATE 设 NULL / JSON 移除)而非物理删除,保留所有内容字段。schema 迁移仅限 `leadero_reading_time`(NOT NULL → NULL)。所有清理仍由 `basic.ts` 的 Notifier 集中调度,失败容错(`Promise.allSettled` + `.catch`)。

**Tech Stack:** TypeScript + Zotero 7/8/9 + SQLite + mocha(`test/*.spec.js` 集成测试,通过 `Zotero.Leadero.*` 命名空间或 SQL 验证)

**Spec:** `docs/superpowers/specs/2026-06-28-orphan-cleanup-design.md`

---

## 文件结构

### 新建
- `test/note-version-orphan.spec.js` — NoteVersionStore.deleteOrphans 测试
- `test/token-usage-clear.spec.js` — TokenUsageStore.clearItemIds 测试
- `test/reading-time-migration.spec.js` — ReadingTimeStore schema 迁移 + clearItemIds 测试
- `test/domain-cleanup.spec.js` — DomainEntityStore 两个清理方法测试
- `test/chat-context-cleanup.spec.js` — SessionRepo 两个清理方法测试
- `test/orphan-cleanup-e2e.spec.js` — 端到端集成测试

### 修改
- `src/hooks/servicesInit.ts` — 暴露 cleanup 命名空间到 `Zotero.Leadero.cleanup`(Task 0,供测试访问)
- `src/core/notes/NoteVersionStore.ts` — 新增 `deleteOrphans()`
- `src/core/ai/TokenUsageStore.ts` — `deleteByItemIds`/`deleteByCollectionIds` → `clearItemIds`/`clearCollectionIds`(UPDATE NULL)
- `src/core/reading/ReadingTimeStore.ts` — SCHEMA_VERSION 1→2 + 表重建迁移 + `clearItemIds`/`clearCollectionIds`
- `src/core/discovery/DomainEntityStore.ts` — 新增 `removeItemReferences()` + `clearParentItemIds()`
- `src/core/memory/chat/SessionRepo.ts` — 新增 `removeItemFromContext()` + `removeCollectionFromContext()`
- `src/modules/basic.ts` — 集成所有清理方法到 item/collection delete 处理

### 不修改
- `src/core/brain/AcademicBrainStore.ts`(现有 `cleanupForItems` 已正确)
- 任何 i18n / FTL 文件(本次不加 UI 提示,见 spec 决策点 2)

---

## 测试运行

```bash
npm test
# 实际命令:zotero-plugin test --exit-on-finish
# 这会启动 Zotero 实例并运行所有 test/*.spec.js
```

**重要:** 测试是集成测试,运行在真实 Zotero 内。无法用 `jest`/`vitest` 单独跑。所有断言用 `window.expect` / `window.assert`(mocha + chai,由 Zotero 内置加载)。

**测试访问 Store 的方式:** 不用 ES import,通过 `Zotero.Leadero.cleanup.<store>.<method>()` 命名空间访问。Task 0 会暴露这些。模式参照现有 `Zotero.Leadero.tracking`(`servicesInit.ts:432-436`)。

---

## Task 0: 暴露 cleanup 命名空间供测试访问

**Files:**
- Modify: `src/hooks/servicesInit.ts`(在 `(_globalThis as any).addon.tracking = ...` 之后,约第 436 行后新增)

### - [ ] Step 1: 添加 import 与命名空间暴露

修改 `src/hooks/servicesInit.ts`,在顶部 import 区(第 28-30 行附近,跟踪模块 import 旁)新增:

```typescript
import noteVersionStore from "../core/notes/NoteVersionStore";
import tokenUsageStore from "../core/ai/TokenUsageStore";
import readingTimeStore from "../core/reading/ReadingTimeStore";
import domainEntityStore from "../core/discovery/DomainEntityStore";
import * as SessionRepo from "../core/memory/chat/SessionRepo";
```

**注意:** 检查这些 store 是否已被其他 import 引入。若已有,跳过重复 import。

在第 436 行 `(_globalThis as any).addon.tracking = {...}` 块之后新增:

```typescript
  // Expose cleanup stores on addon for test access (Zotero.Leadero.cleanup)
  (_globalThis as any).addon.cleanup = {
    noteVersionStore,
    tokenUsageStore,
    readingTimeStore,
    domainEntityStore,
    SessionRepo,
  };
```

### - [ ] Step 2: 验证编译

```bash
npx tsc --noEmit
```

**Expected:** 无错。如果有重复 import,合并到现有 import。

### - [ ] Step 3: Commit

```bash
git add src/hooks/servicesInit.ts
git commit -m "$(cat <<'EOF'
🔧 chore(test): expose cleanup stores for test access

Exposes noteVersionStore, tokenUsageStore, readingTimeStore,
domainEntityStore, SessionRepo on Zotero.Leadero.cleanup
namespace. Pattern matches existing tracking exposure.

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 1: NoteVersion orphan sweep

**Files:**
- Modify: `src/core/notes/NoteVersionStore.ts`(在 `cleanupOldVersions` 方法附近,约第 130 行后)
- Test: `test/note-version-orphan.spec.js`

### - [ ] Step 1: 写失败测试

创建 `test/note-version-orphan.spec.js`:

```javascript
/**
 * NoteVersionStore.deleteOrphans 测试
 *
 * 验证:删除指向不存在 note 的孤儿版本记录。
 * 这是修复 basic.ts 中 getNotes() 时序竞争的兜底机制。
 */
const expect = window.expect;
const assert = window.assert;

describe('NoteVersionStore.deleteOrphans', function () {
  this.timeout(30000);

  async function insertVersion(noteId, content = 'snapshot') {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_note_versions (note_id, content, source, tool_name, session_id, created_at)
       VALUES (?, ?, 'ai', 'test', NULL, ?)`,
      [noteId, content, Date.now()],
    );
  }

  async function countVersions() {
    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS cnt FROM leadero_note_versions`,
    );
    return rows[0]?.cnt ?? 0;
  }

  async function countOrphans() {
    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS cnt FROM leadero_note_versions
       WHERE note_id NOT IN (SELECT itemID FROM itemNotes)`,
    );
    return rows[0]?.cnt ?? 0;
  }

  it('removes versions pointing to non-existent notes', async function () {
    // Create a real note
    const parent = new Zotero.Item('journalArticle');
    parent.setField('title', 'Test Parent');
    await parent.saveTx();
    const note = new Zotero.Item('note');
    note.parentID = parent.id;
    note.setNote('test content');
    await note.saveTx();

    // Insert: 1 valid version + 2 orphan versions
    await insertVersion(note.id, 'valid');
    await insertVersion(999999, 'orphan1');
    await insertVersion(999998, 'orphan2');

    const beforeOrphans = await countOrphans();
    expect(beforeOrphans, 'should have 2 orphans before sweep').to.equal(2);

    // Call deleteOrphans via test namespace (exposed in Task 0)
    const { noteVersionStore } = Zotero.Leadero.cleanup;
    const removed = await noteVersionStore.deleteOrphans();

    expect(removed, 'should report 2 removed').to.equal(2);
    expect(await countOrphans(), 'should have 0 orphans after sweep').to.equal(0);

    // Real note's version should still exist
    const validRows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS cnt FROM leadero_note_versions WHERE note_id = ?`,
      [note.id],
    );
    expect(validRows[0].cnt, 'valid version preserved').to.equal(1);

    // Cleanup
    await parent.eraseTx();
  });

  it('returns 0 when no orphans exist', async function () {
    const { noteVersionStore } = Zotero.Leadero.cleanup;
    // Ensure clean state for this assertion (sweep prior orphans first)
    await noteVersionStore.deleteOrphans();
    const removed = await noteVersionStore.deleteOrphans();
    expect(removed, 'no further orphans').to.equal(0);
  });
});
```

### - [ ] Step 2: 运行测试,验证失败

```bash
npm test
```

**Expected:** 测试失败,错误类似 `noteVersionStore.deleteOrphans is not a function`。

### - [ ] Step 3: 实现 `deleteOrphans`

修改 `src/core/notes/NoteVersionStore.ts`,在 `cleanupOldVersions` 方法后(约第 130 行处)新增:

```typescript
  /**
   * Remove orphaned versions: rows whose note_id no longer exists in
   * Zotero's itemNotes table.
   *
   * This is the safety net for the timing race in basic.ts item-delete
   * handler: Zotero deletes child notes BEFORE firing the parent's
   * delete notification, so getNotes() returns empty and per-note
   * cleanup silently skips. Without this sweep, leadero_note_versions
   * accumulates orphans forever.
   *
   * Modeled on PdfChunkStore.deleteOrphans.
   *
   * @returns Number of rows removed (for debug logging).
   */
  async deleteOrphans(): Promise<number> {
    await this.initialize();
    try {
      const result = await Zotero.DB.queryAsync(
        `DELETE FROM ${TABLE}
         WHERE note_id NOT IN (SELECT itemID FROM itemNotes)`,
      );
      // Zotero DB returns affected-row count for DELETE on some drivers;
      // fall back to 0 if undefined. Caller treats 0 as "nothing to log".
      return (result as any)?.affectedRows ?? 0;
    } catch (e) {
      Zotero.debug(`[Leadero] NoteVersionStore.deleteOrphans failed: ${e}`);
      return 0;
    }
  }
```

**注意:** 如果 `result.affectedRows` 在 Zotero DB 不可靠,改为先 SELECT COUNT 再 DELETE,返回 SELECT 的值:

```typescript
  async deleteOrphans(): Promise<number> {
    await this.initialize();
    try {
      const countRows = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS cnt FROM ${TABLE}
         WHERE note_id NOT IN (SELECT itemID FROM itemNotes)`,
      );
      const count = (countRows as any[])?.[0]?.cnt ?? 0;
      if (count === 0) return 0;
      await Zotero.DB.queryAsync(
        `DELETE FROM ${TABLE}
         WHERE note_id NOT IN (SELECT itemID FROM itemNotes)`,
      );
      return count;
    } catch (e) {
      Zotero.debug(`[Leadero] NoteVersionStore.deleteOrphans failed: ${e}`);
      return 0;
    }
  }
```

**用这个 select-then-delete 版本**(更可靠,Zotero 的 affectedRows 行为不一致)。

### - [ ] Step 4: 运行测试,验证通过

```bash
npm test
```

**Expected:** 两个测试用例通过。

### - [ ] Step 5: 集成到 basic.ts

修改 `src/modules/basic.ts`,在 NoteVersion cleanup IIFE 块的末尾(第 131 行 `}` 之前,在 per-note loop 之后)添加 orphan sweep:

找到现有代码块(约第 102-131 行):

```typescript
      // ─── Note version cleanup on item delete (fire-and-forget) ─────────
      if (type === "item" && event === "delete") {
        const itemIDs = ids
          .map((id) => (typeof id === "number" ? id : parseInt(id as string, 10)))
          .filter((id) => !isNaN(id));
        if (itemIDs.length > 0) {
          (async () => {
            try {
              const { default: noteVersionStore } = await import("../core/notes/NoteVersionStore");
              for (const id of itemIDs) {
                try {
                  const item = await Zotero.Items.getAsync(id);
                  if (item) {
                    if (item.isRegularItem()) {
                      for (const noteId of item.getNotes()) {
                        await noteVersionStore.deleteVersionsForNote(noteId);
                      }
                    }
                    if (item.isNote()) {
                      await noteVersionStore.deleteVersionsForNote(id);
                    }
                  }
                } catch { /* item may be unloaded on delete */ }
              }
              // ─── Orphan sweep: covers timing-race failures from per-note loop ───
              // Zotero deletes child notes BEFORE firing parent's delete notification,
              // so getNotes() returns empty and per-note cleanup silently skips.
              try {
                const removed = await noteVersionStore.deleteOrphans();
                if (removed > 0) {
                  Zotero.debug(`[Leadero] note version orphan sweep removed ${removed} rows`);
                }
              } catch (e) {
                Zotero.debug(`[Leadero] note version orphan sweep failed: ${e}`);
              }
            } catch (e) {
              Zotero.debug(`[Leadero] NoteVersion cleanup failed: ${e}`);
            }
          })();
        }
      }
```

### - [ ] Step 6: 跑测试 + 编译检查

```bash
npm test
npx tsc --noEmit
```

**Expected:** 测试全过;tsc 无错。

### - [ ] Step 7: Commit

```bash
git add src/core/notes/NoteVersionStore.ts src/modules/basic.ts test/note-version-orphan.spec.js
git commit -m "$(cat <<'EOF'
🐛 fix(notes): add orphan sweep for note version cleanup

Zotero deletes child notes BEFORE firing parent item's delete
notification, causing getNotes() to return empty and per-note
cleanup to silently skip. Add deleteOrphans() as a safety net
modeled on PdfChunkStore.deleteOrphans.

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 2: TokenUsageStore clearItemIds/clearCollectionIds (UPDATE NULL)

**Files:**
- Modify: `src/core/ai/TokenUsageStore.ts`(第 502-542 行,重命名两个方法 + 改 DELETE 为 UPDATE)
- Modify: `src/modules/basic.ts`(第 89、144 行调用点)
- Test: `test/token-usage-clear.spec.js`

**背景:** `token_usage.item_id` 已是 nullable(`TokenUsageStore.ts:118`),无需 schema 迁移。

### - [ ] Step 1: 写失败测试

创建 `test/token-usage-clear.spec.js`:

```javascript
/**
 * TokenUsageStore.clearItemIds / clearCollectionIds 测试
 *
 * 验证:UPDATE 设 NULL(而非 DELETE),保留行记录,使历史统计不变。
 */
const expect = window.expect;

describe('TokenUsageStore.clearItemIds (UPDATE NULL)', function () {
  this.timeout(30000);

  async function insertRecord(itemId, collectionId, totalTokens = 100) {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_token_usage
        (feature, model_id, prompt_tokens, completion_tokens, total_tokens,
         cache_read_tokens, cache_write_tokens, reasoning_tokens, is_estimated,
         session_id, soul_id, item_id, collection_id, created_at)
       VALUES ('test', 'test-model', 50, 50, ?, 0, 0, 0, 0, NULL, NULL, ?, ?, ?)`,
      [totalTokens, itemId, collectionId, Date.now()],
    );
  }

  async function fetchRows(itemId) {
    return await Zotero.DB.queryAsync(
      `SELECT item_id, total_tokens FROM leadero_token_usage WHERE item_id = ? OR item_id IS NULL`,
      [itemId],
    );
  }

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_token_usage WHERE feature = 'test'`);
  });

  it('clearItemIds sets item_id to NULL, preserves row', async function () {
    await insertRecord(88801, null, 100);
    await insertRecord(88802, null, 200);

    const { tokenUsageStore } = Zotero.Leadero.cleanup;
    await tokenUsageStore.clearItemIds([88801]);

    const rows = await Zotero.DB.queryAsync(
      `SELECT item_id, total_tokens FROM leadero_token_usage WHERE feature = 'test' ORDER BY total_tokens`,
    );
    // Both rows should still exist
    expect(rows.length, 'both rows preserved').to.equal(2);
    // The cleared one should have item_id = NULL
    const clearedRow = rows.find((r) => r.total_tokens === 100);
    expect(clearedRow.item_id, 'cleared row item_id is NULL').to.be.null;
    // The other row should keep its item_id
    const keptRow = rows.find((r) => r.total_tokens === 200);
    expect(keptRow.item_id, 'kept row item_id unchanged').to.equal(88802);
  });

  it('clearCollectionIds sets collection_id to NULL', async function () {
    await insertRecord(null, 99901, 150);

    const { tokenUsageStore } = Zotero.Leadero.cleanup;
    await tokenUsageStore.clearCollectionIds([99901]);

    const rows = await Zotero.DB.queryAsync(
      `SELECT collection_id FROM leadero_token_usage WHERE feature = 'test'`,
    );
    expect(rows.length, 'row preserved').to.equal(1);
    expect(rows[0].collection_id, 'collection_id NULL').to.be.null;
  });

  it('preserves historical stats (SUM unchanged)', async function () {
    await insertRecord(88803, null, 500);

    const { tokenUsageStore } = Zotero.Leadero.cleanup;

    const beforeRows = await Zotero.DB.queryAsync(
      `SELECT COALESCE(SUM(total_tokens), 0) AS total FROM leadero_token_usage WHERE feature = 'test'`,
    );
    const before = beforeRows[0].total;

    await tokenUsageStore.clearItemIds([88803]);

    const afterRows = await Zotero.DB.queryAsync(
      `SELECT COALESCE(SUM(total_tokens), 0) AS total FROM leadero_token_usage WHERE feature = 'test'`,
    );
    expect(afterRows[0].total, 'SUM unchanged after clear').to.equal(before);
  });

  it('is a no-op for empty input', async function () {
    const { tokenUsageStore } = Zotero.Leadero.cleanup;
    await tokenUsageStore.clearItemIds([]); // should not throw
  });
});
```

### - [ ] Step 2: 运行测试,验证失败

```bash
npm test
```

**Expected:** 测试失败,`tokenUsageStore.clearItemIds is not a function`。

### - [ ] Step 3: 重命名 + 改实现

修改 `src/core/ai/TokenUsageStore.ts`,替换第 502-542 行的两个方法:

```typescript
  /**
   * Clear item_id references for the given item IDs (set to NULL).
   *
   * Unlike physical DELETE, this preserves the row so historical token
   * statistics (SUM aggregates) remain stable. Used when Zotero items
   * are deleted — the token consumption is a historical fact and should
   * not be retroactively erased from "monthly usage" views.
   *
   * Schema note: item_id is already nullable in leadero_token_usage.
   */
  async clearItemIds(itemIds: number[]): Promise<void> {
    if (itemIds.length === 0) return;
    return this._withDbLock(async () => {
      try {
        const BATCH = 900;
        for (let i = 0; i < itemIds.length; i += BATCH) {
          const batch = itemIds.slice(i, i + BATCH);
          const placeholders = batch.map(() => '?').join(',');
          await Zotero.DB.queryAsync(
            `UPDATE leadero_token_usage SET item_id = NULL WHERE item_id IN (${placeholders})`,
            batch,
          );
        }
      } catch { /* table may not exist yet */ }
    });
  }

  /**
   * Clear collection_id references for the given collection IDs (set to NULL).
   * Same rationale as clearItemIds — preserve historical stats.
   */
  async clearCollectionIds(collectionIds: number[]): Promise<void> {
    if (collectionIds.length === 0) return;
    return this._withDbLock(async () => {
      try {
        const BATCH = 900;
        for (let i = 0; i < collectionIds.length; i += BATCH) {
          const batch = collectionIds.slice(i, i + BATCH);
          const placeholders = batch.map(() => '?').join(',');
          await Zotero.DB.queryAsync(
            `UPDATE leadero_token_usage SET collection_id = NULL WHERE collection_id IN (${placeholders})`,
            batch,
          );
        }
      } catch { /* table may not exist yet */ }
    });
  }
```

### - [ ] Step 4: 更新 basic.ts 调用点

修改 `src/modules/basic.ts` 第 89、90 行(item delete):

```typescript
              await Promise.allSettled([
                ...itemIDs.map((id) => embeddingStore.deleteEmbeddingsByItemId(id).catch(() => {})),
                ...itemIDs.map((id) => readingProgress.deleteEntry(id).catch(() => {})),
                tokenUsageStore.clearItemIds(itemIDs),
                readingTimeStore.clearItemIds(itemIDs),  // 在 Task 3 实现后才能用,先保留 deleteByItemIds,Task 3 完成后改
                brainStore.cleanupForItems(itemIDs),
                ...itemIDs.map((id) => noteLinker.deleteLinksForItem(id).catch(() => {})),
                ...itemIDs.map((id) => pendingRefStore.deleteBySourceItemId(id).catch(() => {})),
              ]);
```

**注意:** Task 2 只改 tokenUsageStore 调用;readingTimeStore 调用 Task 3 改。所以本步骤实际只改第 89 行:

```typescript
                tokenUsageStore.clearItemIds(itemIDs),
```

第 90 行 `readingTimeStore.deleteByItemIds(itemIDs)` 暂时保留,Task 3 完成后改。

修改第 144 行(collection delete):

```typescript
                tokenUsageStore.clearCollectionIds(collectionIDs),
```

第 145 行 `readingTimeStore.deleteByCollectionIds(collectionIDs)` 暂时保留。

### - [ ] Step 5: 运行测试 + tsc

```bash
npm test
npx tsc --noEmit
```

**Expected:** Task 2 测试通过;tsc 无错(因为 readingTimeStore.deleteByItemIds 仍存在,等 Task 3 才删)。

### - [ ] Step 6: Commit

```bash
git add src/core/ai/TokenUsageStore.ts src/modules/basic.ts test/token-usage-clear.spec.js
git commit -m "$(cat <<'EOF'
🐛 fix(token-usage): preserve historical stats on item delete

Replace deleteByItemIds/deleteByCollectionIds with clearItemIds/
clearCollectionIds (UPDATE NULL instead of DELETE). Token usage is
a historical fact — retroactive deletion caused "monthly usage"
and heatmap to change unexpectedly.

item_id is already nullable in leadero_token_usage, no migration
needed. leadero_reading_time is handled separately (NOT NULL).

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 3: ReadingTimeStore schema migration + clearItemIds

**Files:**
- Modify: `src/core/reading/ReadingTimeStore.ts`(SCHEMA_VERSION 1→2 + 表重建 + 重命名两个方法)
- Modify: `src/modules/basic.ts`(第 90、145 行调用点)
- Test: `test/reading-time-migration.spec.js`

**背景:** `reading_time.item_id` 当前是 NOT NULL(`ReadingTimeStore.ts:101`),SQLite 不能直接 ALTER 去除 NOT NULL,需要表重建。

### - [ ] Step 1: 写失败测试

创建 `test/reading-time-migration.spec.js`:

```javascript
/**
 * ReadingTimeStore schema 迁移 + clearItemIds 测试
 *
 * 验证两点:
 * 1. v1 → v2 表重建迁移后,item_id 列变为 nullable,旧数据完整保留
 * 2. clearItemIds 设 NULL 而非 DELETE,保留历史阅读时间统计
 */
const expect = window.expect;

describe('ReadingTimeStore v2 migration + clearItemIds', function () {
  this.timeout(30000);

  async function insertRecord(itemId, collectionId, duration = 10) {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_reading_time
        (item_id, collection_id, duration_minutes, started_at, recorded_at)
       VALUES (?, ?, ?, ?, ?)`,
      [itemId, collectionId, duration, Date.now() - 60000, Date.now()],
    );
  }

  beforeEach(async function () {
    // Clean test records (use sentinel itemId range to avoid touching real data)
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_reading_time WHERE item_id BETWEEN 70000 AND 79999`,
    );
  });

  it('schema v2: item_id column is nullable', async function () {
    // Reinitialize to trigger migration if not yet run
    const { readingTimeStore } = Zotero.Leadero.cleanup;
    await readingTimeStore.initialize();

    const cols = await Zotero.DB.queryAsync(`PRAGMA table_info(leadero_reading_time)`);
    const itemIdCol = cols.find((c) => c.name === 'item_id');
    expect(itemIdCol, 'item_id column exists').to.exist;
    expect(itemIdCol.notnull, 'item_id is nullable (notnull=0)').to.equal(0);

    // Confirm version bumped
    const rows = await Zotero.DB.queryAsync(
      `SELECT version FROM leadero_schema_versions WHERE name = 'readingTime'`,
    );
    expect(rows[0].version, 'schema v2').to.be.at.least(2);
  });

  it('clearItemIds sets item_id to NULL, preserves duration', async function () {
    await insertRecord(77001, null, 15);
    await insertRecord(77002, null, 25);

    const { readingTimeStore } = Zotero.Leadero.cleanup;
    await readingTimeStore.clearItemIds([77001]);

    const rows = await Zotero.DB.queryAsync(
      `SELECT item_id, duration_minutes FROM leadero_reading_time
       WHERE item_id BETWEEN 70000 AND 79999 OR item_id IS NULL
       ORDER BY duration_minutes`,
    );
    expect(rows.length, 'both rows preserved').to.equal(2);
    const cleared = rows.find((r) => r.duration_minutes === 15);
    expect(cleared.item_id, 'cleared row item_id NULL').to.be.null;
    const kept = rows.find((r) => r.duration_minutes === 25);
    expect(kept.item_id, 'kept row item_id unchanged').to.equal(77002);
  });

  it('clearCollectionIds sets collection_id to NULL', async function () {
    await insertRecord(77003, 88001, 30);

    const { readingTimeStore } = Zotero.Leadero.cleanup;
    await readingTimeStore.clearCollectionIds([88001]);

    const rows = await Zotero.DB.queryAsync(
      `SELECT collection_id FROM leadero_reading_time WHERE item_id = 77003`,
    );
    expect(rows.length, 'row preserved').to.equal(1);
    expect(rows[0].collection_id, 'collection_id NULL').to.be.null;
  });

  it('preserves historical SUM (stats stable)', async function () {
    await insertRecord(77004, null, 45);

    const { readingTimeStore } = Zotero.Leadero.cleanup;

    const beforeRows = await Zotero.DB.queryAsync(
      `SELECT COALESCE(SUM(duration_minutes), 0) AS total
       FROM leadero_reading_time WHERE item_id BETWEEN 70000 AND 79999`,
    );
    const before = beforeRows[0].total;

    await readingTimeStore.clearItemIds([77004]);

    // After clear, row's item_id is NULL, so we need to sum NULL item_id too
    const afterRows = await Zotero.DB.queryAsync(
      `SELECT COALESCE(SUM(duration_minutes), 0) AS total
       FROM leadero_reading_time
       WHERE item_id BETWEEN 70000 AND 79999 OR item_id IS NULL`,
    );
    expect(afterRows[0].total, 'SUM unchanged').to.equal(before);
  });
});
```

### - [ ] Step 2: 运行测试,验证失败

```bash
npm test
```

**Expected:** 测试失败,因为:
- v2 schema 未迁移(`notnull` 仍为 1)
- `readingTimeStore.clearItemIds` 不存在

### - [ ] Step 3: bump SCHEMA_VERSION + 表重建迁移

修改 `src/core/reading/ReadingTimeStore.ts`:

**第 11 行**:
```typescript
const SCHEMA_VERSION = 2;  // was 1
```

**第 97-119 行**,在 `if (currentVersion < SCHEMA_VERSION)` 内,现有 CREATE TABLE 之后,添加迁移分支:

```typescript
      if (currentVersion < SCHEMA_VERSION) {
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_reading_time (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id          INTEGER,
            collection_id    INTEGER,
            duration_minutes INTEGER NOT NULL DEFAULT 1,
            started_at       INTEGER NOT NULL,
            recorded_at      INTEGER NOT NULL
          )
        `);

        // ── v1 → v2: relax item_id NOT NULL constraint ──
        // SQLite cannot directly remove NOT NULL; rebuild the table.
        // Guarded by currentVersion check so fresh installs (which created
        // the nullable-column version above) skip the rebuild.
        if (currentVersion === 1) {
          await Zotero.DB.queryAsync(`
            CREATE TABLE leadero_reading_time_v2 (
              id               INTEGER PRIMARY KEY AUTOINCREMENT,
              item_id          INTEGER,
              collection_id    INTEGER,
              duration_minutes INTEGER NOT NULL DEFAULT 1,
              started_at       INTEGER NOT NULL,
              recorded_at      INTEGER NOT NULL
            )
          `);
          await Zotero.DB.queryAsync(`
            INSERT INTO leadero_reading_time_v2
              (id, item_id, collection_id, duration_minutes, started_at, recorded_at)
            SELECT id, item_id, collection_id, duration_minutes, started_at, recorded_at
            FROM leadero_reading_time
          `);
          await Zotero.DB.queryAsync(`DROP TABLE leadero_reading_time`);
          await Zotero.DB.queryAsync(
            `ALTER TABLE leadero_reading_time_v2 RENAME TO leadero_reading_time`,
          );
        }

        // Ensure all indexes exist (rebuild after table rename)
        await Zotero.DB.queryAsync("CREATE INDEX IF NOT EXISTS idx_rt_item ON leadero_reading_time(item_id)");
        await Zotero.DB.queryAsync("CREATE INDEX IF NOT EXISTS idx_rt_collection ON leadero_reading_time(collection_id)");
        await Zotero.DB.queryAsync("CREATE INDEX IF NOT EXISTS idx_rt_recorded ON leadero_reading_time(recorded_at)");
        await Zotero.DB.queryAsync("CREATE INDEX IF NOT EXISTS idx_rt_started ON leadero_reading_time(started_at)");

        await Zotero.DB.queryAsync(
          "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
          ["readingTime", SCHEMA_VERSION]
        );
      }
```

### - [ ] Step 4: 替换 deleteByItemIds / deleteByCollectionIds

修改 `src/core/reading/ReadingTimeStore.ts` 第 327-367 行,替换为:

```typescript
  /**
   * Clear item_id references for the given item IDs (set to NULL).
   *
   * Preserves row for historical reading-time stats. Requires v2 schema
   * (item_id nullable). If called on v1 schema (NOT NULL), the UPDATE
   * will silently fail due to constraint and be caught — no data loss.
   */
  async clearItemIds(itemIds: number[]): Promise<void> {
    if (itemIds.length === 0) return;
    return this._withDbLock(async () => {
      try {
        const BATCH = 900;
        for (let i = 0; i < itemIds.length; i += BATCH) {
          const batch = itemIds.slice(i, i + BATCH);
          const placeholders = batch.map(() => '?').join(',');
          await Zotero.DB.queryAsync(
            `UPDATE leadero_reading_time SET item_id = NULL WHERE item_id IN (${placeholders})`,
            batch,
          );
        }
      } catch { /* table may not exist yet */ }
    });
  }

  /**
   * Clear collection_id references for the given collection IDs (set to NULL).
   * collection_id is already nullable; no migration needed for this column.
   */
  async clearCollectionIds(collectionIds: number[]): Promise<void> {
    if (collectionIds.length === 0) return;
    return this._withDbLock(async () => {
      try {
        const BATCH = 900;
        for (let i = 0; i < collectionIds.length; i += BATCH) {
          const batch = collectionIds.slice(i, i + BATCH);
          const placeholders = batch.map(() => '?').join(',');
          await Zotero.DB.queryAsync(
            `UPDATE leadero_reading_time SET collection_id = NULL WHERE collection_id IN (${placeholders})`,
            batch,
          );
        }
      } catch { /* table may not exist yet */ }
    });
  }
```

### - [ ] Step 5: 更新 basic.ts 调用点

修改 `src/modules/basic.ts` 第 90 行(item delete):

```typescript
                readingTimeStore.clearItemIds(itemIDs),
```

第 145 行(collection delete):

```typescript
                readingTimeStore.clearCollectionIds(collectionIDs),
```

### - [ ] Step 6: 运行测试 + tsc

```bash
npm test
npx tsc --noEmit
```

**Expected:** Task 1-3 所有测试通过;tsc 无错。

### - [ ] Step 7: Commit

```bash
git add src/core/reading/ReadingTimeStore.ts src/modules/basic.ts test/reading-time-migration.spec.js
git commit -m "$(cat <<'EOF'
🐛 fix(reading-time): preserve historical stats + migrate to nullable item_id

Two changes:
1. Schema v1 → v2: rebuild leadero_reading_time table to relax
   item_id NOT NULL constraint (SQLite cannot ALTER NOT NULL).
   Migration guarded by currentVersion check, fresh installs skip.
2. Replace deleteByItemIds/deleteByCollectionIds with clear*Ids
   (UPDATE NULL), preserving rows for historical reading-time stats.

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 4: DomainEntityStore.removeItemReferences

**Files:**
- Modify: `src/core/discovery/DomainEntityStore.ts`(在 `cleanupEmptyProcessingLogs` 风格的位置新增方法,约第 818 行 `}` 之前)
- Modify: `src/modules/basic.ts`(集成到 item delete Promise.allSettled)
- Test: `test/domain-cleanup.spec.js`

### - [ ] Step 1: 写失败测试

创建 `test/domain-cleanup.spec.js`:

```javascript
/**
 * DomainEntityStore.removeItemReferences 测试
 *
 * 验证:从 related_item_ids JSON 数组中移除被删 itemID。
 * 模式参照 AcademicBrainStore.cleanupForItems:
 *   - 实体本身保留(概念跨 item 共享)
 *   - 只从 JSON 数组移除 itemID
 *   - 空数组置 NULL
 */
const expect = window.expect;

describe('DomainEntityStore.removeItemReferences', function () {
  this.timeout(30000);

  const DOMAIN_ID = 'test-domain-cleanup';
  const DOMAIN_NAME = 'Test Domain';

  async function setupDomain() {
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO leadero_domains (id, name, status, created_at, updated_at)
       VALUES (?, ?, 'active', ?, ?)`,
      [DOMAIN_ID, DOMAIN_NAME, Date.now(), Date.now()],
    );
  }

  async function insertEntity(name, relatedIds) {
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO leadero_domain_entities
        (entity_type, name, domain_id, domain_name, description, related_item_ids,
         confidence, mention_count, is_in_library, source, created_at, updated_at)
       VALUES ('concept', ?, ?, ?, 'desc', ?, 0.8, 1, 0, 'ai', ?, ?)`,
      [name, DOMAIN_ID, DOMAIN_NAME, relatedIds ? JSON.stringify(relatedIds) : null, Date.now(), Date.now()],
    );
  }

  async function getEntity(name) {
    const rows = await Zotero.DB.queryAsync(
      `SELECT id, related_item_ids, description FROM leadero_domain_entities
       WHERE name = ? AND domain_id = ?`,
      [name, DOMAIN_ID],
    );
    return rows[0];
  }

  beforeEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_domain_entities WHERE domain_id = ?`,
      [DOMAIN_ID],
    );
    await setupDomain();
  });

  after(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_domain_entities WHERE domain_id = ?`,
      [DOMAIN_ID],
    );
    await Zotero.DB.queryAsync(`DELETE FROM leadero_domains WHERE id = ?`, [DOMAIN_ID]);
  });

  it('removes itemID from related_item_ids JSON array', async function () {
    await insertEntity('Entity-A', [55501, 55502]);
    await insertEntity('Entity-B', [55502, 55503]);
    await insertEntity('Entity-C', [55501, 55503]);

    const { domainEntityStore } = Zotero.Leadero.cleanup;
    await domainEntityStore.removeItemReferences([55502]);

    const a = await getEntity('Entity-A');
    const b = await getEntity('Entity-B');
    const c = await getEntity('Entity-C');

    expect(JSON.parse(a.related_item_ids), 'A: 55501 only').to.deep.equal([55501]);
    expect(JSON.parse(b.related_item_ids), 'B: 55503 only').to.deep.equal([55503]);
    expect(JSON.parse(c.related_item_ids), 'C: unchanged').to.deep.equal([55501, 55503]);
  });

  it('sets related_item_ids to NULL when array becomes empty', async function () {
    await insertEntity('Entity-Solo', [55504]);

    const { domainEntityStore } = Zotero.Leadero.cleanup;
    await domainEntityStore.removeItemReferences([55504]);

    const solo = await getEntity('Entity-Solo');
    expect(solo.related_item_ids, 'NULL when empty').to.be.null;
    // Content fields preserved
    expect(solo.description, 'description preserved').to.equal('desc');
  });

  it('preserves entity row and all content fields', async function () {
    await insertEntity('Entity-Keep', [55505]);

    const { domainEntityStore } = Zotero.Leadero.cleanup;
    await domainEntityStore.removeItemReferences([55505]);

    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS cnt FROM leadero_domain_entities WHERE name = 'Entity-Keep'`,
    );
    expect(rows[0].cnt, 'entity row not deleted').to.equal(1);
  });

  it('is a no-op when no entities reference the item', async function () {
    const { domainEntityStore } = Zotero.Leadero.cleanup;
    await domainEntityStore.removeItemReferences([999999]); // should not throw
  });

  it('handles corrupted JSON gracefully', async function () {
    // Insert row with invalid JSON directly via SQL
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_domain_entities
        (entity_type, name, domain_id, domain_name, description, related_item_ids,
         confidence, mention_count, is_in_library, source, created_at, updated_at)
       VALUES ('concept', 'Entity-Corrupt', ?, ?, 'desc', '{not valid json',
        0.8, 1, 0, 'ai', ?, ?)`,
      [DOMAIN_ID, DOMAIN_NAME, Date.now(), Date.now()],
    );

    const { domainEntityStore } = Zotero.Leadero.cleanup;
    // Should not throw
    await domainEntityStore.removeItemReferences([55506]);

    const rows = await Zotero.DB.queryAsync(
      `SELECT related_item_ids FROM leadero_domain_entities WHERE name = 'Entity-Corrupt'`,
    );
    // Corrupted JSON left untouched (we don't try to fix user data)
    expect(rows[0].related_item_ids, 'corrupt JSON untouched').to.equal('{not valid json');
  });
});
```

### - [ ] Step 2: 运行测试,验证失败

```bash
npm test
```

**Expected:** 失败,`domainEntityStore.removeItemReferences is not a function`。

### - [ ] Step 3: 实现 removeItemReferences

修改 `src/core/discovery/DomainEntityStore.ts`,在 class 末尾(`getUnifiedItemView` 方法后,约第 818 行 `}` 之前)新增:

```typescript
  /**
   * Remove the given item IDs from all entities' related_item_ids JSON arrays.
   *
   * Modeled on AcademicBrainStore.cleanupForItems:
   *   1. SELECT all rows with non-null related_item_ids (one query)
   *   2. Application-layer JSON parse + filter (avoids LIKE '%id%' false positives)
   *   3. Batch UPDATE; empty arrays set to NULL
   *
   * Entities themselves are preserved — concepts are shared across items.
   * Only the link is removed.
   */
  async removeItemReferences(itemIds: number[]): Promise<void> {
    if (itemIds.length === 0) return;
    try {
      // Step 1: fetch all candidate rows
      const rows = await queryPlain(
        `SELECT id, related_item_ids FROM leadero_domain_entities
         WHERE related_item_ids IS NOT NULL`,
      );
      if (!rows || rows.length === 0) return;

      // Step 2: filter in application layer
      const idSet = new Set(itemIds);
      const updates: Array<{ id: number; newValue: string | null }> = [];
      for (const row of rows) {
        try {
          let ids: number[] = row.related_item_ids ? JSON.parse(row.related_item_ids) : [];
          if (!Array.isArray(ids)) continue;
          const before = ids.length;
          ids = ids.filter((id: number) => !idSet.has(id));
          if (ids.length !== before) {
            updates.push({
              id: row.id,
              newValue: ids.length > 0 ? JSON.stringify(ids) : null,
            });
          }
        } catch {
          // Corrupted JSON — leave untouched, don't propagate
        }
      }
      if (updates.length === 0) return;

      // Step 3: batch UPDATE in a transaction
      await Zotero.DB.executeTransaction(async () => {
        for (const u of updates) {
          await Zotero.DB.queryAsync(
            `UPDATE leadero_domain_entities SET related_item_ids = ? WHERE id = ?`,
            [u.newValue, u.id],
          );
        }
      });
    } catch (e) {
      Zotero.debug(`[Leadero] DomainEntityStore.removeItemReferences failed: ${e}`);
    }
  }
```

### - [ ] Step 4: 运行测试,验证通过

```bash
npm test
```

**Expected:** Task 4 测试通过。

### - [ ] Step 5: Commit(暂不集成 basic.ts,Task 5 完成后一起集成)

```bash
git add src/core/discovery/DomainEntityStore.ts test/domain-cleanup.spec.js
git commit -m "$(cat <<'EOF'
feat(discovery): add removeItemReferences to DomainEntityStore

Removes itemID from related_item_ids JSON arrays on item delete.
Entities preserved (concepts are shared across items).

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 5: DomainEntityStore.clearParentItemIds (entity_evidence)

**Files:**
- Modify: `src/core/discovery/DomainEntityStore.ts`(在 `removeItemReferences` 后新增)
- Modify: `src/modules/basic.ts`(集成 removeItemReferences + clearParentItemIds 到 item delete)
- Test: `test/domain-cleanup.spec.js`(扩展同一文件)

### - [ ] Step 1: 写失败测试

**追加**到 `test/domain-cleanup.spec.js` 末尾(在最后一个 `describe` 之外或之内均可,建议放在新 describe):

```javascript
describe('DomainEntityStore.clearParentItemIds', function () {
  this.timeout(30000);

  const DOMAIN_ID = 'test-domain-cleanup';
  const DOMAIN_NAME = 'Test Domain';

  async function ensureDomain() {
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO leadero_domains (id, name, status, created_at, updated_at)
       VALUES (?, ?, 'active', ?, ?)`,
      [DOMAIN_ID, DOMAIN_NAME, Date.now(), Date.now()],
    );
  }

  async function insertEntityForEvidence(name) {
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO leadero_domain_entities
        (entity_type, name, domain_id, domain_name, description, related_item_ids,
         confidence, mention_count, is_in_library, source, created_at, updated_at)
       VALUES ('concept', ?, ?, ?, 'desc', NULL, 0.8, 1, 0, 'ai', ?, ?)`,
      [name, DOMAIN_ID, DOMAIN_NAME, Date.now(), Date.now()],
    );
    const rows = await Zotero.DB.queryAsync(
      `SELECT id FROM leadero_domain_entities WHERE name = ? AND domain_id = ?`,
      [name, DOMAIN_ID],
    );
    return rows[0].id;
  }

  async function insertEvidence(entityId, parentItemId, title = 'ev-title', excerpt = 'ev-excerpt') {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_entity_evidence
        (entity_id, domain_id, evidence_type, source, title, note_id, parent_item_id,
         excerpt, confidence, mining_run_id, created_at)
       VALUES (?, ?, 'quote', 'test', ?, NULL, ?, ?, 'medium', NULL, ?)`,
      [entityId, DOMAIN_ID, title, parentItemId, excerpt, Date.now()],
    );
  }

  beforeEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_entity_evidence WHERE domain_id = ?`,
      [DOMAIN_ID],
    );
    await ensureDomain();
  });

  it('sets parent_item_id to NULL, preserves excerpt/title', async function () {
    const entityId = await insertEntityForEvidence('EvEntity1');
    await insertEvidence(entityId, 66001, 'Title-A', 'Excerpt-A');
    await insertEvidence(entityId, 66002, 'Title-B', 'Excerpt-B');
    await insertEvidence(entityId, null, 'Title-C', 'Excerpt-C');

    const { domainEntityStore } = Zotero.Leadero.cleanup;
    await domainEntityStore.clearParentItemIds([66001, 66002]);

    const rows = await Zotero.DB.queryAsync(
      `SELECT parent_item_id, title, excerpt FROM leadero_entity_evidence
       WHERE entity_id = ? ORDER BY title`,
      [entityId],
    );
    expect(rows.length, 'all 3 rows preserved').to.equal(3);
    const a = rows.find((r) => r.title === 'Title-A');
    expect(a.parent_item_id, 'A parent NULL').to.be.null;
    expect(a.excerpt, 'A excerpt preserved').to.equal('Excerpt-A');
    const b = rows.find((r) => r.title === 'Title-B');
    expect(b.parent_item_id, 'B parent NULL').to.be.null;
    const c = rows.find((r) => r.title === 'Title-C');
    expect(c.parent_item_id, 'C already NULL').to.be.null;
  });

  it('is a no-op when no evidence matches', async function () {
    const { domainEntityStore } = Zotero.Leadero.cleanup;
    await domainEntityStore.clearParentItemIds([999999]); // no throw
  });
});
```

### - [ ] Step 2: 运行测试,验证失败

```bash
npm test
```

**Expected:** 失败,`domainEntityStore.clearParentItemIds is not a function`。

### - [ ] Step 3: 实现 clearParentItemIds

修改 `src/core/discovery/DomainEntityStore.ts`,在 `removeItemReferences` 方法后新增:

```typescript
  /**
   * Set parent_item_id to NULL for evidence entries pointing to deleted items.
   *
   * Preserves all content fields (excerpt, title, source, note_id, etc.).
   * The evidence record remains valid — it just loses its item backlink.
   * Batched to respect SQLite's 999-variable IN clause limit.
   */
  async clearParentItemIds(itemIds: number[]): Promise<void> {
    if (itemIds.length === 0) return;
    try {
      const BATCH = 900;
      for (let i = 0; i < itemIds.length; i += BATCH) {
        const batch = itemIds.slice(i, i + BATCH);
        const placeholders = batch.map(() => '?').join(',');
        await Zotero.DB.queryAsync(
          `UPDATE leadero_entity_evidence SET parent_item_id = NULL
           WHERE parent_item_id IN (${placeholders})`,
          batch,
        );
      }
    } catch (e) {
      Zotero.debug(`[Leadero] DomainEntityStore.clearParentItemIds failed: ${e}`);
    }
  }
```

### - [ ] Step 4: 集成 removeItemReferences + clearParentItemIds 到 basic.ts

修改 `src/modules/basic.ts` 第 86-94 行的 Promise.allSettled 数组,添加两行:

```typescript
              await Promise.allSettled([
                ...itemIDs.map((id) => embeddingStore.deleteEmbeddingsByItemId(id).catch(() => {})),
                ...itemIDs.map((id) => readingProgress.deleteEntry(id).catch(() => {})),
                tokenUsageStore.clearItemIds(itemIDs),
                readingTimeStore.clearItemIds(itemIDs),
                brainStore.cleanupForItems(itemIDs),
                ...itemIDs.map((id) => noteLinker.deleteLinksForItem(id).catch(() => {})),
                ...itemIDs.map((id) => pendingRefStore.deleteBySourceItemId(id).catch(() => {})),
                domainEntityStore.removeItemReferences(itemIDs),
                domainEntityStore.clearParentItemIds(itemIDs),
              ]);
```

**同时**需要在 Promise.allSettled **之前**添加 import:

找到 item delete 块顶部的 import 列表(第 78-84 行附近),添加:

```typescript
              const { default: embeddingStore } = await import("../core/search/EmbeddingStore");
              const { default: readingProgress } = await import("../core/reading/ReadingProgress");
              const { default: tokenUsageStore } = await import("../core/ai/TokenUsageStore");
              const { default: readingTimeStore } = await import("../core/reading/ReadingTimeStore");
              const { default: brainStore } = await import("../core/brain/AcademicBrainStore");
              const { default: noteLinker } = await import("../core/notes/NoteLinker");
              const { default: pendingRefStore } = await import("../core/citation/PendingRefStore");
              const { default: domainEntityStore } = await import("../core/discovery/DomainEntityStore");
```

### - [ ] Step 5: 运行测试 + tsc

```bash
npm test
npx tsc --noEmit
```

**Expected:** 全过。

### - [ ] Step 6: Commit

```bash
git add src/core/discovery/DomainEntityStore.ts src/modules/basic.ts test/domain-cleanup.spec.js
git commit -m "$(cat <<'EOF'
feat(discovery): clear parent_item_id on item delete + wire up

Add clearParentItemIds (UPDATE NULL preserving excerpt/title).
Integrate removeItemReferences + clearParentItemIds into item
delete cleanup chain.

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 6: SessionRepo.removeItemFromContext / removeCollectionFromContext

**Files:**
- Modify: `src/core/memory/chat/SessionRepo.ts`(新增两个 stateless 函数)
- Modify: `src/core/memory/ChatHistoryStore.ts`(暴露两个新方法,保持 facade 完整)
- Modify: `src/modules/basic.ts`(集成到 item & collection delete)
- Test: `test/chat-context-cleanup.spec.js`

### - [ ] Step 1: 写失败测试

创建 `test/chat-context-cleanup.spec.js`:

```javascript
/**
 * SessionRepo.removeItemFromContext / removeCollectionFromContext 测试
 *
 * 验证:从 chat_sessions.context JSON 中删除 itemId/paperItemId/collectionId 字段,
 * 保留 selectedText、customInstructions 等其他字段。对话消息、summary 完整保留。
 */
const expect = window.expect;

describe('SessionRepo context cleanup', function () {
  this.timeout(30000);

  const SOUL_ID = 'test-soul-cleanup';

  async function createSession(id, context) {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_chat_sessions
        (id, soul_id, title, created_at, updated_at, message_count, pinned, context, summary)
       VALUES (?, ?, 'Test', ?, ?, 0, 0, ?, NULL)`,
      [id, SOUL_ID, Date.now(), Date.now(), context ? JSON.stringify(context) : null],
    );
  }

  async function addMessage(sessionId, content) {
    const msgId = `msg_${sessionId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_chat_messages
        (id, session_id, soul_id, role, content, metadata, timestamp, created_at)
       VALUES (?, ?, ?, 'user', ?, NULL, ?, ?)`,
      [msgId, sessionId, SOUL_ID, content, Date.now(), Date.now()],
    );
  }

  async function getContext(sessionId) {
    const rows = await Zotero.DB.queryAsync(
      `SELECT context FROM leadero_chat_sessions WHERE id = ?`,
      [sessionId],
    );
    if (!rows[0]?.context) return null;
    return JSON.parse(rows[0].context);
  }

  async function getMessageCount(sessionId) {
    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS cnt FROM leadero_chat_messages WHERE session_id = ?`,
      [sessionId],
    );
    return rows[0].cnt;
  }

  beforeEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_chat_messages WHERE soul_id = ?`,
      [SOUL_ID],
    );
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_chat_sessions WHERE soul_id = ?`,
      [SOUL_ID],
    );
  });

  it('removeItemFromContext deletes itemId, preserves selectedText', async function () {
    await createSession('cleanup-test-1', {
      itemId: 44001,
      selectedText: 'important selection',
      customInstructions: 'be terse',
    });
    await addMessage('cleanup-test-1', 'hello');

    const { removeItemFromContext } = Zotero.Leadero.cleanup.SessionRepo;
    await removeItemFromContext([44001]);

    const ctx = await getContext('cleanup-test-1');
    expect(ctx, 'context still exists').to.exist;
    expect(ctx.itemId, 'itemId deleted').to.be.undefined;
    expect(ctx.selectedText, 'selectedText preserved').to.equal('important selection');
    expect(ctx.customInstructions, 'customInstructions preserved').to.equal('be terse');
    expect(await getMessageCount('cleanup-test-1'), 'messages preserved').to.equal(1);
  });

  it('removeItemFromContext deletes paperItemId', async function () {
    await createSession('cleanup-test-2', { paperItemId: 44002 });

    const { removeItemFromContext } = Zotero.Leadero.cleanup.SessionRepo;
    await removeItemFromContext([44002]);

    const ctx = await getContext('cleanup-test-2');
    expect(ctx.paperItemId, 'paperItemId deleted').to.be.undefined;
  });

  it('removeCollectionFromContext deletes collectionId', async function () {
    await createSession('cleanup-test-3', {
      collectionId: 33001,
      customInstructions: 'keep me',
    });

    const { removeCollectionFromContext } = Zotero.Leadero.cleanup.SessionRepo;
    await removeCollectionFromContext([33001]);

    const ctx = await getContext('cleanup-test-3');
    expect(ctx.collectionId, 'collectionId deleted').to.be.undefined;
    expect(ctx.customInstructions, 'customInstructions preserved').to.equal('keep me');
  });

  it('removes only matching fields, leaves other sessions untouched', async function () {
    await createSession('cleanup-test-4a', { itemId: 44003 });
    await createSession('cleanup-test-4b', { itemId: 44004 });

    const { removeItemFromContext } = Zotero.Leadero.cleanup.SessionRepo;
    await removeItemFromContext([44003]);

    const ctxA = await getContext('cleanup-test-4a');
    const ctxB = await getContext('cleanup-test-4b');
    expect(ctxA.itemId, 'A itemId deleted').to.be.undefined;
    expect(ctxB.itemId, 'B itemId untouched').to.equal(44004);
  });

  it('is a no-op when no context references the item', async function () {
    const { removeItemFromContext } = Zotero.Leadero.cleanup.SessionRepo;
    await removeItemFromContext([999999]); // no throw
  });

  it('handles corrupted context JSON gracefully', async function () {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_chat_sessions
        (id, soul_id, title, created_at, updated_at, message_count, pinned, context, summary)
       VALUES ('cleanup-test-corrupt', ?, 'Corrupt', ?, ?, 0, 0, '{bad json', NULL)`,
      [SOUL_ID, Date.now(), Date.now()],
    );

    const { removeItemFromContext } = Zotero.Leadero.cleanup.SessionRepo;
    await removeItemFromContext([44005]); // no throw

    const rows = await Zotero.DB.queryAsync(
      `SELECT context FROM leadero_chat_sessions WHERE id = 'cleanup-test-corrupt'`,
    );
    expect(rows[0].context, 'corrupt JSON untouched').to.equal('{bad json');
  });
});
```

### - [ ] Step 2: 运行测试,验证失败

```bash
npm test
```

**Expected:** 失败,`SessionRepo.removeItemFromContext is not a function`。

### - [ ] Step 3: 实现 SessionRepo 两个函数

修改 `src/core/memory/chat/SessionRepo.ts`,在文件末尾(最后一个 `export` 函数后)新增:

```typescript
// ─── Item/Collection delete cleanup ────────────────────────────────
//
// When a Zotero item or collection is deleted, scrub its ID from chat
// session context JSON. We delete only the specific field(s) — context
// as a whole is preserved (selectedText, customInstructions, etc.).
//
// Strategy:
//   1. Use LIKE to find candidate rows (cheap prefilter on TEXT column)
//   2. Application-layer JSON parse + delete specific field
//   3. UPDATE only changed rows
//   4. Corrupted JSON rows are skipped (we don't try to fix user data)

const CONTEXT_ITEM_FIELDS = ['itemId', 'paperItemId'] as const;
const CONTEXT_COLLECTION_FIELDS = ['collectionId'] as const;

/**
 * Remove any of the given item IDs from chat session context.
 * Deletes `itemId` and `paperItemId` fields if they match.
 */
export async function removeItemFromContext(itemIds: number[]): Promise<void> {
  if (itemIds.length === 0) return;
  await _scrubContextFields(itemIds, CONTEXT_ITEM_FIELDS);
}

/**
 * Remove any of the given collection IDs from chat session context.
 * Deletes `collectionId` field if it matches.
 */
export async function removeCollectionFromContext(collectionIds: number[]): Promise<void> {
  if (collectionIds.length === 0) return;
  await _scrubContextFields(collectionIds, CONTEXT_COLLECTION_FIELDS);
}

async function _scrubContextFields(
  ids: number[],
  fields: readonly string[],
): Promise<void> {
  try {
    const idSet = new Set(ids);
    const updates: Array<{ id: string; newContext: string | null }> = [];

    // Fetch candidate rows. Each id gets its own LIKE clause — alternative
    // is one LIKE per field, but field-name LIKE patterns are looser.
    // For typical small batches (1-10 items), this is fine.
    for (const field of fields) {
      const likePatterns = ids.map((id) => `%"${field}":${id}%`);
      if (likePatterns.length === 0) continue;
      // Use OR across ids for this field
      const whereClause = likePatterns.map(() => `context LIKE ?`).join(' OR ');
      const rows = (await Zotero.DB.queryAsync(
        `SELECT id, context FROM leadero_chat_sessions WHERE ${whereClause}`,
        likePatterns,
      )) as Array<{ id: string; context: string | null }>;

      for (const row of rows) {
        if (!row.context) continue;
        try {
          const ctx = JSON.parse(row.context);
          if (!ctx || typeof ctx !== 'object') continue;
          let changed = false;
          for (const f of fields) {
            if (ctx[f] !== undefined && idSet.has(ctx[f])) {
              delete ctx[f];
              changed = true;
            }
          }
          if (changed) {
            // Avoid duplicate updates for same row across field iterations
            if (!updates.find((u) => u.id === row.id)) {
              const remaining = Object.keys(ctx).length;
              updates.push({
                id: row.id,
                newContext: remaining > 0 ? JSON.stringify(ctx) : null,
              });
            }
          }
        } catch {
          // Corrupted JSON — skip
        }
      }
    }

    if (updates.length === 0) return;

    await Zotero.DB.executeTransaction(async () => {
      for (const u of updates) {
        await Zotero.DB.queryAsync(
          `UPDATE leadero_chat_sessions SET context = ? WHERE id = ?`,
          [u.newContext, u.id],
        );
      }
    });
  } catch (e) {
    Zotero.debug(`[Leadero] SessionRepo._scrubContextFields failed: ${e}`);
  }
}
```

### - [ ] Step 4: 在 ChatHistoryStore facade 暴露

修改 `src/core/memory/ChatHistoryStore.ts`,在合适位置(例如 `clearAllHistory` 之后,约第 372 行)新增两个方法:

```typescript
  /**
   * Remove given item IDs from all chat session context JSON.
   * Called by item-delete cleanup. See SessionRepo.removeItemFromContext.
   */
  async removeItemFromContext(itemIds: number[]): Promise<void> {
    return SessionRepo.removeItemFromContext(itemIds);
  }

  /**
   * Remove given collection IDs from all chat session context JSON.
   * Called by collection-delete cleanup.
   */
  async removeCollectionFromContext(collectionIds: number[]): Promise<void> {
    return SessionRepo.removeCollectionFromContext(collectionIds);
  }
```

确认 `SessionRepo` 已在 ChatHistoryStore.ts 顶部导入(第 29 行已有 `import * as SessionRepo from "./chat/SessionRepo";`)。

### - [ ] Step 5: 集成到 basic.ts

修改 `src/modules/basic.ts`:

**Item delete**(Promise.allSettled 内,第 86-94 行区域):
- 添加 import:`const { removeItemFromContext } = await import("../core/memory/chat/SessionRepo");`
- 添加调用:`removeItemFromContext(itemIDs),`

完整 Promise.allSettled 应为:
```typescript
              await Promise.allSettled([
                ...itemIDs.map((id) => embeddingStore.deleteEmbeddingsByItemId(id).catch(() => {})),
                ...itemIDs.map((id) => readingProgress.deleteEntry(id).catch(() => {})),
                tokenUsageStore.clearItemIds(itemIDs),
                readingTimeStore.clearItemIds(itemIDs),
                brainStore.cleanupForItems(itemIDs),
                ...itemIDs.map((id) => noteLinker.deleteLinksForItem(id).catch(() => {})),
                ...itemIDs.map((id) => pendingRefStore.deleteBySourceItemId(id).catch(() => {})),
                domainEntityStore.removeItemReferences(itemIDs),
                domainEntityStore.clearParentItemIds(itemIDs),
                removeItemFromContext(itemIDs),
              ]);
```

**Collection delete**(第 134-152 行):
- 添加 import:`const { removeCollectionFromContext } = await import("../core/memory/chat/SessionRepo");`
- 修改 Promise.allSettled:

```typescript
              await Promise.allSettled([
                tokenUsageStore.clearCollectionIds(collectionIDs),
                readingTimeStore.clearCollectionIds(collectionIDs),
                removeCollectionFromContext(collectionIDs),
              ]);
```

### - [ ] Step 6: 运行测试 + tsc

```bash
npm test
npx tsc --noEmit
```

**Expected:** 全过。

### - [ ] Step 7: Commit

```bash
git add src/core/memory/chat/SessionRepo.ts src/core/memory/ChatHistoryStore.ts src/modules/basic.ts test/chat-context-cleanup.spec.js
git commit -m "$(cat <<'EOF'
feat(chat): clean itemID/collectionID from chat session context

Add removeItemFromContext / removeCollectionFromContext to scrub
dangling references from chat_sessions.context JSON on Zotero
item/collection delete. Preserves selectedText, customInstructions,
and all messages.

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 7: End-to-end integration test

**Files:**
- Test: `test/orphan-cleanup-e2e.spec.js`(新建,综合验证所有清理逻辑在真实 Zotero delete 触发下生效)

### - [ ] Step 1: 写 E2E 测试

创建 `test/orphan-cleanup-e2e.spec.js`:

```javascript
/**
 * 端到端测试:Zotero item delete 触发的完整清理链路
 *
 * 这是 spec 第 7 节"集成测试(端到端)"的实现。
 * 验证所有清理在真实 Notifier 触发下生效,而非直接调用 API。
 */
const expect = window.expect;
const assert = window.assert;

describe('Orphan cleanup E2E (Zotero item erase)', function () {
  this.timeout(120000); // erase + notifier processing can be slow

  let parentItem = null;
  let noteItem = null;

  beforeEach(async function () {
    // Create parent + child note
    parentItem = new Zotero.Item('journalArticle');
    parentItem.setField('title', 'E2E Test Parent');
    parentItem.setField('DOI', '10.0000/e2e-test');
    await parentItem.saveTx();
    assert(parentItem.id, 'parent created');

    noteItem = new Zotero.Item('note');
    noteItem.parentID = parentItem.id;
    noteItem.setNote('<p>original content</p>');
    await noteItem.saveTx();
  });

  async function waitForNotifier(timeoutMs = 5000) {
    // Notifier dispatches async; give cleanup IIFEs time to run.
    // Empirically 1s is enough; pad to 5s for slow CI.
    await new Promise((resolve) => setTimeout(resolve, timeoutMs));
  }

  it('clears all orphan references after Zotero.Items.eraseTx', async function () {
    const itemId = parentItem.id;
    const noteId = noteItem.id;

    // ── Inject Leadero data referencing this item ──
    // 1. Domain entity + evidence
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO leadero_domains (id, name, status, created_at, updated_at)
       VALUES ('e2e-domain', 'E2E Domain', 'active', ?, ?)`,
      [Date.now(), Date.now()],
    );
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO leadero_domain_entities
        (entity_type, name, domain_id, domain_name, description, related_item_ids,
         confidence, mention_count, is_in_library, source, created_at, updated_at)
       VALUES ('concept', 'E2E Concept', 'e2e-domain', 'E2E Domain', 'desc',
               ?, 0.8, 1, 0, 'ai', ?, ?)`,
      [JSON.stringify([itemId]), Date.now(), Date.now()],
    );
    const entityRows = await Zotero.DB.queryAsync(
      `SELECT id FROM leadero_domain_entities WHERE name = 'E2E Concept' AND domain_id = 'e2e-domain'`,
    );
    const entityId = entityRows[0].id;
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_entity_evidence
        (entity_id, domain_id, evidence_type, source, title, note_id, parent_item_id,
         excerpt, confidence, mining_run_id, created_at)
       VALUES (?, 'e2e-domain', 'quote', 'e2e', 'E2E Title', NULL, ?, 'E2E Excerpt', 'medium', NULL, ?)`,
      [entityId, itemId, Date.now()],
    );

    // 2. Chat session with context.itemId
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_chat_sessions
        (id, soul_id, title, created_at, updated_at, message_count, pinned, context, summary)
       VALUES ('e2e-session', 'e2e-soul', 'E2E', ?, ?, 0, 0, ?, NULL)`,
      [Date.now(), Date.now(), JSON.stringify({ itemId: itemId, selectedText: 'sel' })],
    );

    // 3. Token usage + Reading time
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_token_usage
        (feature, model_id, prompt_tokens, completion_tokens, total_tokens,
         cache_read_tokens, cache_write_tokens, reasoning_tokens, is_estimated,
         session_id, soul_id, item_id, collection_id, created_at)
       VALUES ('e2e', 'e2e-model', 10, 20, 30, 0, 0, 0, 0, NULL, NULL, ?, NULL, ?)`,
      [itemId, Date.now()],
    );
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_reading_time
        (item_id, collection_id, duration_minutes, started_at, recorded_at)
       VALUES (?, NULL, 42, ?, ?)`,
      [itemId, Date.now() - 60000, Date.now()],
    );

    // 4. Note version (will become orphan after erase — note gets deleted too)
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_note_versions
        (note_id, content, source, tool_name, session_id, created_at)
       VALUES (?, 'version snapshot', 'ai', 'e2e', NULL, ?)`,
      [noteId, Date.now()],
    );

    // ── Capture pre-erase stats ──
    const tokenBefore = (await Zotero.DB.queryAsync(
      `SELECT COALESCE(SUM(total_tokens), 0) AS t FROM leadero_token_usage WHERE feature = 'e2e'`,
    ))[0].t;
    const readingBefore = (await Zotero.DB.queryAsync(
      `SELECT COALESCE(SUM(duration_minutes), 0) AS t FROM leadero_reading_time WHERE item_id = ? OR item_id IS NULL`,
      [itemId],
    ))[0].t;
    expect(tokenBefore, 'token before = 30').to.equal(30);
    expect(readingBefore, 'reading before = 42').to.equal(42);

    // ── Trigger real Zotero erase ──
    await parentItem.eraseTx();
    await waitForNotifier();

    // ── Assertions ──
    // 1. Domain entity: related_item_ids empty → NULL, row preserved
    const ent = (await Zotero.DB.queryAsync(
      `SELECT related_item_ids, description FROM leadero_domain_entities
       WHERE id = ?`,
      [entityId],
    ))[0];
    expect(ent, 'entity row preserved').to.exist;
    expect(ent.related_item_ids, 'related_item_ids NULL').to.be.null;
    expect(ent.description, 'description preserved').to.equal('desc');

    // 2. Evidence: parent_item_id NULL, excerpt preserved
    const ev = (await Zotero.DB.queryAsync(
      `SELECT parent_item_id, excerpt, title FROM leadero_entity_evidence WHERE entity_id = ?`,
      [entityId],
    ))[0];
    expect(ev.parent_item_id, 'evidence parent NULL').to.be.null;
    expect(ev.excerpt, 'excerpt preserved').to.equal('E2E Excerpt');

    // 3. Chat context: itemId deleted, selectedText preserved
    const sess = (await Zotero.DB.queryAsync(
      `SELECT context FROM leadero_chat_sessions WHERE id = 'e2e-session'`,
    ))[0];
    const ctx = JSON.parse(sess.context);
    expect(ctx.itemId, 'context itemId deleted').to.be.undefined;
    expect(ctx.selectedText, 'selectedText preserved').to.equal('sel');

    // 4. Token usage: row preserved, item_id NULL, total unchanged
    const tok = (await Zotero.DB.queryAsync(
      `SELECT item_id, total_tokens FROM leadero_token_usage WHERE feature = 'e2e'`,
    ))[0];
    expect(tok, 'token row preserved').to.exist;
    expect(tok.item_id, 'token item_id NULL').to.be.null;
    expect(tok.total_tokens, 'total_tokens preserved').to.equal(30);

    // 5. Reading time: row preserved, item_id NULL, duration preserved
    const rt = (await Zotero.DB.queryAsync(
      `SELECT item_id, duration_minutes FROM leadero_reading_time
       WHERE duration_minutes = 42`,
    ))[0];
    expect(rt, 'reading row preserved').to.exist;
    expect(rt.item_id, 'reading item_id NULL').to.be.null;
    expect(rt.duration_minutes, 'duration preserved').to.equal(42);

    // 6. Note version: orphan swept (noteId no longer in itemNotes)
    const orphanCount = (await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS c FROM leadero_note_versions
       WHERE note_id NOT IN (SELECT itemID FROM itemNotes)`,
    ))[0].c;
    expect(orphanCount, 'no orphan note versions').to.equal(0);
  });

  it('does NOT clean up on Zotero.Items.trash (delete-only policy)', async function () {
    const itemId = parentItem.id;

    // Inject minimal reference
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_token_usage
        (feature, model_id, prompt_tokens, completion_tokens, total_tokens,
         cache_read_tokens, cache_write_tokens, reasoning_tokens, is_estimated,
         session_id, soul_id, item_id, collection_id, created_at)
       VALUES ('e2e-trash', 'e2e-model', 0, 0, 1, 0, 0, 0, 0, NULL, NULL, ?, NULL, ?)`,
      [itemId, Date.now()],
    );

    // Trash (not erase)
    await Zotero.Items.trash([itemId]);
    await waitForNotifier();

    // item_id should still be intact (not cleared) because we only listen to delete
    const rows = await Zotero.DB.queryAsync(
      `SELECT item_id FROM leadero_token_usage WHERE feature = 'e2e-trash'`,
    );
    expect(rows[0].item_id, 'item_id still set after trash').to.equal(itemId);

    // Cleanup: actually erase the trashed item to avoid polluting other tests
    await parentItem.eraseTx();
    await waitForNotifier();
  });

  after(async function () {
    // Clean up test data
    try {
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_entity_evidence WHERE domain_id = 'e2e-domain'`,
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_domain_entities WHERE domain_id = 'e2e-domain'`,
      );
      await Zotero.DB.queryAsync(`DELETE FROM leadero_domains WHERE id = 'e2e-domain'`);
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_chat_sessions WHERE id = 'e2e-session'`,
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_token_usage WHERE feature LIKE 'e2e%'`,
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_reading_time WHERE duration_minutes = 42`,
      );
    } catch { /* best effort */ }
  });
});
```

### - [ ] Step 2: 运行测试,验证通过

```bash
npm test
```

**Expected:** 所有测试通过,包括之前的 6 个 task 的测试 + E2E。

**如果 E2E 失败,常见原因排查:**
- `related_item_ids` 仍含 itemId → `removeItemReferences` 未集成到 basic.ts
- `parent_item_id` 非 NULL → `clearParentItemIds` 未集成
- `context.itemId` 仍存在 → `removeItemFromContext` 未集成
- token row 被删 → 误用 `deleteByItemIds`(应该是 `clearItemIds`)
- 孤儿 note version 仍存在 → orphan sweep 未在 basic.ts 中调用

### - [ ] Step 3: tsc 最终检查

```bash
npx tsc --noEmit
```

**Expected:** 无错。

### - [ ] Step 4: Commit

```bash
git add test/orphan-cleanup-e2e.spec.js
git commit -m "$(cat <<'EOF'
✅ test(cleanup): end-to-end validation of orphan cleanup chain

Verifies all cleanup logic fires correctly under real Zotero
Notifier dispatch (not direct API calls):
- Domain entity related_item_ids cleared
- Entity evidence parent_item_id cleared
- Chat context itemId scrubbed
- Token/Reading rows preserved (UPDATE NULL, not DELETE)
- Note version orphans swept

Also confirms trash-only policy (no cleanup on Zotero.Items.trash).

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 8: Final verification & build

**Files:** 无修改,仅验证。

### - [ ] Step 1: 完整跑测试套件

```bash
npm test
```

**Expected:** 所有测试通过(包括之前 task 的单元测试 + E2E + 任何现有测试不回归)。

### - [ ] Step 2: tsc 完整检查

```bash
npx tsc --noEmit
```

**Expected:** 无错。

### - [ ] Step 3: 完整 build

```bash
npm run build
```

**Expected:** build 成功。如果失败,排查是否因为：
- `deleteByItemIds` / `deleteByCollectionIds` 在其他地方仍有引用（应该只在 basic.ts）
- 新方法的类型签名问题

### - [ ] Step 4: 检查 git log 确认提交顺序

```bash
git log --oneline -10
```

**Expected:** 看到 7 个新 commit，按 task 顺序排列，每个 commit 自包含。

### - [ ] Step 5: 独立审核（CLAUDE.md 要求）

派发子 agent 审核代码（不是同一 agent）：

```bash
# 派发审核任务，确认：
# 1. 没有遗漏的 deleteByItemIds 调用点
# 2. schema 迁移逻辑在边界情况下正确（fresh install, 已有 v1 数据）
# 3. orphan sweep SQL 性能可接受
# 4. 没有破坏现有清理逻辑（brain/embedding/chunks 等）
```

审核 Agent prompt（供派发参考）：

```
审核 Leadero 的孤儿清理实施：
1. 检查 src/modules/basic.ts 是否正确集成所有清理方法
2. 检查 src/core/ai/TokenUsageStore.ts 和 src/core/reading/ReadingTimeStore.ts
   是否完全替换了 deleteByItemIds（不应再有物理 DELETE）
3. 检查 src/core/reading/ReadingTimeStore.ts schema 迁移在以下场景正确：
   - fresh install（直接建 v2 表）
   - 已有 v1 数据的迁移
4. 检查 src/core/discovery/DomainEntityStore.ts 两个新方法是否符合
   AcademicBrainStore.cleanupForItems 的模式
5. 检查 src/core/memory/chat/SessionRepo.ts 是否正确处理：
   - 单字段 context
   - 多字段 context
   - 损坏 JSON
   - 同一 itemID 在多个 session 中
6. 报告任何遗漏、潜在 bug、性能问题

不要修改代码，只做分析。
```

### - [ ] Step 6: 修订并 commit（如有审核反馈）

根据审核反馈修订，每个修订独立 commit。无反馈则跳过。

---

## 完成标准

所有以下条件满足才算完成：

- [ ] 7 个 task 的所有 step 完成
- [ ] `npm test` 全过（新测试 + 现有测试无回归）
- [ ] `npx tsc --noEmit` 无错
- [ ] `npm run build` 成功
- [ ] 独立审核通过
- [ ] git log 显示清晰的 task-by-task 提交历史

## 完成后

更新 `memory/bug-history.md`，新增条目记录这次修复的根因（Notifier 时序竞争）和方案（清理指针保留内容）。这是 Leadero 的反复踩坑模式，值得记录。

如果用户反馈"已删除条目"分桶提示需要在 UI 显示（spec 决策点 2），单独 brainstorm 新 spec，不在本计划范围内。
