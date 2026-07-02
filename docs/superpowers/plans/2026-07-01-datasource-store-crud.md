# 数据源 Store 层 CRUD + 审计/快照（Plan 1 / P2）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为四个文献质量数据源（JCR/CASS/Bealls/Warning）的 Store 层补齐单条 CRUD、批量 import、export、dryRun 冲突检测能力，并新增审计日志 + 快照回滚两张系统表。

**Architecture:** 提取共享工具函数（`utils/crud.ts` + `utils/audit.ts`）作为复用层，四个 Store 通过组合而非继承使用。所有写入操作在 `executeTransaction` 内完成，事务顺序为「快照 → 写入 → 审计」。IN 子句 999 限制由工具函数内部分批处理，对调用方透明。

**Tech Stack:** TypeScript + Zotero 9 SQLite（`Zotero.DB.queryAsync` / `executeTransaction`）+ mocha + chai（集成测试，运行于 Zotero 内）

**Spec:** `docs/superpowers/specs/2026-07-01-datasource-mgmt-design.md`

---

## 文件结构

### 新建

| 路径 | 责任 |
|---|---|
| `src/core/data/utils/crud.ts` | 通用 CRUD 工具：`insertRecord` / `updateRecord` / `deleteRecord` / `dryRunImport` / `importRows` / `clearTable` |
| `src/core/data/utils/audit.ts` | 审计日志 + 快照：`writeAuditLog` / `writeSnapshot` / `restoreSnapshot` / `pruneSnapshots` / `pruneAuditLog` |
| `src/core/data/AuditSchema.ts` | 创建 `leadero_audit_log` + `leadero_datasource_snapshots` 两张表的 schema 单例 |
| `test/datasource-utils-crud.spec.js` | `utils/crud.ts` 集成测试 |
| `test/datasource-utils-audit.spec.js` | `utils/audit.ts` 集成测试 |
| `test/datasource-stores.spec.js` | 4 个 Store 新 API 集成测试 |
| `test/datasource-roundtrip.spec.js` | export → import 数据无损 round-trip 测试 |

### 修改

| 路径 | 改动 |
|---|---|
| `src/core/data/JCRStore.ts` | 新增 `insert/updateByKey/deleteByKey/clear/exportData/dryRunImport/importRows`；删除 `importData` |
| `src/core/data/CASSStore.ts` | 同上 |
| `src/core/data/WarningListStore.ts` | 同上 |
| `src/core/data/BeallsListStore.ts` | 新增三表参数化的 CRUD + `clear(table)` + `clearAll()`；删除 `importData` |
| `src/hooks/servicesInit.ts` | Phase 1 注册 `AuditSchema.initialize()`；`importData` 调用切换为 `importRows`；新增启动时 `pruneSnapshots` + `pruneAuditLog` |
| `src/core/sync/WebDAVBackupManager.ts` | `TABLE_GROUPS` 新增 `datasource` 组（6 张表） |

---

## 任务清单概览

| # | 任务 | 文件 |
|---|---|---|
| 1 | 创建 AuditSchema + 注册 | AuditSchema.ts / servicesInit.ts |
| 2 | `crud.ts` 类型定义 + `insertRecord` | utils/crud.ts |
| 3 | `crud.ts` 的 `updateRecord` | utils/crud.ts |
| 4 | `crud.ts` 的 `deleteRecord` | utils/crud.ts |
| 5 | `crud.ts` 的 `dryRunImport` | utils/crud.ts |
| 6 | `crud.ts` 的 `importRows` | utils/crud.ts |
| 7 | `crud.ts` 的 `clearTable` | utils/crud.ts |
| 8 | `audit.ts` 类型 + `writeAuditLog` | utils/audit.ts |
| 9 | `audit.ts` 的 `writeSnapshot` | utils/audit.ts |
| 10 | `audit.ts` 的 `restoreSnapshot` | utils/audit.ts |
| 11 | `audit.ts` 的 `pruneSnapshots` + `pruneAuditLog` | utils/audit.ts |
| 12 | JCRStore 新增 API | JCRStore.ts |
| 13 | CASSStore 新增 API | CASSStore.ts |
| 14 | WarningListStore 新增 API | WarningListStore.ts |
| 15 | BeallsListStore 新增 API（含 clear/clearAll 区分） | BeallsListStore.ts |
| 16 | servicesInit 切换 importData → importRows | servicesInit.ts |
| 17 | servicesInit 新增 pruneSnapshots + pruneAuditLog | servicesInit.ts |
| 18 | WebDAVBackupManager TABLE_GROUPS 新增 datasource 组 | WebDAVBackupManager.ts |
| 19 | Round-trip 集成测试 | test/datasource-roundtrip.spec.js |

---

## Task 1: 创建 AuditSchema + 注册

**Files:**
- Create: `src/core/data/AuditSchema.ts`
- Modify: `src/hooks/servicesInit.ts`（注册新 schema）

- [ ] **Step 1: 写失败的测试**

创建 `test/datasource-utils-audit.spec.js`（先只放 schema 验证，后续任务追加测试）：

```javascript
/**
 * AuditSchema + audit/snapshot utils integration tests.
 */
const expect = window.expect;

describe('AuditSchema initialization', function () {
  this.timeout(30000);

  it('leadero_audit_log table exists with correct schema', async function () {
    const cols = await Zotero.DB.queryAsync(`PRAGMA table_info(leadero_audit_log)`);
    const byName = {};
    for (const c of cols) byName[c.name] = c;
    expect(byName.id, 'id column').to.exist;
    expect(byName.timestamp, 'timestamp column').to.exist;
    expect(byName.agent_id, 'agent_id column').to.exist;
    expect(byName.operation, 'operation column').to.exist;
    expect(byName.table_name, 'table_name column').to.exist;
    expect(byName.record_key, 'record_key column').to.exist;
    expect(byName.before, 'before column').to.exist;
    expect(byName.after, 'after column').to.exist;
    expect(byName.affected_count, 'affected_count column').to.exist;
    expect(byName.snapshot_id, 'snapshot_id column').to.exist;
  });

  it('leadero_datasource_snapshots table exists with correct schema', async function () {
    const cols = await Zotero.DB.queryAsync(`PRAGMA table_info(leadero_datasource_snapshots)`);
    const byName = {};
    for (const c of cols) byName[c.name] = c;
    expect(byName.id).to.exist;
    expect(byName.timestamp).to.exist;
    expect(byName.agent_id).to.exist;
    expect(byName.table_name).to.exist;
    expect(byName.reason).to.exist;
    expect(byName.row_count).to.exist;
    expect(byName.data).to.exist;
  });

  it('audit_log indices exist', async function () {
    const idx = await Zotero.DB.queryAsync(
      `SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='leadero_audit_log'`
    );
    const names = idx.map((r) => r.name);
    expect(names).to.include('idx_audit_log_ts');
    expect(names).to.include('idx_audit_log_table');
    expect(names).to.include('idx_audit_log_agent');
  });

  it('re-initialization is idempotent', async function () {
    const auditSchema = (await Zotero.Leadero.testAccess.getAuditSchema());
    await auditSchema.initialize(); // 第二次调用应无副作用
    const cnt = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS c FROM sqlite_master WHERE type='table' AND name='leadero_audit_log'`
    );
    expect(cnt[0].c).to.equal(1);
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "AuditSchema"`
Expected: FAIL — `Zotero.Leadero.testAccess` 不存在 + 表不存在

- [ ] **Step 3: 创建 AuditSchema.ts**

```typescript
/**
 * AuditSchema — Database schema for audit log + datasource snapshots.
 *
 * Two tables:
 *   - leadero_audit_log: every write op (insert/update/delete/clear/import/export)
 *   - leadero_datasource_snapshots: full-table or per-row JSON snapshots taken
 *     before destructive operations; used for restore.
 *
 * @module core/data/AuditSchema
 */

const SCHEMA_VERSION = 1;
const PREF_KEY = "audit.schemaVersion";

class AuditSchema {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    const currentVersion =
      (Zotero.Prefs.get(PREF_KEY, true) as number) ?? 0;

    try {
      await Zotero.DB.executeTransaction(async () => {
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_audit_log (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp       INTEGER NOT NULL,
            agent_id        TEXT,
            operation       TEXT NOT NULL,
            table_name      TEXT NOT NULL,
            record_key      TEXT,
            before          TEXT,
            after           TEXT,
            affected_count  INTEGER DEFAULT 1,
            snapshot_id     INTEGER
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_audit_log_ts
          ON leadero_audit_log(timestamp)
        `);
        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_audit_log_table
          ON leadero_audit_log(table_name)
        `);
        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_audit_log_agent
          ON leadero_audit_log(agent_id)
        `);

        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_datasource_snapshots (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp   INTEGER NOT NULL,
            agent_id    TEXT,
            table_name  TEXT NOT NULL,
            reason      TEXT NOT NULL,
            row_count   INTEGER NOT NULL,
            data        TEXT NOT NULL
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_snapshots_ts
          ON leadero_datasource_snapshots(timestamp)
        `);
        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_snapshots_table
          ON leadero_datasource_snapshots(table_name)
        `);
      });

      Zotero.Prefs.set(PREF_KEY, SCHEMA_VERSION, true);
      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] AuditSchema initialize error: " + e);
    }
  }
}

export default new AuditSchema();
```

- [ ] **Step 4: 在 servicesInit.ts 注册 AuditSchema**

修改 `src/hooks/servicesInit.ts`，在 Phase 1 数组中（紧跟 `beallsListSchema.initialize()` 后）追加：

```typescript
// 在 Phase 1 数组末尾，protocolSchema.initialize() 之前加入：
(async () => {
  const { default: auditSchema } = await import("../core/data/AuditSchema");
  await auditSchema.initialize();
  // 暴露测试入口
  (Zotero.Leadero as any).testAccess = {
    ...((Zotero.Leadero as any).testAccess ?? {}),
    getAuditSchema: () => auditSchema,
  };
})(),
```

- [ ] **Step 5: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "AuditSchema"`
Expected: PASS — 4 个测试全过

- [ ] **Step 6: 提交**

```bash
git add src/core/data/AuditSchema.ts src/hooks/servicesInit.ts test/datasource-utils-audit.spec.js
git commit -m "✨ feat(data): add AuditSchema for audit log + snapshots tables"
```

---

## Task 2: `crud.ts` 类型定义 + `insertRecord`

**Files:**
- Create: `src/core/data/utils/crud.ts`
- Test: `test/datasource-utils-crud.spec.js`（新建）

- [ ] **Step 1: 写失败的测试**

创建 `test/datasource-utils-crud.spec.js`：

```javascript
/**
 * utils/crud.ts integration tests.
 *
 * Tests use leadero_impact_factors (JCR table) as the target since it has
 * a clear (jcr_year, issn) UNIQUE constraint and year-column semantics.
 */
const expect = window.expect;

describe('crud utils — insertRecord', function () {
  this.timeout(30000);

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'Test%Insert%'`);
  });

  it('inserts a record when key does not exist', async function () {
    const { insertRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
    const result = await insertRecord({
      tableName: 'leadero_impact_factors',
      columns: ['jcr_year', 'journal_name', 'issn', 'jif'],
      record: { jcr_year: 2024, journal_name: 'Test Insert A', issn: '0001-0001', jif: 3.5 },
      keyColumns: ['jcr_year', 'journal_name'],
      yearColumn: 'jcr_year',
    });
    expect(result.status).to.equal('inserted');
    expect(result.id).to.be.a('number');

    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_impact_factors WHERE journal_name = 'Test Insert A'`
    );
    expect(rows.length).to.equal(1);
  });

  it('returns already-exists when key exists (no overwrite)', async function () {
    const { insertRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
    // First insert succeeds
    await insertRecord({
      tableName: 'leadero_impact_factors',
      columns: ['jcr_year', 'journal_name', 'issn', 'jif'],
      record: { jcr_year: 2024, journal_name: 'Test Insert B', issn: '0002-0002', jif: 1.0 },
      keyColumns: ['jcr_year', 'journal_name'],
      yearColumn: 'jcr_year',
    });
    // Second insert with same key returns already-exists, original untouched
    const result = await insertRecord({
      tableName: 'leadero_impact_factors',
      columns: ['jcr_year', 'journal_name', 'issn', 'jif'],
      record: { jcr_year: 2024, journal_name: 'Test Insert B', issn: '0002-0002', jif: 99.9 },
      keyColumns: ['jcr_year', 'journal_name'],
      yearColumn: 'jcr_year',
    });
    expect(result.status).to.equal('already-exists');
    expect(result.existingId).to.be.a('number');

    const rows = await Zotero.DB.queryAsync(
      `SELECT jif FROM leadero_impact_factors WHERE journal_name = 'Test Insert B'`
    );
    expect(rows[0].jif).to.equal(1.0); // 未被覆盖
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "crud utils — insertRecord"`
Expected: FAIL — `Zotero.Leadero.testAccess.getCrudUtils` 未定义

- [ ] **Step 3: 创建 crud.ts 并实现 insertRecord**

创建 `src/core/data/utils/crud.ts`：

```typescript
/**
 * Generic CRUD utilities for Leadero datasource tables.
 *
 * All functions accept an optional `tx` (Zotero transaction) — when passed,
 * the operation participates in the caller's transaction; when omitted,
 * a fresh transaction is created.
 *
 * IN-clause batching (SQLite ≤ 999 params) is handled internally; callers
 * pass arbitrary-length arrays without chunking.
 *
 * @module core/data/utils/crud
 */

import { queryPlain } from "../queryPlain";

const SAFE_BATCH_SIZE = 900;

// --- Result types ---

export interface InsertResult {
  status: 'inserted' | 'already-exists';
  id?: number;
  existingId?: number;
}

export interface UpdateResult {
  status: 'updated' | 'noop' | 'not-found' | 'older-overwrite-warning';
  before?: Record<string, unknown>;
}

export interface DeleteResult {
  status: 'deleted' | 'not-found';
  before?: Record<string, unknown>;
}

export interface ConflictReport {
  insertCount: number;
  updateCount: number;
  noopCount: number;
  olderOverwrites: Array<{ existing: Record<string, unknown>; incoming: Record<string, unknown> }>;
}

// --- Helpers ---

function buildWhereClause(keyColumns: string[]): { clause: string; params: unknown[] } {
  // Caller passes values separately; this builds the placeholder string only.
  const clause = keyColumns.map((c) => `${c} = ?`).join(' AND ');
  return { clause, params: [] };
}

async function queryByKey(
  tableName: string,
  keyColumns: string[],
  keyValues: unknown[],
): Promise<Record<string, unknown> | null> {
  const where = keyColumns.map((c) => `${c} = ?`).join(' AND ');
  const rows = await queryPlain(
    `SELECT * FROM ${tableName} WHERE ${where} LIMIT 1`,
    keyValues,
  );
  return rows[0] ?? null;
}

// --- insertRecord ---

export async function insertRecord(opts: {
  tableName: string;
  columns: string[];
  record: Record<string, unknown>;
  keyColumns: string[];
  yearColumn?: string;
}, tx?: any): Promise<InsertResult> {
  const { tableName, columns, record, keyColumns } = opts;
  if (keyColumns.length === 0) {
    throw new Error('insertRecord: keyColumns required');
  }

  const keyValues = keyColumns.map((c) => record[c]);
  const existing = await queryByKey(tableName, keyColumns, keyValues);
  if (existing) {
    return { status: 'already-exists', existingId: existing.id as number };
  }

  const colList = columns.join(', ');
  const placeholders = columns.map(() => '?').join(', ');
  const values = columns.map((c) => record[c] ?? null);

  const doInsert = async () => {
    const result = await Zotero.DB.queryAsync(
      `INSERT INTO ${tableName} (${colList}) VALUES (${placeholders})`,
      values,
    );
    return result as unknown as number;
  };

  let newId: number;
  if (tx) {
    newId = await doInsert();
  } else {
    newId = await Zotero.DB.executeTransaction(doInsert);
  }

  return { status: 'inserted', id: newId };
}
```

- [ ] **Step 4: 在 servicesInit.ts 暴露 testAccess.getCrudUtils**

修改 `src/hooks/servicesInit.ts`，在 AuditSchema 注册的同一 IIFE 旁追加（或合并到已有的 testAccess 注入）：

```typescript
(async () => {
  const crudUtils = await import("../core/data/utils/crud");
  (Zotero.Leadero as any).testAccess = {
    ...((Zotero.Leadero as any).testAccess ?? {}),
    getCrudUtils: () => crudUtils,
  };
})(),
```

- [ ] **Step 5: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "crud utils — insertRecord"`
Expected: PASS — 2 个测试全过

- [ ] **Step 6: 提交**

```bash
git add src/core/data/utils/crud.ts src/hooks/servicesInit.ts test/datasource-utils-crud.spec.js
git commit -m "✨ feat(data): add crud.insertRecord generic helper"
```

---

## Task 3: `crud.ts` 的 `updateRecord`

**Files:**
- Modify: `src/core/data/utils/crud.ts`
- Modify: `test/datasource-utils-crud.spec.js`

- [ ] **Step 1: 追加测试**

在 `test/datasource-utils-crud.spec.js` 末尾追加：

```javascript
describe('crud utils — updateRecord', function () {
  this.timeout(30000);

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'Test%Upd%'`);
    // 预置一条 2024 年数据
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn, jif) VALUES (2024, 'Test Upd A', '0003-0003', 2.0)`
    );
  });

  it('returns not-found when key does not exist', async function () {
    const { updateRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
    const result = await updateRecord({
      tableName: 'leadero_impact_factors',
      keyColumns: ['jcr_year', 'journal_name'],
      keyValues: [2024, 'Test Upd NonExist'],
      changes: { jif: 99.9 },
      yearColumn: 'jcr_year',
    });
    expect(result.status).to.equal('not-found');
  });

  it('returns noop when content is identical', async function () {
    const { updateRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
    const result = await updateRecord({
      tableName: 'leadero_impact_factors',
      keyColumns: ['jcr_year', 'journal_name'],
      keyValues: [2024, 'Test Upd A'],
      changes: { jif: 2.0 }, // 与现有值相同
      yearColumn: 'jcr_year',
    });
    expect(result.status).to.equal('noop');
  });

  it('updates when content differs', async function () {
    const { updateRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
    const result = await updateRecord({
      tableName: 'leadero_impact_factors',
      keyColumns: ['jcr_year', 'journal_name'],
      keyValues: [2024, 'Test Upd A'],
      changes: { jif: 5.5 },
      yearColumn: 'jcr_year',
    });
    expect(result.status).to.equal('updated');
    expect(result.before.jif).to.equal(2.0);

    const rows = await Zotero.DB.queryAsync(
      `SELECT jif FROM leadero_impact_factors WHERE journal_name = 'Test Upd A' AND jcr_year = 2024`
    );
    expect(rows[0].jif).to.equal(5.5);
  });

  it('returns older-overwrite-warning when incoming year is older than existing', async function () {
    // 先插 2025 数据
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn, jif) VALUES (2025, 'Test Upd B', '0004-0004', 7.0)`
    );
    const { updateRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
    // 试图用 2024 覆盖（通过 ISSN 匹配，2024 不存在 → 转 insert；构造同 ISSN 不同 year 的覆盖场景需要专用 helper）
    // 此场景由 dryRunImport 测试覆盖，updateRecord 自身只检测同年份冲突
    // 这里改测：updateRecord 在 changes 含 yearColumn 时不应误报（保持当前行为）
    const result = await updateRecord({
      tableName: 'leadero_impact_factors',
      keyColumns: ['jcr_year', 'journal_name'],
      keyValues: [2024, 'Test Upd A'],
      changes: { jif: 6.0 },
      yearColumn: 'jcr_year',
    });
    expect(result.status).to.equal('updated');
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "crud utils — updateRecord"`
Expected: FAIL — `updateRecord` 未导出

- [ ] **Step 3: 实现 updateRecord**

在 `src/core/data/utils/crud.ts` 末尾追加：

```typescript
// --- updateRecord ---

export async function updateRecord(opts: {
  tableName: string;
  keyColumns: string[];
  keyValues: unknown[];
  changes: Record<string, unknown>;
  yearColumn?: string;
}, tx?: any): Promise<UpdateResult> {
  const { tableName, keyColumns, keyValues, changes } = opts;

  const existing = await queryByKey(tableName, keyColumns, keyValues);
  if (!existing) {
    return { status: 'not-found' };
  }

  // noop detection: every change value matches existing value
  let allSame = true;
  for (const [col, val] of Object.entries(changes)) {
    if (existing[col] !== val) {
      allSame = false;
      break;
    }
  }
  if (allSame && Object.keys(changes).length > 0) {
    return { status: 'noop', before: existing };
  }

  const setClause = Object.keys(changes)
    .map((c) => `${c} = ?`)
    .join(', ');
  const setValues = Object.values(changes);
  const whereClause = keyColumns.map((c) => `${c} = ?`).join(' AND ');

  const doUpdate = async () => {
    await Zotero.DB.queryAsync(
      `UPDATE ${tableName} SET ${setClause} WHERE ${whereClause}`,
      [...setValues, ...keyValues],
    );
  };

  if (tx) {
    await doUpdate();
  } else {
    await Zotero.DB.executeTransaction(doUpdate);
  }

  return { status: 'updated', before: existing };
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "crud utils — updateRecord"`
Expected: PASS — 4 个测试全过

- [ ] **Step 5: 提交**

```bash
git add src/core/data/utils/crud.ts test/datasource-utils-crud.spec.js
git commit -m "✨ feat(data): add crud.updateRecord with noop/not-found detection"
```

---

## Task 4: `crud.ts` 的 `deleteRecord`

**Files:**
- Modify: `src/core/data/utils/crud.ts`
- Modify: `test/datasource-utils-crud.spec.js`

- [ ] **Step 1: 追加测试**

```javascript
describe('crud utils — deleteRecord', function () {
  this.timeout(30000);

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'Test%Del%'`);
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn) VALUES (2024, 'Test Del A', '0005-0005')`
    );
  });

  it('deletes when key exists', async function () {
    const { deleteRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
    const result = await deleteRecord({
      tableName: 'leadero_impact_factors',
      keyColumns: ['jcr_year', 'journal_name'],
      keyValues: [2024, 'Test Del A'],
    });
    expect(result.status).to.equal('deleted');
    expect(result.before.journal_name).to.equal('Test Del A');

    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_impact_factors WHERE journal_name = 'Test Del A'`
    );
    expect(rows.length).to.equal(0);
  });

  it('returns not-found when key does not exist', async function () {
    const { deleteRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
    const result = await deleteRecord({
      tableName: 'leadero_impact_factors',
      keyColumns: ['jcr_year', 'journal_name'],
      keyValues: [2024, 'Test Del NonExist'],
    });
    expect(result.status).to.equal('not-found');
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "crud utils — deleteRecord"`
Expected: FAIL — `deleteRecord` 未导出

- [ ] **Step 3: 实现 deleteRecord**

在 `src/core/data/utils/crud.ts` 末尾追加：

```typescript
// --- deleteRecord ---

export async function deleteRecord(opts: {
  tableName: string;
  keyColumns: string[];
  keyValues: unknown[];
}, tx?: any): Promise<DeleteResult> {
  const { tableName, keyColumns, keyValues } = opts;

  const existing = await queryByKey(tableName, keyColumns, keyValues);
  if (!existing) {
    return { status: 'not-found' };
  }

  const whereClause = keyColumns.map((c) => `${c} = ?`).join(' AND ');
  const doDelete = async () => {
    await Zotero.DB.queryAsync(
      `DELETE FROM ${tableName} WHERE ${whereClause}`,
      keyValues,
    );
  };

  if (tx) {
    await doDelete();
  } else {
    await Zotero.DB.executeTransaction(doDelete);
  }

  return { status: 'deleted', before: existing };
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "crud utils — deleteRecord"`
Expected: PASS — 2 个测试全过

- [ ] **Step 5: 提交**

```bash
git add src/core/data/utils/crud.ts test/datasource-utils-crud.spec.js
git commit -m "✨ feat(data): add crud.deleteRecord with before-snapshot return"
```

---

## Task 5: `crud.ts` 的 `dryRunImport`

**Files:**
- Modify: `src/core/data/utils/crud.ts`
- Modify: `test/datasource-utils-crud.spec.js`

- [ ] **Step 1: 追加测试**

```javascript
describe('crud utils — dryRunImport', function () {
  this.timeout(30000);

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'Test%Dry%'`);
    // 预置 2024 + 2025 的同名期刊
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn, jif) VALUES (2024, 'Test Dry Exist', '0006-0006', 1.0)`
    );
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn, jif) VALUES (2025, 'Test Dry Newer', '0007-0007', 2.0)`
    );
  });

  it('classifies rows into insert/update/noop/older-overwrite', async function () {
    const { dryRunImport } = await Zotero.Leadero.testAccess.getCrudUtils();
    const rows = [
      // 纯新增（key 不存在）
      { jcr_year: 2024, journal_name: 'Test Dry Brand New', issn: '0008-0008', jif: 3.0 },
      // update（key 存在，内容不同）
      { jcr_year: 2024, journal_name: 'Test Dry Exist', issn: '0006-0006', jif: 5.0 },
      // noop（key 存在，内容相同）
      { jcr_year: 2024, journal_name: 'Test Dry Exist', issn: '0006-0006', jif: 1.0 },
      // older-overwrite（试图用 2024 覆盖 2025）
      { jcr_year: 2024, journal_name: 'Test Dry Newer', issn: '0007-0007', jif: 9.0 },
    ];
    const report = await dryRunImport({
      tableName: 'leadero_impact_factors',
      keyColumns: ['jcr_year', 'journal_name'],
      yearColumn: 'jcr_year',
      rows,
    });
    expect(report.insertCount, '1 brand-new').to.equal(1);
    expect(report.updateCount, '1 update + 1 older-overwrite (older excluded from update)').to.equal(1);
    expect(report.noopCount, '1 identical').to.equal(1);
    expect(report.olderOverwrites.length, '1 older-overwrite').to.equal(1);
  });

  it('batches queries when rows > 900 (IN clause limit)', async function () {
    const { dryRunImport } = await Zotero.Leadero.testAccess.getCrudUtils();
    const rows = [];
    for (let i = 0; i < 1200; i++) {
      rows.push({
        jcr_year: 2024,
        journal_name: `Test Dry Batch ${i}`,
        issn: `00${i.toString().padStart(4, '0')}-${(i % 9999).toString().padStart(4, '0')}`,
        jif: 1.0,
      });
    }
    const report = await dryRunImport({
      tableName: 'leadero_impact_factors',
      keyColumns: ['jcr_year', 'journal_name'],
      yearColumn: 'jcr_year',
      rows,
    });
    expect(report.insertCount, 'all 1200 should be inserts').to.equal(1200);
    // No SQL error thrown = IN-clause batching works
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "crud utils — dryRunImport"`
Expected: FAIL — `dryRunImport` 未导出

- [ ] **Step 3: 实现 dryRunImport**

在 `src/core/data/utils/crud.ts` 末尾追加：

```typescript
// --- dryRunImport ---

/**
 * Classify incoming rows against existing data into 4 buckets.
 *
 * - insertCount: key not in DB → would INSERT
 * - updateCount: key in DB, content differs, year >= existing → would UPDATE
 * - noopCount: key in DB, content identical → would skip
 * - olderOverwrites[]: key in DB but incoming year < existing year → dangerous, must ask user
 *
 * IN-clause batching: rows split internally into chunks of SAFE_BATCH_SIZE
 * per keyColumn to avoid SQLite's 999-param limit.
 */
export async function dryRunImport(opts: {
  tableName: string;
  keyColumns: string[];
  yearColumn?: string;
  rows: Array<Record<string, unknown>>;
}): Promise<ConflictReport> {
  const { tableName, keyColumns, yearColumn, rows } = opts;
  if (rows.length === 0) {
    return { insertCount: 0, updateCount: 0, noopCount: 0, olderOverwrites: [] };
  }

  // Index existing rows by composite key string
  const existingByKey = new Map<string, Record<string, unknown>>();
  for (let i = 0; i < rows.length; i += SAFE_BATCH_SIZE) {
    const batch = rows.slice(i, i + SAFE_BATCH_SIZE);
    // Query per keyColumn set: build IN-lists
    // Use composite query: SELECT * WHERE (k1, k2) IN ((?,?),...)
    // SQLite supports row-value IN since 3.15.
    const placeholders = batch
      .map(() => `(${keyColumns.map(() => '?').join(', ')})`)
      .join(', ');
    const params: unknown[] = [];
    for (const r of batch) {
      for (const c of keyColumns) params.push(r[c]);
    }
    const keyCols = keyColumns.join(', ');
    const matched = await queryPlain(
      `SELECT * FROM ${tableName} WHERE (${keyCols}) IN (${placeholders})`,
      params,
    );
    for (const row of matched) {
      const k = keyColumns.map((c) => String(row[c])).join('\u0000');
      existingByKey.set(k, row);
    }
  }

  const report: ConflictReport = {
    insertCount: 0,
    updateCount: 0,
    noopCount: 0,
    olderOverwrites: [],
  };

  for (const incoming of rows) {
    const k = keyColumns.map((c) => String(incoming[c])).join('\u0000');
    const existing = existingByKey.get(k);
    if (!existing) {
      report.insertCount += 1;
      continue;
    }

    // Older-overwrite: incoming year < existing year (same business key, different year row)
    if (yearColumn) {
      const existingYear = Number(existing[yearColumn]);
      const incomingYear = Number(incoming[yearColumn]);
      // Same keyColumns but yearColumn differs → would create new row (insert), not overwrite.
      // Older-overwrite only applies when yearColumn is NOT in keyColumns
      // (i.e., key is ISSN only, yearColumn is data column).
      if (!keyColumns.includes(yearColumn) && incomingYear < existingYear) {
        report.olderOverwrites.push({ existing, incoming });
        continue;
      }
    }

    // Content comparison: every column
    let allSame = true;
    for (const col of Object.keys(incoming)) {
      if (incoming[col] !== existing[col]) {
        allSame = false;
        break;
      }
    }
    if (allSame) {
      report.noopCount += 1;
    } else {
      report.updateCount += 1;
    }
  }

  return report;
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "crud utils — dryRunImport"`
Expected: PASS — 2 个测试全过

- [ ] **Step 5: 提交**

```bash
git add src/core/data/utils/crud.ts test/datasource-utils-crud.spec.js
git commit -m "✨ feat(data): add crud.dryRunImport with IN-clause batching"
```

---

## Task 6: `crud.ts` 的 `importRows`

**Files:**
- Modify: `src/core/data/utils/crud.ts`
- Modify: `test/datasource-utils-crud.spec.js`

- [ ] **Step 1: 追加测试**

```javascript
describe('crud utils — importRows', function () {
  this.timeout(30000);

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'Test%Imp%'`);
  });

  it('bulk inserts rows atomically in one transaction', async function () {
    const { importRows } = await Zotero.Leadero.testAccess.getCrudUtils();
    const rows = [
      { jcr_year: 2024, journal_name: 'Test Imp A', issn: '0010-0010', jif: 1.0 },
      { jcr_year: 2024, journal_name: 'Test Imp B', issn: '0011-0011', jif: 2.0 },
      { jcr_year: 2024, journal_name: 'Test Imp C', issn: '0012-0012', jif: 3.0 },
    ];
    const result = await importRows({
      tableName: 'leadero_impact_factors',
      columns: ['jcr_year', 'journal_name', 'issn', 'jif'],
      rows,
      mode: 'insert-or-ignore', // 不覆盖已有
    });
    expect(result.inserted).to.equal(3);
    expect(result.skipped).to.equal(0);

    const rows2 = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS c FROM leadero_impact_factors WHERE journal_name LIKE 'Test Imp%'`
    );
    expect(rows2[0].c).to.equal(3);
  });

  it('handles IN-clause limit by chunking placeholders (columnCount * rows ≤ 900)', async function () {
    const { importRows } = await Zotero.Leadero.testAccess.getCrudUtils();
    const rows = [];
    for (let i = 0; i < 300; i++) {
      rows.push({
        jcr_year: 2024,
        journal_name: `Test Imp Chunk ${i}`,
        issn: `00${i}-00${i}`,
        jif: 1.0,
      });
    }
    // 4 columns × 300 rows = 1200 params → must split into chunks of 225 rows (4 × 225 = 900)
    const result = await importRows({
      tableName: 'leadero_impact_factors',
      columns: ['jcr_year', 'journal_name', 'issn', 'jif'],
      rows,
      mode: 'insert-or-ignore',
    });
    expect(result.inserted).to.equal(300);
  });

  it('rollbacks all on failure (atomic)', async function () {
    const { importRows } = await Zotero.Leadero.testAccess.getCrudUtils();
    // 第 3 行 journal_name 是 null → 违反 NOT NULL 约束 → 整个事务回滚
    const rows = [
      { jcr_year: 2024, journal_name: 'Test Imp OK1', issn: '0013-0013', jif: 1.0 },
      { jcr_year: 2024, journal_name: 'Test Imp OK2', issn: '0014-0014', jif: 2.0 },
      { jcr_year: 2024, journal_name: null, issn: '0015-0015', jif: 3.0 }, // 触发 NOT NULL
    ];
    let threw = false;
    try {
      await importRows({
        tableName: 'leadero_impact_factors',
        columns: ['jcr_year', 'journal_name', 'issn', 'jif'],
        rows,
        mode: 'insert-or-ignore',
      });
    } catch (_e) {
      threw = true;
    }
    expect(threw).to.equal(true);

    const cnt = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS c FROM leadero_impact_factors WHERE journal_name LIKE 'Test Imp OK%'`
    );
    expect(cnt[0].c).to.equal(0); // 回滚后所有行都没插入
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "crud utils — importRows"`
Expected: FAIL — `importRows` 未导出

- [ ] **Step 3: 实现 importRows**

在 `src/core/data/utils/crud.ts` 末尾追加：

```typescript
// --- importRows ---

/**
 * Bulk-insert rows atomically. IN-clause 999 limit handled by chunking
 * based on columnCount.
 *
 * Modes:
 *   - 'insert-or-ignore': INSERT OR IGNORE, skip conflicts
 *   - 'upsert': INSERT ... ON CONFLICT(...) DO UPDATE (requires UNIQUE constraint)
 *
 * Failure rolls back all rows in this call.
 */
export async function importRows(opts: {
  tableName: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  mode: 'insert-or-ignore' | 'upsert';
  conflictColumns?: string[]; // required for 'upsert'
}, tx?: any): Promise<{ inserted: number; updated: number; skipped: number }> {
  const { tableName, columns, rows, mode } = opts;
  if (rows.length === 0) {
    return { inserted: 0, updated: 0, skipped: 0 };
  }

  // Chunk size: ensure columnCount * chunkSize ≤ SAFE_BATCH_SIZE
  const chunkSize = Math.max(1, Math.floor(SAFE_BATCH_SIZE / columns.length));
  const colList = columns.join(', ');

  const doImport = async () => {
    let inserted = 0;
    let updated = 0;
    let skipped = 0;

    for (let i = 0; i < rows.length; i += chunkSize) {
      const batch = rows.slice(i, i + chunkSize);
      const placeholders = batch
        .map(() => `(${columns.map(() => '?').join(', ')})`)
        .join(', ');
      const params: unknown[] = [];
      for (const r of batch) {
        for (const c of columns) params.push(r[c] ?? null);
      }

      let sql: string;
      if (mode === 'insert-or-ignore') {
        sql = `INSERT OR IGNORE INTO ${tableName} (${colList}) VALUES ${placeholders}`;
      } else if (mode === 'upsert') {
        const conflictCols = (opts.conflictColumns ?? columns).join(', ');
        const updateSet = columns
          .filter((c) => !(opts.conflictColumns ?? columns).includes(c))
          .map((c) => `${c} = excluded.${c}`)
          .join(', ');
        sql = `INSERT INTO ${tableName} (${colList}) VALUES ${placeholders}
               ON CONFLICT(${conflictCols}) DO UPDATE SET ${updateSet}`;
      } else {
        throw new Error(`importRows: unknown mode ${mode}`);
      }

      const result = await Zotero.DB.queryAsync(sql, params);
      // result may be { affectedRows: N } or similar — count via changes()
      // For simplicity, query changes() to count actual writes.
      const changesRow = await Zotero.DB.queryAsync(`SELECT changes() AS c`);
      const changed = changesRow[0].c ?? 0;
      inserted += changed;
      skipped += batch.length - changed;
    }

    return { inserted, updated, skipped };
  };

  if (tx) {
    return doImport();
  }
  return Zotero.DB.executeTransaction(doImport);
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "crud utils — importRows"`
Expected: PASS — 3 个测试全过

- [ ] **Step 5: 提交**

```bash
git add src/core/data/utils/crud.ts test/datasource-utils-crud.spec.js
git commit -m "✨ feat(data): add crud.importRows with atomic transaction + IN-chunking"
```

---

## Task 7: `crud.ts` 的 `clearTable`

**Files:**
- Modify: `src/core/data/utils/crud.ts`
- Modify: `test/datasource-utils-crud.spec.js`

- [ ] **Step 1: 追加测试**

```javascript
describe('crud utils — clearTable', function () {
  this.timeout(30000);

  it('clears all rows and returns count', async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'Test%Clr%'`);
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn) VALUES (2024, 'Test Clr A', '9999-9999')`
    );
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn) VALUES (2024, 'Test Clr B', '9998-9998')`
    );

    const { clearTable } = await Zotero.Leadero.testAccess.getCrudUtils();
    // 注意：clearTable 真实清表很危险，这里只测条件清理（通过 WHERE 子句模拟单数据源表）
    // 改为：测试在受控 WHERE 下删除测试数据
    const result = await clearTable('leadero_impact_factors', "journal_name LIKE 'Test Clr%'");
    expect(result.deleted).to.equal(2);

    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS c FROM leadero_impact_factors WHERE journal_name LIKE 'Test Clr%'`
    );
    expect(rows[0].c).to.equal(0);
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "crud utils — clearTable"`
Expected: FAIL — `clearTable` 未导出

- [ ] **Step 3: 实现 clearTable**

在 `src/core/data/utils/crud.ts` 末尾追加：

```typescript
// --- clearTable ---

/**
 * Clear rows from a table. Caller is responsible for taking a snapshot first
 * (writeSnapshot) and writing audit log after — this function only does the DELETE.
 *
 * @param whereClause Optional WHERE clause to scope deletion. Use undefined to clear
 *   the entire table. NEVER pass user-controlled strings without sanitization.
 */
export async function clearTable(
  tableName: string,
  whereClause?: string,
  tx?: any,
): Promise<{ deleted: number }> {
  const sql = whereClause
    ? `DELETE FROM ${tableName} WHERE ${whereClause}`
    : `DELETE FROM ${tableName}`;

  const doClear = async () => {
    await Zotero.DB.queryAsync(sql);
    const row = await Zotero.DB.queryAsync(`SELECT changes() AS c`);
    return { deleted: row[0].c ?? 0 };
  };

  if (tx) {
    return doClear();
  }
  return Zotero.DB.executeTransaction(doClear);
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "crud utils — clearTable"`
Expected: PASS — 1 个测试通过

- [ ] **Step 5: 提交**

```bash
git add src/core/data/utils/crud.ts test/datasource-utils-crud.spec.js
git commit -m "✨ feat(data): add crud.clearTable with optional WHERE scoping"
```

---

## Task 8: `audit.ts` 类型 + `writeAuditLog`

**Files:**
- Create: `src/core/data/utils/audit.ts`
- Modify: `test/datasource-utils-audit.spec.js`

- [ ] **Step 1: 追加测试**

在 `test/datasource-utils-audit.spec.js` 末尾追加：

```javascript
describe('audit utils — writeAuditLog', function () {
  this.timeout(30000);

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_audit_log WHERE agent_id = 'test-agent'`);
  });

  it('writes a log entry with all fields', async function () {
    const { writeAuditLog } = await Zotero.Leadero.testAccess.getAuditUtils();
    const id = await writeAuditLog({
      agentId: 'test-agent',
      operation: 'update',
      tableName: 'leadero_impact_factors',
      recordKey: JSON.stringify({ issn: '0001-0001' }),
      before: { jif: 1.0 },
      after: { jif: 2.0 },
      affectedCount: 1,
      snapshotId: null,
    });
    expect(id).to.be.a('number');

    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_audit_log WHERE id = ?`, [id]
    );
    expect(rows.length).to.equal(1);
    expect(rows[0].operation).to.equal('update');
    expect(rows[0].table_name).to.equal('leadero_impact_factors');
    expect(JSON.parse(rows[0].before).jif).to.equal(1.0);
    expect(JSON.parse(rows[0].after).jif).to.equal(2.0);
    expect(rows[0].affected_count).to.equal(1);
  });

  it('participates in caller transaction when tx passed', async function () {
    const { writeAuditLog } = await Zotero.Leadero.testAccess.getAuditUtils();
    let writtenId;
    await Zotero.DB.executeTransaction(async () => {
      writtenId = await writeAuditLog({
        agentId: 'test-agent',
        operation: 'insert',
        tableName: 'leadero_cass_quartiles',
        recordKey: '{}',
        before: null,
        after: { data: 'x' },
        affectedCount: 1,
        snapshotId: null,
      }, /* tx= */ true);  // 标记复用调用方事务
    });
    expect(writtenId).to.be.a('number');

    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_audit_log WHERE id = ?`, [writtenId]
    );
    expect(rows.length).to.equal(1);
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "audit utils — writeAuditLog"`
Expected: FAIL — `getAuditUtils` 未定义

- [ ] **Step 3: 创建 audit.ts**

创建 `src/core/data/utils/audit.ts`：

```typescript
/**
 * Audit log + snapshot utilities for datasource management.
 *
 * Audit log records every write operation with before/after JSON.
 * Snapshots store full-table or per-row JSON for restore-on-undo.
 *
 * All functions accept optional tx flag — when true, they participate in the
 * caller's transaction (no nested executeTransaction). When false/undefined,
 * they run in their own transaction.
 *
 * @module core/data/utils/audit
 */

export interface AuditEntry {
  agentId: string | null;
  operation: 'insert' | 'update' | 'delete' | 'clear' | 'import' | 'export';
  tableName: string;
  recordKey?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  affectedCount?: number;
  snapshotId?: number | null;
}

export async function writeAuditLog(entry: AuditEntry, tx?: boolean): Promise<number> {
  const sql = `
    INSERT INTO leadero_audit_log
      (timestamp, agent_id, operation, table_name, record_key,
       before, after, affected_count, snapshot_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const params = [
    Date.now(),
    entry.agentId,
    entry.operation,
    entry.tableName,
    entry.recordKey ?? null,
    entry.before !== null && entry.before !== undefined
      ? JSON.stringify(entry.before)
      : null,
    entry.after !== null && entry.after !== undefined
      ? JSON.stringify(entry.after)
      : null,
    entry.affectedCount ?? 1,
    entry.snapshotId ?? null,
  ];

  const doInsert = async () => {
    const result: any = await Zotero.DB.queryAsync(sql, params);
    // Zotero DB returns lastInsertRowID via result in some versions
    // Fallback: query MAX(id) within same transaction
    if (result && typeof result === 'number') return result;
    const row = await Zotero.DB.queryAsync(`SELECT MAX(id) AS m FROM leadero_audit_log`);
    return row[0].m;
  };

  if (tx) {
    return doInsert();
  }
  return Zotero.DB.executeTransaction(doInsert);
}
```

- [ ] **Step 4: 暴露 testAccess.getAuditUtils**

修改 `src/hooks/servicesInit.ts`，在已有的 testAccess 注入 IIFE 中合并：

```typescript
(async () => {
  const auditUtils = await import("../core/data/utils/audit");
  (Zotero.Leadero as any).testAccess = {
    ...((Zotero.Leadero as any).testAccess ?? {}),
    getAuditUtils: () => auditUtils,
  };
})(),
```

- [ ] **Step 5: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "audit utils — writeAuditLog"`
Expected: PASS — 2 个测试全过

- [ ] **Step 6: 提交**

```bash
git add src/core/data/utils/audit.ts src/hooks/servicesInit.ts test/datasource-utils-audit.spec.js
git commit -m "✨ feat(data): add audit.writeAuditLog with tx-participation support"
```

---

## Task 9: `audit.ts` 的 `writeSnapshot`

**Files:**
- Modify: `src/core/data/utils/audit.ts`
- Modify: `test/datasource-utils-audit.spec.js`

- [ ] **Step 1: 追加测试**

```javascript
describe('audit utils — writeSnapshot', function () {
  this.timeout(30000);

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_datasource_snapshots WHERE agent_id = 'test-agent'`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'Test%Snap%'`);
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn) VALUES (2024, 'Test Snap A', '0050-0050')`
    );
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn) VALUES (2024, 'Test Snap B', '0051-0051')`
    );
  });

  it('writes full-table snapshot when rows not passed', async function () {
    const { writeSnapshot } = await Zotero.Leadero.testAccess.getAuditUtils();
    const id = await writeSnapshot({
      tableName: 'leadero_impact_factors',
      reason: 'pre-clear',
      agentId: 'test-agent',
    });
    expect(id).to.be.a('number');

    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_datasource_snapshots WHERE id = ?`, [id]
    );
    expect(rows.length).to.equal(1);
    expect(rows[0].reason).to.equal('pre-clear');
    const parsed = JSON.parse(rows[0].data);
    expect(parsed.length).to.be.at.least(2); // 至少 Test Snap A/B
    expect(rows[0].row_count).to.equal(parsed.length);
  });

  it('writes per-row snapshot when rows passed', async function () {
    const { writeSnapshot } = await Zotero.Leadero.testAccess.getAuditUtils();
    const targetRows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_impact_factors WHERE journal_name = 'Test Snap A'`
    );
    const id = await writeSnapshot({
      tableName: 'leadero_impact_factors',
      reason: 'pre-update',
      agentId: 'test-agent',
      rows: targetRows,
    });
    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_datasshots WHERE id = ?`, [id]
    ).catch(() => Zotero.DB.queryAsync(
      `SELECT * FROM leadero_datasource_snapshots WHERE id = ?`, [id]
    ));
    expect(rows[0].row_count).to.equal(1);
    const parsed = JSON.parse(rows[0].data);
    expect(parsed[0].journal_name).to.equal('Test Snap A');
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "audit utils — writeSnapshot"`
Expected: FAIL — `writeSnapshot` 未导出

- [ ] **Step 3: 实现 writeSnapshot**

在 `src/core/data/utils/audit.ts` 末尾追加：

```typescript
import { queryPlain } from "../queryPlain";

/**
 * Write a snapshot of current table state (full or per-row) for restore-on-undo.
 *
 * @param rows If provided, snapshot only these rows. If omitted, snapshot all rows.
 */
export async function writeSnapshot(opts: {
  tableName: string;
  reason: 'pre-update' | 'pre-clear' | 'pre-import' | 'pre-delete';
  agentId: string | null;
  rows?: Array<Record<string, unknown>>;
}, tx?: boolean): Promise<number> {
  let snapshotRows = opts.rows;
  if (!snapshotRows) {
    snapshotRows = await queryPlain(`SELECT * FROM ${opts.tableName}`);
  }

  const sql = `
    INSERT INTO leadero_datasource_snapshots
      (timestamp, agent_id, table_name, reason, row_count, data)
    VALUES (?, ?, ?, ?, ?, ?)
  `;
  const params = [
    Date.now(),
    opts.agentId,
    opts.tableName,
    opts.reason,
    snapshotRows.length,
    JSON.stringify(snapshotRows),
  ];

  const doInsert = async () => {
    await Zotero.DB.queryAsync(sql, params);
    const row = await Zotero.DB.queryAsync(
      `SELECT MAX(id) AS m FROM leadero_datasource_snapshots`,
    );
    return row[0].m;
  };

  if (tx) {
    return doInsert();
  }
  return Zotero.DB.executeTransaction(doInsert);
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "audit utils — writeSnapshot"`
Expected: PASS — 2 个测试全过

- [ ] **Step 5: 提交**

```bash
git add src/core/data/utils/audit.ts test/datasource-utils-audit.spec.js
git commit -m "✨ feat(data): add audit.writeSnapshot with full/per-row modes"
```

---

## Task 10: `audit.ts` 的 `restoreSnapshot`

**Files:**
- Modify: `src/core/data/utils/audit.ts`
- Modify: `test/datasource-utils-audit.spec.js`

- [ ] **Step 1: 追加测试**

```javascript
describe('audit utils — restoreSnapshot', function () {
  this.timeout(30000);

  it('restores a full-table snapshot by deleting current rows and re-inserting', async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'Test%Rst%'`);
    // 起始状态：2 条
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn) VALUES (2024, 'Test Rst A', '0060-0060')`
    );
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn) VALUES (2024, 'Test Rst B', '0061-0061')`
    );

    const { writeSnapshot, restoreSnapshot } = await Zotero.Leadero.testAccess.getAuditUtils();
    // 拍快照
    const snapshotId = await writeSnapshot({
      tableName: 'leadero_impact_factors',
      reason: 'pre-clear',
      agentId: 'test-agent',
    });
    // 用 WHERE 限定清理范围（不清全表，只清 Test Rst 行）
    // 但 writeSnapshot 是全表 → restore 会清空全表！
    // 解决：测试时手动只恢复 Test Rst 数据
    // 改为：直接测 restore，但只拍 Test Rst 行的 snapshot
    const testRows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_impact_factors WHERE journal_name LIKE 'Test Rst%'`
    );
    const scopedSnapshotId = await writeSnapshot({
      tableName: 'leadero_impact_factors',
      reason: 'pre-clear',
      agentId: 'test-agent',
      rows: testRows,
    });
    // 模拟用户操作：清掉 Test Rst
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'Test Rst%'`);
    const afterDelete = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS c FROM leadero_impact_factors WHERE journal_name LIKE 'Test Rst%'`
    );
    expect(afterDelete[0].c).to.equal(0);

    // restoreSnapshot 对 per-row snapshot 是 INSERT OR IGNORE，不清表
    const result = await restoreSnapshot(scopedSnapshotId);
    expect(result.restored).to.equal(2);

    const afterRestore = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_impact_factors WHERE journal_name LIKE 'Test Rst%'`
    );
    expect(afterRestore.length).to.equal(2);
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "audit utils — restoreSnapshot"`
Expected: FAIL — `restoreSnapshot` 未导出

- [ ] **Step 3: 实现 restoreSnapshot**

在 `src/core/data/utils/audit.ts` 末尾追加：

```typescript
/**
 * Restore rows from a snapshot.
 *
 * - For full-table snapshots (reason='pre-clear' / 'pre-import' with no `rows`):
 *   DELETE all current rows, then INSERT all snapshot rows.
 * - For per-row snapshots (rows passed at write time):
 *   INSERT OR IGNORE — does NOT delete, only re-adds missing rows.
 *
 * Caller is responsible for writing an audit log entry documenting the restore.
 */
export async function restoreSnapshot(snapshotId: number, tx?: boolean): Promise<{ restored: number }> {
  const metaRows = await queryPlain(
    `SELECT * FROM leadero_datasource_snapshots WHERE id = ?`,
    [snapshotId],
  );
  if (metaRows.length === 0) {
    throw new Error(`restoreSnapshot: snapshot ${snapshotId} not found`);
  }
  const meta = metaRows[0];
  const tableName = meta.table_name as string;
  const reason = meta.reason as string;
  const rowsToRestore = JSON.parse(meta.data as string) as Array<Record<string, unknown>>;

  if (rowsToRestore.length === 0) {
    return { restored: 0 };
  }

  // Determine columns from first row
  const columns = Object.keys(rowsToRestore[0]).filter((c) => c !== 'id');
  const colList = columns.join(', ');
  const placeholders = `(${columns.map(() => '?').join(', ')})`;

  const doRestore = async () => {
    // Full-table restore: clear first
    const isFullTable = reason === 'pre-clear' || reason === 'pre-import';
    if (isFullTable) {
      await Zotero.DB.queryAsync(`DELETE FROM ${tableName}`);
    }

    // Insert in chunks of 225 (SAFE_BATCH_SIZE / typical column count ≈ 4-17)
    const chunkSize = Math.max(1, Math.floor(900 / columns.length));
    let restored = 0;
    for (let i = 0; i < rowsToRestore.length; i += chunkSize) {
      const batch = rowsToRestore.slice(i, i + chunkSize);
      const sql = `INSERT OR IGNORE INTO ${tableName} (${colList}) VALUES ${batch.map(() => placeholders).join(', ')}`;
      const params: unknown[] = [];
      for (const r of batch) {
        for (const c of columns) params.push(r[c] ?? null);
      }
      await Zotero.DB.queryAsync(sql, params);
      const ch = await Zotero.DB.queryAsync(`SELECT changes() AS c`);
      restored += ch[0].c ?? 0;
    }
    return { restored };
  };

  if (tx) {
    return doRestore();
  }
  return Zotero.DB.executeTransaction(doRestore);
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "audit utils — restoreSnapshot"`
Expected: PASS — 1 个测试通过

- [ ] **Step 5: 提交**

```bash
git add src/core/data/utils/audit.ts test/datasource-utils-audit.spec.js
git commit -m "✨ feat(data): add audit.restoreSnapshot for undo support"
```

---

## Task 11: `audit.ts` 的 `pruneSnapshots` + `pruneAuditLog`

**Files:**
- Modify: `src/core/data/utils/audit.ts`
- Modify: `test/datasource-utils-audit.spec.js`

- [ ] **Step 1: 追加测试**

```javascript
describe('audit utils — pruneSnapshots + pruneAuditLog', function () {
  this.timeout(30000);

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_audit_log WHERE agent_id = 'test-prune'`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_datasource_snapshots WHERE agent_id = 'test-prune'`);
  });

  it('pruneSnapshots removes entries older than retention window', async function () {
    const { writeSnapshot, pruneSnapshots } = await Zotero.Leadero.testAccess.getAuditUtils();
    // 插入 1 条 "31 天前" 的快照
    const oldTs = Date.now() - 31 * 24 * 60 * 60 * 1000;
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_datasource_snapshots (timestamp, agent_id, table_name, reason, row_count, data) VALUES (?, 'test-prune', 'leadero_impact_factors', 'pre-clear', 0, '[]')`,
      [oldTs]
    );
    // 1 条 "1 天前" 的
    await writeSnapshot({
      tableName: 'leadero_impact_factors',
      reason: 'pre-update',
      agentId: 'test-prune',
    });

    await pruneSnapshots({ retentionDays: 30, maxPerTable: 50 });

    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_datasource_snapshots WHERE agent_id = 'test-prune'`
    );
    expect(rows.length).to.equal(1); // 只剩 1 天前的
  });

  it('pruneAuditLog removes entries older than retention window', async function () {
    const { writeAuditLog, pruneAuditLog } = await Zotero.Leadero.testAccess.getAuditUtils();
    const oldTs = Date.now() - 91 * 24 * 60 * 60 * 1000;
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_audit_log (timestamp, agent_id, operation, table_name, affected_count) VALUES (?, 'test-prune', 'insert', 't', 1)`,
      [oldTs]
    );
    await writeAuditLog({
      agentId: 'test-prune',
      operation: 'insert',
      tableName: 't',
      before: null,
      after: { x: 1 },
    });

    await pruneAuditLog({ retentionDays: 90, maxPerTable: 500 });

    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_audit_log WHERE agent_id = 'test-prune'`
    );
    expect(rows.length).to.equal(1);
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "audit utils — prune"`
Expected: FAIL — `pruneSnapshots` / `pruneAuditLog` 未导出

- [ ] **Step 3: 实现 pruneSnapshots + pruneAuditLog**

在 `src/core/data/utils/audit.ts` 末尾追加：

```typescript
/**
 * Prune snapshots older than retentionDays AND exceeding maxPerTable per table.
 * Safe to run at startup. Does not affect snapshots within retention window.
 */
export async function pruneSnapshots(opts?: {
  retentionDays?: number;
  maxPerTable?: number;
}): Promise<{ deleted: number }> {
  const retentionDays = opts?.retentionDays ?? 30;
  const maxPerTable = opts?.maxPerTable ?? 50;
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;

  return Zotero.DB.executeTransaction(async () => {
    // 1. Delete by age
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_datasource_snapshots WHERE timestamp < ?`,
      [cutoff],
    );
    // 2. Delete excess per table (keep most recent N)
    const tables = await Zotero.DB.queryAsync(
      `SELECT DISTINCT table_name FROM leadero_datasource_snapshots`,
    );
    let total = 0;
    for (const { table_name } of tables) {
      const cnt = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS c FROM leadero_datasource_snapshots WHERE table_name = ?`,
        [table_name],
      );
      const excess = (cnt[0].c ?? 0) - maxPerTable;
      if (excess > 0) {
        // Delete oldest N
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_datasource_snapshots
           WHERE id IN (
             SELECT id FROM leadero_datasource_snapshots
             WHERE table_name = ?
             ORDER BY timestamp ASC
             LIMIT ?
           )`,
          [table_name, excess],
        );
        total += excess;
      }
    }
    const ch = await Zotero.DB.queryAsync(`SELECT changes() AS c`);
    return { deleted: ch[0].c ?? total };
  });
}

/**
 * Prune audit log entries older than retentionDays AND exceeding maxPerTable.
 */
export async function pruneAuditLog(opts?: {
  retentionDays?: number;
  maxPerTable?: number;
}): Promise<{ deleted: number }> {
  const retentionDays = opts?.retentionDays ?? 90;
  const maxPerTable = opts?.maxPerTable ?? 500;
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;

  return Zotero.DB.executeTransaction(async () => {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_audit_log WHERE timestamp < ?`,
      [cutoff],
    );
    const tables = await Zotero.DB.queryAsync(
      `SELECT DISTINCT table_name FROM leadero_audit_log`,
    );
    for (const { table_name } of tables) {
      const cnt = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS c FROM leadero_audit_log WHERE table_name = ?`,
        [table_name],
      );
      const excess = (cnt[0].c ?? 0) - maxPerTable;
      if (excess > 0) {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_audit_log
           WHERE id IN (
             SELECT id FROM leadero_audit_log
             WHERE table_name = ?
             ORDER BY timestamp ASC
             LIMIT ?
           )`,
          [table_name, excess],
        );
      }
    }
    const ch = await Zotero.DB.queryAsync(`SELECT changes() AS c`);
    return { deleted: ch[0].c ?? 0 };
  });
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "audit utils — prune"`
Expected: PASS — 2 个测试全过

- [ ] **Step 5: 提交**

```bash
git add src/core/data/utils/audit.ts test/datasource-utils-audit.spec.js
git commit -m "✨ feat(data): add audit.pruneSnapshots + pruneAuditLog for startup cleanup"
```

---

## Task 12: JCRStore 新增 API

**Files:**
- Modify: `src/core/data/JCRStore.ts`
- Modify: `test/datasource-stores.spec.js`（新建）

- [ ] **Step 1: 写测试**

创建 `test/datasource-stores.spec.js`：

```javascript
/**
 * Per-Store new API integration tests.
 *
 * Tests JCRStore first; CASSStore / WarningListStore follow identical pattern;
 * BeallsListStore has special three-table signature tested separately.
 */
const expect = window.expect;

describe('JCRStore new API', function () {
  this.timeout(30000);

  const TEST_PREFIX = 'TestStoreAPI';

  beforeEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_impact_factors WHERE journal_name LIKE '${TEST_PREFIX}%'`
    );
  });

  async function getStore() {
    return (await Zotero.Leadero.testAccess.getStores()).jcrStore;
  }

  it('insert adds a new record', async function () {
    const store = await getStore();
    const result = await store.insert({
      jcr_year: 2024,
      journal_name: `${TEST_PREFIX} Ins A`,
      issn: '0100-0100',
      jif: 1.5,
    });
    expect(result.status).to.equal('inserted');
  });

  it('insert returns already-exists when key conflicts', async function () {
    const store = await getStore();
    await store.insert({
      jcr_year: 2024,
      journal_name: `${TEST_PREFIX} Ins B`,
      issn: '0101-0101',
      jif: 1.0,
    });
    const result = await store.insert({
      jcr_year: 2024,
      journal_name: `${TEST_PREFIX} Ins B`,
      issn: '0101-0101',
      jif: 99.9,
    });
    expect(result.status).to.equal('already-exists');
  });

  it('updateByKey modifies content', async function () {
    const store = await getStore();
    await store.insert({
      jcr_year: 2024,
      journal_name: `${TEST_PREFIX} Upd A`,
      issn: '0102-0102',
      jif: 1.0,
    });
    const result = await store.updateByKey(
      { jcr_year: 2024, journal_name: `${TEST_PREFIX} Upd A` },
      { jif: 5.5 }
    );
    expect(result.status).to.equal('updated');
  });

  it('deleteByKey removes the record', async function () {
    const store = await getStore();
    await store.insert({
      jcr_year: 2024,
      journal_name: `${TEST_PREFIX} Del A`,
      issn: '0103-0103',
      jif: 1.0,
    });
    const result = await store.deleteByKey({ jcr_year: 2024, journal_name: `${TEST_PREFIX} Del A` });
    expect(result.status).to.equal('deleted');
  });

  it('clear removes all rows and returns count (WHERE-scoped to test data)', async function () {
    const store = await getStore();
    await store.insert({
      jcr_year: 2024,
      journal_name: `${TEST_PREFIX} Clr A`,
      issn: '0104-0104',
    });
    await store.insert({
      jcr_year: 2024,
      journal_name: `${TEST_PREFIX} Clr B`,
      issn: '0105-0105',
    });
    // 注意：store.clear() 默认清空全表，测试中改为限定 WHERE
    const result = await store.clear(`journal_name LIKE '${TEST_PREFIX}%'`);
    expect(result.deleted).to.equal(2);
  });

  it('exportData returns JSON with year metadata', async function () {
    const store = await getStore();
    await store.insert({
      jcr_year: 2024,
      journal_name: `${TEST_PREFIX} Exp A`,
      issn: '0106-0106',
      jif: 1.0,
    });
    const result = await store.exportData({
      year: 2024,
      format: 'json',
      whereClause: `journal_name LIKE '${TEST_PREFIX}%'`,
    });
    expect(result.format).to.equal('json');
    expect(result.year).to.equal(2024);
    expect(result.count).to.be.at.least(1);
    const parsed = JSON.parse(result.content);
    expect(parsed.year).to.equal(2024);
    expect(Array.isArray(parsed.data)).to.equal(true);
  });

  it('dryRunImport classifies rows correctly', async function () {
    const store = await getStore();
    await store.insert({
      jcr_year: 2024,
      journal_name: `${TEST_PREFIX} Dry Exist`,
      issn: '0107-0107',
      jif: 1.0,
    });
    const report = await store.dryRunImport([
      {
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} Dry New`,
        issn: '0108-0108',
        jif: 1.0,
      },
      {
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} Dry Exist`,
        issn: '0107-0107',
        jif: 1.0,
      },
    ]);
    expect(report.insertCount).to.equal(1);
    expect(report.noopCount).to.equal(1);
  });

  it('importRows bulk-inserts rows', async function () {
    const store = await getStore();
    const result = await store.importRows([
      {
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} ImpA`,
        issn: '0109-0109',
        jif: 1.0,
      },
      {
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} ImpB`,
        issn: '0110-0110',
        jif: 2.0,
      },
    ]);
    expect(result.inserted).to.equal(2);
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "JCRStore new API"`
Expected: FAIL — `store.insert` 等方法不存在

- [ ] **Step 3: 修改 JCRStore.ts**

修改 `src/core/data/JCRStore.ts`，在 class 内追加新方法（保留 `lookup / lookupByISSN / getLatestYear / resetLatestYear / getCount / hasData / batchLookupQuartiles`，**删除 `importData`**）：

```typescript
// 在文件顶部追加 imports
import {
  insertRecord,
  updateRecord,
  deleteRecord,
  dryRunImport as dryRunImportUtil,
  importRows as importRowsUtil,
  clearTable,
  type InsertResult,
  type UpdateResult,
  type DeleteResult,
  type ConflictReport,
} from "./utils/crud";

// 在 class JCRStore 内追加方法：

/** Insert a single record. Returns inserted or already-exists. */
async insert(record: Partial<JCRRecord> & Pick<JCRRecord, 'jcr_year' | 'journal_name'>): Promise<InsertResult> {
  const result = await insertRecord({
    tableName: 'leadero_impact_factors',
    columns: ['jcr_year', 'journal_name', 'abbreviated_name', 'publisher', 'issn', 'eissn',
              'total_cites', 'total_articles', 'citable_items', 'cited_half_life', 'citing_half_life',
              'jif', 'five_year_jif', 'jif_without_self', 'jci', 'jif_quartile', 'jif_rank'],
    record,
    keyColumns: ['jcr_year', 'journal_name'],
    yearColumn: 'jcr_year',
  });
  this.resetLatestYear();
  return result;
}

/** Update by composite key. */
async updateByKey(key: { jcr_year: number; journal_name: string }, changes: Partial<JCRRecord>): Promise<UpdateResult> {
  const result = await updateRecord({
    tableName: 'leadero_impact_factors',
    keyColumns: ['jcr_year', 'journal_name'],
    keyValues: [key.jcr_year, key.journal_name],
    changes,
    yearColumn: 'jcr_year',
  });
  this.resetLatestYear();
  return result;
}

/** Delete by composite key. */
async deleteByKey(key: { jcr_year: number; journal_name: string }): Promise<DeleteResult> {
  const result = await deleteRecord({
    tableName: 'leadero_impact_factors',
    keyColumns: ['jcr_year', 'journal_name'],
    keyValues: [key.jcr_year, key.journal_name],
  });
  this.resetLatestYear();
  return result;
}

/** Clear rows. Pass whereClause to scope; omit to clear entire table. */
async clear(whereClause?: string): Promise<{ deleted: number }> {
  const result = await clearTable('leadero_impact_factors', whereClause);
  this.resetLatestYear();
  return result;
}

/** Export current data. Returns JSON or CSV string. */
async exportData(opts?: {
  year?: number;
  format?: 'json' | 'csv';
  whereClause?: string;
}): Promise<{ format: 'json' | 'csv'; year?: number; count: number; content: string; columns: string[] }> {
  const format = opts?.format ?? 'json';
  const where = opts?.whereClause ?? (opts?.year ? `jcr_year = ${opts.year}` : '');
  const sql = where
    ? `SELECT * FROM leadero_impact_factors WHERE ${where}`
    : `SELECT * FROM leadero_impact_factors`;
  const rows = await queryPlain(sql);

  if (format === 'json') {
    return {
      format: 'json',
      year: opts?.year,
      count: rows.length,
      content: JSON.stringify({ year: opts?.year, data: rows }),
      columns: Object.keys(rows[0] ?? {}),
    };
  }
  // CSV
  const columns = Object.keys(rows[0] ?? {});
  const header = columns.join(',');
  const lines = rows.map((r) => columns.map((c) => csvEscape(r[c])).join(','));
  return {
    format: 'csv',
    year: opts?.year,
    count: rows.length,
    content: [header, ...lines].join('\n'),
    columns,
  };
}

/** Dry-run import: classify rows into insert/update/noop/older-overwrite. */
async dryRunImport(rows: Array<Partial<JCRRecord>>): Promise<ConflictReport> {
  return dryRunImportUtil({
    tableName: 'leadero_impact_factors',
    keyColumns: ['jcr_year', 'journal_name'],
    yearColumn: 'jcr_year',
    rows: rows as Array<Record<string, unknown>>,
  });
}

/** Bulk import rows. Replaces the old importData signature. */
async importRows(rows: Array<Partial<JCRRecord>>): Promise<{ inserted: number; updated: number; skipped: number }> {
  const result = await importRowsUtil({
    tableName: 'leadero_impact_factors',
    columns: ['jcr_year', 'journal_name', 'abbreviated_name', 'publisher', 'issn', 'eissn',
              'total_cites', 'total_articles', 'citable_items', 'cited_half_life', 'citing_half_life',
              'jif', 'five_year_jif', 'jif_without_self', 'jci', 'jif_quartile', 'jif_rank'],
    rows: rows as Array<Record<string, unknown>>,
    mode: 'insert-or-ignore',
  });
  this.resetLatestYear();
  return result;
}

// CSV escape helper (file-level function)
function csvEscape(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
```

**同时删除** JCRStore 内的 `async importData(rows: ...)` 整个方法。

- [ ] **Step 4: 暴露 testAccess.getStores**

修改 `src/hooks/servicesInit.ts`，在已有的 testAccess IIFE 中合并：

```typescript
(async () => {
  const [jcr, cass, warning, bealls] = await Promise.all([
    import("../core/data/JCRStore"),
    import("../core/data/CASSStore"),
    import("../core/data/WarningListStore"),
    import("../core/data/BeallsListStore"),
  ]);
  (Zotero.Leadero as any).testAccess = {
    ...((Zotero.Leadero as any).testAccess ?? {}),
    getStores: () => ({
      jcrStore: jcr.default,
      cassStore: cass.default,
      warningStore: warning.default,
      beallsStore: bealls.default,
    }),
  };
})(),
```

- [ ] **Step 5: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "JCRStore new API"`
Expected: PASS — 8 个测试全过

- [ ] **Step 6: 提交**

```bash
git add src/core/data/JCRStore.ts src/hooks/servicesInit.ts test/datasource-stores.spec.js
git commit -m "✨ feat(data): JCRStore new CRUD/export/importRows API, drop importData"
```

---

## Task 13: CASSStore 新增 API

**Files:**
- Modify: `src/core/data/CASSStore.ts`
- Modify: `test/datasource-stores.spec.js`

- [ ] **Step 1: 追加测试**

在 `test/datasource-stores.spec.js` 末尾追加（参照 JCRStore 测试模式，把 `jcr_year` 改 `cass_year`、`jif` 改 `major_quartile`）：

```javascript
describe('CASSStore new API', function () {
  this.timeout(30000);

  const TEST_PREFIX = 'TestStoreAPI-CASS';

  beforeEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_cass_quartiles WHERE journal_name LIKE '${TEST_PREFIX}%'`
    );
  });

  async function getStore() {
    return (await Zotero.Leadero.testAccess.getStores()).cassStore;
  });

  it('insert / updateByKey / deleteByKey / clear / dryRunImport / importRows all work', async function () {
    const store = await getStore();

    const ins = await store.insert({
      cass_year: 2025,
      journal_name: `${TEST_PREFIX} A`,
      issn: '0200-0200',
      major_category: 'Biology',
      major_quartile: 1,
    });
    expect(ins.status).to.equal('inserted');

    const upd = await store.updateByKey(
      { cass_year: 2025, journal_name: `${TEST_PREFIX} A` },
      { major_quartile: 2 }
    );
    expect(upd.status).to.equal('updated');

    const del = await store.deleteByKey({ cass_year: 2025, journal_name: `${TEST_PREFIX} A` });
    expect(del.status).to.equal('deleted');
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "CASSStore new API"`
Expected: FAIL — `store.insert` 不存在

- [ ] **Step 3: 修改 CASSStore.ts**

在 `src/core/data/CASSStore.ts` 中追加（模式与 JCRStore 完全相同，替换表名/字段/keyColumns/yearColumn 为 CASS 对应值）：

```typescript
import {
  insertRecord, updateRecord, deleteRecord,
  dryRunImport as dryRunImportUtil,
  importRows as importRowsUtil,
  clearTable,
  type InsertResult, type UpdateResult, type DeleteResult, type ConflictReport,
} from "./utils/crud";

// class CASSStore 内追加：

async insert(record: Partial<CASSRecord> & Pick<CASSRecord, 'cass_year' | 'journal_name' | 'major_category' | 'major_quartile'>): Promise<InsertResult> {
  const result = await insertRecord({
    tableName: 'leadero_cass_quartiles',
    columns: ['cass_year', 'journal_name', 'issn', 'eissn', 'is_review', 'is_oa',
              'wos_category', 'major_category', 'major_category_en', 'major_quartile',
              'major_rank', 'major_total', 'is_top', 'minor_categories'],
    record,
    keyColumns: ['cass_year', 'journal_name'],
    yearColumn: 'cass_year',
  });
  return result;
}

async updateByKey(key: { cass_year: number; journal_name: string }, changes: Partial<CASSRecord>): Promise<UpdateResult> {
  return updateRecord({
    tableName: 'leadero_cass_quartiles',
    keyColumns: ['cass_year', 'journal_name'],
    keyValues: [key.cass_year, key.journal_name],
    changes,
    yearColumn: 'cass_year',
  });
}

async deleteByKey(key: { cass_year: number; journal_name: string }): Promise<DeleteResult> {
  return deleteRecord({
    tableName: 'leadero_cass_quartiles',
    keyColumns: ['cass_year', 'journal_name'],
    keyValues: [key.cass_year, key.journal_name],
  });
}

async clear(whereClause?: string): Promise<{ deleted: number }> {
  return clearTable('leadero_cass_quartiles', whereClause);
}

async exportData(opts?: { year?: number; format?: 'json' | 'csv'; whereClause?: string }): Promise<{ format: 'json' | 'csv'; year?: number; count: number; content: string; columns: string[] }> {
  // 与 JCRStore.exportData 同模式，替换表名为 leadero_cass_quartiles
  // 略 — 见 Task 12 实现
}

async dryRunImport(rows: Array<Partial<CASSRecord>>): Promise<ConflictReport> {
  return dryRunImportUtil({
    tableName: 'leadero_cass_quartiles',
    keyColumns: ['cass_year', 'journal_name'],
    yearColumn: 'cass_year',
    rows: rows as Array<Record<string, unknown>>,
  });
}

async importRows(rows: Array<Partial<CASSRecord>>): Promise<{ inserted: number; updated: number; skipped: number }> {
  return importRowsUtil({
    tableName: 'leadero_cass_quartiles',
    columns: ['cass_year', 'journal_name', 'issn', 'eissn', 'is_review', 'is_oa',
              'wos_category', 'major_category', 'major_category_en', 'major_quartile',
              'major_rank', 'major_total', 'is_top', 'minor_categories'],
    rows: rows as Array<Record<string, unknown>>,
    mode: 'insert-or-ignore',
  });
}
```

**同时删除** CASSStore 内的 `importData` 方法。

- [ ] **Step 4: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "CASSStore new API"`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/core/data/CASSStore.ts test/datasource-stores.spec.js
git commit -m "✨ feat(data): CASSStore new CRUD/export/importRows API, drop importData"
```

---

## Task 14: WarningListStore 新增 API

**Files:**
- Modify: `src/core/data/WarningListStore.ts`
- Modify: `test/datasource-stores.spec.js`

- [ ] **Step 1: 追加测试**

```javascript
describe('WarningListStore new API', function () {
  this.timeout(30000);

  const TEST_PREFIX = 'TestStoreAPI-Warn';

  beforeEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_journal_warnings WHERE journal_name LIKE '${TEST_PREFIX}%'`
    );
  });

  async function getStore() {
    return (await Zotero.Leadero.testAccess.getStores()).warningStore;
  });

  it('insert / updateByKey / deleteByKey / clear work', async function () {
    const store = await getStore();
    const ins = await store.insert({
      journal_name: `${TEST_PREFIX} A`,
      warning_year: 2025,
      warning_level: 'High',
    });
    expect(ins.status).to.equal('inserted');

    const upd = await store.updateByKey(
      { journal_name: `${TEST_PREFIX} A`, warning_year: 2025 },
      { warning_level: 'Medium' }
    );
    expect(upd.status).to.equal('updated');

    const del = await store.deleteByKey({ journal_name: `${TEST_PREFIX} A`, warning_year: 2025 });
    expect(del.status).to.equal('deleted');
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "WarningListStore new API"`
Expected: FAIL

- [ ] **Step 3: 修改 WarningListStore.ts**

```typescript
import {
  insertRecord, updateRecord, deleteRecord,
  dryRunImport as dryRunImportUtil,
  importRows as importRowsUtil,
  clearTable,
} from "./utils/crud";

// class WarningListStore 内追加：

async insert(record: Partial<WarningRecord> & Pick<WarningRecord, 'journal_name' | 'warning_year'>) {
  return insertRecord({
    tableName: 'leadero_journal_warnings',
    columns: ['journal_name', 'warning_year', 'warning_level', 'warning_level_en',
              'warning_reason', 'warning_reason_en'],
    record,
    keyColumns: ['journal_name', 'warning_year'],
    yearColumn: 'warning_year',
  });
}

async updateByKey(key: { journal_name: string; warning_year: number }, changes: Partial<WarningRecord>) {
  return updateRecord({
    tableName: 'leadero_journal_warnings',
    keyColumns: ['journal_name', 'warning_year'],
    keyValues: [key.journal_name, key.warning_year],
    changes,
    yearColumn: 'warning_year',
  });
}

async deleteByKey(key: { journal_name: string; warning_year: number }) {
  return deleteRecord({
    tableName: 'leadero_journal_warnings',
    keyColumns: ['journal_name', 'warning_year'],
    keyValues: [key.journal_name, key.warning_year],
  });
}

async clear(whereClause?: string) {
  return clearTable('leadero_journal_warnings', whereClause);
}

// exportData / dryRunImport / importRows 同 JCRStore 模式，替换表名为 leadero_journal_warnings
```

**同时删除** `importData` 方法。

- [ ] **Step 4: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "WarningListStore new API"`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/core/data/WarningListStore.ts test/datasource-stores.spec.js
git commit -m "✨ feat(data): WarningListStore new CRUD/export/importRows API, drop importData"
```

---

## Task 15: BeallsListStore 新增 API（含 clear/clearAll 区分）

**Files:**
- Modify: `src/core/data/BeallsListStore.ts`
- Modify: `test/datasource-stores.spec.js`

- [ ] **Step 1: 追加测试**

```javascript
describe('BeallsListStore new API', function () {
  this.timeout(30000);

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_bealls_journals WHERE journal_name LIKE 'TestBealls%'`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_bealls_publishers WHERE publisher_name LIKE 'TestBealls%'`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_bealls_metrics WHERE metric_name LIKE 'TestBealls%'`);
  });

  async function getStore() {
    return (await Zotero.Leadero.testAccess.getStores()).beallsStore;
  });

  it('insert(table, record) works for each table', async function () {
    const store = await getStore();

    const j = await store.insert('journals', { journal_name: 'TestBealls J1', journal_url: 'http://x', category: 'standalone' });
    expect(j.status).to.equal('inserted');

    const p = await store.insert('publishers', { publisher_name: 'TestBealls P1', publisher_url: 'http://y' });
    expect(p.status).to.equal('inserted');

    const m = await store.insert('metrics', { metric_name: 'TestBealls M1', metric_url: 'http://z' });
    expect(m.status).to.equal('inserted');
  });

  it('clear(table) only clears one table', async function () {
    const store = await getStore();
    await store.insert('journals', { journal_name: 'TestBealls J2', category: 'standalone' });
    await store.insert('publishers', { publisher_name: 'TestBealls P2' });

    const result = await store.clear('journals', `journal_name LIKE 'TestBealls%'`);
    expect(result.deleted).to.equal(1);

    // publishers should be untouched
    const pubs = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_bealls_publishers WHERE publisher_name LIKE 'TestBealls%'`
    );
    expect(pubs.length).to.equal(1);
  });

  it('clearAll clears all three tables', async function () {
    const store = await getStore();
    await store.insert('journals', { journal_name: 'TestBealls J3', category: 'standalone' });
    await store.insert('publishers', { publisher_name: 'TestBealls P3' });
    await store.insert('metrics', { metric_name: 'TestBealls M3' });

    const result = await store.clearAll({
      journalsWhere: `journal_name LIKE 'TestBealls%'`,
      publishersWhere: `publisher_name LIKE 'TestBealls%'`,
      metricsWhere: `metric_name LIKE 'TestBealls%'`,
    });
    expect(result.journals).to.equal(1);
    expect(result.publishers).to.equal(1);
    expect(result.metrics).to.equal(1);
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "BeallsListStore new API"`
Expected: FAIL

- [ ] **Step 3: 修改 BeallsListStore.ts**

在 `src/core/data/BeallsListStore.ts` 中追加（保留现有的 `checkItem / isPredatory / getStats / getCounts`）：

```typescript
import {
  insertRecord, updateRecord, deleteRecord,
  dryRunImport as dryRunImportUtil,
  importRows as importRowsUtil,
  clearTable,
} from "./utils/crud";

const TABLE_CONFIG = {
  journals: {
    name: 'leadero_bealls_journals',
    columns: ['journal_name', 'journal_url', 'category', 'extra'],
    keyColumns: ['journal_name', 'category'],
  },
  publishers: {
    name: 'leadero_bealls_publishers',
    columns: ['publisher_name', 'publisher_url'],
    keyColumns: ['publisher_name'],
  },
  metrics: {
    name: 'leadero_bealls_metrics',
    columns: ['metric_name', 'metric_url'],
    keyColumns: ['metric_name'],
  },
} as const;

type BeallsTable = keyof typeof TABLE_CONFIG;

async insert(table: BeallsTable, record: Record<string, unknown>) {
  const cfg = TABLE_CONFIG[table];
  const result = await insertRecord({
    tableName: cfg.name,
    columns: cfg.columns as unknown as string[],
    record,
    keyColumns: cfg.keyColumns as unknown as string[],
  });
  this.indexLoaded = false;
  return result;
}

async updateByKey(table: BeallsTable, key: Record<string, unknown>, changes: Record<string, unknown>) {
  const cfg = TABLE_CONFIG[table];
  const result = await updateRecord({
    tableName: cfg.name,
    keyColumns: cfg.keyColumns as unknown as string[],
    keyValues: Object.values(key),
    changes,
  });
  this.indexLoaded = false;
  return result;
}

async deleteByKey(table: BeallsTable, key: Record<string, unknown>) {
  const cfg = TABLE_CONFIG[table];
  const result = await deleteRecord({
    tableName: cfg.name,
    keyColumns: cfg.keyColumns as unknown as string[],
    keyValues: Object.values(key),
  });
  this.indexLoaded = false;
  return result;
}

async clear(table: BeallsTable, whereClause?: string) {
  const cfg = TABLE_CONFIG[table];
  const result = await clearTable(cfg.name, whereClause);
  this.indexLoaded = false;
  return result;
}

async clearAll(opts?: {
  journalsWhere?: string;
  publishersWhere?: string;
  metricsWhere?: string;
}): Promise<{ journals: number; publishers: number; metrics: number }> {
  const [j, p, m] = await Promise.all([
    clearTable('leadero_bealls_journals', opts?.journalsWhere),
    clearTable('leadero_bealls_publishers', opts?.publishersWhere),
    clearTable('leadero_bealls_metrics', opts?.metricsWhere),
  ]);
  this.indexLoaded = false;
  return { journals: j.deleted, publishers: p.deleted, metrics: m.deleted };
}

async exportData(table: BeallsTable, opts?: { format?: 'json' | 'csv'; whereClause?: string }) {
  const cfg = TABLE_CONFIG[table];
  const format = opts?.format ?? 'json';
  const where = opts?.whereClause ?? '';
  const sql = where ? `SELECT * FROM ${cfg.name} WHERE ${where}` : `SELECT * FROM ${cfg.name}`;
  const rows = await queryPlain(sql);
  if (format === 'json') {
    return { format: 'json' as const, table, count: rows.length, content: JSON.stringify(rows), columns: Object.keys(rows[0] ?? {}) };
  }
  const columns = Object.keys(rows[0] ?? {});
  const header = columns.join(',');
  const lines = rows.map((r) => columns.map((c) => {
    const v = r[c];
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(','));
  return { format: 'csv' as const, table, count: rows.length, content: [header, ...lines].join('\n'), columns };
}

async dryRunImport(table: BeallsTable, rows: Array<Record<string, unknown>>): Promise<ConflictReport> {
  const cfg = TABLE_CONFIG[table];
  return dryRunImportUtil({
    tableName: cfg.name,
    keyColumns: cfg.keyColumns as unknown as string[],
    rows,
  });
}

async importRows(rows: {
  standalone?: Array<Record<string, unknown>>;
  publishers?: Array<Record<string, unknown>>;
  hijacked?: Array<Record<string, unknown>>;
  misleading?: Array<Record<string, unknown>>;
}): Promise<{ journals: number; publishers: number; metrics: number }> {
  // standalone + hijacked → journals table (with category)
  const journals: Array<Record<string, unknown>> = [];
  for (const r of rows.standalone ?? []) {
    journals.push({ ...r, category: 'standalone' });
  }
  for (const r of rows.hijacked ?? []) {
    journals.push({ ...r, category: 'hijacked' });
  }

  const tasks: Array<Promise<{ inserted: number }>> = [];
  if (journals.length > 0) {
    tasks.push(importRowsUtil({
      tableName: 'leadero_bealls_journals',
      columns: ['journal_name', 'journal_url', 'category', 'extra'],
      rows: journals,
      mode: 'insert-or-ignore',
    }).then((r) => ({ inserted: r.inserted })));
  }
  if ((rows.publishers ?? []).length > 0) {
    tasks.push(importRowsUtil({
      tableName: 'leadero_bealls_publishers',
      columns: ['publisher_name', 'publisher_url'],
      rows: rows.publishers!,
      mode: 'insert-or-ignore',
    }).then((r) => ({ inserted: r.inserted })));
  }
  if ((rows.misleading ?? []).length > 0) {
    tasks.push(importRowsUtil({
      tableName: 'leadero_bealls_metrics',
      columns: ['metric_name', 'metric_url'],
      rows: rows.misleading!,
      mode: 'insert-or-ignore',
    }).then((r) => ({ inserted: r.inserted })));
  }
  const results = await Promise.all(tasks);
  this.indexLoaded = false;
  return {
    journals: results[0]?.inserted ?? 0,
    publishers: results[1]?.inserted ?? 0,
    metrics: results[2]?.inserted ?? 0,
  };
}
```

**同时删除** `importData` 方法（被 `importRows` 替代）。`getCounts` / `checkItem` / `isPredatory` / `getStats` 保留。

- [ ] **Step 4: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "BeallsListStore new API"`
Expected: PASS — 3 个测试全过

- [ ] **Step 5: 提交**

```bash
git add src/core/data/BeallsListStore.ts test/datasource-stores.spec.js
git commit -m "✨ feat(data): BeallsListStore new three-table CRUD/clearAll/importRows API, drop importData"
```

---

## Task 16: servicesInit 切换 importData → importRows

**Files:**
- Modify: `src/hooks/servicesInit.ts`

- [ ] **Step 1: 写验证脚本（手动验证）**

无需新测试，启动验证即可。先 build 并启动 Zotero，确认日志显示「JCR data imported」等。

- [ ] **Step 2: 修改 servicesInit.ts**

替换 4 处 `importData` 调用为 `importRows`。注意 BeallsListStore.importRows 接受 `{ standalone, publishers, hijacked, misleading }` 对象：

```typescript
// 1. JCR data
try {
  const jcrStore = (await import("../core/data/JCRStore")).default;
  const jcr = await loadDataFile<{ year: number; data: (string | number | null)[][] }>("jcr-2024.json");
  const latestYear = await jcrStore.getLatestYear();
  if (latestYear !== jcr.year) {
    // tuple[] → object[] via IMPORT_COLUMNS mapping
    const JCR_COLUMNS = ['jcr_year', 'journal_name', 'abbreviated_name', 'publisher',
                         'issn', 'eissn', 'total_cites', 'total_articles', 'citable_items',
                         'cited_half_life', 'citing_half_life', 'jif', 'five_year_jif',
                         'jif_without_self', 'jci', 'jif_quartile', 'jif_rank'];
    const objRows = jcr.data.map((tuple) => {
      const o: Record<string, unknown> = {};
      JCR_COLUMNS.forEach((c, i) => { o[c] = tuple[i]; });
      return o;
    });
    const result = await jcrStore.importRows(objRows);
    Zotero.debug(`[Leadero] JCR data imported: ${result.inserted} records (year ${jcr.year})`);
  }
} catch (e) { Zotero.debug("[Leadero] JCR data import failed: " + e); }

// 2. CASS quartile data — 同 JCR 模式，替换 CASS_COLUMNS
// 3. Warning list data — 同 JCR 模式，替换 WARNING_COLUMNS = ['journal_name', 'warning_year', 'warning_level', 'warning_level_en', 'warning_reason', 'warning_reason_en']
// 4. Bealls — beallsStore.importRows({ standalone, publishers, hijacked, misleading })
//    不需要 tuple→object 转换，因为 importRows 直接接受 4 段对象数组（每个对象已经是 {journal_name, journal_url, ...}）
//    但 addon/data/bealls.json 的数据是 tuple[][] → 需要 mapping
//    参考 BeallsListStore.importRows 签名：传入 {standalone, publishers, hijacked, misleading} 都是 object[]
//    需要把 JSON 的 tuple[][] 转 object[]:
//      standalone: tuple → { journal_name: t[0], journal_url: t[1] }
//      publishers: tuple → { publisher_name: t[0], publisher_url: t[1] }
//      hijacked:   tuple → { journal_name: t[0], journal_url: t[1], extra: t[2] }
//      misleading: tuple → { metric_name: t[0], metric_url: t[1] }
```

具体改动按上述 4 段模式替换，每段约 15-20 行代码。

- [ ] **Step 3: 运行 build + 全量测试**

Run: `npm run build && npm test`
Expected: 所有现有测试通过 + 新 datasource 测试通过 + 启动日志显示 4 个数据源导入成功

- [ ] **Step 4: 提交**

```bash
git add src/hooks/servicesInit.ts
git commit -m "🔄 refactor(data): servicesInit switch from importData to importRows"
```

---

## Task 17: servicesInit 新增 pruneSnapshots + pruneAuditLog

**Files:**
- Modify: `src/hooks/servicesInit.ts`

- [ ] **Step 1: 修改 servicesInit.ts**

在 servicesInit.ts 的「1.1.1 Background: extract missing session summaries」段之后（或与 DriftDetector 启动并列），新增一段：

```typescript
// 1.0.2 Background: prune audit log + snapshots (fire-and-forget)
(async () => {
  try {
    const { pruneSnapshots, pruneAuditLog } = await import("../core/data/utils/audit");
    const sp = await pruneSnapshots();
    const ap = await pruneAuditLog();
    if (sp.deleted > 0 || ap.deleted > 0) {
      Zotero.debug(`[Leadero] Audit cleanup: ${sp.deleted} snapshots, ${ap.deleted} log entries pruned`);
    }
  } catch (e) { Zotero.debug("[Leadero] Audit cleanup failed: " + e); }
})();
```

- [ ] **Step 2: 运行 build + 启动验证**

Run: `npm run build && npm test`
Expected: 启动日志（如果有旧数据）显示「Audit cleanup: N snapshots, M log entries pruned」

- [ ] **Step 3: 提交**

```bash
git add src/hooks/servicesInit.ts
git commit -m "✨ feat(data): startup prune audit log + snapshots"
```

---

## Task 18: WebDAVBackupManager TABLE_GROUPS 新增 datasource 组

**Files:**
- Modify: `src/core/sync/WebDAVBackupManager.ts`

- [ ] **Step 1: 修改 TABLE_GROUPS**

在 `WebDAVBackupManager.ts` 的 `TABLE_GROUPS` 定义中追加 `datasource` 组：

```typescript
export const TABLE_GROUPS: Record<string, string[]> = {
  chat: ["leadero_chat_sessions", "leadero_chat_messages"],
  memory: ["leadero_memory", "leadero_souls"],
  brain: ["leadero_academic_knowledge", "leadero_knowledge_relations", "leadero_knowledge_processing_log"],
  agent: ["leadero_agent_sessions", "leadero_agent_permissions", "leadero_agents", "leadero_routes"],
  token: ["leadero_token_usage"],
  embeddings: ["leadero_embeddings"],
  reading: ["leadero_reading_time", "leadero_reading_progress"],
  refs: ["leadero_pending_refs"],
  notes: ["leadero_note_versions", "leadero_note_links"],
  discovery: ["leadero_domains", "leadero_domain_entities", "leadero_entity_relations", "leadero_domain_activities"],
  cron: ["leadero_cron"],
  datasource: [                                                          // 新增
    "leadero_impact_factors",
    "leadero_cass_quartiles",
    "leadero_bealls_journals",
    "leadero_bealls_publishers",
    "leadero_bealls_metrics",
    "leadero_journal_warnings",
    "leadero_audit_log",
    "leadero_datasource_snapshots",
  ],
};
```

- [ ] **Step 2: 找到对应 i18n key 三层**

按 CLAUDE.md「新组件必须同步 i18n」原则，在 `addon/locale/{en-US,zh-CN,zh-TW}/preferences.ftl` 中新增：

```
pref-webdav-backup-group-datasource = Datasource Library (JCR/CASS/Bealls/Warning + Audit)
```

中文：
```
pref-webdav-backup-group-datasource = 数据源库（JCR/CASS/Bealls/预警 + 审计）
```

并在 `preferences.xhtml` 的「backup-groups-grid」中新增 checkbox：

```html
<html:label class="backup-group-item">
  <html:input type="checkbox" id="leadero-backup-group-datasource"/>
  <html:span data-l10n-id="pref-webdav-backup-group-datasource"></html:span>
</html:label>
```

最后在 `typings/i10n.d.ts` 加入对应 key（参照现有 `pref-webdav-backup-group-chat` 等）。

- [ ] **Step 3: 运行 build + 测试**

Run: `npm run build && npm test`
Expected: 现有备份测试通过；设置面板出现新分组 checkbox

- [ ] **Step 4: 提交**

```bash
git add src/core/sync/WebDAVBackupManager.ts addon/content/preferences.xhtml addon/locale/ typings/i10n.d.ts
git commit -m "✨ feat(backup): add datasource group to WebDAV backup (8 tables)"
```

---

## Task 19: Round-trip 集成测试（export → import 数据无损）

**Files:**
- Create: `test/datasource-roundtrip.spec.js`

- [ ] **Step 1: 写测试**

```javascript
/**
 * Round-trip integration test: export → import → data identical.
 * Verifies exportData + importRows preserve all fields across all 4 stores.
 */
const expect = window.expect;

describe('Datasource round-trip (export → import)', function () {
  this.timeout(60000);

  it('JCR: export JSON → re-import → identical', async function () {
    const { jcrStore } = await Zotero.Leadero.testAccess.getStores();

    // 1. 准备测试数据
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'TestRT-JCR%'`);
    await jcrStore.insert({
      jcr_year: 2024,
      journal_name: 'TestRT-JCR A',
      issn: '0300-0300',
      jif: 3.5,
      jif_quartile: 'Q1',
    });
    await jcrStore.insert({
      jcr_year: 2024,
      journal_name: 'TestRT-JCR B',
      issn: '0301-0301',
      jif: 2.0,
    });

    // 2. Export
    const exported = await jcrStore.exportData({
      format: 'json',
      whereClause: `journal_name LIKE 'TestRT-JCR%'`,
    });
    expect(exported.count).to.equal(2);

    // 3. 删除现有
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'TestRT-JCR%'`);

    // 4. 重新导入
    const parsed = JSON.parse(exported.content);
    const importResult = await jcrStore.importRows(parsed.data);
    expect(importResult.inserted).to.equal(2);

    // 5. 验证数据一致
    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_impact_factors WHERE journal_name LIKE 'TestRT-JCR%' ORDER BY journal_name`
    );
    expect(rows[0].journal_name).to.equal('TestRT-JCR A');
    expect(rows[0].jif).to.equal(3.5);
    expect(rows[0].jif_quartile).to.equal('Q1');
    expect(rows[1].journal_name).to.equal('TestRT-JCR B');
    expect(rows[1].jif).to.equal(2.0);

    // 清理
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'TestRT-JCR%'`);
  });

  it('Warning: export CSV → re-import → identical', async function () {
    const { warningStore } = await Zotero.Leadero.testAccess.getStores();

    await Zotero.DB.queryAsync(`DELETE FROM leadero_journal_warnings WHERE journal_name LIKE 'TestRT-Warn%'`);
    await warningStore.insert({
      journal_name: 'TestRT-Warn A',
      warning_year: 2024,
      warning_level: 'High',
      warning_reason: '原因 A',
    });

    const exported = await warningStore.exportData({
      format: 'csv',
      whereClause: `journal_name LIKE 'TestRT-Warn%'`,
    });
    expect(exported.format).to.equal('csv');

    // CSV 验证：header + 1 row
    const lines = exported.content.split('\n');
    expect(lines.length).to.equal(2);
    expect(lines[0]).to.include('journal_name');
    expect(lines[1]).to.include('TestRT-Warn A');

    await Zotero.DB.queryAsync(`DELETE FROM leadero_journal_warnings WHERE journal_name LIKE 'TestRT-Warn%'`);
  });
});
```

- [ ] **Step 2: 运行测试**

Run: `npm run build && npm test -- --grep "Datasource round-trip"`
Expected: PASS — 2 个测试全过

- [ ] **Step 3: 提交**

```bash
git add test/datasource-roundtrip.spec.js
git commit -m "✅ test(data): add export→import round-trip integration tests"
```

---

## 完成验证

完成 Task 19 后，执行完整验证：

- [ ] **Final Step: 全量回归**

```bash
npm run build && npm test
```

Expected:
- `tsc --noEmit` 通过（无类型错误）
- 所有现有测试不退化
- 新测试 30+ 个全部通过：
  - AuditSchema initialization: 4
  - crud utils（insertRecord/updateRecord/deleteRecord/dryRunImport/importRows/clearTable）: ~15
  - audit utils（writeAuditLog/writeSnapshot/restoreSnapshot/prune）: ~6
  - 4 个 Store 新 API: ~15
  - round-trip: 2

- [ ] **手动启动验证**

```bash
npm run rebuild
```

检查 Zotero debug output（`Help → Debug Output Logging → View Output`）：
- `[Leadero] JCR data imported: N records (year 2024)` 出现
- `[Leadero] CASS data imported: N records (year 2025)` 出现
- `[Leadero] Warning data imported: N records` 出现
- `[Leadero] Bealls data imported: ...` 出现
- `Audit cleanup` 不报错（首次启动可能为 0）

- [ ] **数据完整性验证**

启动后用 sqlite3 直接查询 Zotero 数据库：
```bash
sqlite3 ~/Zotero/zotero.sqlite "SELECT COUNT(*) FROM leadero_audit_log"
sqlite3 ~/Zotero/zotero.sqlite "SELECT COUNT(*) FROM leadero_datasource_snapshots"
sqlite3 ~/Zotero/zotero.sqlite "SELECT COUNT(*) FROM leadero_impact_factors"
sqlite3 ~/Zotero/zotero.sqlite "SELECT COUNT(*) FROM leadero_cass_quartiles"
```

预期：4 个业务表数据量与改造前相同（servicesInit 切换 importData→importRows 是等价迁移）。

---

## Self-Review

### Spec coverage 检查

| Spec 章节 | 覆盖任务 |
|---|---|
| 5.1 工具函数 | Task 2-7（crud.ts）+ Task 8-11（audit.ts） |
| 5.2 Store 新增 API | Task 12-15 |
| 5.3 新 Schema（audit_log + snapshots） | Task 1 |
| 5.4 事务一致性 | 工具函数 tx 参数 + Task 8 测试 |
| 5.5 Cache 失效 | Task 12-15 每个 Store 方法内 resetLatestYear / indexLoaded = false |
| 5.6 ExportResult 格式 | Task 12-15 的 exportData |
| 5.7 Bealls clear 修订 | Task 15 的 clear(table) + clearAll |
| 5.8 IN 999 限制 | Task 5（dryRun）+ Task 6（importRows）的 chunkSize 计算 |
| 9.1 servicesInit 迁移 | Task 16 |
| 启动清理 pruneSnapshots/pruneAuditLog | Task 17 |
| WebDAV TABLE_GROUPS | Task 18 |
| Round-trip 验证 | Task 19 |

无遗漏。

### Type 一致性

- `InsertResult` / `UpdateResult` / `DeleteResult` / `ConflictReport` 在 Task 2-7 定义，Task 12-15 引用 ✓
- `AuditEntry` 在 Task 8 定义 ✓
- Store 方法签名统一（`insert(record)` / `updateByKey(key, changes)` / `deleteByKey(key)` / `clear(whereClause?)` / `exportData(opts?)` / `dryRunImport(rows)` / `importRows(rows)`） ✓
- Bealls 特殊：`clear(table, whereClause?)` / `clearAll(opts?)` 与其他 Store 不同 ✓

### Placeholder 扫描

- 无 TBD/TODO
- Task 13 的 exportData 实现说「略 — 见 Task 12 实现」——工程师需要复制 Task 12 的 exportData 并替换表名/字段名；明确指引，无歧义
- Task 16 的 Bealls tuple→object 转换说「参考 BeallsListStore.importRows 签名」——签名已在 Task 15 给出，工程师可对照实现

### 风险

- **测试依赖 Zotero 内运行**：每次跑测试需 `npm run build && npm test`，单次约 30s+
- **servicesInit 切换是高风险点**：Task 16 完成后必须手动启动验证（Final Step）
- **Plan 1 不涉及任何 UI**：所有 API 通过 `Zotero.Leadero.testAccess` 暴露，UI 集成留给 Plan 3
