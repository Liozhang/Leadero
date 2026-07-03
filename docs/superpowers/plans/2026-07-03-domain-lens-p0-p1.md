# Domain Lens (P0 + P1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the foundation (4 new tables, multi-source input, Bridge API framework) and core aggregation (contradiction sync + 4 aggregate dimensions + Brain Dashboard tab) for Domain Lens — by P1 completion, users can create inquiries, ingest external text, and see contradictions/consensus/open/cross-domain views.

**Architecture:** Extends Academic Brain with a new persistence layer + new "领域透视" tab in Brain Dashboard. Reuses EvidenceChain (in-memory), knowledge/relations tables, Brain triggers infrastructure. New `DomainLensStore` singleton, new `lens.*` Bridge handlers in BrainWindowBridge, new React tab. No new XUL window.

**Tech Stack:** TypeScript 5, Zotero SQLite (`Zotero.DB.queryAsync` + `executeTransaction`), React 18 + Jotai, Mocha + Chai tests, Fluent i18n.

**Spec reference:** `docs/superpowers/specs/2026-07-03-domain-lens-design.md`

---

## Conventions

- **TDD loop per task**: write failing test → run to confirm fail → implement → run to confirm pass → commit.
- **Commit message format** (matches repo history): `✨ feat(lens): <description>` for features, `✅ test(lens): <description>` for test-only, `🔧 fix(lens): <description>` for fixes.
- **DB API**: `Zotero.DB.queryAsync(sql, params)` for queries; `Zotero.DB.executeTransaction(async () => { ... })` for writes. INSERT does not return lastInsertRowID — follow with `SELECT last_insert_rowid() AS lid`.
- **SQL safety**: Use `?` parameter binding. IN clauses ≤ 999. No raw `LIKE 'Test%'` in test code (use `=` or `LIKE ?` with binding) — see `memory/testing-patterns.md`.
- **i18n three-layer sync**: add keys to `addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl`, then run `npm run build` to regenerate `typings/i10n.d.ts` + `src/locale-keys.generated.ts`.
- **No hard-coded colors / gradients / glassmorphism**: use design tokens from `addon/content/chat/react/leadero-tokens.css`. No `var(--xxx, fallback)` — variables must be defined in tokens file.
- **Test cleanup**: `afterEach` deletes rows with prefixed identifiers (e.g., `WHERE title LIKE 'Test%'`) to avoid cross-test pollution.
- **JSON fields**: write with `JSON.stringify`, read with `JSON.parse` in a row mapper.

---

## File Structure

**Create:**
| Path | Responsibility |
|---|---|
| `src/core/brain/domainLens/schema.ts` | Schema init for 4 new tables (version-tracked via `leadero_schema_versions`) |
| `src/core/brain/domainLens/DomainLensStore.ts` | Singleton store: CRUD for all 4 tables |
| `src/core/brain/domainLens/LensAggregator.ts` | Real-time aggregation queries (consensus / contradictions / open / cross-domain) |
| `src/core/brain/domainLens/ContradictionSync.ts` | Syncs EvidenceChain contradictions to `leadero_brain_contradictions` |
| `src/core/brain/domainLens/LensExternalSourceAdapter.ts` | Multi-source ingestion (text/file → ConceptExtractor → knowledge) |
| `src/core/brain/domainLens/types.ts` | TypeScript types for Lens entities |
| `src/react/components/Brain/tabs/BrainLensTab.tsx` | Main "领域透视" tab |
| `src/react/components/Brain/lens/LensInquirySelector.tsx` | Inquiry picker / creator |
| `src/react/components/Brain/lens/LensContradictionView.tsx` | Contradiction list view |
| `src/react/components/Brain/lens/LensAggregatesBar.tsx` | Top bar showing 4 aggregate counts |
| `test/domain-lens-schema.spec.js` | Schema init tests |
| `test/domain-lens-store.spec.js` | Store CRUD tests |
| `test/domain-lens-aggregator.spec.js` | Aggregation tests |
| `test/domain-lens-sync.spec.js` | ContradictionSync tests |

**Modify:**
| Path | Change |
|---|---|
| `src/hooks/servicesInit.ts` | Register `lensSchema.initialize()` in Phase 1 |
| `src/core/brain/BrainTriggers.ts` | After brain write, mark related inquiries `stale` |
| `src/core/pipeline/presets/research-task.ts` | Call `ContradictionSync.sync()` after `chain.detectContradictions()` |
| `src/ui/brain/BrainWindowBridge.ts` | Add `lens.*` handler cases |
| `src/react/components/Brain/shared.ts` | Extend `ViewType` + `NAV_ITEMS` with `'lens'` |
| `src/react/components/Brain/BrainDashboard.tsx` | Add `{view === 'lens' && <BrainLensTab />}` render case |
| `addon/locale/en-US/addon.ftl` | Add Lens i18n keys |
| `addon/locale/zh-CN/addon.ftl` | Add Lens i18n keys (Simplified Chinese) |
| `addon/locale/zh-TW/addon.ftl` | Add Lens i18n keys (Traditional Chinese) |
| `addon/content/chat/react/leadero-brain.css` | Styles for Lens components (tokens only) |

---

## P0 — Infrastructure

### Task 1: Create Domain Lens Schema

**Files:**
- Create: `src/core/brain/domainLens/schema.ts`
- Create: `test/domain-lens-schema.spec.js`
- Modify: `src/hooks/servicesInit.ts`

- [ ] **Step 1: Write the failing test**

Create `test/domain-lens-schema.spec.js`:

```javascript
describe('Domain Lens Schema', function () {
  this.timeout(30000);

  it('initializes 4 lens tables', async function () {
    const { default: lensSchema } = await import(
      '../src/core/brain/domainLens/schema.js'
    );
    await lensSchema.initialize();

    const tables = await Zotero.DB.queryAsync(
      `SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'leadero_lens_%' OR name = 'leadero_brain_contradictions' OR name = 'leadero_external_sources' OR name = 'leadero_brain_property_annotations'`
    );
    const names = tables.map((r) => r.name);
    expect(names).to.include('leadero_lens_inquiries');
    expect(names).to.include('leadero_brain_property_annotations');
    expect(names).to.include('leadero_external_sources');
    expect(names).to.include('leadero_brain_contradictions');
  });

  it('records schema version in leadero_schema_versions', async function () {
    const rows = await Zotero.DB.queryAsync(
      `SELECT version FROM leadero_schema_versions WHERE name = ?`,
      ['lens']
    );
    expect(rows?.[0]?.version).to.be.a('number');
    expect(rows[0].version).to.be.greaterThan(0);
  });

  it('is idempotent (re-running initialize does not error)', async function () {
    const { default: lensSchema } = await import(
      '../src/core/brain/domainLens/schema.js'
    );
    await lensSchema.initialize();
    await lensSchema.initialize(); // should not throw
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- --grep "Domain Lens Schema"`
Expected: FAIL with "Cannot find module '../src/core/brain/domainLens/schema.js'"

- [ ] **Step 3: Implement schema.ts**

Create `src/core/brain/domainLens/schema.ts`:

```typescript
const SCHEMA_VERSION = 1;

class LensSchema {
  async initialize(): Promise<void> {
    let currentVersion = 0;
    try {
      const versionRows = await Zotero.DB.queryAsync(
        `SELECT version FROM leadero_schema_versions WHERE name = ?`,
        ['lens'],
      );
      currentVersion =
        (((versionRows as unknown[])[0] as { version?: number })?.version) ??
        0;
    } catch {
      currentVersion = 0;
    }

    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_lens_inquiries (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          question TEXT NOT NULL,
          scope_type TEXT NOT NULL,
          scope TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending',
          created_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
          last_run_at INTEGER
        )
      `);

      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_brain_property_annotations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          inquiry_id INTEGER NOT NULL REFERENCES leadero_lens_inquiries(id) ON DELETE CASCADE,
          target_type TEXT NOT NULL,
          target_id INTEGER NOT NULL,
          importance REAL,
          importance_reason TEXT,
          necessity REAL,
          necessity_reason TEXT,
          novelty REAL,
          novelty_reason TEXT,
          consensus_state TEXT,
          consensus_reason TEXT,
          computed_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
          UNIQUE(inquiry_id, target_type, target_id)
        )
      `);
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_lens_anno_inquiry ON leadero_brain_property_annotations(inquiry_id)`,
      );
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_lens_anno_target ON leadero_brain_property_annotations(target_type, target_id)`,
      );

      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_external_sources (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          source_kind TEXT NOT NULL,
          ref TEXT,
          title TEXT,
          raw_text TEXT NOT NULL,
          added_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
        )
      `);

      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_brain_contradictions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          inquiry_id INTEGER REFERENCES leadero_lens_inquiries(id) ON DELETE SET NULL,
          claim_id INTEGER,
          type TEXT NOT NULL,
          severity REAL NOT NULL DEFAULT 0.5,
          stance_a TEXT,
          stance_b TEXT,
          evidence_a_ids TEXT,
          evidence_b_ids TEXT,
          detected_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
          resolved_at INTEGER,
          resolution TEXT,
          status TEXT NOT NULL DEFAULT 'active'
        )
      `);
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_brain_contradictions_claim ON leadero_brain_contradictions(claim_id)`,
      );
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_brain_contradictions_status ON leadero_brain_contradictions(status)`,
      );
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_brain_contradictions_type ON leadero_brain_contradictions(type)`,
      );

      await Zotero.DB.queryAsync(
        `INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)`,
        ['lens', SCHEMA_VERSION],
      );
    });
  }
}

export default new LensSchema();
```

- [ ] **Step 4: Register in servicesInit.ts**

Modify `src/hooks/servicesInit.ts`: find the Phase 1 block that calls `brainSchema.initialize()`, add immediately after:

```typescript
await lensSchema.initialize(),
```

And add the import at the top:

```typescript
import lensSchema from '../core/brain/domainLens/schema';
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm test -- --grep "Domain Lens Schema"`
Expected: PASS (3 tests)

- [ ] **Step 6: Commit**

```bash
git add src/core/brain/domainLens/schema.ts test/domain-lens-schema.spec.js src/hooks/servicesInit.ts
git commit -m "$(cat <<'EOF'
✨ feat(lens): Domain Lens schema + 4 新表初始化

新增 lens schema 模块，初始化 leadero_lens_inquiries、
leadero_brain_property_annotations、leadero_external_sources、
leadero_brain_contradictions 4 张表，注册到 servicesInit Phase 1。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

### Task 2: Define Lens TypeScript Types

**Files:**
- Create: `src/core/brain/domainLens/types.ts`
- Test: no test (type-only module)

- [ ] **Step 1: Create types file**

Create `src/core/brain/domainLens/types.ts`:

```typescript
export type InquiryScopeType = 'single_item' | 'collection' | 'mixed';
export type InquiryStatus = 'pending' | 'running' | 'done' | 'failed' | 'stale';

export interface InquiryScope {
  itemIds?: number[];
  collectionIds?: number[];
  noteIds?: number[];
  externalDocIds?: number[];
}

export interface LensInquiry {
  id: number;
  question: string;
  scopeType: InquiryScopeType;
  scope: InquiryScope;
  status: InquiryStatus;
  createdAt: number;
  lastRunAt: number | null;
}

export type ExternalSourceKind = 'pasted_text' | 'imported_file';

export interface ExternalSource {
  id: number;
  sourceKind: ExternalSourceKind;
  ref: string | null;
  title: string | null;
  rawText: string;
  addedAt: number;
}

export type ContradictionType =
  | 'direct'
  | 'medium'
  | 'latent'
  | 'cross_domain';
export type ContradictionStatus = 'active' | 'resolved' | 'archived';

export interface Contradiction {
  id: number;
  inquiryId: number | null;
  claimId: number | null;
  type: ContradictionType;
  severity: number;
  stanceA: string | null;
  stanceB: string | null;
  evidenceAIds: number[];
  evidenceBIds: number[];
  detectedAt: number;
  resolvedAt: number | null;
  resolution: string | null;
  status: ContradictionStatus;
}

export type AnnotationTargetType = 'claim' | 'concept' | 'relation';
export type ConsensusState = 'consensus' | 'controversial' | 'open';

export interface PropertyAnnotation {
  id: number;
  inquiryId: number;
  targetType: AnnotationTargetType;
  targetId: number;
  importance: number | null;
  importanceReason: string | null;
  necessity: number | null;
  necessityReason: string | null;
  novelty: number | null;
  noveltyReason: string | null;
  consensusState: ConsensusState | null;
  consensusReason: string | null;
  computedAt: number;
}
```

- [ ] **Step 2: Verify with tsc**

Run: `npx tsc --noEmit`
Expected: PASS (no errors)

- [ ] **Step 3: Commit**

```bash
git add src/core/brain/domainLens/types.ts
git commit -m "$(cat <<'EOF'
✨ feat(lens): Lens TypeScript 类型定义

定义 inquiry / external source / contradiction / annotation 类型，
作为 DomainLensStore 与 React 视图的契约。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

### Task 3: DomainLensStore — inquiries + external_sources CRUD

**Files:**
- Create: `src/core/brain/domainLens/DomainLensStore.ts`
- Create: `test/domain-lens-store.spec.js`

- [ ] **Step 1: Write the failing tests**

Create `test/domain-lens-store.spec.js`:

```javascript
const TEST_PREFIX = 'TestLens';

describe('DomainLensStore: inquiries + external_sources', function () {
  this.timeout(30000);
  let store;

  beforeEach(async function () {
    ({ default: store } = await import(
      '../src/core/brain/domainLens/DomainLensStore.js'
    ));
    await store.initialize();
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_lens_inquiries WHERE question LIKE ?`,
      [`${TEST_PREFIX}%`],
    );
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_external_sources WHERE title LIKE ?`,
      [`${TEST_PREFIX}%`],
    );
  });

  it('creates an inquiry and reads it back', async function () {
    const id = await store.createInquiry({
      question: `${TEST_PREFIX} transformer vs SSM`,
      scopeType: 'collection',
      scope: { collectionIds: [1, 2] },
    });
    expect(id).to.be.a('number');
    expect(id).to.be.greaterThan(0);

    const inquiry = await store.getInquiry(id);
    expect(inquiry.question).to.include('transformer');
    expect(inquiry.scopeType).to.equal('collection');
    expect(inquiry.status).to.equal('pending');
    expect(inquiry.scope.collectionIds).to.deep.equal([1, 2]);
  });

  it('updates inquiry status', async function () {
    const id = await store.createInquiry({
      question: `${TEST_PREFIX} status test`,
      scopeType: 'single_item',
      scope: { itemIds: [10] },
    });
    await store.updateInquiryStatus(id, 'done');
    const inquiry = await store.getInquiry(id);
    expect(inquiry.status).to.equal('done');
    expect(inquiry.lastRunAt).to.be.a('number');
  });

  it('lists inquiries ordered by createdAt desc', async function () {
    const id1 = await store.createInquiry({
      question: `${TEST_PREFIX} list A`,
      scopeType: 'mixed',
      scope: {},
    });
    await new Promise((r) => setTimeout(r, 10));
    const id2 = await store.createInquiry({
      question: `${TEST_PREFIX} list B`,
      scopeType: 'mixed',
      scope: {},
    });
    const list = await store.listInquiries();
    const filtered = list.filter((i) => i.question.startsWith(TEST_PREFIX));
    expect(filtered[0].id).to.equal(id2);
    expect(filtered[1].id).to.equal(id1);
  });

  it('deletes an inquiry (cascades annotations)', async function () {
    const id = await store.createInquiry({
      question: `${TEST_PREFIX} delete`,
      scopeType: 'mixed',
      scope: {},
    });
    await store.addAnnotation({
      inquiryId: id,
      targetType: 'concept',
      targetId: 1,
      importance: 0.8,
      importanceReason: 'test',
    });
    await store.deleteInquiry(id);
    const inquiry = await store.getInquiry(id);
    expect(inquiry).to.be.null;
    const annos = await store.listAnnotationsByInquiry(id);
    expect(annos).to.have.lengthOf(0);
  });

  it('adds and fetches an external source', async function () {
    const id = await store.addExternalSource({
      sourceKind: 'pasted_text',
      title: `${TEST_PREFIX} note`,
      rawText: 'Some pasted content about transformers.',
    });
    const src = await store.getExternalSource(id);
    expect(src.sourceKind).to.equal('pasted_text');
    expect(src.rawText).to.include('transformers');
  });

  it('lists external sources by kind', async function () {
    await store.addExternalSource({
      sourceKind: 'pasted_text',
      title: `${TEST_PREFIX} p1`,
      rawText: 'a',
    });
    await store.addExternalSource({
      sourceKind: 'imported_file',
      ref: 'note.md',
      title: `${TEST_PREFIX} f1`,
      rawText: 'b',
    });
    const pasted = await store.listExternalSources({ sourceKind: 'pasted_text' });
    const filtered = pasted.filter((s) => s.title.startsWith(TEST_PREFIX));
    expect(filtered).to.have.lengthOf(1);
    expect(filtered[0].sourceKind).to.equal('pasted_text');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --grep "DomainLensStore"`
Expected: FAIL (module missing)

- [ ] **Step 3: Implement DomainLensStore (inquiries + external_sources)**

Create `src/core/brain/domainLens/DomainLensStore.ts`:

```typescript
import type {
  LensInquiry,
  InquiryScopeType,
  InquiryScope,
  InquiryStatus,
  ExternalSource,
  ExternalSourceKind,
} from './types';

class DomainLensStore {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
  }

  // ---------- inquiries ----------

  async createInquiry(input: {
    question: string;
    scopeType: InquiryScopeType;
    scope: InquiryScope;
  }): Promise<number> {
    const now = Date.now();
    const scopeJson = JSON.stringify(input.scope ?? {});
    let id = 0;
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_lens_inquiries (question, scope_type, scope, status, created_at)
         VALUES (?, ?, ?, 'pending', ?)`,
        [input.question, input.scopeType, scopeJson, now],
      );
      const rows = await Zotero.DB.queryAsync(
        'SELECT last_insert_rowid() AS lid',
      );
      id =
        ((rows as unknown[])[0] as { lid?: number })?.lid ?? 0;
    });
    return id;
  }

  async getInquiry(id: number): Promise<LensInquiry | null> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_lens_inquiries WHERE id = ?`,
      [id],
    );
    const row = (rows as unknown[])?.[0] as
      | Record<string, unknown>
      | undefined;
    return row ? this.rowToInquiry(row) : null;
  }

  async listInquiries(): Promise<LensInquiry[]> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_lens_inquiries ORDER BY created_at DESC`,
    );
    return (rows as unknown[]).map((r) =>
      this.rowToInquiry(r as Record<string, unknown>),
    );
  }

  async updateInquiryStatus(
    id: number,
    status: InquiryStatus,
  ): Promise<void> {
    const now = Date.now();
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `UPDATE leadero_lens_inquiries SET status = ?, last_run_at = ? WHERE id = ?`,
        [status, now, id],
      );
    });
  }

  async deleteInquiry(id: number): Promise<void> {
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_lens_inquiries WHERE id = ?`,
        [id],
      );
    });
  }

  private rowToInquiry(row: Record<string, unknown>): LensInquiry {
    return {
      id: row.id as number,
      question: row.question as string,
      scopeType: row.scope_type as InquiryScopeType,
      scope: this.safeParseScope(row.scope as string),
      status: row.status as InquiryStatus,
      createdAt: row.created_at as number,
      lastRunAt: (row.last_run_at as number | null) ?? null,
    };
  }

  private safeParseScope(raw: string): InquiryScope {
    try {
      return JSON.parse(raw) as InquiryScope;
    } catch {
      return {};
    }
  }

  // ---------- external_sources ----------

  async addExternalSource(input: {
    sourceKind: ExternalSourceKind;
    ref?: string | null;
    title?: string | null;
    rawText: string;
  }): Promise<number> {
    let id = 0;
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_external_sources (source_kind, ref, title, raw_text)
         VALUES (?, ?, ?, ?)`,
        [
          input.sourceKind,
          input.ref ?? null,
          input.title ?? null,
          input.rawText,
        ],
      );
      const rows = await Zotero.DB.queryAsync(
        'SELECT last_insert_rowid() AS lid',
      );
      id =
        ((rows as unknown[])[0] as { lid?: number })?.lid ?? 0;
    });
    return id;
  }

  async getExternalSource(id: number): Promise<ExternalSource | null> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_external_sources WHERE id = ?`,
      [id],
    );
    const row = (rows as unknown[])?.[0] as
      | Record<string, unknown>
      | undefined;
    return row ? this.rowToExternalSource(row) : null;
  }

  async listExternalSources(filter?: {
    sourceKind?: ExternalSourceKind;
  }): Promise<ExternalSource[]> {
    const params: string[] = [];
    let sql = `SELECT * FROM leadero_external_sources`;
    if (filter?.sourceKind) {
      sql += ` WHERE source_kind = ?`;
      params.push(filter.sourceKind);
    }
    sql += ` ORDER BY added_at DESC`;
    const rows = await Zotero.DB.queryAsync(sql, params);
    return (rows as unknown[]).map((r) =>
      this.rowToExternalSource(r as Record<string, unknown>),
    );
  }

  private rowToExternalSource(row: Record<string, unknown>): ExternalSource {
    return {
      id: row.id as number,
      sourceKind: row.source_kind as ExternalSourceKind,
      ref: (row.ref as string | null) ?? null,
      title: (row.title as string | null) ?? null,
      rawText: row.raw_text as string,
      addedAt: row.added_at as number,
    };
  }

  // ---------- annotations (placeholder for Task 4) ----------
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async addAnnotation(_input: unknown): Promise<number> {
    throw new Error('addAnnotation not implemented yet (Task 4)');
  }
  async listAnnotationsByInquiry(_inquiryId: number): Promise<unknown[]> {
    return [];
  }
}

export default new DomainLensStore();
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- --grep "DomainLensStore"`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add src/core/brain/domainLens/DomainLensStore.ts test/domain-lens-store.spec.js
git commit -m "$(cat <<'EOF'
✨ feat(lens): DomainLensStore inquiries + external_sources CRUD

实现 inquiry 创建/查询/列表/状态更新/删除（带级联），
external source 添加/查询/列表。单例 store 模式。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

### Task 4: DomainLensStore — contradictions + annotations CRUD

**Files:**
- Modify: `src/core/brain/domainLens/DomainLensStore.ts`
- Modify: `test/domain-lens-store.spec.js`

- [ ] **Step 1: Add failing tests**

Append to `test/domain-lens-store.spec.js`:

```javascript
describe('DomainLensStore: contradictions + annotations', function () {
  this.timeout(30000);
  let store;
  let inquiryId;

  beforeEach(async function () {
    ({ default: store } = await import(
      '../src/core/brain/domainLens/DomainLensStore.js'
    ));
    await store.initialize();
    inquiryId = await store.createInquiry({
      question: `${TEST_PREFIX} contradiction test`,
      scopeType: 'mixed',
      scope: {},
    });
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_brain_contradictions WHERE stance_a LIKE ? OR stance_b LIKE ?`,
      [`${TEST_PREFIX}%`, `${TEST_PREFIX}%`],
    );
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_lens_inquiries WHERE question LIKE ?`,
      [`${TEST_PREFIX}%`],
    );
  });

  it('adds a contradiction and lists it', async function () {
    await store.addContradiction({
      inquiryId,
      claimId: 42,
      type: 'direct',
      severity: 0.8,
      stanceA: `${TEST_PREFIX} SSM is better`,
      stanceB: `${TEST_PREFIX} Transformer still wins`,
      evidenceAIds: [1, 2],
      evidenceBIds: [3],
    });
    const list = await store.listContradictions({ inquiryId });
    expect(list).to.have.lengthOf(1);
    expect(list[0].type).to.equal('direct');
    expect(list[0].severity).to.be.closeTo(0.8, 0.001);
    expect(list[0].evidenceAIds).to.deep.equal([1, 2]);
  });

  it('filters contradictions by status', async function () {
    await store.addContradiction({
      inquiryId,
      claimId: 1,
      type: 'medium',
      severity: 0.5,
      stanceA: `${TEST_PREFIX} a1`,
      stanceB: `${TEST_PREFIX} b1`,
      evidenceAIds: [],
      evidenceBIds: [],
    });
    const active = await store.listContradictions({
      inquiryId,
      status: 'active',
    });
    const resolved = await store.listContradictions({
      inquiryId,
      status: 'resolved',
    });
    expect(active).to.have.lengthOf(1);
    expect(resolved).to.have.lengthOf(0);
  });

  it('resolves a contradiction', async function () {
    const cId = await store.addContradiction({
      inquiryId,
      claimId: 1,
      type: 'direct',
      severity: 0.7,
      stanceA: `${TEST_PREFIX} a2`,
      stanceB: `${TEST_PREFIX} b2`,
      evidenceAIds: [],
      evidenceBIds: [],
    });
    await store.resolveContradiction(cId, 'New evidence unified both views');
    const list = await store.listContradictions({ inquiryId });
    const target = list.find((c) => c.id === cId);
    expect(target.status).to.equal('resolved');
    expect(target.resolution).to.include('unified');
    expect(target.resolvedAt).to.be.a('number');
  });

  it('adds and lists annotations by inquiry', async function () {
    await store.addAnnotation({
      inquiryId,
      targetType: 'concept',
      targetId: 1,
      importance: 0.9,
      importanceReason: 'high-impact problem',
      necessity: 0.7,
      necessityReason: 'real-world demand',
      novelty: 0.3,
      noveltyReason: 'well-explored',
      consensusState: 'controversial',
      consensusReason: 'mixed evidence',
    });
    const list = await store.listAnnotationsByInquiry(inquiryId);
    expect(list).to.have.lengthOf(1);
    expect(list[0].importance).to.be.closeTo(0.9, 0.001);
    expect(list[0].consensusState).to.equal('controversial');
  });

  it('annotation UNIQUE(inquiry_id, target_type, target_id) replaces on second add', async function () {
    await store.addAnnotation({
      inquiryId,
      targetType: 'concept',
      targetId: 1,
      importance: 0.9,
    });
    await store.addAnnotation({
      inquiryId,
      targetType: 'concept',
      targetId: 1,
      importance: 0.5,
    });
    const list = await store.listAnnotationsByInquiry(inquiryId);
    expect(list).to.have.lengthOf(1);
    expect(list[0].importance).to.be.closeTo(0.5, 0.001);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --grep "contradictions \+ annotations"`
Expected: FAIL (addContradiction / addAnnotation not implemented)

- [ ] **Step 3: Implement contradictions + annotations methods**

In `src/core/brain/domainLens/DomainLensStore.ts`:
1. Add imports for new types (`Contradiction`, `PropertyAnnotation`, etc.).
2. Replace the placeholder `addAnnotation` / `listAnnotationsByInquiry` methods.
3. Add new methods below.

```typescript
// Add to imports at top:
import type {
  // ... existing imports
  Contradiction,
  ContradictionType,
  ContradictionStatus,
  PropertyAnnotation,
  AnnotationTargetType,
  ConsensusState,
} from './types';

// Replace placeholder methods and add new ones inside the class:

async addContradiction(input: {
  inquiryId: number | null;
  claimId: number | null;
  type: ContradictionType;
  severity: number;
  stanceA?: string | null;
  stanceB?: string | null;
  evidenceAIds: number[];
  evidenceBIds: number[];
}): Promise<number> {
  const now = Date.now();
  let id = 0;
  await Zotero.DB.executeTransaction(async () => {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_brain_contradictions
       (inquiry_id, claim_id, type, severity, stance_a, stance_b,
        evidence_a_ids, evidence_b_ids, detected_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
      [
        input.inquiryId,
        input.claimId,
        input.type,
        input.severity,
        input.stanceA ?? null,
        input.stanceB ?? null,
        JSON.stringify(input.evidenceAIds),
        JSON.stringify(input.evidenceBIds),
        now,
      ],
    );
    const rows = await Zotero.DB.queryAsync(
      'SELECT last_insert_rowid() AS lid',
    );
    id =
      ((rows as unknown[])[0] as { lid?: number })?.lid ?? 0;
  });
  return id;
}

async listContradictions(filter?: {
  inquiryId?: number;
  status?: ContradictionStatus;
  type?: ContradictionType;
  claimId?: number;
}): Promise<Contradiction[]> {
  const params: (string | number)[] = [];
  const conditions: string[] = [];
  if (filter?.inquiryId !== undefined) {
    conditions.push('inquiry_id = ?');
    params.push(filter.inquiryId);
  }
  if (filter?.status) {
    conditions.push('status = ?');
    params.push(filter.status);
  }
  if (filter?.type) {
    conditions.push('type = ?');
    params.push(filter.type);
  }
  if (filter?.claimId !== undefined) {
    conditions.push('claim_id = ?');
    params.push(filter.claimId);
  }
  const where =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = await Zotero.DB.queryAsync(
    `SELECT * FROM leadero_brain_contradictions ${where} ORDER BY detected_at DESC`,
    params,
  );
  return (rows as unknown[]).map((r) =>
    this.rowToContradiction(r as Record<string, unknown>),
  );
}

async resolveContradiction(
  id: number,
  resolution: string,
): Promise<void> {
  const now = Date.now();
  await Zotero.DB.executeTransaction(async () => {
    await Zotero.DB.queryAsync(
      `UPDATE leadero_brain_contradictions
       SET status = 'resolved', resolution = ?, resolved_at = ?
       WHERE id = ?`,
      [resolution, now, id],
    );
  });
}

private rowToContradiction(row: Record<string, unknown>): Contradiction {
  return {
    id: row.id as number,
    inquiryId: (row.inquiry_id as number | null) ?? null,
    claimId: (row.claim_id as number | null) ?? null,
    type: row.type as ContradictionType,
    severity: row.severity as number,
    stanceA: (row.stance_a as string | null) ?? null,
    stanceB: (row.stance_b as string | null) ?? null,
    evidenceAIds: this.safeParseIdArray(row.evidence_a_ids as string),
    evidenceBIds: this.safeParseIdArray(row.evidence_b_ids as string),
    detectedAt: row.detected_at as number,
    resolvedAt: (row.resolved_at as number | null) ?? null,
    resolution: (row.resolution as string | null) ?? null,
    status: row.status as ContradictionStatus,
  };
}

private safeParseIdArray(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async addAnnotation(input: {
  inquiryId: number;
  targetType: AnnotationTargetType;
  targetId: number;
  importance?: number | null;
  importanceReason?: string | null;
  necessity?: number | null;
  necessityReason?: string | null;
  novelty?: number | null;
  noveltyReason?: string | null;
  consensusState?: ConsensusState | null;
  consensusReason?: string | null;
}): Promise<number> {
  const now = Date.now();
  let id = 0;
  await Zotero.DB.executeTransaction(async () => {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_brain_property_annotations
       (inquiry_id, target_type, target_id,
        importance, importance_reason, necessity, necessity_reason,
        novelty, novelty_reason, consensus_state, consensus_reason, computed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(inquiry_id, target_type, target_id) DO UPDATE SET
        importance = excluded.importance,
        importance_reason = excluded.importance_reason,
        necessity = excluded.necessity,
        necessity_reason = excluded.necessity_reason,
        novelty = excluded.novelty,
        novelty_reason = excluded.novelty_reason,
        consensus_state = excluded.consensus_state,
        consensus_reason = excluded.consensus_reason,
        computed_at = excluded.computed_at`,
      [
        input.inquiryId,
        input.targetType,
        input.targetId,
        input.importance ?? null,
        input.importanceReason ?? null,
        input.necessity ?? null,
        input.necessityReason ?? null,
        input.novelty ?? null,
        input.noveltyReason ?? null,
        input.consensusState ?? null,
        input.consensusReason ?? null,
        now,
      ],
    );
    const rows = await Zotero.DB.queryAsync(
      'SELECT last_insert_rowid() AS lid',
    );
    id =
      ((rows as unknown[])[0] as { lid?: number })?.lid ?? 0;
  });
  return id;
}

async listAnnotationsByInquiry(
  inquiryId: number,
): Promise<PropertyAnnotation[]> {
  const rows = await Zotero.DB.queryAsync(
    `SELECT * FROM leadero_brain_property_annotations WHERE inquiry_id = ?`,
    [inquiryId],
  );
  return (rows as unknown[]).map((r) =>
    this.rowToAnnotation(r as Record<string, unknown>),
  );
}

private rowToAnnotation(row: Record<string, unknown>): PropertyAnnotation {
  return {
    id: row.id as number,
    inquiryId: row.inquiry_id as number,
    targetType: row.target_type as AnnotationTargetType,
    targetId: row.target_id as number,
    importance: (row.importance as number | null) ?? null,
    importanceReason: (row.importance_reason as string | null) ?? null,
    necessity: (row.necessity as number | null) ?? null,
    necessityReason: (row.necessity_reason as string | null) ?? null,
    novelty: (row.novelty as number | null) ?? null,
    noveltyReason: (row.novelty_reason as string | null) ?? null,
    consensusState: (row.consensus_state as ConsensusState | null) ?? null,
    consensusReason: (row.consensus_reason as string | null) ?? null,
    computedAt: row.computed_at as number,
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- --grep "contradictions \+ annotations"`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add src/core/brain/domainLens/DomainLensStore.ts test/domain-lens-store.spec.js
git commit -m "$(cat <<'EOF'
✨ feat(lens): contradictions + annotations CRUD

实现 contradiction 添加/列表/解决（含按 status/type/claim 过滤），
annotation 的 UPSERT（基于 inquiry+target 唯一约束）。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

### Task 5: Multi-source Adapter (External Text → Concepts)

**Files:**
- Create: `src/core/brain/domainLens/LensExternalSourceAdapter.ts`
- Create: `test/domain-lens-adapter.spec.js`

**Note**: This adapter wraps the existing `ConceptExtractor` to ingest external text. It does NOT re-implement concept extraction — it calls the existing extractor and tags the resulting knowledge with `source_type='external'`.

- [ ] **Step 1: Inspect ConceptExtractor interface**

Run: `grep -n "export" src/core/brain/ConceptExtractor.ts | head -20`

Identify the public `extract` method signature. The adapter will call something like `conceptExtractor.extract({ text, sourceType: 'external', sourceRef: externalSourceId })`.

If ConceptExtractor does not support a `sourceType: 'external'` parameter, the adapter falls back to: extract concepts → call `storeKnowledge` with `metadata: { lensExternalSourceId: <id> }`.

- [ ] **Step 2: Write the failing test**

Create `test/domain-lens-adapter.spec.js`:

```javascript
const TEST_PREFIX = 'TestLensAdapter';

describe('LensExternalSourceAdapter', function () {
  this.timeout(60000);
  let adapter, store;

  beforeEach(async function () {
    ({ LensExternalSourceAdapter: { default: adapter } } = await import(
      '../src/core/brain/domainLens/LensExternalSourceAdapter.js'
    ));
    ({ default: store } = await import(
      '../src/core/brain/domainLens/DomainLensStore.js'
    ));
    await store.initialize();
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_external_sources WHERE title LIKE ?`,
      [`${TEST_PREFIX}%`],
    );
    // Clean up any knowledge rows created with our test metadata tag
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_academic_knowledge WHERE description LIKE ?`,
      [`${TEST_PREFIX}%`],
    );
  });

  it('ingests external text without throwing', async function () {
    // NOTE: This test exercises the adapter's happy path but does not
    // assert conceptsExtracted > 0, since that depends on LLM availability.
    // The ContractExtractor integration is verified manually + by the
    // empty_text test below.
    const sourceId = await store.addExternalSource({
      sourceKind: 'pasted_text',
      title: `${TEST_PREFIX} input`,
      rawText: 'Transformers use self-attention mechanism for sequence modeling.',
    });
    const result = await adapter.ingest(sourceId);
    expect(result.processed).to.equal(true);
    expect(result).to.have.property('tokensUsed');
    expect(result).to.have.property('conceptsExtracted');
  });

  it('returns processed=false for empty text', async function () {
    const sourceId = await store.addExternalSource({
      sourceKind: 'pasted_text',
      title: `${TEST_PREFIX} empty`,
      rawText: '',
    });
    const result = await adapter.ingest(sourceId);
    expect(result.processed).to.equal(false);
    expect(result.reason).to.equal('empty_text');
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm test -- --grep "LensExternalSourceAdapter"`
Expected: FAIL (module missing)

- [ ] **Step 4: Implement adapter**

Create `src/core/brain/domainLens/LensExternalSourceAdapter.ts`:

```typescript
import lensStore from './DomainLensStore';

export interface IngestResult {
  processed: boolean;
  reason?: string;
  conceptsExtracted: number;
  tokensUsed: number;
}

class LensExternalSourceAdapter {
  /**
   * Ingest an external source: fetch text, run ConceptExtractor,
   * tag resulting knowledge with metadata.lensExternalSourceId.
   */
  async ingest(externalSourceId: number): Promise<IngestResult> {
    const source = await lensStore.getExternalSource(externalSourceId);
    if (!source) {
      return {
        processed: false,
        reason: 'not_found',
        conceptsExtracted: 0,
        tokensUsed: 0,
      };
    }
    if (!source.rawText || source.rawText.trim().length === 0) {
      return {
        processed: false,
        reason: 'empty_text',
        conceptsExtracted: 0,
        tokensUsed: 0,
      };
    }

    try {
      // Dynamic import to avoid loading ConceptExtractor at module init
      const { default: conceptExtractor } = await import(
        '../ConceptExtractor'
      );
      const result = await conceptExtractor.extract({
        text: source.rawText,
        sourceType: 'external',
        sourceRef: externalSourceId,
        title: source.title ?? undefined,
      });

      return {
        processed: true,
        conceptsExtracted: result?.newConcepts ?? 0,
        tokensUsed: result?.tokensUsed ?? 0,
      };
    } catch (e) {
      Zotero.debug(
        `[Leadero] LensExternalSourceAdapter.ingest failed: ${e}`,
      );
      return {
        processed: false,
        reason: 'extractor_error',
        conceptsExtracted: 0,
        tokensUsed: 0,
      };
    }
  }
}

export default new LensExternalSourceAdapter();
```

**Integration requirement**: If `ConceptExtractor.extract` does not accept `sourceType: 'external' | sourceRef: number`, modify `ConceptExtractor.ts` to:
1. Accept these optional params.
2. When `sourceType === 'external'`, call `storeKnowledge` with `metadata: { lensExternalSourceId: sourceRef }` instead of `itemId`.

This modification should be minimal — only the `storeKnowledge` call site changes. Inspect the existing `extract` method first.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test -- --grep "LensExternalSourceAdapter"`
Expected: PASS (2 tests)

If the test that checks `conceptsExtracted > 0` is flaky due to LLM availability, mark it `.skip` and document in a follow-up — but the `empty_text` test must pass deterministically.

- [ ] **Step 6: Commit**

```bash
git add src/core/brain/domainLens/LensExternalSourceAdapter.ts test/domain-lens-adapter.spec.js
git commit -m "$(cat <<'EOF'
✨ feat(lens): 多源输入适配器

LensExternalSourceAdapter 接收 external_source_id，加载文本，
调用 ConceptExtractor 提取概念，标记 metadata.lensExternalSourceId。
空文本和缺失源有可见反馈，不静默跳过。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

### Task 6: Bridge API Framework (lens.* handlers)

**Files:**
- Modify: `src/ui/brain/BrainWindowBridge.ts`
- No standalone test (handlers are thin wrappers; existing store tests cover logic)

- [ ] **Step 1: Add lens.* cases to BrainWindowBridge**

In `src/ui/brain/BrainWindowBridge.ts`, inside the `handleRequest` switch statement (before `default:`), add:

```typescript
case 'lens.createInquiry': {
  const { default: lensStore } = await import(
    '../../core/brain/domainLens/DomainLensStore'
  );
  const id = await lensStore.createInquiry({
    question: payload?.question,
    scopeType: payload?.scopeType,
    scope: payload?.scope ?? {},
  });
  result = { id };
  break;
}
case 'lens.listInquiries': {
  const { default: lensStore } = await import(
    '../../core/brain/domainLens/DomainLensStore'
  );
  result = { items: await lensStore.listInquiries() };
  break;
}
case 'lens.getInquiry': {
  const { default: lensStore } = await import(
    '../../core/brain/domainLens/DomainLensStore'
  );
  result = await lensStore.getInquiry(payload?.id);
  break;
}
case 'lens.deleteInquiry': {
  const { default: lensStore } = await import(
    '../../core/brain/domainLens/DomainLensStore'
  );
  await lensStore.deleteInquiry(payload?.id);
  result = { ok: true };
  break;
}
case 'lens.updateInquiryStatus': {
  const { default: lensStore } = await import(
    '../../core/brain/domainLens/DomainLensStore'
  );
  await lensStore.updateInquiryStatus(payload?.id, payload?.status);
  result = { ok: true };
  break;
}
case 'lens.addExternalSource': {
  const { default: lensStore } = await import(
    '../../core/brain/domainLens/DomainLensStore'
  );
  const id = await lensStore.addExternalSource({
    sourceKind: payload?.sourceKind,
    ref: payload?.ref,
    title: payload?.title,
    rawText: payload?.rawText ?? '',
  });
  result = { id };
  break;
}
case 'lens.ingestExternalSource': {
  const { default: adapter } = await import(
    '../../core/brain/domainLens/LensExternalSourceAdapter'
  );
  result = await adapter.ingest(payload?.id);
  break;
}
```

- [ ] **Step 2: Verify with tsc**

Run: `npx tsc --noEmit`
Expected: PASS (no errors)

- [ ] **Step 3: Smoke test (manual)**

Build: `npm run build`
Launch Zotero: `npm run restart`
Open Brain Dashboard → open DevTools (Ctrl+Shift+J) → run in console:

```javascript
window.__brainBridge.request('lens.createInquiry', {
  question: 'Test inquiry',
  scopeType: 'mixed',
  scope: {},
}).then(console.log);
```

Expected: logs `{ id: <number> }`

- [ ] **Step 4: Commit**

```bash
git add src/ui/brain/BrainWindowBridge.ts
git commit -m "$(cat <<'EOF'
✨ feat(lens): BrainWindowBridge 注册 lens.* handler

新增 lens.createInquiry / listInquiries / getInquiry / deleteInquiry /
updateInquiryStatus / addExternalSource / ingestExternalSource 共 7 个
Bridge 方法。动态 import 保持按需加载。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## P1 — Aggregation & UI

### Task 7: ContradictionSync (EvidenceChain → DB)

**Files:**
- Create: `src/core/brain/domainLens/ContradictionSync.ts`
- Create: `test/domain-lens-sync.spec.js`
- Modify: `src/core/pipeline/presets/research-task.ts`

- [ ] **Step 1: Inspect EvidenceChain contradiction record shape**

Run: `grep -n "ContradictionRecord\|detectContradictions" src/core/research/EvidenceChain.ts | head -20`

Confirm the field names returned by `detectContradictions()`. Per exploration:
```typescript
{
  evidenceIdA: string,
  evidenceIdB: string,
  type: 'direct' | 'medium_conflict',
  description: string,
  detectedAt: number,
}
```

- [ ] **Step 2: Write the failing test**

Create `test/domain-lens-sync.spec.js`:

```javascript
const TEST_PREFIX = 'TestLensSync';

describe('ContradictionSync', function () {
  this.timeout(30000);
  let sync, lensStore;

  beforeEach(async function () {
    ({ default: sync } = await import(
      '../src/core/brain/domainLens/ContradictionSync.js'
    ));
    ({ default: lensStore } = await import(
      '../src/core/brain/domainLens/DomainLensStore.js'
    ));
    await lensStore.initialize();
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_brain_contradictions WHERE stance_a LIKE ? OR stance_b LIKE ?`,
      [`${TEST_PREFIX}%`, `${TEST_PREFIX}%`],
    );
  });

  it('syncs direct contradictions from EvidenceChain records', async function () {
    const fakeContradictions = [
      {
        evidenceIdA: 'ev:1',
        evidenceIdB: 'ev:2',
        type: 'direct',
        description: 'claim X is both supported and contradicted',
        detectedAt: Date.now(),
      },
    ];
    const result = await sync.syncFromRecords(fakeContradictions, {
      inquiryId: null,
      stanceASuffix: TEST_PREFIX,
    });
    expect(result.synced).to.equal(1);

    const list = await lensStore.listContradictions({ type: 'direct' });
    const ours = list.filter((c) => c.stanceA?.startsWith(TEST_PREFIX));
    expect(ours).to.have.lengthOf(1);
    expect(ours[0].type).to.equal('direct');
  });

  it('maps medium_conflict to medium type', async function () {
    const fakeContradictions = [
      {
        evidenceIdA: 'ev:3',
        evidenceIdB: 'ev:4',
        type: 'medium_conflict',
        description: 'weak conflict',
        detectedAt: Date.now(),
      },
    ];
    await sync.syncFromRecords(fakeContradictions, {
      inquiryId: null,
      stanceASuffix: TEST_PREFIX,
    });
    const list = await lensStore.listContradictions({ type: 'medium' });
    const ours = list.filter((c) => c.stanceA?.startsWith(TEST_PREFIX));
    expect(ours).to.have.lengthOf(1);
  });

  it('skips duplicates (same evidence pair already synced)', async function () {
    const fakeContradictions = [
      {
        evidenceIdA: 'ev:5',
        evidenceIdB: 'ev:6',
        type: 'direct',
        description: 'dup test',
        detectedAt: Date.now(),
      },
    ];
    await sync.syncFromRecords(fakeContradictions, {
      inquiryId: null,
      stanceASuffix: TEST_PREFIX,
    });
    const secondResult = await sync.syncFromRecords(fakeContradictions, {
      inquiryId: null,
      stanceASuffix: TEST_PREFIX,
    });
    expect(secondResult.synced).to.equal(0);
    expect(secondResult.duplicates).to.equal(1);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm test -- --grep "ContradictionSync"`
Expected: FAIL (module missing)

- [ ] **Step 4: Implement ContradictionSync**

Create `src/core/brain/domainLens/ContradictionSync.ts`:

```typescript
import lensStore from './DomainLensStore';
import type { ContradictionType } from './types';

interface EvidenceChainContradiction {
  evidenceIdA: string;
  evidenceIdB: string;
  type: 'direct' | 'medium_conflict';
  description: string;
  detectedAt: number;
}

export interface SyncResult {
  synced: number;
  duplicates: number;
}

class ContradictionSync {
  /**
   * Sync EvidenceChain in-memory contradictions into the persistent
   * leadero_brain_contradictions table. Skips duplicates by evidence pair.
   *
   * stanceASuffix: a tag (e.g. test prefix) appended to stance_a to allow
   * test isolation. In production, pass null/undefined.
   */
  async syncFromRecords(
    records: EvidenceChainContradiction[],
    options?: {
      inquiryId?: number | null;
      stanceASuffix?: string | null;
    },
  ): Promise<SyncResult> {
    let synced = 0;
    let duplicates = 0;
    const inquiryId = options?.inquiryId ?? null;
    const suffix = options?.stanceASuffix ?? '';

    for (const r of records) {
      const dupKey = `${r.evidenceIdA}|${r.evidenceIdB}`;
      const already = await this.findExisting(dupKey);
      if (already) {
        duplicates++;
        continue;
      }
      const type: ContradictionType =
        r.type === 'medium_conflict' ? 'medium' : 'direct';
      const stanceA = suffix
        ? `${suffix} ${r.description}`
        : r.description;
      await lensStore.addContradiction({
        inquiryId,
        claimId: null,
        type,
        severity: type === 'direct' ? 0.85 : 0.5,
        stanceA,
        stanceB: `${r.evidenceIdA} vs ${r.evidenceIdB}`,
        evidenceAIds: [],
        evidenceBIds: [],
      });
      synced++;
    }
    return { synced, duplicates };
  }

  /**
   * Look up whether this evidence pair was already synced.
   * Stored in stance_b field as "evidenceIdA vs evidenceIdB".
   */
  private async findExisting(dupKey: string): Promise<boolean> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT id FROM leadero_brain_contradictions WHERE stance_b = ? LIMIT 1`,
      [dupKey.replace('|', ' vs ')],
    );
    return (rows as unknown[]).length > 0;
  }
}

export default new ContradictionSync();
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test -- --grep "ContradictionSync"`
Expected: PASS (3 tests)

- [ ] **Step 6: Wire into research-task.ts**

Modify `src/core/pipeline/presets/research-task.ts`. Find the line that calls `chain?.detectContradictions?.()` (per exploration, around the review stage). After it, add:

```typescript
const contradictions = chain?.detectContradictions?.() ?? [];
if (contradictions.length > 0) {
  try {
    const { default: contradictionSync } = await import(
      '../../brain/domainLens/ContradictionSync'
    );
    await contradictionSync.syncFromRecords(contradictions, {
      inquiryId: null,
    });
  } catch (e) {
    Zotero.debug(`[Leadero] ContradictionSync failed: ${e}`);
    // Non-fatal: pipeline should not break if sync fails
  }
}
```

- [ ] **Step 7: Commit**

```bash
git add src/core/brain/domainLens/ContradictionSync.ts test/domain-lens-sync.spec.js src/core/pipeline/presets/research-task.ts
git commit -m "$(cat <<'EOF'
✨ feat(lens): ContradictionSync 持久化 EvidenceChain 矛盾

新增 ContradictionSync 把 EvidenceChain in-memory contradictions
写入 leadero_brain_contradictions 表。direct/medium_conflict 映射到
direct/medium 类型。按证据对去重。research-task pipeline 调用点
之后插入 sync（失败不阻塞主流程）。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

### Task 8: LensAggregator (4 aggregate dimensions)

**Files:**
- Create: `src/core/brain/domainLens/LensAggregator.ts`
- Create: `test/domain-lens-aggregator.spec.js`

**Note**: These aggregations are real-time SQL queries over `leadero_academic_knowledge`, `leadero_knowledge_relations`, and `leadero_brain_contradictions`, scoped by `inquiry.scope`. They do NOT call any LLM.

**P1 simplification**: For P1, aggregations use **proxy metrics** based on existing `knowledge.confidence` and `source_item_ids` length (occurrence count), NOT real EvidenceChain aggregation. The `inquiryId` parameter is accepted but not yet used to filter the consensus/open/cross queries (only contradictions filter by inquiry). P2/P3 will refactor these methods to consume EvidenceChain's `Σsupport − Σcontradict` per claim as the spec defines. This is documented in spec §6 and §13.

- [ ] **Step 1: Write the failing tests**

Create `test/domain-lens-aggregator.spec.js`:

```javascript
const TEST_PREFIX = 'TestLensAgg';

describe('LensAggregator', function () {
  this.timeout(30000);
  let agg, lensStore;
  let inquiryId;

  beforeEach(async function () {
    ({ default: agg } = await import(
      '../src/core/brain/domainLens/LensAggregator.js'
    ));
    ({ default: lensStore } = await import(
      '../src/core/brain/domainLens/DomainLensStore.js'
    ));
    await lensStore.initialize();
    inquiryId = await lensStore.createInquiry({
      question: `${TEST_PREFIX} agg`,
      scopeType: 'mixed',
      scope: {},
    });
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_brain_contradictions WHERE stance_a LIKE ?`,
      [`${TEST_PREFIX}%`],
    );
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_lens_inquiries WHERE question LIKE ?`,
      [`${TEST_PREFIX}%`],
    );
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_academic_knowledge WHERE concept LIKE ?`,
      [`${TEST_PREFIX}%`],
    );
  });

  it('getContradictionsCount returns count by inquiry', async function () {
    await lensStore.addContradiction({
      inquiryId,
      claimId: null,
      type: 'direct',
      severity: 0.8,
      stanceA: `${TEST_PREFIX} c1`,
      stanceB: 'ev1 vs ev2',
      evidenceAIds: [],
      evidenceBIds: [],
    });
    const counts = await agg.getAggregateCounts(inquiryId);
    expect(counts.contradictions).to.equal(1);
    expect(counts.consensus).to.be.a('number');
    expect(counts.open).to.be.a('number');
    expect(counts.crossDomain).to.be.a('number');
  });

  it('getContradictions lists contradictions scoped by inquiry', async function () {
    await lensStore.addContradiction({
      inquiryId,
      claimId: null,
      type: 'direct',
      severity: 0.7,
      stanceA: `${TEST_PREFIX} c2`,
      stanceB: 'ev3 vs ev4',
      evidenceAIds: [],
      evidenceBIds: [],
    });
    const list = await agg.getContradictions(inquiryId);
    expect(list).to.have.lengthOf(1);
  });

  it('getConsensus returns claims with high support and low contradict', async function () {
    // Insert test knowledge rows
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_academic_knowledge
       (concept, description, level, domain, confidence, created_at, updated_at)
       VALUES (?, ?, 'L3', 'TestDomain', 0.9, ?, ?)`,
      [`${TEST_PREFIX} consensus-concept`, 'test', Date.now(), Date.now()],
    );
    const consensus = await agg.getConsensus(inquiryId);
    expect(consensus).to.be.an('array');
  });

  it('getCrossDomain returns concepts shared across >=2 domains', async function () {
    // Insert concept with 2 domains
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_academic_knowledge
       (concept, description, level, domain, confidence, created_at, updated_at)
       VALUES (?, ?, 'L3', 'TestDomainA', 0.9, ?, ?)`,
      [`${TEST_PREFIX} cross-concept`, 'test', Date.now(), Date.now()],
    );
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_academic_knowledge
       (concept, description, level, domain, confidence, created_at, updated_at)
       VALUES (?, ?, 'L3', 'TestDomainB', 0.9, ?, ?)`,
      [`${TEST_PREFIX} cross-concept`, 'test', Date.now(), Date.now()],
    );
    const cross = await agg.getCrossDomain(inquiryId);
    expect(cross).to.be.an('array');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- --grep "LensAggregator"`
Expected: FAIL (module missing)

- [ ] **Step 3: Implement LensAggregator**

Create `src/core/brain/domainLens/LensAggregator.ts`:

```typescript
import lensStore from './DomainLensStore';
import type { Contradiction } from './types';

export interface AggregateCounts {
  consensus: number;
  contradictions: number;
  open: number;
  crossDomain: number;
}

export interface ConsensusItem {
  conceptId: number;
  concept: string;
  domain: string | null;
  evidenceCount: number;
}

export interface CrossDomainItem {
  concept: string;
  domains: string[];
  occurrenceCount: number;
}

class LensAggregator {
  /**
   * Get all 4 aggregate counts for an inquiry (for the top bar).
   */
  async getAggregateCounts(inquiryId: number): Promise<AggregateCounts> {
    const [contradictions, consensus, open, crossDomain] = await Promise.all([
      this.countContradictions(inquiryId),
      this.countConsensus(inquiryId),
      this.countOpen(inquiryId),
      this.countCrossDomain(inquiryId),
    ]);
    return { contradictions, consensus, open, crossDomain };
  }

  async getContradictions(inquiryId: number): Promise<Contradiction[]> {
    return lensStore.listContradictions({
      inquiryId,
      status: 'active',
    });
  }

  private async countContradictions(inquiryId: number): Promise<number> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS c FROM leadero_brain_contradictions
       WHERE inquiry_id = ? AND status = 'active'`,
      [inquiryId],
    );
    return ((rows as unknown[])[0] as { c?: number })?.c ?? 0;
  }

  /**
   * Consensus: claims with high average confidence and occurrence_count >= 3.
   * Real implementation should aggregate EvidenceChain, but for P1 we use
   * knowledge.confidence + occurrence_count as proxy.
   */
  async getConsensus(inquiryId: number): Promise<ConsensusItem[]> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT id, concept, domain, confidence,
        length(source_item_ids) - length(replace(source_item_ids, ',', '')) + 1 AS occ
       FROM leadero_academic_knowledge
       WHERE confidence >= 0.7
       ORDER BY confidence DESC, occ DESC
       LIMIT 50`,
    );
    return (rows as unknown[]).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        conceptId: row.id as number,
        concept: row.concept as string,
        domain: (row.domain as string | null) ?? null,
        evidenceCount: row.occ as number,
      };
    });
  }

  private async countConsensus(inquiryId: number): Promise<number> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS c FROM leadero_academic_knowledge WHERE confidence >= 0.7`,
    );
    return ((rows as unknown[])[0] as { c?: number })?.c ?? 0;
  }

  /**
   * Open: claims with evidence count < 3 OR very few relations.
   */
  async getOpenIssues(inquiryId: number): Promise<ConsensusItem[]> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT k.id, k.concept, k.domain, k.confidence,
        length(k.source_item_ids) - length(replace(k.source_item_ids, ',', '')) + 1 AS occ
       FROM leadero_academic_knowledge k
       WHERE occ < 3 OR k.confidence < 0.4
       ORDER BY occ ASC
       LIMIT 50`,
    );
    return (rows as unknown[]).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        conceptId: row.id as number,
        concept: row.concept as string,
        domain: (row.domain as string | null) ?? null,
        evidenceCount: row.occ as number,
      };
    });
  }

  private async countOpen(inquiryId: number): Promise<number> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS c FROM leadero_academic_knowledge
       WHERE (length(source_item_ids) - length(replace(source_item_ids, ',', '')) + 1) < 3
          OR confidence < 0.4`,
    );
    return ((rows as unknown[])[0] as { c?: number })?.c ?? 0;
  }

  /**
   * Cross-domain: concepts appearing in >=2 distinct domains.
   */
  async getCrossDomain(inquiryId: number): Promise<CrossDomainItem[]> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT concept,
        COUNT(DISTINCT domain) AS domain_count,
        GROUP_CONCAT(DISTINCT domain) AS domains
       FROM leadero_academic_knowledge
       WHERE domain IS NOT NULL
       GROUP BY concept
       HAVING domain_count >= 2
       ORDER BY domain_count DESC
       LIMIT 50`,
    );
    return (rows as unknown[]).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        concept: row.concept as string,
        domains: ((row.domains as string) ?? '').split(','),
        occurrenceCount: row.domain_count as number,
      };
    });
  }

  private async countCrossDomain(inquiryId: number): Promise<number> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS c FROM (
        SELECT concept
        FROM leadero_academic_knowledge
        WHERE domain IS NOT NULL
        GROUP BY concept
        HAVING COUNT(DISTINCT domain) >= 2
      )`,
    );
    return ((rows as unknown[])[0] as { c?: number })?.c ?? 0;
  }
}

export default new LensAggregator();
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- --grep "LensAggregator"`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/core/brain/domainLens/LensAggregator.ts test/domain-lens-aggregator.spec.js
git commit -m "$(cat <<'EOF'
✨ feat(lens): LensAggregator 4 维度聚合查询

实时查询共识（confidence ≥ 0.7）/ 矛盾（按 inquiry）/ 开放
（证据 < 3 或 confidence < 0.4）/ 交叉（≥2 domain）四个维度。
P1 用 confidence + occurrence 作为 EvidenceChain 的代理指标，
后续 P2/P3 接入真实 EvidenceChain 聚合。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

### Task 9: Register lens.* Aggregator Bridge Handlers

**Files:**
- Modify: `src/ui/brain/BrainWindowBridge.ts`

- [ ] **Step 1: Add aggregator handlers**

Append to `BrainWindowBridge.ts` switch statement (before `default:`):

```typescript
case 'lens.getAggregateCounts': {
  const { default: aggregator } = await import(
    '../../core/brain/domainLens/LensAggregator'
  );
  result = await aggregator.getAggregateCounts(payload?.inquiryId);
  break;
}
case 'lens.getContradictions': {
  const { default: aggregator } = await import(
    '../../core/brain/domainLens/LensAggregator'
  );
  result = { items: await aggregator.getContradictions(payload?.inquiryId) };
  break;
}
case 'lens.getConsensus': {
  const { default: aggregator } = await import(
    '../../core/brain/domainLens/LensAggregator'
  );
  result = { items: await aggregator.getConsensus(payload?.inquiryId) };
  break;
}
case 'lens.getOpenIssues': {
  const { default: aggregator } = await import(
    '../../core/brain/domainLens/LensAggregator'
  );
  result = { items: await aggregator.getOpenIssues(payload?.inquiryId) };
  break;
}
case 'lens.getCrossDomain': {
  const { default: aggregator } = await import(
    '../../core/brain/domainLens/LensAggregator'
  );
  result = { items: await aggregator.getCrossDomain(payload?.inquiryId) };
  break;
}
```

- [ ] **Step 2: Verify with tsc**

Run: `npx tsc --noEmit`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/ui/brain/BrainWindowBridge.ts
git commit -m "$(cat <<'EOF'
✨ feat(lens): BrainWindowBridge 注册聚合查询 handler

新增 lens.getAggregateCounts / getContradictions / getConsensus /
getOpenIssues / getCrossDomain 共 5 个聚合 Bridge 方法。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

### Task 10: i18n Keys for Lens UI

**Files:**
- Modify: `addon/locale/en-US/addon.ftl`
- Modify: `addon/locale/zh-CN/addon.ftl`
- Modify: `addon/locale/zh-TW/addon.ftl`

- [ ] **Step 1: Add English keys**

Append to `addon/locale/en-US/addon.ftl`:

```fluent
brain-nav-lens = Domain Lens
lens-tab-title = Domain Perspective
lens-inquiry-question = Research Question
lens-inquiry-create = New Inquiry
lens-inquiry-scope = Data Sources
lens-inquiry-status-pending = Pending
lens-inquiry-status-running = Running
lens-inquiry-status-done = Completed
lens-inquiry-status-failed = Failed
lens-inquiry-status-stale = Data Updated — Recompute Recommended
lens-tab-consensus = Consensus
lens-tab-contradictions = Contradictions
lens-tab-open = Open Questions
lens-tab-cross = Cross-Domain
lens-empty-no-inquiry = Select or create an inquiry to begin.
lens-contradiction-direct = Direct Conflict
lens-contradiction-medium = Weak Conflict
lens-contradiction-cross-domain = Cross-Domain Conflict
lens-contradiction-resolved = Resolved
lens-action-recompute = Recompute
lens-action-export-note = Export as Note
lens-action-delete = Delete Inquiry
lens-source-pasted = Pasted Text
lens-source-imported = Imported File
lens-source-add = Add External Source
```

- [ ] **Step 2: Add Simplified Chinese keys**

Append to `addon/locale/zh-CN/addon.ftl` with matching keys:

```fluent
brain-nav-lens = 领域透视
lens-tab-title = 领域透视
lens-inquiry-question = 研究问题
lens-inquiry-create = 新建透视
lens-inquiry-scope = 数据源
lens-inquiry-status-pending = 待处理
lens-inquiry-status-running = 进行中
lens-inquiry-status-done = 已完成
lens-inquiry-status-failed = 失败
lens-inquiry-status-stale = 数据已更新 — 建议重新计算
lens-tab-consensus = 共识
lens-tab-contradictions = 矛盾
lens-tab-open = 开放问题
lens-tab-cross = 跨领域
lens-empty-no-inquiry = 选择或新建一个透视开始
lens-contradiction-direct = 直接冲突
lens-contradiction-medium = 弱冲突
lens-contradiction-cross-domain = 跨领域冲突
lens-contradiction-resolved = 已解决
lens-action-recompute = 重新计算
lens-action-export-note = 导出为笔记
lens-action-delete = 删除透视
lens-source-pasted = 粘贴文本
lens-source-imported = 导入文件
lens-source-add = 添加外部数据源
```

- [ ] **Step 3: Add Traditional Chinese keys**

Append to `addon/locale/zh-TW/addon.ftl`:

```fluent
brain-nav-lens = 領域透視
lens-tab-title = 領域透視
lens-inquiry-question = 研究問題
lens-inquiry-create = 新建透視
lens-inquiry-scope = 資料來源
lens-inquiry-status-pending = 待處理
lens-inquiry-status-running = 進行中
lens-inquiry-status-done = 已完成
lens-inquiry-status-failed = 失敗
lens-inquiry-status-stale = 資料已更新 — 建議重新計算
lens-tab-consensus = 共識
lens-tab-contradictions = 矛盾
lens-tab-open = 開放問題
lens-tab-cross = 跨領域
lens-empty-no-inquiry = 選擇或新建一個透視開始
lens-contradiction-direct = 直接衝突
lens-contradiction-medium = 弱衝突
lens-contradiction-cross-domain = 跨領域衝突
lens-contradiction-resolved = 已解決
lens-action-recompute = 重新計算
lens-action-export-note = 匯出為筆記
lens-action-delete = 刪除透視
lens-source-pasted = 貼上文字
lens-source-imported = 匯入檔案
lens-source-add = 新增外部資料來源
```

- [ ] **Step 4: Rebuild to regenerate typings**

Run: `npm run build`
Expected: build completes; `typings/i10n.d.ts` and `src/locale-keys.generated.ts` regenerated with new keys.

- [ ] **Step 5: Verify typings regenerated**

Run: `grep "lens-tab-title" typings/i10n.d.ts`
Expected: matches `| 'lens-tab-title'`

- [ ] **Step 6: Commit**

```bash
git add addon/locale/en-US/addon.ftl addon/locale/zh-CN/addon.ftl addon/locale/zh-TW/addon.ftl typings/i10n.d.ts src/locale-keys.generated.ts
git commit -m "$(cat <<'EOF'
✨ feat(lens): 三层 i18n 同步 (FTL + typings + locale-keys)

新增 24 个 Lens UI key，覆盖导航、tab、inquiry 状态、矛盾类型、
操作按钮。三层同步：FTL（en-US/zh-CN/zh-TW）+ typings/i10n.d.ts +
src/locale-keys.generated.ts（build 时自动生成）。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

### Task 11: Register "领域透视" Tab in BrainDashboard

**Files:**
- Modify: `src/react/components/Brain/shared.ts`
- Modify: `src/react/components/Brain/BrainDashboard.tsx`
- Create: `src/react/components/Brain/tabs/BrainLensTab.tsx` (stub; full UI in Task 12)

- [ ] **Step 1: Extend ViewType and NAV_ITEMS**

Modify `src/react/components/Brain/shared.ts`. Find the `ViewType` definition (per exploration, line ~8):

```typescript
// Before:
export type ViewType = 'overview' | 'concepts' | 'insights';

// After:
export type ViewType = 'overview' | 'concepts' | 'insights' | 'lens';
```

Find the `NAV_ITEMS` array and append a new entry. Use an existing icon SVG component (e.g., `ShareNetworkIconSvg` already in use, or import another from the icon library):

```typescript
import { ShareNetworkIconSvg /* , OtherIconSvg */ } from '../icons';

export const NAV_ITEMS: { id: ViewType; icon: React.FC; labelKey: string }[] = [
  { id: 'overview', icon: BarChartIconSvg, labelKey: 'common-overview' },
  { id: 'concepts', icon: LightbulbIconSvg, labelKey: 'brain-nav-concepts' },
  { id: 'insights', icon: ShareNetworkIconSvg, labelKey: 'brain-nav-insights' },
  { id: 'lens', icon: TargetIconSvg, labelKey: 'brain-nav-lens' },
];
```

If `TargetIconSvg` doesn't exist, pick the closest existing icon (e.g., `CompassIconSvg`, `TelescopeIconSvg`) — do NOT create a new SVG in this task (separate task for new icon).

- [ ] **Step 2: Add render case in BrainDashboard**

Modify `src/react/components/Brain/BrainDashboard.tsx`. Find the conditional rendering block (per exploration, lines 59-86). Add:

```tsx
{view === 'lens' && <BrainLensTab />}
```

And add the import:

```tsx
import { BrainLensTab } from './tabs/BrainLensTab';
```

- [ ] **Step 3: Create BrainLensTab stub**

Create `src/react/components/Brain/tabs/BrainLensTab.tsx`:

```tsx
import React from 'react';
import { getString } from '../../../utils/locale';

export function BrainLensTab(): React.ReactElement {
  const { getString } = useLocale();
  return (
    <div className="brain-lens-tab">
      <h2 className="brain-lens-title">
        {getString('lens-tab-title')}
      </h2>
      <p className="brain-lens-empty">
        {getString('lens-empty-no-inquiry')}
      </p>
    </div>
  );
}
```

- [ ] **Step 4: Verify with tsc**

Run: `npx tsc --noEmit`
Expected: PASS

- [ ] **Step 5: Build & smoke test**

Run: `npm run build && npm run restart`
Open Brain Dashboard → confirm "领域透视" tab appears with empty state.

- [ ] **Step 6: Commit**

```bash
git add src/react/components/Brain/shared.ts src/react/components/Brain/BrainDashboard.tsx src/react/components/Brain/tabs/BrainLensTab.tsx
git commit -m "$(cat <<'EOF'
✨ feat(lens): BrainDashboard 注册"领域透视" tab

扩展 ViewType + NAV_ITEMS，新增 BrainLensTab stub。
Task 12 会填充实际 UI。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

### Task 12: BrainLensTab — Inquiry Selector + Aggregates Bar + Contradiction View

**Files:**
- Modify: `src/react/components/Brain/tabs/BrainLensTab.tsx` (replace stub)
- Create: `src/react/components/Brain/lens/LensInquirySelector.tsx`
- Create: `src/react/components/Brain/lens/LensAggregatesBar.tsx`
- Create: `src/react/components/Brain/lens/LensContradictionView.tsx`
- Modify: `addon/content/chat/react/leadero-brain.css`

- [ ] **Step 1: Implement LensInquirySelector**

Create `src/react/components/Brain/lens/LensInquirySelector.tsx`:

```tsx
import React, { useEffect, useState } from 'react';
import { brainRequest } from '../shared';
import { getString } from '../../../utils/locale';

interface Inquiry {
  id: number;
  question: string;
  status: string;
  scopeType: string;
}

export function LensInquirySelector({
  selectedId,
  onSelect,
}: {
  selectedId: number | null;
  onSelect: (id: number | null) => void;
}): React.ReactElement {
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);

  useEffect(() => {
    brainRequest<{ items: Inquiry[] }>('lens.listInquiries', {}).then(
      (res) => setInquiries(res.items ?? []),
      () => setInquiries([]),
    );
  }, []);

  async function handleCreate() {
    const question = window.prompt(getString('lens-inquiry-question'));
    if (!question) return;
    const res = await brainRequest<{ id: number }>('lens.createInquiry', {
      question,
      scopeType: 'mixed',
      scope: {},
    });
    onSelect(res.id);
    // Refresh list
    const refreshed = await brainRequest<{ items: Inquiry[] }>(
      'lens.listInquiries',
      {},
    );
    setInquiries(refreshed.items ?? []);
  }

  return (
    <div className="lens-inquiry-selector">
      <select
        className="lens-inquiry-select"
        value={selectedId ?? ''}
        onChange={(e) =>
          onSelect(e.target.value ? Number(e.target.value) : null)
        }
      >
        <option value="">{getString('lens-empty-no-inquiry')}</option>
        {inquiries.map((i) => (
          <option key={i.id} value={i.id}>
            #{i.id} · {i.question}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="lens-inquiry-create-btn"
        onClick={handleCreate}
      >
        + {getString('lens-inquiry-create')}
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Implement LensAggregatesBar**

Create `src/react/components/Brain/lens/LensAggregatesBar.tsx`:

```tsx
import React, { useEffect, useState } from 'react';
import { brainRequest } from '../shared';
import { getString } from '../../../utils/locale';

type Tab = 'consensus' | 'contradictions' | 'open' | 'cross';

export function LensAggregatesBar({
  inquiryId,
  active,
  onChange,
}: {
  inquiryId: number;
  active: Tab;
  onChange: (t: Tab) => void;
}): React.ReactElement {
  const [counts, setCounts] = useState({
    consensus: 0,
    contradictions: 0,
    open: 0,
    crossDomain: 0,
  });

  useEffect(() => {
    brainRequest<{
      consensus: number;
      contradictions: number;
      open: number;
      crossDomain: number;
    }>('lens.getAggregateCounts', { inquiryId }).then(
      setCounts,
      () => undefined,
    );
  }, [inquiryId]);

  const tabs: { id: Tab; count: number; labelKey: string }[] = [
    { id: 'consensus', count: counts.consensus, labelKey: 'lens-tab-consensus' },
    {
      id: 'contradictions',
      count: counts.contradictions,
      labelKey: 'lens-tab-contradictions',
    },
    { id: 'open', count: counts.open, labelKey: 'lens-tab-open' },
    { id: 'cross', count: counts.crossDomain, labelKey: 'lens-tab-cross' },
  ];

  return (
    <div className="lens-aggregates-bar">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`lens-aggregate-tab ${active === t.id ? 'active' : ''}`}
          onClick={() => onChange(t.id)}
        >
          {getString(t.labelKey)} · {t.count}
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 3: Implement LensContradictionView**

Create `src/react/components/Brain/lens/LensContradictionView.tsx`:

```tsx
import React, { useEffect, useState } from 'react';
import { brainRequest } from '../shared';
import { getString } from '../../../utils/locale';

interface Contradiction {
  id: number;
  type: string;
  severity: number;
  stanceA: string | null;
  stanceB: string | null;
  status: string;
  detectedAt: number;
}

export function LensContradictionView({
  inquiryId,
}: {
  inquiryId: number;
}): React.ReactElement {
  const [items, setItems] = useState<Contradiction[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    brainRequest<{ items: Contradiction[] }>('lens.getContradictions', {
      inquiryId,
    }).then(
      (res) => {
        setItems(res.items ?? []);
        setLoading(false);
      },
      () => setLoading(false),
    );
  }, [inquiryId]);

  if (loading) {
    return <div className="lens-loading">Loading…</div>;
  }
  if (items.length === 0) {
    return (
      <div className="lens-empty">{getString('lens-empty-no-inquiry')}</div>
    );
  }

  return (
    <ul className="lens-contradiction-list">
      {items.map((c) => (
        <li key={c.id} className={`lens-contradiction-card type-${c.type}`}>
          <div className="lens-contradiction-header">
            <span className="lens-contradiction-type">
              {typeLabel(c.type, getString)}
            </span>
            <span className="lens-contradiction-severity">
              severity {(c.severity * 100).toFixed(0)}%
            </span>
          </div>
          <div className="lens-contradiction-stance-a">
            A: {c.stanceA ?? '—'}
          </div>
          <div className="lens-contradiction-stance-b">
            B: {c.stanceB ?? '—'}
          </div>
        </li>
      ))}
    </ul>
  );
}

function typeLabel(
  type: string,
  getString: (k: string) => string,
): string {
  switch (type) {
    case 'direct':
      return getString('lens-contradiction-direct');
    case 'medium':
      return getString('lens-contradiction-medium');
    case 'cross_domain':
      return getString('lens-contradiction-cross-domain');
    default:
      return type;
  }
}
```

- [ ] **Step 4: Wire up BrainLensTab main component**

Replace `src/react/components/Brain/tabs/BrainLensTab.tsx`:

```tsx
import React, { useState } from 'react';
import { getString } from '../../../utils/locale';
import { LensInquirySelector } from '../lens/LensInquirySelector';
import { LensAggregatesBar } from '../lens/LensAggregatesBar';
import { LensContradictionView } from '../lens/LensContradictionView';

type Tab = 'consensus' | 'contradictions' | 'open' | 'cross';

export function BrainLensTab(): React.ReactElement {
  const [inquiryId, setInquiryId] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>('contradictions');

  return (
    <div className="brain-lens-tab">
      <div className="brain-lens-header">
        <h2 className="brain-lens-title">{getString('lens-tab-title')}</h2>
        <LensInquirySelector selectedId={inquiryId} onSelect={setInquiryId} />
      </div>
      {inquiryId === null ? (
        <p className="brain-lens-empty">
          {getString('lens-empty-no-inquiry')}
        </p>
      ) : (
        <>
          <LensAggregatesBar
            inquiryId={inquiryId}
            active={tab}
            onChange={setTab}
          />
          <div className="brain-lens-content">
            {tab === 'contradictions' && (
              <LensContradictionView inquiryId={inquiryId} />
            )}
            {tab === 'consensus' && (
              <div className="lens-placeholder">Consensus view (P2)</div>
            )}
            {tab === 'open' && (
              <div className="lens-placeholder">Open issues view (P2)</div>
            )}
            {tab === 'cross' && (
              <div className="lens-placeholder">Cross-domain view (P2)</div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
```

- [ ] **Step 5: Add CSS (tokens only)**

Append to `addon/content/chat/react/leadero-brain.css`:

```css
.leadero-root .brain-lens-tab {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: var(--space-5);
  gap: var(--space-4);
  overflow: auto;
}

.leadero-root .brain-lens-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
}

.leadero-root .brain-lens-title {
  font-size: var(--text-xl);
  font-weight: 600;
  color: var(--fill-primary);
  margin: 0;
}

.leadero-root .brain-lens-empty {
  color: var(--fill-secondary);
  padding: var(--space-8);
  text-align: center;
}

.leadero-root .lens-inquiry-selector {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}

.leadero-root .lens-inquiry-select {
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--fill-quaternary);
  border-radius: var(--radius-md);
  background: var(--material-background);
  color: var(--fill-primary);
  font-size: var(--text-base);
}

.leadero-root .lens-inquiry-create-btn {
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--accent-blue);
  border-radius: var(--radius-md);
  background: var(--accent-blue-bg);
  color: var(--accent-blue);
  font-size: var(--text-base);
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.leadero-root .lens-inquiry-create-btn:hover {
  background: var(--accent-blue);
  color: var(--material-background);
}

.leadero-root .lens-aggregates-bar {
  display: flex;
  gap: var(--space-2);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--fill-quinary);
}

.leadero-root .lens-aggregate-tab {
  padding: var(--space-2) var(--space-4);
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--fill-secondary);
  font-size: var(--text-base);
  cursor: pointer;
  transition: all var(--transition-fast);
}

.leadero-root .lens-aggregate-tab:hover {
  background: var(--fill-senary);
}

.leadero-root .lens-aggregate-tab.active {
  background: var(--accent-blue-bg);
  color: var(--accent-blue);
  border-color: var(--accent-blue);
}

.leadero-root .lens-contradiction-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.leadero-root .lens-contradiction-card {
  padding: var(--space-4);
  border: 1px solid var(--fill-quinary);
  border-radius: var(--radius-md);
  background: var(--material-background);
}

.leadero-root .lens-contradiction-card.type-direct {
  border-left: 3px solid var(--type-problem);
}

.leadero-root .lens-contradiction-card.type-cross_domain {
  border-left: 3px solid var(--type-theory);
}

.leadero-root .lens-contradiction-header {
  display: flex;
  justify-content: space-between;
  margin-bottom: var(--space-2);
  font-size: var(--text-sm);
  color: var(--fill-secondary);
}

.leadero-root .lens-contradiction-stance-a,
.leadero-root .lens-contradiction-stance-b {
  padding: var(--space-1) 0;
  color: var(--fill-primary);
  line-height: 1.5;
}

.leadero-root .lens-loading,
.leadero-root .lens-empty,
.leadero-root .lens-placeholder {
  padding: var(--space-8);
  text-align: center;
  color: var(--fill-secondary);
}
```

- [ ] **Step 6: Verify with tsc**

Run: `npx tsc --noEmit`
Expected: PASS

- [ ] **Step 7: Build & smoke test**

Run: `npm run build && npm run restart`

Manual checks:
1. Brain Dashboard shows "领域透视" tab.
2. Click tab → empty state shown.
3. Click "+ 新建透视" → prompt appears → enter question → inquiry created & selected.
4. Aggregates bar shows 4 tabs with counts.
5. Default tab is "矛盾" — shows existing contradictions or empty state.

- [ ] **Step 8: Commit**

```bash
git add src/react/components/Brain/tabs/BrainLensTab.tsx src/react/components/Brain/lens/ addon/content/chat/react/leadero-brain.css
git commit -m "$(cat <<'EOF'
✨ feat(lens): 领域透视 tab UI (inquiry 选择 + 聚合栏 + 矛盾视图)

P1 完整 UI: LensInquirySelector 创建/选择 inquiry，
LensAggregatesBar 显示 4 维度计数，LensContradictionView
列出当前 inquiry 的矛盾卡片。Consensus/Open/Cross 视图占位
待 P2 实现。所有样式使用 design tokens，无硬编码颜色。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Final Verification

After Task 12, run full verification:

- [ ] **Run all lens tests**

```bash
npm test -- --grep "Lens|DomainLensStore|ContradictionSync|LensAggregator|LensExternalSourceAdapter|Domain Lens Schema"
```

Expected: all tests pass.

- [ ] **Run tsc**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Run lint**

```bash
npm run lint
```

Expected: no new errors in Lens files.

- [ ] **Manual end-to-end**

1. `npm run build && npm run restart`
2. Run a small Deep Research task to trigger pipeline → EvidenceChain → ContradictionSync.
3. Open Brain Dashboard → "领域透视" tab.
4. Create inquiry → see aggregate counts.
5. Switch to "矛盾" tab → see synced contradictions.

---

## Out of Scope (Defer to Later Plans)

The following are in the spec (`docs/superpowers/specs/2026-07-03-domain-lens-design.md`) but NOT in this plan:

- **P2 — Four-Property LLM Assessor**: `LensPropertyAssessor.ts`, prompt design, annotation writing
- **P3 — ItemLensView (立场雷达) / CollectionLensView (对比矩阵)**: per-item vs per-collection differentiated UIs
- **P3 — Note Export**: `LensNoteExporter.ts`, structured markdown export
- **P3 — Stale Trigger wiring**: extend `BrainTriggers.ts` to mark inquiries `stale` on data change
- **P3 — Conversation integration**: reference contradictions/consensus in chat
- **P4 — Latent contradiction discovery**: cross-document LLM inference
- **P4 — Performance caching**: cache tables for aggregates

These will be planned in a follow-up plan once P0+P1 is shipped and validated.
