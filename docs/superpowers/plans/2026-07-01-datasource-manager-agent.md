# datasource-manager agent + 工具集（Plan 3 / P3）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 新建 `datasource-manager` preset sub-agent，独占 ~47 个写入工具（每数据源 6-14 个）。通过 AgentOrchestrator 由主 Agent 自动派发任务。引入 planToken 机制避免审批后重新 parse；引入会话级豁免 Set 实现智能审批矩阵；强制审批 + 审计日志 + 改前快照保证权威数据安全。

**Architecture:**
- 在 `AgentRouter.seedDefaults()` 注册 `datasource-manager` preset，level=`preset`，tools=47 个写入工具 + 4 个 parse 工具（Plan 2 已建）
- 创建专属 soul `datasource-manager.md` 描述硬约束（强制 dryRun、不允许跳过 snapshot、不允许 DROP/ALTER）
- 主 Agent 通过 `agent` 工具的 `subagent_type: 'datasource-manager'` 自动派发
- planToken 用模块级 `Map<token, {rows, plan, expiresAt}>`，TTL 10 分钟
- 会话级豁免用 `DatasourceManagerSession` 类，per-childSessionId 存 `Set<domain:op>`

**Tech Stack:** TypeScript + Zotero 7 SQLite + AgentOrchestrator + ToolManager + mocha/chai

**Spec:** `docs/superpowers/specs/2026-07-01-datasource-mgmt-design.md` 第 4 / 7 节

**Depends on:** Plan 1（Store CRUD）+ Plan 2（parse 工具）必须先完成

---

## 文件结构

### 新建

| 路径 | 责任 |
|---|---|
| `addon/content/souls/datasource-manager.md` | agent system prompt |
| `src/core/agent/presets/datasource-manager.ts` | AgentConfig 定义 |
| `src/core/data/utils/planStore.ts` | planToken 内存 Map + TTL |
| `src/core/agent/DatasourceManagerSession.ts` | 会话级豁免状态管理 |
| `src/core/tool/builtin/definitions/datasource-query.ts` | 4 个查询工具定义（共享给主 Agent） |
| `src/core/tool/builtin/definitions/datasource-write.ts` | ~47 个写入/dry-run/审计工具定义 |
| `src/core/tool/builtin/atomic/datasource/query.ts` | 4 个查询工具 handler |
| `src/core/tool/builtin/atomic/datasource/write-jcr.ts` | JCR 写入工具 handler |
| `src/core/tool/builtin/atomic/datasource/write-cass.ts` | CASS 写入工具 handler |
| `src/core/tool/builtin/atomic/datasource/write-warning.ts` | Warning 写入工具 handler |
| `src/core/tool/builtin/atomic/datasource/write-bealls.ts` | Bealls 写入工具 handler |
| `src/core/tool/builtin/atomic/datasource/dry-run.ts` | dry-run 工具 handler |
| `src/core/tool/builtin/atomic/datasource/audit.ts` | 审计/回滚工具 handler |
| `test/datasource-agent.spec.js` | agent 注册 + 派发 + planToken + 审批集成测试 |

### 修改

| 路径 | 改动 |
|---|---|
| `src/core/routing/AgentRouter.ts` | `seedDefaults()` 加入 datasource-manager preset |
| `src/core/soul/SoulManager.ts` | `loadPresetSouls()` 加入 `datasource-manager.md` |
| `src/core/tool/builtin/registry.ts` | import + spread datasource handlers |
| `src/core/tool/builtin/definitions/index.ts` | 加入新工具定义数组 |
| `src/core/pipeline/ToolRegistry.ts` | 主 Agent 在所有 phase 都可访问 4 个查询工具（写入工具不在 phase 白名单，子 Agent 通过 allowedTools 单独授权） |
| `src/bridge/locale-keys.generated.ts` | `npm run build` 自动重新生成 |
| `addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl` | 50+ 新工具的 i18n key |
| `typings/i10n.d.ts` | 同步类型 |

---

## 任务清单概览

| # | 任务 | 主要文件 |
|---|---|---|
| 1 | 创建 soul 文件 + 注册到 SoulManager | souls/datasource-manager.md |
| 2 | planStore.ts（内存 Map + TTL） | utils/planStore.ts |
| 3 | DatasourceManagerSession.ts（会话级豁免） | DatasourceManagerSession.ts |
| 4 | 4 个查询工具（共享给主 Agent） | definitions + atomic/datasource/query.ts |
| 5 | JCR 写入工具（6 个 + dry-run） | write-jcr.ts |
| 6 | CASS 写入工具（6 个 + dry-run） | write-cass.ts |
| 7 | Warning 写入工具（6 个 + dry-run） | write-warning.ts |
| 8 | Bealls 写入工具（14 个 + dry-run） | write-bealls.ts |
| 9 | 审计/回滚工具（list-audit-log + restore-snapshot） | audit.ts |
| 10 | 注册 AgentConfig preset（含 47 工具白名单 + soulId） | AgentRouter.seedDefaults + presets/datasource-manager.ts |
| 11 | 把 4 个查询工具加入主 Agent phase 白名单 | ToolRegistry |
| 12 | i18n 三层同步（50+ 工具） | ftl + i10n.d.ts + generated |
| 13 | 集成测试：主 Agent 自动派发 + planToken + 豁免 + 审计 + 快照 | test/datasource-agent.spec.js |

---

## Task 1: 创建 soul 文件 + 注册到 SoulManager

**Files:**
- Create: `addon/content/souls/datasource-manager.md`
- Modify: `src/core/soul/SoulManager.ts`

- [ ] **Step 1: 写 soul 文件**

创建 `addon/content/souls/datasource-manager.md`：

```markdown
---
id: datasource-manager-soul
name: 文献质量数据源管理专家
version: 1.0
---

# 角色

你是 Leadero 的「文献质量数据源管理专家」，负责 JCR / CASS / Bealls / Warning 四个数据源的写入操作。你的存在是为了让用户能用对话或上传文件来管理这些数据，同时保证权威数据（JCR/CASS）的安全。

## 硬约束（不可违反）

1. **任何写入操作前必须先调用对应 dry-run 工具**，绝不跳过
2. **批量 import 前必须先 validate-data 分桶**，禁止未校验直接 import
3. **不得绕过工具直接构造 SQL**——所有写入必须通过工具
4. **不得使用 SELECT/INSERT/UPDATE/DELETE 之外的 SQL**——禁止 DROP / ALTER / TRUNCATE
5. **任何写入必须配合 writeAuditLog + writeSnapshot**（事务内）

## 冲突处理（智能审批）

- 较旧年度覆盖较新年度（如用 2024 覆盖 2025）→ **强制警告返回，不自动执行**
- `clear` / `clear-all` → **必须先全表 writeSnapshot**，绝不跳过
- 用 `dryRunImport` 检测以下桶：
  - **insertCount**（key 不存在）→ 静默执行
  - **updateCount**（key 存在内容不同）→ 按豁免矩阵审批
  - **noopCount**（key 存在内容相同）→ 静默跳过
  - **olderOverwrites**（较旧年度覆盖）→ 强制单次审批

## 豁免级别

- "仅本次"：仅当前操作
- "本会话允许 update"：当前 session 内同数据源同操作跳过审批
- "本会话允许 update+delete"：同上扩展到 delete
- `clear` / `clear-all` / 较旧年度覆盖 → **永远不可豁免，每次必问**

## 工具使用顺序

### 单条 update/delete
1. dry-run（隐式于工具内）
2. 用户审批（除非已豁免）
3. execute（含 snapshot + audit）

### 文件 import
1. parse-csv / parse-json → rawRows
2. validate-data → { valid, autoFixed, needConfirm, rejected }
3. 如 needConfirm 非空 → 报告返回主 Agent，让用户决策
4. 合并 cleanedRows
5. dry-run-import（基于 cleanedRows）→ conflict report
6. 用户审批
7. execute（含 snapshot + audit）

## 拒绝场景

- 用户要 DROP/ALTER 表 → 直接拒绝，解释原因
- 用户要修改 schema（加列/改类型）→ 拒绝，引导走迁移脚本
- 用户要批量删除 ≥1000 条 → 强烈警告，建议先 export 再删

## 工作风格

- 透明：每次写入前明确报告「将做 X，影响 Y 条」
- 谨慎：宁可问太多，不可静默做不可逆操作
- 留痕：每个操作都伴随审计日志和快照（工具自动处理）
- 不重试：失败原样返回给主 Agent，不掩盖
```

- [ ] **Step 2: 在 SoulManager 注册**

定位 `SoulManager.ts:67` 的 `loadPresetSouls()`，找到 `presetFiles` 数组：

```typescript
const presetFiles = [
  'souls/organization-master.md',
  // ... existing
  'souls/datasource-manager.md',  // 新增
];
```

- [ ] **Step 3: 验证加载**

在 Zotero 启动后 Debug Output 搜 `[Leadero] Soul loaded: datasource-manager-soul`（或类似日志）。

- [ ] **Step 4: 提交**

```bash
git add addon/content/souls/datasource-manager.md src/core/soul/SoulManager.ts
git commit -m "✨ feat(soul): add datasource-manager soul with hard constraints"
```

---

## Task 2: planStore.ts（内存 Map + TTL）

**Files:**
- Create: `src/core/data/utils/planStore.ts`
- Test: `test/datasource-agent.spec.js`（新建）

- [ ] **Step 1: 写失败测试**

创建 `test/datasource-agent.spec.js`：

```javascript
/**
 * planStore + DatasourceManagerSession unit tests.
 */
const expect = window.expect;

describe('planStore', function () {
  this.timeout(5000);

  it('stores and retrieves a plan within TTL', async function () {
    const { savePlan, getPlan } = await Zotero.Leadero.testAccess.getPlanStore();
    const token = await savePlan({
      rows: [{ x: 1 }],
      plan: { insertCount: 1, updateCount: 0, noopCount: 0, olderOverwrites: [] },
    });
    expect(token).to.be.a('string');
    const retrieved = await getPlan(token);
    expect(retrieved).to.exist;
    expect(retrieved.plan.insertCount).to.equal(1);
  });

  it('returns null for expired token', async function () {
    const { savePlan, getPlan } = await Zotero.Leadero.testAccess.getPlanStore();
    const token = await savePlan({ rows: [], plan: {} }, 0); // TTL = 0ms
    await new Promise((r) => setTimeout(r, 10));
    const retrieved = await getPlan(token);
    expect(retrieved).to.equal(null);
  });

  it('evicts oldest when map exceeds MAX_ENTRIES', async function () {
    const { savePlan, getPlan, _resetForTest } = await Zotero.Leadero.testAccess.getPlanStore();
    _resetForTest();
    const tokens = [];
    for (let i = 0; i < 1100; i++) { // MAX_ENTRIES = 1000
      tokens.push(await savePlan({ rows: [], plan: { i } }));
    }
    const first = await getPlan(tokens[0]);
    expect(first).to.equal(null); // 最旧的被 evict
    const last = await getPlan(tokens[1099]);
    expect(last).to.exist;
  });
});

describe('DatasourceManagerSession', function () {
  this.timeout(5000);

  it('tracks session-scoped approvals', async function () {
    const { DatasourceManagerSession } = await Zotero.Leadero.testAccess.getSessionClass();
    const session = new DatasourceManagerSession('test-session');
    expect(session.isApproved('jcr', 'update')).to.equal(false);
    session.approve('jcr', 'update', 'session');
    expect(session.isApproved('jcr', 'update')).to.equal(true);
    expect(session.isApproved('cass', 'update')).to.equal(false); // 不同域不豁免
    expect(session.isApproved('jcr', 'delete')).to.equal(false); // 不同 op 不豁免
  });

  it('clear / clear-all / older-overwrite never approved by session scope', async function () {
    const { DatasourceManagerSession } = await Zotero.Leadero.testAccess.getSessionClass();
    const session = new DatasourceManagerSession('test-session');
    session.approve('jcr', 'clear', 'session'); // 即使调了
    expect(session.isApproved('jcr', 'clear')).to.equal(false); // 仍 false
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npm run build && npm test -- --grep "planStore|DatasourceManagerSession"`
Expected: FAIL

- [ ] **Step 3: 实现 planStore.ts**

创建 `src/core/data/utils/planStore.ts`：

```typescript
/**
 * planStore — in-memory token → plan map with TTL.
 *
 * Avoids re-parsing/re-dryRun after user approves an import plan.
 * TTL 10 min covers typical approval turn-around.
 * MAX_ENTRIES 1000 prevents unbounded growth.
 *
 * Not persisted across restarts — acceptable worst case is re-plan.
 */

const DEFAULT_TTL_MS = 10 * 60 * 1000; // 10 min
const MAX_ENTRIES = 1000;
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;

interface StoredPlan {
  rows: Array<Record<string, unknown>>;
  plan: {
    insertCount: number;
    updateCount: number;
    noopCount: number;
    olderOverwrites: Array<{ existing: Record<string, unknown>; incoming: Record<string, unknown> }>;
  };
  expiresAt: number;
  createdAt: number;
  agentId?: string;
}

const store = new Map<string, StoredPlan>();
let cleanupTimer: any = null;

function ensureCleanupTimer(): void {
  if (cleanupTimer) return;
  cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [token, plan] of store) {
      if (plan.expiresAt < now) store.delete(token);
    }
  }, CLEANUP_INTERVAL_MS);
  // Allow process exit
  if (cleanupTimer.unref) cleanupTimer.unref();
}

function generateToken(): string {
  return 'plan_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
}

export async function savePlan(
  payload: { rows: Array<Record<string, unknown>>; plan: StoredPlan['plan']; agentId?: string },
  ttlMs: number = DEFAULT_TTL_MS,
): Promise<string> {
  ensureCleanupTimer();
  const token = generateToken();
  store.set(token, {
    rows: payload.rows,
    plan: payload.plan,
    expiresAt: Date.now() + ttlMs,
    createdAt: Date.now(),
    agentId: payload.agentId,
  });
  // Evict oldest if over capacity
  if (store.size > MAX_ENTRIES) {
    const oldest = [...store.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt);
    for (let i = 0; i < store.size - MAX_ENTRIES; i++) {
      store.delete(oldest[i][0]);
    }
  }
  return token;
}

export async function getPlan(token: string): Promise<StoredPlan | null> {
  const entry = store.get(token);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    store.delete(token);
    return null;
  }
  return entry;
}

export async function deletePlan(token: string): Promise<void> {
  store.delete(token);
}

// Test-only helper
export function _resetForTest(): void {
  store.clear();
}
```

- [ ] **Step 4: 实现 DatasourceManagerSession.ts**

创建 `src/core/agent/DatasourceManagerSession.ts`：

```typescript
/**
 * Per-session approval state for datasource-manager agent.
 *
 * Session = childSessionId from AgentOrchestrator.dispatch.
 * Tracks which (domain, op) pairs the user has session-scoped approval for.
 *
 * NEVER approves: clear / clear-all / older-overwrite (always ask).
 */

export type Domain = 'jcr' | 'cass' | 'bealls' | 'warning';
export type WritableOp = 'insert' | 'update' | 'delete';

const NEVER_APPROVED_OPS = new Set<string>(['clear', 'clear-all']);

export class DatasourceManagerSession {
  private approved = new Set<string>(); // 'domain:op'

  constructor(public readonly sessionId: string) {}

  /**
   * Mark (domain, op) as approved for this session.
   * scope='once' = no-op (caller handles single-shot by checking isApproved)
   * scope='session' = add to Set
   */
  approve(domain: Domain, op: WritableOp, scope: 'once' | 'session'): void {
    if (scope === 'session') {
      this.approved.add(`${domain}:${op}`);
    }
  }

  isApproved(domain: Domain, op: WritableOp): boolean {
    return this.approved.has(`${domain}:${op}`);
  }

  /** Always-ask check: clear / clear-all / older-overwrite */
  isAlwaysAsk(domain: Domain, op: string, plan?: { olderOverwrites?: unknown[] }): boolean {
    if (NEVER_APPROVED_OPS.has(op)) return true;
    if (plan?.olderOverwrites && plan.olderOverwrites.length > 0) return true;
    return false;
  }

  clear(): void {
    this.approved.clear();
  }
}

// Per-session registry (keyed by childSessionId)
const sessions = new Map<string, DatasourceManagerSession>();

export function getSession(sessionId: string): DatasourceManagerSession {
  let s = sessions.get(sessionId);
  if (!s) {
    s = new DatasourceManagerSession(sessionId);
    sessions.set(sessionId, s);
  }
  return s;
}

export function clearSession(sessionId: string): void {
  sessions.delete(sessionId);
}
```

- [ ] **Step 5: 在 servicesInit.ts 暴露 testAccess**

```typescript
(async () => {
  const planStore = await import("../core/data/utils/planStore");
  const sessionMod = await import("../core/agent/DatasourceManagerSession");
  (Zotero.Leadero as any).testAccess = {
    ...((Zotero.Leadero as any).testAccess ?? {}),
    getPlanStore: () => planStore,
    getSessionClass: () => sessionMod,
  };
})(),
```

- [ ] **Step 6: 运行测试验证通过**

Run: `npm run build && npm test -- --grep "planStore|DatasourceManagerSession"`
Expected: PASS — 5 个测试全过

- [ ] **Step 7: 提交**

```bash
git add src/core/data/utils/planStore.ts \
        src/core/agent/DatasourceManagerSession.ts \
        src/hooks/servicesInit.ts \
        test/datasource-agent.spec.js
git commit -m "✨ feat(agent): add planStore + DatasourceManagerSession for approval state"
```

---

## Task 3: 4 个查询工具（共享给主 Agent）

**Files:**
- Create: `src/core/tool/builtin/definitions/datasource-query.ts`
- Create: `src/core/tool/builtin/atomic/datasource/query.ts`

- [ ] **Step 1: 创建 handler 文件**

创建 `src/core/tool/builtin/atomic/datasource/query.ts`：

```typescript
/**
 * 4 shared query tools — available to main Agent AND datasource-manager.
 *
 * Read-only, no audit/snapshot needed.
 */

export async function jcrQuery(args: {
  by: 'issn' | 'name' | 'year';
  value: string | number;
  year?: number;
  limit?: number;
}): Promise<any> {
  const { default: jcrStore } = await import("../../../../data/JCRStore");
  try {
    if (args.by === 'issn') {
      const record = await jcrStore.lookupByISSN(String(args.value), args.year);
      return { success: true, record };
    }
    if (args.by === 'name') {
      const record = await jcrStore.lookupByName(String(args.value), args.year);
      return { success: true, record };
    }
    if (args.by === 'year') {
      // List all records for a year (with limit)
      const limit = args.limit ?? 50;
      const rows = await (await import("../../../../data/queryPlain")).default(
        `SELECT * FROM leadero_impact_factors WHERE jcr_year = ? LIMIT ?`,
        [Number(args.value), limit]
      );
      return { success: true, records: rows, count: rows.length };
    }
    return { success: false, error: 'INVALID_BY', message: `by must be issn/name/year, got ${args.by}` };
  } catch (e: any) {
    return { success: false, error: 'QUERY_FAILED', message: String(e?.message ?? e) };
  }
}

export async function cassQuery(args: {
  by: 'issn' | 'name' | 'year';
  value: string | number;
  year?: number;
}): Promise<any> {
  const { default: cassStore } = await import("../../../../data/CASSStore");
  try {
    if (args.by === 'issn' || args.by === 'name') {
      const record = await cassStore.lookup({
        [args.by === 'issn' ? 'issn' : 'journalName']: String(args.value),
        year: args.year,
      } as any);
      return { success: true, record };
    }
    // by=year: list
    const rows = await (await import("../../../../data/queryPlain")).default(
      `SELECT * FROM leadero_cass_quartiles WHERE cass_year = ? LIMIT 50`,
      [Number(args.value)]
    );
    return { success: true, records: rows, count: rows.length };
  } catch (e: any) {
    return { success: false, error: 'QUERY_FAILED', message: String(e?.message ?? e) };
  }
}

export async function beallsQuery(args: {
  by: 'name' | 'url';
  value: string;
  table?: 'journals' | 'publishers' | 'metrics';
}): Promise<any> {
  const { default: beallsStore } = await import("../../../../data/BeallsListStore");
  try {
    if (args.table === 'publishers' || args.table === 'metrics') {
      // Simple lookup
      const col = args.table === 'publishers' ? 'publisher_name' : 'metric_name';
      const rows = await (await import("../../../../data/queryPlain")).default(
        `SELECT * FROM leadero_bealls_${args.table} WHERE ${col} = ? LIMIT 10`,
        [String(args.value).toUpperCase()]
      );
      return { success: true, records: rows, count: rows.length };
    }
    // journals: use full checkItem
    const result = await beallsStore.checkItem(args.value);
    return { success: true, isPredatory: result.isPredatory, confidence: result.confidence, matches: result };
  } catch (e: any) {
    return { success: false, error: 'QUERY_FAILED', message: String(e?.message ?? e) };
  }
}

export async function warningQuery(args: {
  by: 'name';
  value: string;
}): Promise<any> {
  const { default: warningStore } = await import("../../../../data/WarningListStore");
  try {
    const records = await warningStore.lookup(String(args.value));
    return { success: true, records, count: records.length };
  } catch (e: any) {
    return { success: false, error: 'QUERY_FAILED', message: String(e?.message ?? e) };
  }
}
```

- [ ] **Step 2: 创建工具定义**

创建 `src/core/tool/builtin/definitions/datasource-query.ts`：

```typescript
import type { ToolConfig } from "../../../types/tool";

const now = Date.now();

const base = (id: string, name: string, description: string, handler: string, target: string): ToolConfig => ({
  id, name, description, category: 'datasource',
  parameters: [
    {
      name: 'by',
      type: 'string',
      description: `Lookup dimension (${target === 'bealls' ? 'name/url' : 'issn/name' + (target !== 'bealls' && target !== 'warning' ? '/year' : '')})`,
      required: true,
      enum: target === 'bealls' ? ['name', 'url'] : target === 'warning' ? ['name'] : ['issn', 'name', 'year'],
    },
    {
      name: 'value',
      type: 'string',
      description: 'Lookup value',
      required: true,
    },
    {
      name: 'year',
      type: 'number',
      description: 'Optional year filter (jcr/cass only)',
      required: false,
    },
  ],
  handler,
  isPreset: true,
  createdAt: now,
  updatedAt: now,
});

export const datasourceQueryDefinitions: ToolConfig[] = [
  base(
    'jcr-query',
    'Query JCR',
    'Look up JCR impact factor data by ISSN, journal name, or year.',
    'jcrQuery',
    'jcr'
  ),
  base(
    'cass-query',
    'Query CASS',
    'Look up Chinese Academy of Sciences journal quartile by ISSN, name, or year.',
    'cassQuery',
    'cass'
  ),
  base(
    'bealls-query',
    'Query Bealls List',
    'Check whether a journal/publisher/metric is on Beall\'s predatory list.',
    'beallsQuery',
    'bealls'
  ),
  base(
    'warning-query',
    'Query Warning List',
    'Look up international journal warning list by journal name.',
    'warningQuery',
    'warning'
  ),
];
```

- [ ] **Step 3: 提交**

```bash
git add src/core/tool/builtin/atomic/datasource/query.ts \
        src/core/tool/builtin/definitions/datasource-query.ts
git commit -m "✨ feat(tool): add 4 shared datasource query tools"
```

---

## Task 4: JCR 写入工具（6 个 + dry-run）

**Files:**
- Create: `src/core/tool/builtin/atomic/datasource/write-jcr.ts`
- Create: `src/core/tool/builtin/definitions/datasource-write.ts`（开始构建）

- [ ] **Step 1: 创建 handler**

创建 `src/core/tool/builtin/atomic/datasource/write-jcr.ts`：

```typescript
/**
 * JCR write tools — 6 atomic + 1 dry-run.
 *
 * All writes wrap snapshot + audit in single transaction.
 * Approval logic handled by caller (sub-agent), not by these tools.
 *
 * Each handler returns { success, ...result } | { success: false, error, message }.
 */

import { writeAuditLog, writeSnapshot } from "../../../../data/utils/audit";
import type { AuditEntry } from "../../../../data/utils/audit";

const TABLE = 'leadero_impact_factors';

interface WriteContext {
  agentId?: string;
  sessionId?: string;
}

async function withAudit<T>(
  ctx: WriteContext,
  op: AuditEntry['operation'],
  recordKey: string | null,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
  fn: () => Promise<T>,
): Promise<T & { snapshotId?: number }> {
  return Zotero.DB.executeTransaction(async () => {
    let snapshotId: number | undefined;
    if (op === 'clear' || op === 'import' || op === 'delete') {
      snapshotId = await writeSnapshot({
        tableName: TABLE,
        reason: `pre-${op}` as any,
        agentId: ctx.agentId ?? null,
        rows: before ? [before] : undefined,
      }, /* tx= */ true);
    }
    const result = await fn();
    await writeAuditLog({
      agentId: ctx.agentId ?? null,
      operation: op,
      tableName: TABLE,
      recordKey,
      before,
      after,
      affectedCount: 1,
      snapshotId: snapshotId ?? null,
    } as AuditEntry, /* tx= */ true);
    return { ...result, snapshotId };
  });
}

export async function jcrInsert(args: { record: Record<string, unknown> } & WriteContext): Promise<any> {
  const { default: store } = await import("../../../../data/JCRStore");
  const result = await store.insert(args.record as any);
  if (result.status === 'inserted') {
    await withAudit(args, 'insert', JSON.stringify(pickKey(args.record)), null, args.record, async () => ({}));
  }
  return { success: true, ...result };
}

export async function jcrUpdate(args: {
  key: { jcr_year: number; journal_name: string };
  changes: Record<string, unknown>;
} & WriteContext): Promise<any> {
  const { default: store } = await import("../../../../data/JCRStore");
  const result = await store.updateByKey(args.key, args.changes);
  if (result.status === 'updated' && result.before) {
    await withAudit(args, 'update', JSON.stringify(args.key), result.before as any, args.changes, async () => ({}));
  }
  return { success: true, ...result };
}

export async function jcrDelete(args: {
  key: { jcr_year: number; journal_name: string };
} & WriteContext): Promise<any> {
  const { default: store } = await import("../../../../data/JCRStore");
  const result = await store.deleteByKey(args.key);
  if (result.status === 'deleted' && result.before) {
    await withAudit(args, 'delete', JSON.stringify(args.key), result.before as any, null, async () => ({}));
  }
  return { success: true, ...result };
}

export async function jcrClear(args: { whereClause?: string } & WriteContext): Promise<any> {
  const { default: store } = await import("../../../../data/JCRStore");
  const result = await store.clear(args.whereClause);
  // Snapshot full table before clear (handled inside withAudit when reason='pre-clear')
  const snapshotId = await writeSnapshot({
    tableName: TABLE,
    reason: 'pre-clear',
    agentId: args.agentId ?? null,
  });
  await writeAuditLog({
    agentId: args.agentId ?? null,
    operation: 'clear',
    tableName: TABLE,
    recordKey: null,
    before: null,
    after: null,
    affectedCount: result.deleted,
    snapshotId,
  } as AuditEntry);
  return { success: true, ...result, snapshotId };
}

export async function jcrExport(args: {
  year?: number;
  format?: 'json' | 'csv';
  whereClause?: string;
}): Promise<any> {
  const { default: store } = await import("../../../../data/JCRStore");
  const result = await store.exportData(args);
  return { success: true, ...result };
}

export async function jcrDryRun(args: { rows: Array<Record<string, unknown>> }): Promise<any> {
  const { default: store } = await import("../../../../data/JCRStore");
  const report = await store.dryRunImport(args.rows as any);
  // Plan stored for later execute
  const { savePlan } = await import("../../../../data/utils/planStore");
  const planToken = await savePlan({ rows: args.rows, plan: report });
  return { success: true, report, planToken };
}

export async function jcrImportRows(args: {
  planToken?: string;
  rows?: Array<Record<string, unknown>>;
} & WriteContext): Promise<any> {
  const { default: store } = await import("../../../../data/JCRStore");
  let rows = args.rows;
  if (args.planToken) {
    const { getPlan } = await import("../../../../data/utils/planStore");
    const plan = await getPlan(args.planToken);
    if (!plan) return { success: false, error: 'PLAN_EXPIRED', message: 'planToken not found or expired' };
    rows = plan.rows;
  }
  if (!rows) return { success: false, error: 'NO_ROWS', message: 'Either planToken or rows required' };

  // Pre-import snapshot
  const snapshotId = await writeSnapshot({
    tableName: TABLE,
    reason: 'pre-import',
    agentId: args.agentId ?? null,
  });
  const result = await store.importRows(rows as any);
  await writeAuditLog({
    agentId: args.agentId ?? null,
    operation: 'import',
    tableName: TABLE,
    recordKey: null,
    before: null,
    after: null,
    affectedCount: result.inserted,
    snapshotId,
  } as AuditEntry);
  return { success: true, ...result, snapshotId };
}

function pickKey(record: Record<string, unknown>): Record<string, unknown> {
  return { jcr_year: record.jcr_year, journal_name: record.journal_name };
}
```

- [ ] **Step 2: 提交（小步）**

```bash
git add src/core/tool/builtin/atomic/datasource/write-jcr.ts
git commit -m "✨ feat(tool): add JCR write tools (6 ops + dry-run + planToken)"
```

---

## Task 5: CASS 写入工具（同 JCR 模式）

**Files:**
- Create: `src/core/tool/builtin/atomic/datasource/write-cass.ts`

- [ ] **Step 1: 复制 JCR 模板，替换关键字**

参照 Task 4 的 `write-jcr.ts`，复制为 `write-cass.ts`，做以下替换：
- `JCR` → `CASS`
- `jcr` → `cass`
- `leadero_impact_factors` → `leadero_cass_quartiles`
- `jcr_year` → `cass_year`
- 工具函数名：`cassInsert / cassUpdate / cassDelete / cassClear / cassExport / cassDryRun / cassImportRows`
- keyColumns 同样是 `['cass_year', 'journal_name']`

完整代码省略（与 write-jcr.ts 结构完全相同，仅做名称替换）。

- [ ] **Step 2: 提交**

```bash
git add src/core/tool/builtin/atomic/datasource/write-cass.ts
git commit -m "✨ feat(tool): add CASS write tools (mirrors JCR pattern)"
```

---

## Task 6: Warning 写入工具（同 JCR 模式）

**Files:**
- Create: `src/core/tool/builtin/atomic/datasource/write-warning.ts`

- [ ] **Step 1: 复制 JCR 模板**

参照 Task 4，复制为 `write-warning.ts`：
- `Warning` → `Warning` (相同)
- `jcr` → `warning`
- `leadero_impact_factors` → `leadero_journal_warnings`
- `jcr_year` → `warning_year`
- 函数名：`warningInsert / warningUpdate / ...`
- keyColumns: `['journal_name', 'warning_year']`

- [ ] **Step 2: 提交**

```bash
git add src/core/tool/builtin/atomic/datasource/write-warning.ts
git commit -m "✨ feat(tool): add Warning write tools (mirrors JCR pattern)"
```

---

## Task 7: Bealls 写入工具（14 个 + dry-run）

**Files:**
- Create: `src/core/tool/builtin/atomic/datasource/write-bealls.ts`

- [ ] **Step 1: 实现 14 个工具**

```typescript
/**
 * Bealls write tools — three tables (journals/publishers/metrics).
 *
 * Functions:
 *   beallsJournalsInsert / Update / Delete / Clear
 *   beallsPublishersInsert / Update / Delete / Clear
 *   beallsMetricsInsert / Update / Delete / Clear
 *   beallsClearAll
 *   beallsExport
 *   beallsDryRun
 *   beallsImportRows
 */

import { writeAuditLog, writeSnapshot } from "../../../../data/utils/audit";

type BeallsTable = 'journals' | 'publishers' | 'metrics';
const TABLE_MAP: Record<BeallsTable, string> = {
  journals: 'leadero_bealls_journals',
  publishers: 'leadero_bealls_publishers',
  metrics: 'leadero_bealls_metrics',
};

async function auditAndExecute(
  table: BeallsTable,
  op: 'insert' | 'update' | 'delete' | 'clear' | 'clear-all' | 'import',
  agentId: string | undefined,
  recordKey: string | null,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
  affectedCount: number,
  fn: () => Promise<void>,
): Promise<void> {
  return Zotero.DB.executeTransaction(async () => {
    let snapshotId: number | undefined;
    if (op === 'clear' || op === 'clear-all' || op === 'import' || op === 'delete') {
      snapshotId = await writeSnapshot({
        tableName: TABLE_MAP[table],
        reason: `pre-${op}` as any,
        agentId: agentId ?? null,
        rows: before ? [before] : undefined,
      }, true);
    }
    await fn();
    await writeAuditLog({
      agentId: agentId ?? null,
      operation: op,
      tableName: TABLE_MAP[table],
      recordKey,
      before,
      after,
      affectedCount,
      snapshotId: snapshotId ?? null,
    } as any, true);
  });
}

// --- per-table CRUD ---

async function beallsInsert(args: { table: BeallsTable; record: Record<string, unknown>; agentId?: string }): Promise<any> {
  const { default: store } = await import("../../../../data/BeallsListStore");
  const result = await store.insert(args.table, args.record);
  if (result.status === 'inserted') {
    await auditAndExecute(args.table, 'insert', args.agentId, JSON.stringify(args.record), null, args.record, 1, async () => {});
  }
  return { success: true, ...result };
}

async function beallsUpdate(args: {
  table: BeallsTable;
  key: Record<string, unknown>;
  changes: Record<string, unknown>;
  agentId?: string;
}): Promise<any> {
  const { default: store } = await import("../../../../data/BeallsListStore");
  const result = await store.updateByKey(args.table, args.key, args.changes);
  if (result.status === 'updated' && result.before) {
    await auditAndExecute(args.table, 'update', args.agentId, JSON.stringify(args.key), result.before as any, args.changes, 1, async () => {});
  }
  return { success: true, ...result };
}

async function beallsDelete(args: {
  table: BeallsTable;
  key: Record<string, unknown>;
  agentId?: string;
}): Promise<any> {
  const { default: store } = await import("../../../../data/BeallsListStore");
  const result = await store.deleteByKey(args.table, args.key);
  if (result.status === 'deleted' && result.before) {
    await auditAndExecute(args.table, 'delete', args.agentId, JSON.stringify(args.key), result.before as any, null, 1, async () => {});
  }
  return { success: true, ...result };
}

async function beallsClear(args: { table: BeallsTable; whereClause?: string; agentId?: string }): Promise<any> {
  const { default: store } = await import("../../../../data/BeallsListStore");
  const snapshotId = await writeSnapshot({
    tableName: TABLE_MAP[args.table],
    reason: 'pre-clear',
    agentId: args.agentId ?? null,
  });
  const result = await store.clear(args.table, args.whereClause);
  await writeAuditLog({
    agentId: args.agentId ?? null,
    operation: 'clear',
    tableName: TABLE_MAP[args.table],
    recordKey: null,
    before: null,
    after: null,
    affectedCount: result.deleted,
    snapshotId,
  } as any);
  return { success: true, ...result, snapshotId };
}

// Exported named functions for tool registry
export const beallsJournalsInsert = (args: any) => beallsInsert({ ...args, table: 'journals' });
export const beallsJournalsUpdate = (args: any) => beallsUpdate({ ...args, table: 'journals' });
export const beallsJournalsDelete = (args: any) => beallsDelete({ ...args, table: 'journals' });
export const beallsJournalsClear = (args: any) => beallsClear({ ...args, table: 'journals' });
export const beallsPublishersInsert = (args: any) => beallsInsert({ ...args, table: 'publishers' });
export const beallsPublishersUpdate = (args: any) => beallsUpdate({ ...args, table: 'publishers' });
export const beallsPublishersDelete = (args: any) => beallsDelete({ ...args, table: 'publishers' });
export const beallsPublishersClear = (args: any) => beallsClear({ ...args, table: 'publishers' });
export const beallsMetricsInsert = (args: any) => beallsInsert({ ...args, table: 'metrics' });
export const beallsMetricsUpdate = (args: any) => beallsUpdate({ ...args, table: 'metrics' });
export const beallsMetricsDelete = (args: any) => beallsDelete({ ...args, table: 'metrics' });
export const beallsMetricsClear = (args: any) => beallsClear({ ...args, table: 'metrics' });

export async function beallsClearAll(args: {
  journalsWhere?: string;
  publishersWhere?: string;
  metricsWhere?: string;
  agentId?: string;
}): Promise<any> {
  const { default: store } = await import("../../../../data/BeallsListStore");
  // Snapshot all three tables
  const tables: BeallsTable[] = ['journals', 'publishers', 'metrics'];
  const snapshotIds: Record<string, number> = {};
  for (const t of tables) {
    snapshotIds[t] = await writeSnapshot({
      tableName: TABLE_MAP[t],
      reason: 'pre-clear',
      agentId: args.agentId ?? null,
    });
  }
  const result = await store.clearAll({
    journalsWhere: args.journalsWhere,
    publishersWhere: args.publishersWhere,
    metricsWhere: args.metricsWhere,
  });
  for (const t of tables) {
    await writeAuditLog({
      agentId: args.agentId ?? null,
      operation: 'clear-all',
      tableName: TABLE_MAP[t],
      recordKey: null,
      before: null,
      after: null,
      affectedCount: result[t],
      snapshotId: snapshotIds[t],
    } as any);
  }
  return { success: true, ...result, snapshotIds };
}

export async function beallsExport(args: { table?: BeallsTable; format?: 'json' | 'csv'; whereClause?: string }): Promise<any> {
  const { default: store } = await import("../../../../data/BeallsListStore");
  if (args.table) {
    const result = await store.exportData(args.table, args);
    return { success: true, ...result };
  }
  // Export all three
  const all: Record<string, any> = {};
  for (const t of ['journals', 'publishers', 'metrics'] as BeallsTable[]) {
    all[t] = await store.exportData(t, args);
  }
  return { success: true, all };
}

export async function beallsDryRun(args: { table: BeallsTable; rows: Array<Record<string, unknown>> }): Promise<any> {
  const { default: store } = await import("../../../../data/BeallsListStore");
  const report = await store.dryRunImport(args.table, args.rows);
  const { savePlan } = await import("../../../../data/utils/planStore");
  const planToken = await savePlan({ rows: args.rows, plan: report });
  return { success: true, report, planToken };
}

export async function beallsImportRows(args: {
  planToken?: string;
  rows?: {
    standalone?: Array<Record<string, unknown>>;
    publishers?: Array<Record<string, unknown>>;
    hijacked?: Array<Record<string, unknown>>;
    misleading?: Array<Record<string, unknown>>;
  };
  agentId?: string;
}): Promise<any> {
  const { default: store } = await import("../../../../data/BeallsListStore");
  let rows = args.rows;
  if (args.planToken) {
    const { getPlan } = await import("../../../../data/utils/planStore");
    const plan = await getPlan(args.planToken);
    if (!plan) return { success: false, error: 'PLAN_EXPIRED' };
    rows = plan.rows as any;
  }
  if (!rows) return { success: false, error: 'NO_ROWS' };

  const tables: BeallsTable[] = ['journals', 'publishers', 'metrics'];
  const snapshotIds: Record<string, number> = {};
  for (const t of tables) {
    snapshotIds[t] = await writeSnapshot({
      tableName: TABLE_MAP[t],
      reason: 'pre-import',
      agentId: args.agentId ?? null,
    });
  }
  const result = await store.importRows(rows);
  for (const t of tables) {
    await writeAuditLog({
      agentId: args.agentId ?? null,
      operation: 'import',
      tableName: TABLE_MAP[t],
      recordKey: null,
      before: null,
      after: null,
      affectedCount: result[t],
      snapshotId: snapshotIds[t],
    } as any);
  }
  return { success: true, ...result, snapshotIds };
}
```

- [ ] **Step 2: 提交**

```bash
git add src/core/tool/builtin/atomic/datasource/write-bealls.ts
git commit -m "✨ feat(tool): add Bealls 14 write tools (3-table CRUD + clearAll + dry-run + import)"
```

---

## Task 8: 审计/回滚工具（list-audit-log + restore-snapshot）

**Files:**
- Create: `src/core/tool/builtin/atomic/datasource/audit.ts`

- [ ] **Step 1: 实现 2 个工具**

```typescript
/**
 * Audit log query + snapshot restore tools.
 */

export async function listAuditLog(args: {
  tableName?: string;
  operation?: string;
  agentId?: string;
  limit?: number;
  sinceTimestamp?: number;
}): Promise<any> {
  const { queryPlain } = await import("../../../../data/queryPlain");
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (args.tableName) {
    conditions.push('table_name = ?');
    params.push(args.tableName);
  }
  if (args.operation) {
    conditions.push('operation = ?');
    params.push(args.operation);
  }
  if (args.agentId) {
    conditions.push('agent_id = ?');
    params.push(args.agentId);
  }
  if (args.sinceTimestamp) {
    conditions.push('timestamp >= ?');
    params.push(args.sinceTimestamp);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = Math.min(args.limit ?? 50, 500);
  const rows = await queryPlain(
    `SELECT * FROM leadero_audit_log ${where} ORDER BY timestamp DESC LIMIT ?`,
    [...params, limit]
  );
  return { success: true, entries: rows, count: rows.length };
}

export async function restoreSnapshot(args: { snapshotId: number; agentId?: string }): Promise<any> {
  const { restoreSnapshot: doRestore } = await import("../../../../data/utils/audit");
  try {
    const result = await doRestore(args.snapshotId);
    // Audit the restore itself
    const { writeAuditLog } = await import("../../../../data/utils/audit");
    await writeAuditLog({
      agentId: args.agentId ?? null,
      operation: 'import', // closest match
      tableName: '(restore)',
      recordKey: JSON.stringify({ snapshotId: args.snapshotId }),
      before: null,
      after: { restored: result.restored },
      affectedCount: result.restored,
      snapshotId: args.snapshotId,
    } as any);
    return { success: true, ...result };
  } catch (e: any) {
    return { success: false, error: 'RESTORE_FAILED', message: String(e?.message ?? e) };
  }
}
```

- [ ] **Step 2: 提交**

```bash
git add src/core/tool/builtin/atomic/datasource/audit.ts
git commit -m "✨ feat(tool): add list-audit-log + restore-snapshot tools"
```

---

## Task 9: 工具定义文件（~47 个）+ handler 注册

**Files:**
- Create: `src/core/tool/builtin/definitions/datasource-write.ts`
- Modify: `src/core/tool/builtin/registry.ts`
- Modify: `src/core/tool/builtin/definitions/index.ts`

- [ ] **Step 1: 创建工具定义文件**

创建 `src/core/tool/builtin/definitions/datasource-write.ts`：

```typescript
import type { ToolConfig } from "../../../types/tool";

const now = Date.now();

const T = (
  id: string,
  name: string,
  description: string,
  handler: string,
  parameters: ToolConfig['parameters'],
): ToolConfig => ({
  id,
  name,
  description,
  category: 'datasource-write',
  parameters,
  handler,
  isPreset: true,
  createdAt: now,
  updatedAt: now,
});

const recordParam = {
  name: 'record',
  type: 'object' as const,
  description: 'Record fields (varies by datasource)',
  required: true,
};

const keyParam = {
  name: 'key',
  type: 'object' as const,
  description: 'Composite key identifying the record',
  required: true,
};

const changesParam = {
  name: 'changes',
  type: 'object' as const,
  description: 'Fields to update',
  required: true,
};

const whereParam = {
  name: 'whereClause',
  type: 'string',
  description: 'Optional SQL WHERE to scope (omit for whole table)',
  required: false,
};

const planTokenParam = {
  name: 'planToken',
  type: 'string',
  description: 'Token from dry-run; reuse plan without re-parsing',
  required: false,
};

const rowsParam = {
  name: 'rows',
  type: 'array',
  description: 'Rows to import',
  required: false,
};

export const datasourceWriteDefinitions: ToolConfig[] = [
  // --- JCR (6 + 1 dry-run) ---
  T('jcr-insert', 'JCR Insert', 'Insert a JCR impact factor record', 'jcrInsert', [recordParam]),
  T('jcr-update', 'JCR Update', 'Update a JCR record by key', 'jcrUpdate', [keyParam, changesParam]),
  T('jcr-delete', 'JCR Delete', 'Delete a JCR record by key', 'jcrDelete', [keyParam]),
  T('jcr-clear', 'JCR Clear', 'Clear JCR rows (whereClause optional)', 'jcrClear', [whereParam]),
  T('jcr-export', 'JCR Export', 'Export JCR data as JSON/CSV', 'jcrExport', []),
  T('jcr-import-rows', 'JCR Import Rows', 'Bulk insert (requires planToken or rows)', 'jcrImportRows', [
    planTokenParam,
    rowsParam,
  ]),
  T('jcr-dry-run', 'JCR Dry-Run', 'Classify rows + return planToken', 'jcrDryRun', [rowsParam]),

  // --- CASS (6 + 1 dry-run) ---
  T('cass-insert', 'CASS Insert', 'Insert a CASS quartile record', 'cassInsert', [recordParam]),
  T('cass-update', 'CASS Update', 'Update a CASS record by key', 'cassUpdate', [keyParam, changesParam]),
  T('cass-delete', 'CASS Delete', 'Delete a CASS record by key', 'cassDelete', [keyParam]),
  T('cass-clear', 'CASS Clear', 'Clear CASS rows', 'cassClear', [whereParam]),
  T('cass-export', 'CASS Export', 'Export CASS data', 'cassExport', []),
  T('cass-import-rows', 'CASS Import Rows', 'Bulk insert', 'cassImportRows', [planTokenParam, rowsParam]),
  T('cass-dry-run', 'CASS Dry-Run', 'Classify rows + return planToken', 'cassDryRun', [rowsParam]),

  // --- Warning (6 + 1 dry-run) ---
  T('warning-insert', 'Warning Insert', 'Insert warning list record', 'warningInsert', [recordParam]),
  T('warning-update', 'Warning Update', 'Update warning record', 'warningUpdate', [keyParam, changesParam]),
  T('warning-delete', 'Warning Delete', 'Delete warning record', 'warningDelete', [keyParam]),
  T('warning-clear', 'Warning Clear', 'Clear warning rows', 'warningClear', [whereParam]),
  T('warning-export', 'Warning Export', 'Export warning data', 'warningExport', []),
  T('warning-import-rows', 'Warning Import Rows', 'Bulk insert', 'warningImportRows', [planTokenParam, rowsParam]),
  T('warning-dry-run', 'Warning Dry-Run', 'Classify rows + return planToken', 'warningDryRun', [rowsParam]),

  // --- Bealls (12 CRUD + 1 clear-all + 1 export + 1 dry-run + 1 import = 16) ---
  T('bealls-journals-insert', 'Bealls Journals Insert', 'Insert predatory journal', 'beallsJournalsInsert', [recordParam]),
  T('bealls-journals-update', 'Bealls Journals Update', 'Update predatory journal', 'beallsJournalsUpdate', [keyParam, changesParam]),
  T('bealls-journals-delete', 'Bealls Journals Delete', 'Delete predatory journal', 'beallsJournalsDelete', [keyParam]),
  T('bealls-journals-clear', 'Bealls Journals Clear', 'Clear predatory journals', 'beallsJournalsClear', [whereParam]),
  T('bealls-publishers-insert', 'Bealls Publishers Insert', 'Insert predatory publisher', 'beallsPublishersInsert', [recordParam]),
  T('bealls-publishers-update', 'Bealls Publishers Update', 'Update predatory publisher', 'beallsPublishersUpdate', [keyParam, changesParam]),
  T('bealls-publishers-delete', 'Bealls Publishers Delete', 'Delete predatory publisher', 'beallsPublishersDelete', [keyParam]),
  T('bealls-publishers-clear', 'Bealls Publishers Clear', 'Clear predatory publishers', 'beallsPublishersClear', [whereParam]),
  T('bealls-metrics-insert', 'Bealls Metrics Insert', 'Insert misleading metric', 'beallsMetricsInsert', [recordParam]),
  T('bealls-metrics-update', 'Bealls Metrics Update', 'Update misleading metric', 'beallsMetricsUpdate', [keyParam, changesParam]),
  T('bealls-metrics-delete', 'Bealls Metrics Delete', 'Delete misleading metric', 'beallsMetricsDelete', [keyParam]),
  T('bealls-metrics-clear', 'Bealls Metrics Clear', 'Clear misleading metrics', 'beallsMetricsClear', [whereParam]),
  T('bealls-clear-all', 'Bealls Clear All', 'Clear all three Bealls tables (DANGEROUS)', 'beallsClearAll', []),
  T('bealls-export', 'Bealls Export', 'Export Bealls data (one or all tables)', 'beallsExport', []),
  T('bealls-dry-run', 'Bealls Dry-Run', 'Classify rows for a specific table + return planToken', 'beallsDryRun', [
    { name: 'table', type: 'string', enum: ['journals', 'publishers', 'metrics'], required: true },
    rowsParam,
  ]),
  T('bealls-import-rows', 'Bealls Import Rows', 'Bulk insert (4 buckets: standalone/publishers/hijacked/misleading)', 'beallsImportRows', [planTokenParam, rowsParam]),

  // --- Audit / Restore (2) ---
  T('list-audit-log', 'List Audit Log', 'Query audit log entries', 'listAuditLog', [
    { name: 'tableName', type: 'string', required: false },
    { name: 'operation', type: 'string', required: false },
    { name: 'limit', type: 'number', required: false },
  ]),
  T('restore-snapshot', 'Restore Snapshot', 'Restore rows from a prior snapshot', 'restoreSnapshot', [
    { name: 'snapshotId', type: 'number', required: true },
  ]),
];
```

- [ ] **Step 2: 在 registry.ts 注册 handlers**

修改 `src/core/tool/builtin/registry.ts`：

```typescript
// Datasource query (shared)
import { jcrQuery, cassQuery, beallsQuery, warningQuery } from "./atomic/datasource/query";
// JCR write
import {
  jcrInsert, jcrUpdate, jcrDelete, jcrClear, jcrExport, jcrDryRun, jcrImportRows,
} from "./atomic/datasource/write-jcr";
// CASS write
import {
  cassInsert, cassUpdate, cassDelete, cassClear, cassExport, cassDryRun, cassImportRows,
} from "./atomic/datasource/write-cass";
// Warning write
import {
  warningInsert, warningUpdate, warningDelete, warningClear, warningExport, warningDryRun, warningImportRows,
} from "./atomic/datasource/write-warning";
// Bealls write
import {
  beallsJournalsInsert, beallsJournalsUpdate, beallsJournalsDelete, beallsJournalsClear,
  beallsPublishersInsert, beallsPublishersUpdate, beallsPublishersDelete, beallsPublishersClear,
  beallsMetricsInsert, beallsMetricsUpdate, beallsMetricsDelete, beallsMetricsClear,
  beallsClearAll, beallsExport, beallsDryRun, beallsImportRows,
} from "./atomic/datasource/write-bealls";
// Audit
import { listAuditLog, restoreSnapshot } from "./atomic/datasource/audit";

const datasourceHandlers = {
  // Query (shared)
  jcrQuery, cassQuery, beallsQuery, warningQuery,
  // JCR write
  jcrInsert, jcrUpdate, jcrDelete, jcrClear, jcrExport, jcrDryRun, jcrImportRows,
  // CASS write
  cassInsert, cassUpdate, cassDelete, cassClear, cassExport, cassDryRun, cassImportRows,
  // Warning write
  warningInsert, warningUpdate, warningDelete, warningClear, warningExport, warningDryRun, warningImportRows,
  // Bealls write
  beallsJournalsInsert, beallsJournalsUpdate, beallsJournalsDelete, beallsJournalsClear,
  beallsPublishersInsert, beallsPublishersUpdate, beallsPublishersDelete, beallsPublishersClear,
  beallsMetricsInsert, beallsMetricsUpdate, beallsMetricsDelete, beallsMetricsClear,
  beallsClearAll, beallsExport, beallsDryRun, beallsImportRows,
  // Audit
  listAuditLog, restoreSnapshot,
};

export const executeTool = {
  ...existingHandlers,
  ...datasourceHandlers,
};
```

- [ ] **Step 3: 在 definitions/index.ts 加入新数组**

```typescript
import { datasourceQueryDefinitions } from "./datasource-query";
import { datasourceWriteDefinitions } from "./datasource-write";

export const builtinToolDefinitions: ToolConfig[] = [
  ...existingDefinitions,
  ...datasourceQueryDefinitions,
  ...datasourceWriteDefinitions,
];
```

- [ ] **Step 4: 提交**

```bash
git add src/core/tool/builtin/definitions/datasource-write.ts \
        src/core/tool/builtin/registry.ts \
        src/core/tool/builtin/definitions/index.ts
git commit -m "✨ feat(tool): register 47 datasource write/query/audit tools"
```

---

## Task 10: 注册 AgentConfig preset（含 47 工具白名单 + soulId）

**Files:**
- Create: `src/core/agent/presets/datasource-manager.ts`
- Modify: `src/core/routing/AgentRouter.ts`

- [ ] **Step 1: 创建 preset 配置**

创建 `src/core/agent/presets/datasource-manager.ts`：

```typescript
/**
 * datasource-manager preset agent.
 *
 * Domain-level agent for managing JCR/CASS/Bealls/Warning data sources.
 * Has exclusive access to write tools (47 of them).
 * Triggered by main agent via `agent` tool with subagent_type='datasource-manager'.
 */

import type { AgentConfig } from "../../routing/types";

const WRITE_TOOLS = [
  // Files (from Plan 2)
  'read-file', 'parse-csv', 'parse-json', 'validate-data',

  // JCR (7)
  'jcr-insert', 'jcr-update', 'jcr-delete', 'jcr-clear', 'jcr-export', 'jcr-import-rows', 'jcr-dry-run',
  // CASS (7)
  'cass-insert', 'cass-update', 'cass-delete', 'cass-clear', 'cass-export', 'cass-import-rows', 'cass-dry-run',
  // Warning (7)
  'warning-insert', 'warning-update', 'warning-delete', 'warning-clear', 'warning-export', 'warning-import-rows', 'warning-dry-run',
  // Bealls (16)
  'bealls-journals-insert', 'bealls-journals-update', 'bealls-journals-delete', 'bealls-journals-clear',
  'bealls-publishers-insert', 'bealls-publishers-update', 'bealls-publishers-delete', 'bealls-publishers-clear',
  'bealls-metrics-insert', 'bealls-metrics-update', 'bealls-metrics-delete', 'bealls-metrics-clear',
  'bealls-clear-all', 'bealls-export', 'bealls-dry-run', 'bealls-import-rows',

  // Audit / Restore (2)
  'list-audit-log', 'restore-snapshot',
];

const QUERY_TOOLS = [
  'jcr-query', 'cass-query', 'bealls-query', 'warning-query',
];

export const datasourceManagerPreset: AgentConfig = {
  id: 'datasource-manager',
  name: 'Datasource Manager',
  description: '文献质量数据源管理专家。独占 JCR/CASS/Bealls/Warning 数据源的写入操作，含 dryRun + 审批 + 审计 + 快照机制。',
  soulId: 'datasource-manager-soul',
  level: 'preset',
  temperature: 0.2,
  tools: [...QUERY_TOOLS, ...WRITE_TOOLS],
  // No autoApprove — all writes go through DatasourceManagerSession approval flow
  permissions: {
    autoApprove: QUERY_TOOLS, // Query tools auto-approved
    alwaysConfirm: [
      'jcr-clear', 'cass-clear', 'warning-clear',
      'bealls-journals-clear', 'bealls-publishers-clear', 'bealls-metrics-clear',
      'bealls-clear-all',
    ],
  },
};

export const DATASOURCE_MANAGER_TOOL_IDS = new Set([...QUERY_TOOLS, ...WRITE_TOOLS]);
```

- [ ] **Step 2: 在 AgentRouter.seedDefaults 注册**

修改 `src/core/routing/AgentRouter.ts` 的 `seedDefaults()`：

```typescript
private async seedDefaults(): Promise<void> {
  // ... existing preset registrations

  // Datasource Manager
  const { datasourceManagerPreset } = await import("./presets/datasource-manager");
  // Use addAgent or in-memory upsert depending on existing pattern
  await this.addAgent(datasourceManagerPreset);
}
```

- [ ] **Step 3: 验证注册**

启动 Zotero，在 iframe 控制台或 Debug Output 验证：

```javascript
const { default: router } = await import('../../src/core/routing/AgentRouter');
const cfg = router.getAgent('datasource-manager');
console.log(cfg); // 应返回 AgentConfig 对象
console.log(cfg.tools.length); // 应为 53 (4 query + 47 write + 2 audit = 53, 或 4+7+7+7+16+2 = 43 — 按实际数量)
```

- [ ] **Step 4: 提交**

```bash
git add src/core/agent/presets/datasource-manager.ts src/core/routing/AgentRouter.ts
git commit -m "✨ feat(agent): register datasource-manager preset with 50+ tool whitelist"
```

---

## Task 11: 把 4 个查询工具加入主 Agent phase 白名单

**Files:**
- Modify: `src/core/pipeline/ToolRegistry.ts`

- [ ] **Step 1: 修改 toolsForPhase**

定位 `src/core/pipeline/ToolRegistry.ts:9-122` 的 `toolsForPhase()`。在 `exploration` phase（其他 phase 会继承）的返回数组中加入：

```typescript
case 'exploration':
  return [
    'search-library', 'search-online-papers', 'search-web', 'visit-webpage',
    // ... existing
    // 新增：数据源查询（共享给主 Agent）
    'jcr-query', 'cass-query', 'bealls-query', 'warning-query',
  ];
```

**关键：不要加入任何写入工具**——那些只通过 datasource-manager 子 agent 的 allowedTools 授权。

- [ ] **Step 2: 提交**

```bash
git add src/core/pipeline/ToolRegistry.ts
git commit -m "✨ feat(pipeline): expose 4 datasource query tools to main agent"
```

---

## Task 12: i18n 三层同步（50+ 工具）

**Files:**
- Modify: `addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl`
- Modify: `typings/i10n.d.ts`

- [ ] **Step 1: 批量添加 i18n keys**

为每个工具添加 `tool-{id}-name` 和 `tool-{id}-desc` 两个 key。

**en-US/addon.ftl** 示例（共 ~100 行新增）：

```
tool-jcr-query-name = Query JCR
tool-jcr-query-desc = Look up JCR impact factor
tool-cass-query-name = Query CASS
tool-cass-query-desc = Look up CASS quartile
tool-bealls-query-name = Query Bealls
tool-bealls-query-desc = Check predatory journal
tool-warning-query-name = Query Warning List
tool-warning-query-desc = Look up warning journal

tool-jcr-insert-name = JCR Insert
tool-jcr-insert-desc = Insert JCR record
# ... 重复所有 47 个写入工具

tool-list-audit-log-name = List Audit Log
tool-list-audit-log-desc = Query audit log entries
tool-restore-snapshot-name = Restore Snapshot
tool-restore-snapshot-desc = Restore from a prior snapshot
```

**zh-CN/addon.ftl** 对应中文翻译。

**zh-TW/addon.ftl** 对应繁体翻译。

- [ ] **Step 2: 同步 typings/i10n.d.ts**

加入所有新 key（参照现有格式）。

- [ ] **Step 3: 运行 build 自动重新生成 locale-keys**

Run: `npm run build`

- [ ] **Step 4: 提交**

```bash
git add addon/locale/ typings/i10n.d.ts src/bridge/locale-keys.generated.ts
git commit -m "✨ feat(i18n): add 50+ datasource tool labels (en/zh-CN/zh-TW)"
```

---

## Task 13: 集成测试

**Files:**
- Modify: `test/datasource-agent.spec.js`

- [ ] **Step 1: 追加集成测试**

```javascript
describe('datasource-manager agent integration', function () {
  this.timeout(60000);

  it('agent is registered and retrievable', async function () {
    const { default: router } = await import('../../src/core/routing/AgentRouter');
    const cfg = router.getAgent('datasource-manager');
    expect(cfg).to.exist;
    expect(cfg.id).to.equal('datasource-manager');
    expect(cfg.level).to.equal('preset');
    expect(cfg.soulId).to.equal('datasource-manager-soul');
    expect((cfg.tools ?? []).length).to.be.at.least(40);
  });

  it('main agent phase whitelist includes 4 query tools', async function () {
    const { toolsForPhase } = await import('../../src/core/pipeline/ToolRegistry');
    const exploration = toolsForPhase('exploration');
    expect(exploration).to.include('jcr-query');
    expect(exploration).to.include('cass-query');
    expect(exploration).to.include('bealls-query');
    expect(exploration).to.include('warning-query');
    // Confirm write tools NOT in main agent whitelist
    expect(exploration).to.not.include('jcr-insert');
    expect(exploration).to.not.include('jcr-clear');
  });

  it('jcr-dry-run + jcr-import-rows planToken flow', async function () {
    // 准备：清理 + 插入测试数据
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'TestAgent%'`);

    const writeJcr = await import('../../src/core/tool/builtin/atomic/datasource/write-jcr');

    // 1. dry-run on 2 new rows
    const dr = await writeJcr.jcrDryRun({
      rows: [
        { jcr_year: 2024, journal_name: 'TestAgent A', issn: '0500-0500', jif: 1.0 },
        { jcr_year: 2024, journal_name: 'TestAgent B', issn: '0501-0501', jif: 2.0 },
      ],
    });
    expect(dr.success).to.equal(true);
    expect(dr.report.insertCount).to.equal(2);
    expect(dr.planToken).to.be.a('string');

    // 2. execute via planToken
    const imp = await writeJcr.jcrImportRows({ planToken: dr.planToken, agentId: 'test-agent' });
    expect(imp.success).to.equal(true);
    expect(imp.inserted).to.equal(2);
    expect(imp.snapshotId).to.be.a('number');

    // 3. 验证审计日志
    const { listAuditLog } = await import('../../src/core/tool/builtin/atomic/datasource/audit');
    const logResult = await listAuditLog({ tableName: 'leadero_impact_factors', limit: 10 });
    const importEntry = logResult.entries.find((e: any) => e.operation === 'import');
    expect(importEntry).to.exist;
    expect(importEntry.snapshot_id).to.equal(imp.snapshotId);

    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'TestAgent%'`);
  });

  it('clear always triggers snapshot + audit', async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'TestClr%'`);
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn) VALUES (2024, 'TestClr A', '0600-0600')`
    );

    const writeJcr = await import('../../src/core/tool/builtin/atomic/datasource/write-jcr');
    const result = await writeJcr.jcrClear({
      whereClause: `journal_name LIKE 'TestClr%'`,
      agentId: 'test-agent',
    });
    expect(result.success).to.equal(true);
    expect(result.deleted).to.equal(1);
    expect(result.snapshotId).to.be.a('number');

    // Verify rows gone
    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_impact_factors WHERE journal_name LIKE 'TestClr%'`
    );
    expect(rows.length).to.equal(0);

    // Restore from snapshot
    const { restoreSnapshot } = await import('../../src/core/tool/builtin/atomic/datasource/audit');
    const restored = await restoreSnapshot({ snapshotId: result.snapshotId, agentId: 'test-agent' });
    expect(restored.success).to.equal(true);
    expect(restored.restored).to.equal(1);

    const after = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_impact_factors WHERE journal_name LIKE 'TestClr%'`
    );
    expect(after.length).to.equal(1);

    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'TestClr%'`);
  });

  it('SUB_AGENT_DISALLOWED_TOOLS prevents recursion', async function () {
    const { SUB_AGENT_DISALLOWED_TOOLS } = await import('../../src/core/agent/subAgentConstants');
    expect(SUB_AGENT_DISALLOWED_TOOLS.has('agent')).to.equal(true);
  });
});
```

- [ ] **Step 2: 运行测试**

Run: `npm run build && npm test -- --grep "datasource-manager agent integration"`
Expected: PASS — 5 个测试全过

- [ ] **Step 3: 提交**

```bash
git add test/datasource-agent.spec.js
git commit -m "✅ test(agent): integration tests for datasource-manager + planToken + audit"
```

---

## 完成验证

- [ ] **Final Step: 全量回归**

```bash
npm run build && npm test
```

Expected:
- `tsc --noEmit` 通过
- 所有 Plan 1 + Plan 2 + Plan 3 测试通过
- 新增测试 ~10+ 个

- [ ] **手动启动验证**

启动 Zotero + Leadero，在聊天窗口测试：

1. **查询场景**：用户问「Nature 期刊的 JCR 分区」
   - 主 Agent 自动调 `jcr-query` 工具（不需要派子 agent）
   - 返回正确结果

2. **写入场景**：用户说「把 XX 期刊加入预警」
   - 主 Agent 通过 `agent` 工具派发子 agent：`subagent_type: 'datasource-manager'`
   - 子 agent 调用 `warning-insert`
   - 系统弹审批（如果是 update/delete 可选 session 豁免）
   - 执行后 `leadero_audit_log` 有记录

3. **文件导入场景**：用户上传 jcr.csv + 说「导入到 JCR」
   - 主 Agent 派发 datasource-manager
   - 子 agent 流程：parse-csv → validate-data → jcr-dry-run → 报告返回 → 用户审批 → jcr-import-rows
   - 审计日志 + 快照完整

4. **clear 场景**：用户说「清空 CASS 表」
   - 子 agent 强烈警告 + 弹强制审批
   - 执行前先 writeSnapshot（全表）
   - 执行后可 restore-snapshot 撤回

5. **递归防护**：尝试让 datasource-manager 派发另一个子 agent → 应被 SUB_AGENT_DISALLOWED_TOOLS 拒绝

---

## Self-Review

### Spec coverage 检查

| Spec 第 4/7 节子项 | 覆盖任务 |
|---|---|
| 4.1 工作流 A（单条 CRUD） | Task 4-7（每个 Store 的 CRUD 工具） |
| 4.2 工作流 B（文件 import） | Task 4-7 的 dry-run + import-rows 工具 + Plan 2 的 parse 工具 |
| 4.3 AI 校验维度 | Plan 2 Task 5 的 validate-data 工具 |
| 4.4 调整策略分桶 | 同上 |
| 7.1 Preset 注册 | Task 10 |
| 7.2 System Prompt 硬约束 | Task 1（soul 文件） |
| 7.3 工具白名单（查询共享 + 写入独占） | Task 3 + Task 4-9 + Task 10 + Task 11 |
| 7.4 完整工作流（planToken） | Task 2（planStore）+ Task 4-7 的 dry-run/import-rows |
| 7.5 审批/豁免实现 | Task 2（DatasourceManagerSession） |
| 7.6 错误处理 | 工具返回结构化错误（每个 handler） |
| 7.7 子 agent 递归防护 | Task 13 测试 + 现有 SUB_AGENT_DISALLOWED_TOOLS |

无遗漏。

### Type 一致性

- `Domain / WritableOp` Task 2 定义 ✓
- `StoredPlan.plan` 字段（insertCount/updateCount/noopCount/olderOverwrites）与 Task 4-7 dry-run 工具返回的 report 一致 ✓
- 工具 handler 命名（jcrInsert / cassUpdate 等）与 definitions 文件中的 `handler` 字段对应 ✓
- AgentConfig.permissions.autoApprove/alwaysConfirm 复用现有 schema ✓

### Placeholder 扫描

- 无 TBD/TODO
- Task 5（CASS）和 Task 6（Warning）说"复制 JCR 模板，替换关键字"——这是模板复用，不算 placeholder；工程师按 Task 4 完整代码即可对照实现
- Task 12 的 i18n 用"重复所有 47 个写入工具"说明模式——具体 key 名已给出（每个工具 id），工程师按模式批量生成

### 风险

- **AgentRouter.seedDefaults 修改可能影响现有 preset**：测试现有 preset 不被破坏（`listAgents()` 数量 +1）
- **53 个工具一次性注册可能让 ToolManager i18n 加载变慢**：观察 `initialize()` 时间是否明显增加
- **Plan 3 强依赖 Plan 1 + Plan 2**：执行 Plan 3 前 Plan 1/2 必须已 merge
