# Item Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Leadero Page Monitor with a Zotero-Item-based tracking layer that detects source-page changes via reusable Zotero APIs (Translator/GitHub Releases/scrape), with deterministic hash-based detection (no AI).

**Architecture:** Leadero 表只存「追踪状态」(itemID + lastHash + monitoring_mode)，所有资源元数据从 Zotero.Item 实时读。三个 Backend 通过 Strategy 模式按 Item 类型自动选择。变化检测全程确定性，零 AI 调用。

**Tech Stack:** TypeScript, Zotero 7/8/9, React (iframe) + XUL, SQLite (`Zotero.DB`), mocha + chai (在真实 Zotero 内运行测试 via `npx zotero-plugin test`)

**Spec:** `docs/superpowers/specs/2026-06-27-item-tracker-design.md`

---

## File Structure

**Create:**
- `src/core/tracking/backends/ResourceBackend.ts` — 接口与共享类型
- `src/core/tracking/backends/ScrapeBackend.ts` — HTML scrape + md5（fallback）
- `src/core/tracking/backends/TranslatorBackend.ts` — 调 Zotero.Translators 抓元数据
- `src/core/tracking/backends/RepoBackend.ts` — GitHub Releases API
- `src/core/tracking/backends/selectBackend.ts` — 自动选择决策
- `src/core/tool/builtin/handlers/tracking.ts` — 5 个原子工具 handler
- `src/core/tool/builtin/definitions/tracking.ts` — ToolConfig 定义
- `test/item-tracker.spec.js` — 集成测试

**Modify:**
- `src/core/tracking/types.ts` — 新类型（TrackedItem / ItemChangeEvent / 监控模式等）
- `src/core/tracking/TrackingStore.ts` — 新 schema + migration v1→v2 + 新 CRUD
- `src/core/tracking/ChangeTracker.ts` — 移除 AI diff、接入 Backend 抽象
- `src/modules/menuManager.ts` — `MENU_ITEMS` 加 Track/Untrack/Check now
- `src/modules/basic.ts` 或入口文件 — Notifier observer 注册
- `src/core/tool/builtin/registry.ts` — import tracking handlers
- `src/react/components/Tracking/TrackingDashboard.tsx` — 改造（移除 AddTargetForm）
- `src/react/components/Tracking/TargetList.tsx` — 卡片展示追踪状态
- `src/react/components/Tracking/ChangeTimeline.tsx` — 展示 fieldChanges
- `src/react/components/Tracking/AddTargetForm.tsx` — **删除**
- `addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl` — 新 locale keys

**Auto-generated (do not edit):**
- `typings/i10n.d.ts`
- `src/locale-keys.generated.ts`

---

## Phase 1: 数据层

### Task 1: 重构 types.ts 定义新类型

**Files:**
- Modify: `src/core/tracking/types.ts` (整文件重写)

- [ ] **Step 1: 重写 types.ts 完整内容**

完全替换 `src/core/tracking/types.ts` 为：

```typescript
/**
 * Item Tracker — Type definitions
 *
 * Leadero 表只存「追踪状态」，资源元数据从 Zotero.Item 实时读。
 *
 * @module core/tracking/types
 */

export type TrackingFrequency = 'hourly' | 'daily' | 'weekly' | 'monthly';

export type MonitoringMode = 'active' | 'passive';

export type ChangeType = 'metadata' | 'content' | 'release';

export interface TrackedItem {
  itemId: number;              // PK，关联 Zotero items.itemID
  schedule: string;            // cron 表达式（5 字段）
  frequency: TrackingFrequency;
  lastHash: string;            // md5 指纹，空串表示未播种 baseline
  lastContent: string;         // ≤10k 截断快照
  lastSeenUrl: string;         // 上次检查时观察到的 item.url 快照
  lastChecked: number;         // ms timestamp，0 = 从未
  changeCount: number;
  monitoringMode: MonitoringMode;
  createdAt: number;
  updatedAt: number;
}

export interface FieldChange {
  field: string;
  from: string;
  to: string;
}

export interface ItemChangeEvent {
  id: string;
  itemId: number;
  detectedAt: number;
  changeType: ChangeType;
  oldHash: string;
  newHash: string;
  fieldChanges?: FieldChange[];
  releaseTags?: string[];      // RepoBackend 新增 tag 列表
  read: boolean;
}

export interface TrackItemInput {
  itemId: number;
  mode?: MonitoringMode;
  frequency?: TrackingFrequency;
}

export interface ListTrackedItemsFilter {
  mode?: MonitoringMode;
  itemType?: string;
  hasUnreadChanges?: boolean;
  limit?: number;
}

export interface ListItemChangesFilter {
  itemId?: number;
  changeType?: ChangeType;
  unreadOnly?: boolean;
  limit?: number;
  offset?: number;
}
```

- [ ] **Step 2: 运行 tsc 检查类型错误**

Run: `npx tsc --noEmit`
Expected: 编译错误（因为 ChangeTracker.ts / TrackingStore.ts 还在用旧类型）— 这是预期的，下个 Task 修复。

- [ ] **Step 3: Commit**

```bash
git add src/core/tracking/types.ts
git commit -m "♻️ refactor(tracking): rewrite types for Item-based tracking"
```

---

### Task 2: TrackingStore 新 schema + migration v1→v2

**Files:**
- Modify: `src/core/tracking/TrackingStore.ts` (整文件重写)

- [ ] **Step 1: 重写 TrackingStore.ts 整文件**

完全替换为：

```typescript
/**
 * TrackingStore — SQLite persistence for Item Tracker.
 *
 * Schema v2 drops the legacy page_tracks/page_changes tables (URL-based)
 * and introduces item_tracks/item_changes tables keyed by Zotero itemID.
 *
 * Mirrors CronStore's schema-versioned migration pattern.
 *
 * @module core/tracking/TrackingStore
 */

import type {
  TrackedItem,
  ItemChangeEvent,
  MonitoringMode,
  TrackItemInput,
  ListTrackedItemsFilter,
  ListItemChangesFilter,
} from './types';

const TRACKS_TABLE = 'leadero_item_tracks';
const EVENTS_TABLE = 'leadero_item_changes';
const SCHEMA_VERSION = 2;

const MAX_CONTENT_SNAPSHOT = 10_000;

let _initialized = false;

// ── Schema / Migration ───────────────────────────────────────────────

export async function initialize(): Promise<void> {
  if (_initialized) return;

  await Zotero.DB.executeTransaction(async () => {
    await Zotero.DB.queryAsync(
      `CREATE TABLE IF NOT EXISTS leadero_schema_versions ` +
        `(name TEXT PRIMARY KEY, version INTEGER NOT NULL)`,
    );

    const rows = (await Zotero.DB.queryAsync(
      `SELECT version FROM leadero_schema_versions WHERE name = ?`,
      ['tracking'],
    )) as Array<{ version: number }> | undefined;

    const currentVersion = rows?.[0]?.version ?? 0;

    if (currentVersion < 2) {
      // v1 → v2: drop legacy tables (destructive; release note must flag this).
      await Zotero.DB.queryAsync(`DROP TABLE IF EXISTS leadero_page_tracks`);
      await Zotero.DB.queryAsync(`DROP TABLE IF EXISTS leadero_page_changes`);

      await Zotero.DB.queryAsync(
        `CREATE TABLE IF NOT EXISTS ${TRACKS_TABLE} (` +
          `item_id INTEGER PRIMARY KEY,` +
          `monitoring_mode INTEGER NOT NULL DEFAULT 1,` +
          `last_checked INTEGER NOT NULL DEFAULT 0,` +
          `updated_at INTEGER NOT NULL,` +
          `data TEXT NOT NULL` +
          `)`,
      );
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_item_tracks_mode_check ` +
          `ON ${TRACKS_TABLE}(monitoring_mode, last_checked)`,
      );

      await Zotero.DB.queryAsync(
        `CREATE TABLE IF NOT EXISTS ${EVENTS_TABLE} (` +
          `id TEXT PRIMARY KEY,` +
          `item_id INTEGER NOT NULL,` +
          `detected_at INTEGER NOT NULL,` +
          `read INTEGER NOT NULL DEFAULT 0,` +
          `change_type TEXT NOT NULL DEFAULT 'content',` +
          `data TEXT NOT NULL` +
          `)`,
      );
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_item_changes_item_time ` +
          `ON ${EVENTS_TABLE}(item_id, detected_at)`,
      );
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_item_changes_unread ` +
          `ON ${EVENTS_TABLE}(read, detected_at)`,
      );
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_item_changes_type ` +
          `ON ${EVENTS_TABLE}(change_type, detected_at)`,
      );

      await Zotero.DB.queryAsync(
        `INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)`,
        ['tracking', SCHEMA_VERSION],
      );
    }
  });

  _initialized = true;
}

// ── ID generation ────────────────────────────────────────────────────

export function generateEventId(): string {
  return `chg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// ── Helpers ──────────────────────────────────────────────────────────

function truncateContent(text: string): string {
  if (typeof text !== 'string') return '';
  return text.length > MAX_CONTENT_SNAPSHOT
    ? text.slice(0, MAX_CONTENT_SNAPSHOT)
    : text;
}

function modeToFlag(mode: MonitoringMode): number {
  return mode === 'active' ? 1 : 0;
}

function flagToMode(flag: number): MonitoringMode {
  return flag === 1 ? 'active' : 'passive';
}

// ── Tracks CRUD ──────────────────────────────────────────────────────

export async function getTrack(itemId: number): Promise<TrackedItem | null> {
  await initialize();
  const rows = (await Zotero.DB.queryAsync(
    `SELECT data FROM ${TRACKS_TABLE} WHERE item_id = ?`,
    [itemId],
  )) as Array<{ data: string }> | undefined;
  if (!rows || rows.length === 0) return null;
  try {
    return JSON.parse(rows[0].data) as TrackedItem;
  } catch {
    return null;
  }
}

export async function listAllTracks(): Promise<TrackedItem[]> {
  await initialize();
  const rows = (await Zotero.DB.queryAsync(
    `SELECT data FROM ${TRACKS_TABLE} ORDER BY updated_at DESC`,
  )) as Array<{ data: string }> | undefined;
  if (!rows || rows.length === 0) return [];
  const out: TrackedItem[] = [];
  for (const row of rows) {
    try {
      out.push(JSON.parse(row.data) as TrackedItem);
    } catch {
      // skip corrupted
    }
  }
  return out;
}

export async function listActiveTracks(): Promise<TrackedItem[]> {
  await initialize();
  const rows = (await Zotero.DB.queryAsync(
    `SELECT data FROM ${TRACKS_TABLE} WHERE monitoring_mode = 1`,
  )) as Array<{ data: string }> | undefined;
  if (!rows || rows.length === 0) return [];
  const out: TrackedItem[] = [];
  for (const row of rows) {
    try {
      out.push(JSON.parse(row.data) as TrackedItem);
    } catch {
      // skip
    }
  }
  return out;
}

export async function upsertTrack(
  itemId: number,
  patch: Partial<Omit<TrackedItem, 'itemId' | 'createdAt'>>,
): Promise<TrackedItem | null> {
  await initialize();
  const existing = await getTrack(itemId);
  const now = Date.now();

  const next: TrackedItem = existing
    ? {
        ...existing,
        ...patch,
        itemId: existing.itemId,
        createdAt: existing.createdAt,
        updatedAt: now,
        lastContent: truncateContent(
          patch.lastContent ?? existing.lastContent,
        ),
      }
    : {
        itemId,
        schedule: patch.schedule ?? '0 9 * * *',
        frequency: patch.frequency ?? 'daily',
        lastHash: patch.lastHash ?? '',
        lastContent: truncateContent(patch.lastContent ?? ''),
        lastSeenUrl: patch.lastSeenUrl ?? '',
        lastChecked: patch.lastChecked ?? 0,
        changeCount: 0,
        monitoringMode: patch.monitoringMode ?? 'active',
        createdAt: now,
        updatedAt: now,
      };

  await Zotero.DB.queryAsync(
    `INSERT OR REPLACE INTO ${TRACKS_TABLE} ` +
      `(item_id, monitoring_mode, last_checked, updated_at, data) ` +
      `VALUES (?, ?, ?, ?, ?)`,
    [
      next.itemId,
      modeToFlag(next.monitoringMode),
      next.lastChecked,
      next.updatedAt,
      JSON.stringify(next),
    ],
  );

  return next;
}

export async function deleteTrack(itemId: number): Promise<boolean> {
  await initialize();
  let changed = false;
  await Zotero.DB.executeTransaction(async () => {
    const res = (await Zotero.DB.queryAsync(
      `DELETE FROM ${TRACKS_TABLE} WHERE item_id = ?`,
      [itemId],
    )) as { changes?: number } | undefined;
    changed = (res?.changes ?? 0) > 0;

    await Zotero.DB.queryAsync(
      `DELETE FROM ${EVENTS_TABLE} WHERE item_id = ?`,
      [itemId],
    );
  });
  return changed;
}

// ── Events CRUD ──────────────────────────────────────────────────────

export async function addEvent(event: ItemChangeEvent): Promise<void> {
  await initialize();
  await Zotero.DB.queryAsync(
    `INSERT OR REPLACE INTO ${EVENTS_TABLE} ` +
      `(id, item_id, detected_at, read, change_type, data) ` +
      `VALUES (?, ?, ?, ?, ?, ?)`,
    [
      event.id,
      event.itemId,
      event.detectedAt,
      event.read ? 1 : 0,
      event.changeType,
      JSON.stringify(event),
    ],
  );
}

export async function listEvents(
  filter: ListItemChangesFilter = {},
): Promise<ItemChangeEvent[]> {
  await initialize();
  const cap = Math.max(1, Math.min(filter.limit ?? 50, 500));
  const safeOffset = Math.max(0, filter.offset ?? 0);

  const clauses: string[] = [];
  const params: any[] = [];
  if (filter.itemId !== undefined) {
    clauses.push('item_id = ?');
    params.push(filter.itemId);
  }
  if (filter.changeType) {
    clauses.push('change_type = ?');
    params.push(filter.changeType);
  }
  if (filter.unreadOnly) {
    clauses.push('read = 0');
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  params.push(cap, safeOffset);

  const rows = (await Zotero.DB.queryAsync(
    `SELECT data FROM ${EVENTS_TABLE} ${where} ` +
      `ORDER BY detected_at DESC LIMIT ? OFFSET ?`,
    params,
  )) as Array<{ data: string }> | undefined;

  if (!rows || rows.length === 0) return [];
  const out: ItemChangeEvent[] = [];
  for (const row of rows) {
    try {
      out.push(JSON.parse(row.data) as ItemChangeEvent);
    } catch {
      // skip
    }
  }
  return out;
}

export async function countUnreadEvents(itemId?: number): Promise<number> {
  await initialize();
  const rows = itemId
    ? ((await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS n FROM ${EVENTS_TABLE} ` +
          `WHERE read = 0 AND item_id = ?`,
        [itemId],
      )) as Array<{ n: number }> | undefined)
    : ((await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS n FROM ${EVENTS_TABLE} WHERE read = 0`,
      )) as Array<{ n: number }> | undefined);
  return rows?.[0]?.n ?? 0;
}

export async function markEventRead(eventId: string): Promise<void> {
  await initialize();
  await Zotero.DB.queryAsync(
    `UPDATE ${EVENTS_TABLE} SET read = 1 WHERE id = ?`,
    [eventId],
  );
}
```

- [ ] **Step 2: 运行 tsc（预期还会有 ChangeTracker.ts 错误）**

Run: `npx tsc --noEmit`
Expected: TrackingStore 通过，但 ChangeTracker.ts 仍在报错（Task 9 修复）。

- [ ] **Step 3: Commit**

```bash
git add src/core/tracking/TrackingStore.ts
git commit -m "♻️ refactor(tracking): new schema v2 with item-keyed tables"
```

---

## Phase 2: Backend 抽象

### Task 3: ResourceBackend 接口与共享类型

**Files:**
- Create: `src/core/tracking/backends/ResourceBackend.ts`

- [ ] **Step 1: 创建 ResourceBackend.ts**

```typescript
/**
 * ResourceBackend — Strategy interface for fetching + diffing a Zotero Item.
 *
 * Backends are stateless; all persistence lives in TrackingStore.
 * detectChange is a pure function — given two snapshots, returns a result.
 *
 * @module core/tracking/backends/ResourceBackend
 */

import type { ChangeType, FieldChange } from '../types';

export interface ZoteroItemRef {
  itemId: number;
  itemType: string;
  url: string;
  title?: string;
}

export interface BackendSnapshot {
  hash: string;
  content?: string;
  metadata?: Record<string, string>;
  releaseTags?: string[];
}

export interface ChangeResult {
  changed: boolean;
  changeType: ChangeType;
  fieldChanges?: FieldChange[];
  releaseTags?: string[];
}

export interface ResourceBackend {
  /** Fetch the current state of the Item's source page. Returns null on failure. */
  fetch(item: ZoteroItemRef): Promise<BackendSnapshot | null>;
  /** Pure-function diff between two snapshots from the same backend. */
  detectChange(old: BackendSnapshot, cur: BackendSnapshot): ChangeResult;
}

export class BackendError extends Error {
  constructor(
    message: string,
    public readonly backend: string,
    public readonly retryable: boolean = true,
  ) {
    super(message);
    this.name = 'BackendError';
  }
}

// ── Shared helpers ───────────────────────────────────────────────────

export function md5Hash(text: string): string {
  if (!text) return '';
  try {
    return (Zotero as any).Utilities.Internal.md5(text);
  } catch {
    return '';
  }
}

export function diffMetadata(
  oldMeta: Record<string, string> | undefined,
  curMeta: Record<string, string> | undefined,
): FieldChange[] {
  if (!oldMeta || !curMeta) return [];
  const keys = new Set([...Object.keys(oldMeta), ...Object.keys(curMeta)]);
  const out: FieldChange[] = [];
  for (const k of keys) {
    const a = oldMeta[k] ?? '';
    const b = curMeta[k] ?? '';
    if (a !== b) out.push({ field: k, from: a, to: b });
  }
  return out;
}
```

- [ ] **Step 2: tsc 验证**

Run: `npx tsc --noEmit`
Expected: ResourceBackend.ts 编译通过。

- [ ] **Step 3: Commit**

```bash
git add src/core/tracking/backends/ResourceBackend.ts
git commit -m "✨ feat(tracking): add ResourceBackend interface and shared helpers"
```

---

### Task 4: ScrapeBackend (HTML scrape + md5 fallback)

**Files:**
- Create: `src/core/tracking/backends/ScrapeBackend.ts`

- [ ] **Step 1: 创建 ScrapeBackend.ts**

```typescript
/**
 * ScrapeBackend — fallback backend.
 *
 * Fetches page text (static HTTP first, HiddenBrowser for SPAs),
 * hashes with md5. Lowest precision (susceptible to ad/timestamp noise)
 * but works on any URL.
 *
 * @module core/tracking/backends/ScrapeBackend
 */

import type {
  ResourceBackend,
  ZoteroItemRef,
  BackendSnapshot,
  ChangeResult,
} from './ResourceBackend';
import { md5Hash } from './ResourceBackend';
import { fetchFullTextWithMetadata } from '../../search/scoring/web-content-fetcher';
import { fetchWithBrowser } from '../../search/FetchWithBrowser';

const MAX_CONTENT = 20_000;

export class ScrapeBackend implements ResourceBackend {
  async fetch(item: ZoteroItemRef): Promise<BackendSnapshot | null> {
    const staticResult = await fetchFullTextWithMetadata(item.url);
    if (staticResult && staticResult.text) {
      const slice = staticResult.text.slice(0, MAX_CONTENT);
      return { hash: md5Hash(slice), content: slice };
    }
    try {
      const browserResult = await fetchWithBrowser(item.url, MAX_CONTENT);
      if (browserResult && browserResult.text) {
        const slice = browserResult.text.slice(0, MAX_CONTENT);
        return { hash: md5Hash(slice), content: slice };
      }
    } catch {
      // fall through
    }
    return null;
  }

  detectChange(old: BackendSnapshot, cur: BackendSnapshot): ChangeResult {
    if (!old.hash || !cur.hash) {
      return { changed: false, changeType: 'content' };
    }
    return {
      changed: old.hash !== cur.hash,
      changeType: 'content',
    };
  }
}
```

- [ ] **Step 2: tsc 验证**

Run: `npx tsc --noEmit`
Expected: ScrapeBackend.ts 编译通过。

- [ ] **Step 3: Commit**

```bash
git add src/core/tracking/backends/ScrapeBackend.ts
git commit -m "✨ feat(tracking): add ScrapeBackend (HTML + md5 fallback)"
```

---

### Task 5: TranslatorBackend (调 Zotero.Translators)

**Files:**
- Create: `src/core/tracking/backends/TranslatorBackend.ts`

- [ ] **Step 1: 创建 TranslatorBackend.ts**

```typescript
/**
 * TranslatorBackend — primary backend.
 *
 * Uses Zotero's Translator system to extract structured metadata from
 * the Item's source URL. Hashes the metadata dict for high-precision
 * change detection (immune to ad/timestamp noise that breaks HTML hash).
 *
 * @module core/tracking/backends/TranslatorBackend
 */

import type {
  ResourceBackend,
  ZoteroItemRef,
  BackendSnapshot,
  ChangeResult,
} from './ResourceBackend';
import { md5Hash, diffMetadata } from './ResourceBackend';

// Lazy-load to avoid tight coupling at module init.
let _HiddenBrowser: any = null;
async function getHiddenBrowser(): Promise<any> {
  if (!_HiddenBrowser) {
    const mod: any = await import('../../search/HiddenBrowser');
    _HiddenBrowser = mod.default ?? mod;
  }
  return _HiddenBrowser;
}

// Stable field order for hash determinism.
const FIELDS_FOR_HASH = [
  'title',
  'abstractNote',
  'publicationTitle',
  'date',
  'DOI',
  'url',
  'creators',
];

function canonicalMetadata(raw: Record<string, any>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of FIELDS_FOR_HASH) {
    if (raw[k] === undefined || raw[k] === null) continue;
    const v = Array.isArray(raw[k])
      ? (raw[k] as any[]).map((c) => c?.lastName || c?.name || String(c)).join('; ')
      : String(raw[k]);
    out[k] = v;
  }
  return out;
}

export class TranslatorBackend implements ResourceBackend {
  async fetch(item: ZoteroItemRef): Promise<BackendSnapshot | null> {
    try {
      const HiddenBrowser = await getHiddenBrowser();
      const browser = new HiddenBrowser();
      await browser.load(item.url);

      const translators = await Zotero.Translators.getWebTranslatorsForLocation(
        item.url,
        item.url,
      );
      const list = translators?.[0];
      if (!list || list.length === 0) return null;

      const translate = new Zotero.Translate.Web();
      translate.setTranslator(list[0]);
      translate.setDocument(browser._browser?.contentDocument || browser.doc);

      const items = await translate.translate({});
      if (!items || items.length === 0) return null;

      const metadata = canonicalMetadata(items[0]);
      const hash = md5Hash(JSON.stringify(metadata));
      return { hash, metadata };
    } catch {
      return null;
    } finally {
      // HiddenBrowser cleanup is the caller's responsibility if expose one.
    }
  }

  detectChange(old: BackendSnapshot, cur: BackendSnapshot): ChangeResult {
    if (!old.hash || !cur.hash) {
      return { changed: false, changeType: 'metadata' };
    }
    if (old.hash === cur.hash) {
      return { changed: false, changeType: 'metadata' };
    }
    return {
      changed: true,
      changeType: 'metadata',
      fieldChanges: diffMetadata(old.metadata, cur.metadata),
    };
  }
}
```

- [ ] **Step 2: tsc 验证**

Run: `npx tsc --noEmit`
Expected: TranslatorBackend.ts 编译通过。

- [ ] **Step 3: Commit**

```bash
git add src/core/tracking/backends/TranslatorBackend.ts
git commit -m "✨ feat(tracking): add TranslatorBackend using Zotero.Translators"
```

---

### Task 6: RepoBackend (GitHub Releases API)

**Files:**
- Create: `src/core/tracking/backends/RepoBackend.ts`

- [ ] **Step 1: 创建 RepoBackend.ts**

```typescript
/**
 * RepoBackend — GitHub Releases backend.
 *
 * Tracks the set of release tags for a github.com/:owner/:repo URL.
 * Uses If-None-Match ETag to minimize rate-limit consumption (304
 * responses are free per GitHub's rate-limit policy).
 *
 * @module core/tracking/backends/RepoBackend
 */

import type {
  ResourceBackend,
  ZoteroItemRef,
  BackendSnapshot,
  ChangeResult,
} from './ResourceBackend';
import { md5Hash, BackendError } from './ResourceBackend';
import { LEADERO_HTTP_HEADERS } from '../../../utils/httpHeaders';

// itemId → ETag cache (in-memory only; rebuilt on restart).
const _etagCache = new Map<number, string>();

function parseOwnerRepo(url: string): { owner: string; repo: string } | null {
  const m = url.match(/github\.com\/([^/]+)\/([^/]+)/i);
  if (!m) return null;
  return { owner: m[1], repo: m[2].replace(/\.git$/, '') };
}

export class RepoBackend implements ResourceBackend {
  async fetch(item: ZoteroItemRef): Promise<BackendSnapshot | null> {
    const parts = parseOwnerRepo(item.url);
    if (!parts) return null;

    const apiUrl = `https://api.github.com/repos/${parts.owner}/${parts.repo}/releases?per_page=100`;
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      ...LEADERO_HTTP_HEADERS,
    };
    const etag = _etagCache.get(item.itemId);
    if (etag) headers['If-None-Match'] = etag;

    try {
      const resp = await Zotero.HTTP.request('GET', apiUrl, {
        headers,
        timeout: 30000,
        responseType: 'json',
      } as any);

      // 304 = no change. Reuse previously observed tags.
      if (resp.status === 304) {
        const cachedTags = (JSON.parse(etag || '[]') as string[]).slice();
        return cachedTags.length
          ? { hash: md5Hash(cachedTags.join('|')), releaseTags: cachedTags }
          : null;
      }

      if (resp.status === 403) {
        // Rate limited or forbidden.
        const reset = resp.getResponseHeader('X-RateLimit-Reset');
        throw new BackendError(
          `GitHub rate limited (reset at ${reset || '?'})`,
          'repo',
          false,
        );
      }
      if (resp.status === 404 || resp.status === 401) {
        throw new BackendError(
          `GitHub ${resp.status}: repo not accessible`,
          'repo',
          false,
        );
      }
      if (resp.status >= 400) return null;

      const newEtag = resp.getResponseHeader('ETag');
      const releases = (resp.response || []) as Array<{ tag_name?: string }>;
      const tags = releases.map((r) => r.tag_name || '').filter(Boolean);

      if (newEtag) _etagCache.set(item.itemId, newEtag);

      return {
        hash: md5Hash(tags.join('|')),
        releaseTags: tags,
      };
    } catch (err: any) {
      if (err instanceof BackendError) throw err;
      // Network error — retryable.
      throw new BackendError(err.message || 'Network error', 'repo', true);
    }
  }

  detectChange(old: BackendSnapshot, cur: BackendSnapshot): ChangeResult {
    if (!old.hash || !cur.hash) {
      return { changed: false, changeType: 'release' };
    }
    if (old.hash === cur.hash) {
      return { changed: false, changeType: 'release' };
    }
    const oldTags = new Set(old.releaseTags || []);
    const newTags = (cur.releaseTags || []).filter((t) => !oldTags.has(t));
    return {
      changed: true,
      changeType: 'release',
      releaseTags: newTags,
    };
  }
}
```

- [ ] **Step 2: tsc 验证**

Run: `npx tsc --noEmit`
Expected: RepoBackend.ts 编译通过。

- [ ] **Step 3: Commit**

```bash
git add src/core/tracking/backends/RepoBackend.ts
git commit -m "✨ feat(tracking): add RepoBackend with GitHub Releases + ETag"
```

---

### Task 7: selectBackend 决策函数

**Files:**
- Create: `src/core/tracking/backends/selectBackend.ts`

- [ ] **Step 1: 创建 selectBackend.ts**

```typescript
/**
 * selectBackend — pick the right backend for a Zotero Item.
 *
 * Decision order:
 *   1. computerProgram + github.com URL → RepoBackend
 *   2. Otherwise → TranslatorBackend (Translator covers most academic sites)
 *   3. If TranslatorBackend returns null on first fetch → ScrapeBackend (fallback)
 *
 * Step 3 is handled inside ChangeTracker; selectBackend itself returns the
 * "primary" backend to try first.
 *
 * @module core/tracking/backends/selectBackend
 */

import type { ResourceBackend, ZoteroItemRef } from './ResourceBackend';
import { RepoBackend } from './RepoBackend';
import { TranslatorBackend } from './TranslatorBackend';
import { ScrapeBackend } from './ScrapeBackend';

export function selectBackend(item: ZoteroItemRef): ResourceBackend {
  if (
    item.itemType === 'computerProgram' &&
    /^https?:\/\/github\.com\//i.test(item.url)
  ) {
    return new RepoBackend();
  }
  return new TranslatorBackend();
}

export function getFallbackBackend(): ResourceBackend {
  return new ScrapeBackend();
}
```

- [ ] **Step 2: tsc 验证**

Run: `npx tsc --noEmit`
Expected: selectBackend.ts 编译通过。

- [ ] **Step 3: Commit**

```bash
git add src/core/tracking/backends/selectBackend.ts
git commit -m "✨ feat(tracking): add selectBackend auto-routing"
```

---

## Phase 3: 引擎重构

### Task 8: ChangeTracker 重构（移除 AI diff + 接入 Backend）

**Files:**
- Modify: `src/core/tracking/ChangeTracker.ts` (整文件重写)

- [ ] **Step 1: 重写 ChangeTracker.ts 完整内容**

完全替换为：

```typescript
/**
 * ChangeTracker — Item Tracker engine.
 *
 * Responsibilities:
 *   • Map frequencies to cron expressions and register CronJobs.
 *   • Resolve the right ResourceBackend per Item (auto-routing).
 *   • On check: fetch + detectChange, persist event on change, notify.
 *   • Handle url changes by resetting the hash baseline.
 *   • Cascade-delete tracking state when Zotero Items are deleted.
 *
 * All public methods catch their own errors and never throw to callers.
 *
 * @module core/tracking/ChangeTracker
 */

import type {
  TrackedItem,
  ItemChangeEvent,
  MonitoringMode,
  TrackingFrequency,
  TrackItemInput,
} from './types';
import * as Store from './TrackingStore';
import {
  showDesktopNotification,
  showProgressNotification,
} from './NotificationHelper';
import { Semaphore } from '../../utils/Semaphore';
import type {
  ResourceBackend,
  ZoteroItemRef,
  BackendSnapshot,
} from './backends/ResourceBackend';
import { BackendError } from './backends/ResourceBackend';
import { selectBackend, getFallbackBackend } from './backends/selectBackend';

// ── Constants ─────────────────────────────────────────────────────────

const CRON_MARKER = '__item_track__:';

const FREQ_TO_CRON: Record<TrackingFrequency, string> = {
  hourly: '0 * * * *',
  daily: '0 9 * * *',
  weekly: '0 9 * * 1',
  monthly: '0 9 1 * *',
};

const MAX_CONCURRENT_CHECKS = 2;

// ── Scheduler accessor ────────────────────────────────────────────────

import type CronSchedulerModule from '../cron/CronScheduler';
type CronSchedulerInstance = typeof CronSchedulerModule;

let _scheduler: CronSchedulerInstance | null = null;

async function getScheduler(): Promise<CronSchedulerInstance> {
  if (!_scheduler) {
    const { default: CronScheduler } = await import('../cron/CronScheduler');
    _scheduler = CronScheduler;
  }
  return _scheduler;
}

const checkSemaphore = new Semaphore(MAX_CONCURRENT_CHECKS);

// In-memory log of last error per itemId (not persisted).
const _lastErrors = new Map<number, { error: string; at: number }>();
const FAILURE_NOTIFY_THRESHOLD = 3;
const _failureCounts = new Map<number, number>();

// ── Helpers ───────────────────────────────────────────────────────────

async function getItemRef(itemId: number): Promise<ZoteroItemRef | null> {
  try {
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) return null;
    const url = (item.getField?.('url') as string) || '';
    const itemType = (item.getItemType?.() as string) || '';
    const title = (item.getField?.('title') as string) || undefined;
    if (!url) return null;
    return { itemId, itemType, url, title };
  } catch {
    return null;
  }
}

function describeJob(itemId: number, title?: string): string {
  return `Item Tracker: ${title ?? `#${itemId}`}. ${CRON_MARKER}${itemId}`;
}

async function findJobForItem(
  itemId: number,
): Promise<{ id: string } | null> {
  try {
    const scheduler = await getScheduler();
    const jobs = (await scheduler.listJobs()) as Array<{
      id: string;
      description?: string;
    }>;
    const marker = `${CRON_MARKER}${itemId}`;
    return jobs.find((j) => j.description?.includes(marker)) ?? null;
  } catch {
    return null;
  }
}

async function registerCron(track: TrackedItem): Promise<void> {
  try {
    const scheduler = await getScheduler();
    const existing = await findJobForItem(track.itemId);
    const description = describeJob(track.itemId, undefined);
    if (existing) {
      await scheduler.updateJob(existing.id, {
        schedule: { kind: 'cron', expr: track.schedule },
        enabled: track.monitoringMode === 'active',
        description,
      });
      return;
    }
    await scheduler.addJob({
      name: `Item Tracker: #${track.itemId}`,
      description,
      enabled: track.monitoringMode === 'active',
      schedule: { kind: 'cron', expr: track.schedule },
      payload: {
        kind: 'systemEvent',
        text: `[ItemTracker] Check ${track.itemId}`,
      },
      context: 'command',
      deleteAfterRun: false,
    });
  } catch {
    // Scheduler unavailable — track still stored, just unscheduled.
  }
}

async function unregisterCron(itemId: number): Promise<void> {
  const existing = await findJobForItem(itemId);
  if (!existing) return;
  try {
    const scheduler = await getScheduler();
    await scheduler.removeJob(existing.id);
  } catch {
    // best-effort
  }
}

// ── Core check logic ─────────────────────────────────────────────────

async function runCheck(
  track: TrackedItem,
  options: { isInitial?: boolean; manual?: boolean } = {},
): Promise<ItemChangeEvent | null> {
  const itemRef = await getItemRef(track.itemId);
  if (!itemRef) {
    // Item missing or has no URL.
    await Store.upsertTrack(track.itemId, { lastChecked: Date.now() });
    return null;
  }

  // URL change detection — reset baseline.
  if (track.lastSeenUrl && itemRef.url !== track.lastSeenUrl) {
    await Store.upsertTrack(track.itemId, {
      lastHash: '',
      lastContent: '',
      lastSeenUrl: itemRef.url,
    });
    return runCheck({ ...track, lastHash: '', lastSeenUrl: itemRef.url }, {
      isInitial: true,
      manual: options.manual,
    });
  }

  const backend = selectBackend(itemRef);
  let snapshot: BackendSnapshot | null = null;
  try {
    snapshot = await backend.fetch(itemRef);
  } catch (err) {
    if (err instanceof BackendError && !err.retryable) {
      // Non-retryable — record and bail without retry.
      _lastErrors.set(track.itemId, {
        error: err.message,
        at: Date.now(),
      });
      await Store.upsertTrack(track.itemId, { lastChecked: Date.now() });
      return null;
    }
    // retryable error — try fallback
  }

  if (!snapshot) {
    const fallback = getFallbackBackend();
    try {
      snapshot = await fallback.fetch(itemRef);
    } catch {
      // both failed
    }
  }

  if (!snapshot || !snapshot.hash) {
    const count = (_failureCounts.get(track.itemId) ?? 0) + 1;
    _failureCounts.set(track.itemId, count);
    if (count >= FAILURE_NOTIFY_THRESHOLD) {
      showDesktopNotification(
        `Item Tracker: ${itemRef.title ?? `#${track.itemId}`}`,
        `Failed ${count} consecutive checks`,
      );
      _failureCounts.set(track.itemId, 0);
    }
    await Store.upsertTrack(track.itemId, { lastChecked: Date.now() });
    return null;
  }
  _failureCounts.set(track.itemId, 0);

  const oldSnapshot: BackendSnapshot = {
    hash: track.lastHash,
    content: track.lastContent,
    metadata: undefined,
    releaseTags: undefined,
  };
  const result = backend.detectChange(oldSnapshot, snapshot);

  // Persist new baseline.
  const updated = await Store.upsertTrack(track.itemId, {
    lastHash: snapshot.hash,
    lastContent: snapshot.content ?? '',
    lastSeenUrl: itemRef.url,
    lastChecked: Date.now(),
  });

  if (!updated) return null;
  if (options.isInitial || !result.changed) return null;

  const event: ItemChangeEvent = {
    id: Store.generateEventId(),
    itemId: track.itemId,
    detectedAt: Date.now(),
    changeType: result.changeType,
    oldHash: track.lastHash,
    newHash: snapshot.hash,
    fieldChanges: result.fieldChanges,
    releaseTags: result.releaseTags,
    read: false,
  };

  await Store.addEvent(event);
  await Store.upsertTrack(track.itemId, {
    changeCount: (updated.changeCount ?? 0) + 1,
  });

  const title = `Item Tracker: ${itemRef.title ?? `#${track.itemId}`}`;
  const body = formatChangeBody(event);
  showDesktopNotification(title, body);
  showProgressNotification(title, body);

  return event;
}

function formatChangeBody(event: ItemChangeEvent): string {
  if (event.changeType === 'release' && event.releaseTags?.length) {
    return `New release(s): ${event.releaseTags.slice(0, 3).join(', ')}`;
  }
  if (event.fieldChanges?.length) {
    const top = event.fieldChanges.slice(0, 2);
    return top.map((c) => `${c.field}: ${c.from || '∅'} → ${c.to || '∅'}`).join('; ');
  }
  if (event.changeType === 'metadata') return 'Metadata changed';
  return 'Content changed';
}

// ── Public API ────────────────────────────────────────────────────────

export class ChangeTracker {
  static async trackItem(
    input: TrackItemInput,
  ): Promise<TrackedItem | null> {
    const itemRef = await getItemRef(input.itemId);
    if (!itemRef) return null;

    const frequency = input.frequency ?? 'daily';
    const mode: MonitoringMode = input.mode ?? 'active';
    const schedule = FREQ_TO_CRON[frequency];

    const track = await Store.upsertTrack(input.itemId, {
      schedule,
      frequency,
      monitoringMode: mode,
      lastSeenUrl: itemRef.url,
    });
    if (!track) return null;

    if (mode === 'active') {
      await registerCron(track);
    } else {
      await unregisterCron(input.itemId);
    }

    // Seed baseline.
    ChangeTracker.checkItem(input.itemId, { isInitial: true }).catch(
      () => {},
    );

    return track;
  }

  static async untrackItem(itemId: number): Promise<boolean> {
    await unregisterCron(itemId);
    try {
      return await Store.deleteTrack(itemId);
    } catch {
      return false;
    }
  }

  static async toggleMode(
    itemId: number,
    mode: MonitoringMode,
  ): Promise<TrackedItem | null> {
    const updated = await Store.upsertTrack(itemId, { monitoringMode: mode });
    if (!updated) return null;
    if (mode === 'active') {
      await registerCron(updated);
    } else {
      await unregisterCron(itemId);
    }
    return updated;
  }

  static async checkItem(
    itemId: number,
    options: { isInitial?: boolean; manual?: boolean } = {},
  ): Promise<ItemChangeEvent | null> {
    const release = await checkSemaphore.acquire();
    try {
      const track = await Store.getTrack(itemId);
      if (!track) return null;
      return await runCheck(track, options);
    } catch {
      return null;
    } finally {
      release();
    }
  }

  static async checkAllActive(): Promise<void> {
    let tracks: TrackedItem[] = [];
    try {
      tracks = await Store.listActiveTracks();
    } catch {
      return;
    }
    if (tracks.length === 0) return;
    await Promise.all(
      tracks.map((t) =>
        ChangeTracker.checkItem(t.itemId).catch(() => null),
      ),
    );
  }

  static async initialize(): Promise<void> {
    await Store.initialize();
  }
}

export default ChangeTracker;
```

- [ ] **Step 2: tsc 验证**

Run: `npx tsc --noEmit`
Expected: ChangeTracker.ts 编译通过。整个 tracking 模块应该全部编译通过。

- [ ] **Step 3: Commit**

```bash
git add src/core/tracking/ChangeTracker.ts
git commit -m "♻️ refactor(tracking): rewrite ChangeTracker for Item-based tracking"
```

---

### Task 9: Notifier observer（Item 删除级联清理）

**Files:**
- Modify: 入口文件（先确认 Leadero 在哪个文件注册生命周期 hook）

- [ ] **Step 1: 找到 Leadero 入口文件，确认在哪里注册 hooks**

Run: `grep -rn "hooks.onLoad\|onShutdown" src/ addon/ 2>/dev/null | head -5`

预期：找到类似 `src/index.ts` 或 `addon/content/index.ts` 的入口文件。

- [ ] **Step 2: 在 onLoad 中注册 Notifier observer**

在确认的入口文件中找到 `onLoad` 函数（或等价的初始化点），加入：

```typescript
// Item Tracker — cascade-cleanup on Zotero Item delete.
let _itemDeleteObserverId: string | null = null;

function registerItemDeleteObserver(): void {
  if (_itemDeleteObserverId) return;
  try {
    _itemDeleteObserverId = Zotero.Notifier.registerObserver(
      {
        notify(
          event: string,
          type: string,
          ids: number[],
        ) {
          if (type !== 'item' || event !== 'delete') return;
          // setTimeout per CLAUDE.md: decouple from Gecko event handler.
          setTimeout(() => {
            for (const itemId of ids) {
              import('./core/tracking/ChangeTracker')
                .then((m) => m.ChangeTracker.untrackItem(itemId))
                .catch(() => {});
            }
          }, 0);
        },
      },
      ['item'],
      'leaderoItemTracker',
    );
  } catch {
    // Notifier unavailable at this point — skip.
  }
}
```

并在 `onLoad` 中调用：
```typescript
registerItemDeleteObserver();
```

- [ ] **Step 3: 在 onShutdown 中注销 observer**

加入：
```typescript
function unregisterItemDeleteObserver(): void {
  if (!_itemDeleteObserverId) return;
  try {
    Zotero.Notifier.unregisterObserver(_itemDeleteObserverId);
  } catch {
    // best-effort
  }
  _itemDeleteObserverId = null;
}
```

并在 `onShutdown` 中调用 `unregisterItemDeleteObserver()`。

- [ ] **Step 4: tsc 验证 + 构建验证**

Run: `npx tsc --noEmit`
Expected: 编译通过。

- [ ] **Step 5: Commit**

```bash
git add <入口文件路径>
git commit -m "✨ feat(tracking): add Notifier observer for Item delete cascade"
```

---

## Phase 4: 原子工具

### Task 10: tracking handlers 文件

**Files:**
- Create: `src/core/tool/builtin/handlers/tracking.ts`

- [ ] **Step 1: 创建 tracking.ts**

```typescript
/**
 * Item Tracker atomic tools.
 *
 * Five tools exposing Item Tracker CRUD + manual check to AI agents.
 * All handlers catch their own errors and return { success: false, error }.
 *
 * @module core/tool/builtin/handlers/tracking
 */

import { ChangeTracker } from '../../../tracking/ChangeTracker';
import * as Store from '../../../tracking/TrackingStore';
import type {
  TrackItemInput,
  ListTrackedItemsFilter,
  ListItemChangesFilter,
} from '../../../tracking/types';

type ToolResult = { success: boolean; data?: any; error?: string };

async function getItemInfo(itemId: number): Promise<{
  title: string;
  itemType: string;
  url: string;
} | null> {
  try {
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) return null;
    return {
      title: (item.getField?.('title') as string) || '',
      itemType: (item.getItemType?.() as string) || '',
      url: (item.getField?.('url') as string) || '',
    };
  } catch {
    return null;
  }
}

// ── IN-clause batching (≤999) ────────────────────────────────────────

const IN_BATCH_SIZE = 999;

async function batchedGetItemsInfo(itemIds: number[]) {
  const out = new Map<number, Awaited<ReturnType<typeof getItemInfo>>>();
  for (let i = 0; i < itemIds.length; i += IN_BATCH_SIZE) {
    const batch = itemIds.slice(i, i + IN_BATCH_SIZE);
    const results = await Promise.all(batch.map((id) => getItemInfo(id)));
    batch.forEach((id, idx) => out.set(id, results[idx]));
  }
  return out;
}

// ── Handlers ─────────────────────────────────────────────────────────

export const trackingHandlers = {
  async trackItem(args: TrackItemInput): Promise<ToolResult> {
    if (!args || typeof args.itemId !== 'number') {
      return { success: false, error: 'itemId (number) is required' };
    }
    try {
      const info = await getItemInfo(args.itemId);
      if (!info) {
        return { success: false, error: `Item ${args.itemId} not found` };
      }
      if (!info.url) {
        return {
          success: false,
          error: 'Item has no URL to track',
        };
      }
      if (info.url.startsWith('file://')) {
        return {
          success: false,
          error: 'Cannot track local file URLs',
        };
      }

      const track = await ChangeTracker.trackItem({
        itemId: args.itemId,
        mode: args.mode,
        frequency: args.frequency,
      });
      if (!track) {
        return { success: false, error: 'Failed to track item' };
      }
      return {
        success: true,
        data: {
          itemId: track.itemId,
          mode: track.monitoringMode,
          schedule: track.schedule,
          frequency: track.frequency,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Failed to track item',
      };
    }
  },

  async untrackItem(args: { itemId: number }): Promise<ToolResult> {
    if (!args || typeof args.itemId !== 'number') {
      return { success: false, error: 'itemId (number) is required' };
    }
    try {
      const removed = await ChangeTracker.untrackItem(args.itemId);
      return {
        success: true,
        data: { itemId: args.itemId, removed },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Failed to untrack item',
      };
    }
  },

  async listTrackedItems(
    args: ListTrackedItemsFilter = {},
  ): Promise<ToolResult> {
    try {
      const tracks = await Store.listAllTracks();

      // Apply mode filter.
      let filtered = tracks;
      if (args.mode) {
        filtered = filtered.filter((t) => t.monitoringMode === args.mode);
      }

      // Apply unread filter.
      if (args.hasUnreadChanges) {
        const unreadMap = new Map<number, boolean>();
        const batchSize = 100;
        for (let i = 0; i < filtered.length; i += batchSize) {
          const batch = filtered.slice(i, i + batchSize);
          const counts = await Promise.all(
            batch.map((t) => Store.countUnreadEvents(t.itemId)),
          );
          batch.forEach((t, idx) => unreadMap.set(t.itemId, counts[idx] > 0));
        }
        filtered = filtered.filter((t) => unreadMap.get(t.itemId));
      }

      const cap = Math.min(args.limit ?? 50, 500);
      const limited = filtered.slice(0, cap);

      // Enrich with Zotero Item info (batched ≤999).
      const infos = await batchedGetItemsInfo(limited.map((t) => t.itemId));

      // Apply itemType filter after enrichment.
      const finalItems = args.itemType
        ? limited.filter((t) => infos.get(t.itemId)?.itemType === args.itemType)
        : limited;

      const items = await Promise.all(
        finalItems.map(async (t) => {
          const info = infos.get(t.itemId);
          const unread = await Store.countUnreadEvents(t.itemId);
          return {
            itemId: t.itemId,
            title: info?.title || '(missing)',
            itemType: info?.itemType || '(unknown)',
            url: info?.url || '',
            mode: t.monitoringMode,
            frequency: t.frequency,
            lastChecked: t.lastChecked,
            changeCount: t.changeCount,
            unreadCount: unread,
          };
        }),
      );

      return {
        success: true,
        data: { total: filtered.length, items },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Failed to list tracked items',
      };
    }
  },

  async listItemChanges(
    args: ListItemChangesFilter = {},
  ): Promise<ToolResult> {
    try {
      const events = await Store.listEvents({
        itemId: args.itemId,
        changeType: args.changeType,
        unreadOnly: args.unreadOnly,
        limit: args.limit,
        offset: args.offset,
      });
      return {
        success: true,
        data: {
          total: events.length,
          events: events.map((e) => ({
            id: e.id,
            itemId: e.itemId,
            detectedAt: e.detectedAt,
            changeType: e.changeType,
            fieldChanges: e.fieldChanges,
            releaseTags: e.releaseTags,
            read: e.read,
          })),
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Failed to list changes',
      };
    }
  },

  async checkItemNow(args: { itemId: number }): Promise<ToolResult> {
    if (!args || typeof args.itemId !== 'number') {
      return { success: false, error: 'itemId (number) is required' };
    }
    try {
      const event = await ChangeTracker.checkItem(args.itemId, {
        manual: true,
      });
      return {
        success: true,
        data: {
          itemId: args.itemId,
          changed: !!event,
          changeType: event?.changeType,
          fieldChanges: event?.fieldChanges,
          releaseTags: event?.releaseTags,
          checkedAt: Date.now(),
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Failed to check item',
      };
    }
  },
};

export default trackingHandlers;
```

- [ ] **Step 2: tsc 验证**

Run: `npx tsc --noEmit`
Expected: tracking.ts 编译通过。

- [ ] **Step 3: Commit**

```bash
git add src/core/tool/builtin/handlers/tracking.ts
git commit -m "✨ feat(tracking): add 5 atomic tool handlers"
```

---

### Task 11: tracking definitions + registry 注册

**Files:**
- Create: `src/core/tool/builtin/definitions/tracking.ts`
- Modify: `src/core/tool/builtin/registry.ts`

- [ ] **Step 1: 创建 definitions/tracking.ts**

```typescript
/**
 * Item Tracker tool definitions.
 *
 * @module core/tool/builtin/definitions/tracking
 */

import type { ToolConfig } from '../../../../types/tool';

const now = Date.now();

const definitions: ToolConfig[] = [
  {
    id: 'track-item',
    name: 'Track Item',
    description:
      'Track a Zotero Item\'s source page for changes. ' +
      'Use rss-subscribe instead if you want to follow an RSS/Atom feed\'s new articles. ' +
      'Use track-item when you have a specific Item (e.g., a paper, a repo page) ' +
      'and want to be notified when its source page changes.',
    category: 'tracking',
    parameters: [
      {
        name: 'itemId',
        type: 'integer',
        description: 'Zotero Item ID',
        required: true,
      },
      {
        name: 'mode',
        type: 'string',
        description: 'active = scheduled checks; passive = manual only',
        required: false,
        enum: ['active', 'passive'],
        default: 'active',
      },
      {
        name: 'frequency',
        type: 'string',
        description: 'Check frequency (only when mode=active)',
        required: false,
        enum: ['hourly', 'daily', 'weekly', 'monthly'],
        default: 'daily',
      },
    ],
    handler: 'trackItem',
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'untrack-item',
    name: 'Untrack Item',
    description: 'Stop tracking a Zotero Item. Removes its tracking state and change history.',
    category: 'tracking',
    parameters: [
      {
        name: 'itemId',
        type: 'integer',
        description: 'Zotero Item ID',
        required: true,
      },
    ],
    handler: 'untrackItem',
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'list-tracked-items',
    name: 'List Tracked Items',
    description: 'List all Zotero Items currently being tracked by Leadero Item Tracker.',
    category: 'tracking',
    parameters: [
      {
        name: 'mode',
        type: 'string',
        description: 'Filter by monitoring mode',
        required: false,
        enum: ['active', 'passive'],
      },
      {
        name: 'itemType',
        type: 'string',
        description: 'Filter by Zotero ItemType (e.g., journalArticle, computerProgram)',
        required: false,
      },
      {
        name: 'hasUnreadChanges',
        type: 'boolean',
        description: 'Only show items with unread change events',
        required: false,
        default: false,
      },
      {
        name: 'limit',
        type: 'integer',
        description: 'Max items to return',
        required: false,
        default: 50,
        minimum: 1,
        maximum: 500,
      },
    ],
    handler: 'listTrackedItems',
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'list-item-changes',
    name: 'List Item Changes',
    description: 'List change events for tracked Zotero Items.',
    category: 'tracking',
    parameters: [
      {
        name: 'itemId',
        type: 'integer',
        description: 'Filter to a specific Item',
        required: false,
      },
      {
        name: 'changeType',
        type: 'string',
        description: 'Filter by change type',
        required: false,
        enum: ['metadata', 'content', 'release'],
      },
      {
        name: 'unreadOnly',
        type: 'boolean',
        description: 'Only show unread events',
        required: false,
        default: false,
      },
      {
        name: 'limit',
        type: 'integer',
        description: 'Max events to return',
        required: false,
        default: 50,
        minimum: 1,
        maximum: 500,
      },
      {
        name: 'offset',
        type: 'integer',
        description: 'Pagination offset',
        required: false,
        default: 0,
      },
    ],
    handler: 'listItemChanges',
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'check-item-now',
    name: 'Check Item Now',
    description: 'Manually trigger a change check for a tracked Item (bypasses schedule).',
    category: 'tracking',
    parameters: [
      {
        name: 'itemId',
        type: 'integer',
        description: 'Zotero Item ID',
        required: true,
      },
    ],
    handler: 'checkItemNow',
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
];

export default definitions;
```

- [ ] **Step 2: 在 registry.ts 注册**

修改 `src/core/tool/builtin/registry.ts`：

在文件顶部 import 段加入：
```typescript
import trackingHandlers from "./handlers/tracking";
```

在 `export const executeTool` 对象的 `...agentHandlers,` 之后（最末尾）加入：
```typescript
  // Item Tracker (deterministic CRUD + check)
  ...trackingHandlers,
```

同时在 `definitions` 索引（如有）中追加 tracking definitions 的 import 和注册。**注意**：先检查 Leadero 是否有自动加载 definitions 的机制（通常会有 `definitions/index.ts` 聚合所有 definitions）。如果有，在该聚合文件加入：
```typescript
import tracking from "./tracking";
export default [...otherDefinitions, ...tracking];
```

- [ ] **Step 3: tsc 验证 + 构建验证**

Run: `npx tsc --noEmit`
Expected: 编译通过。

Run: `npm run build` (full build to catch any runtime registration issue)
Expected: 构建成功。

- [ ] **Step 4: Commit**

```bash
git add src/core/tool/builtin/definitions/tracking.ts src/core/tool/builtin/registry.ts src/core/tool/builtin/definitions/index.ts
git commit -m "✨ feat(tracking): register 5 atomic tool definitions"
```

---

## Phase 5: UI 改造

### Task 12: 删除 AddTargetForm，重构 Dashboard 入口

**Files:**
- Delete: `src/react/components/Tracking/AddTargetForm.tsx`
- Modify: `src/react/components/Tracking/TrackingDashboard.tsx`

- [ ] **Step 1: 删除 AddTargetForm.tsx**

```bash
git rm src/react/components/Tracking/AddTargetForm.tsx
```

- [ ] **Step 2: 阅读现有 TrackingDashboard.tsx 确认导航结构**

Run: 读 `src/react/components/Tracking/TrackingDashboard.tsx`，找到：
- 视图路由逻辑（list / detail / add）
- 对 `AddTargetForm` 的 import 和使用点

- [ ] **Step 3: 改造 TrackingDashboard.tsx，移除 add 视图**

将 `AddTargetForm` 的 import 删除。将视图路由从 `list | detail | add` 改为 `list | detail`。删除 add 视图的渲染分支。

将所有引用 `TrackingTarget` 类型的位置改为 `TrackedItem`。Bridge 请求的方法名从 `tracking.getTargets` 改为 `tracking.listTrackedItems`。

具体替换（基于现有结构推断，实施时按实际代码调整）：
- 类型 import：`import type { TrackingTarget } from '...'` → `import type { TrackedItem, ItemChangeEvent } from '../../../core/tracking/types'`
- Bridge 调用：`trackRequest('tracking.getTargets', ...)` → `trackRequest('tracking.listTrackedItems', ...)`

- [ ] **Step 4: tsc 验证**

Run: `npx tsc --noEmit`
Expected: 编译通过（可能会有 TargetList/TargetDetail/ChangeTimeline 的连带错误，下一个 Task 修复）。

- [ ] **Step 5: Commit**

```bash
git rm src/react/components/Tracking/AddTargetForm.tsx
git add src/react/components/Tracking/TrackingDashboard.tsx
git commit -m "♻️ refactor(tracking-ui): remove AddTargetForm, switch to Item-based"
```

---

### Task 13: 改造 TargetList 显示追踪状态

**Files:**
- Modify: `src/react/components/Tracking/TargetList.tsx`

- [ ] **Step 1: 阅读现有 TargetList.tsx**

Run: 读完整文件，确认：
- 卡片渲染字段
- 状态徽章逻辑
- 操作按钮（暂停/恢复/立即检查/删除）

- [ ] **Step 2: 改造卡片字段**

每张卡片从 `TrackingTarget` 切换到 `TrackedItem`：
- 不再显示 `target.url`（这是元数据，从 Zotero.Item 读）
- 显示从 `list-tracked-items` 工具返回的 `title / itemType / url`（这些是 enriched 字段）
- 显示 `mode`（active/passive）徽章
- 显示 `unreadCount` 角标

操作按钮：
- "Pause/Resume" → 调用 `ChangeTracker.toggleMode(itemId, 'passive' | 'active')`，通过 bridge 请求 `tracking.toggleMode`
- "Check now" → bridge 请求 `tracking.checkItemNow`
- "Untrack" → bridge 请求 `tracking.untrackItem`（confirm + alert 按 CLAUDE.md 强制）

- [ ] **Step 3: tsc 验证**

Run: `npx tsc --noEmit`

- [ ] **Step 4: Commit**

```bash
git add src/react/components/Tracking/TargetList.tsx
git commit -m "♻️ refactor(tracking-ui): TargetList shows Item-based state"
```

---

### Task 14: 改造 ChangeTimeline 展示 fieldChanges

**Files:**
- Modify: `src/react/components/Tracking/ChangeTimeline.tsx`

- [ ] **Step 1: 阅读现有 ChangeTimeline.tsx**

确认它当前如何展示 `diffSummary`（要移除）和事件列表。

- [ ] **Step 2: 替换 diffSummary 为 fieldChanges**

每个事件项的展示从：
```
{event.detectedAt} — {event.diffSummary}
```
改为：
```
{event.detectedAt} — {changeType 标签}
  若 fieldChanges 存在：列出每个 {field: from → to}
  若 releaseTags 存在：列出 "New: tag1, tag2"
  否则：纯 changeType 标签（"Content changed" 等）
```

按 i18n 三层同步的 change-type 标签使用 locale key。

- [ ] **Step 3: tsc 验证**

Run: `npx tsc --noEmit`

- [ ] **Step 4: Commit**

```bash
git add src/react/components/Tracking/ChangeTimeline.tsx
git commit -m "♻️ refactor(tracking-ui): ChangeTimeline shows fieldChanges not diffSummary"
```

---

### Task 15: 注册右键菜单（Track / Untrack / Check now）

**Files:**
- Modify: `src/modules/menuManager.ts`

- [ ] **Step 1: 阅读现有 menuManager.ts**

Run: 读 `src/modules/menuManager.ts`，找到 `MENU_ITEMS` 数组和菜单生成逻辑。

- [ ] **Step 2: 在 MENU_ITEMS 加入三个新项**

按现有格式追加（如果 MENU_ITEMS 的项结构是 `{ id, l10n, action, group }`）：

```typescript
{ id: 'track-item', l10n: 'tracker-menu-track', action: 'trackItem', group: 'tracking' },
{ id: 'untrack-item', l10n: 'tracker-menu-untrack', action: 'untrackItem', group: 'tracking' },
{ id: 'check-item-now', l10n: 'tracker-menu-check-now', action: 'checkItemNow', group: 'tracking' },
```

**注意**：如果 `group` 字段需要先在 group 配置里登记新组，先加 group 定义。

- [ ] **Step 3: 实现 hooks.onShortcuts 的 action 路由**

在 shortcuts handler 里加入对新 action 的处理（如果 Leadero 用 onShortcuts 路由菜单命令）：

```typescript
case 'trackItem': {
  const ids = getSelected item ids;
  if (ids.length === 1) {
    await ChangeTracker.trackItem({ itemId: ids[0] });
  }
  break;
}
case 'untrackItem': { ... }
case 'checkItemNow': { ... }
```

具体路由机制看现有 menuManager.ts 和入口文件的实现。

- [ ] **Step 4: tsc 验证 + 构建验证**

Run: `npx tsc --noEmit && npm run build`

- [ ] **Step 5: Commit**

```bash
git add src/modules/menuManager.ts <shortcuts handler 文件>
git commit -m "✨ feat(tracking-ui): add Item context menu entries"
```

---

### Task 16: i18n 三层同步（FTL keys）

**Files:**
- Modify: `addon/locale/en-US/addon.ftl`
- Modify: `addon/locale/zh-CN/addon.ftl`
- Modify: `addon/locale/zh-TW/addon.ftl`

- [ ] **Step 1: 在 en-US/addon.ftl 加入 keys**

```ftl
tracker-menu-track = Track this item
tracker-menu-untrack = Untrack
tracker-menu-check-now = Check now
tracker-mode-active = Active monitoring
tracker-mode-passive = Passive (manual only)
tracker-change-type-metadata = Metadata changed
tracker-change-type-content = Content changed
tracker-change-type-release = New release
tracker-state-up-to-date = Up to date
tracker-state-n-unread = { $count ->
    [one] { $count } unread change
   *[other] { $count } unread changes
}
tracker-confirm-untrack = Stop tracking this item? Its change history will be deleted.
tracker-no-url = This item has no URL to track.
tracker-local-file = Cannot track local file URLs.
```

- [ ] **Step 2: 在 zh-CN/addon.ftl 加入 keys**

```ftl
tracker-menu-track = 追踪此条目
tracker-menu-untrack = 取消追踪
tracker-menu-check-now = 立即检查
tracker-mode-active = 主动监控
tracker-mode-passive = 被动（仅手动）
tracker-change-type-metadata = 元数据已变化
tracker-change-type-content = 内容已变化
tracker-change-type-release = 新版本发布
tracker-state-up-to-date = 已是最新
tracker-state-n-unread = { $count ->
    [other] { $count } 条未读变化
   *[other] { $count } 条未读变化
}
tracker-confirm-untrack = 停止追踪此条目？变化历史将被删除。
tracker-no-url = 此条目没有可追踪的 URL。
tracker-local-file = 无法追踪本地文件 URL。
```

- [ ] **Step 3: 在 zh-TW/addon.ftl 加入 keys（繁中翻译）**

```ftl
tracker-menu-track = 追蹤此條目
tracker-menu-untrack = 取消追蹤
tracker-menu-check-now = 立即檢查
tracker-mode-active = 主動監控
tracker-mode-passive = 被動（僅手動）
tracker-change-type-metadata = 元資料已變化
tracker-change-type-content = 內容已變化
tracker-change-type-release = 新版本發布
tracker-state-up-to-date = 已是最新
tracker-state-n-unread = { $count ->
    [other] { $count } 條未讀變化
   *[other] { $count } 條未讀變化
}
tracker-confirm-untrack = 停止追蹤此條目？變化歷史將被刪除。
tracker-no-url = 此條目沒有可追蹤的 URL。
tracker-local-file = 無法追蹤本地檔案 URL。
```

- [ ] **Step 4: 重新生成 locale-keys.generated.ts 和 typings/i10n.d.ts**

Run: `node scripts/gen-locale-keys.cjs`

验证：在 `src/locale-keys.generated.ts` 里 grep 新 key：
Run: `grep -E 'tracker-menu-track|tracker-mode-active' src/locale-keys.generated.ts`
Expected: 能匹配到新 key。

- [ ] **Step 5: tsc 验证**

Run: `npx tsc --noEmit`
Expected: 编译通过。

- [ ] **Step 6: Commit**

```bash
git add addon/locale/ src/locale-keys.generated.ts typings/i10n.d.ts
git commit -m "🌐 i18n(tracking): add Item Tracker locale keys (en/zh-CN/zh-TW)"
```

---

## Phase 6: 集成测试

### Task 17: 编写集成测试

**Files:**
- Create: `test/item-tracker.spec.js`

- [ ] **Step 1: 创建 test/item-tracker.spec.js**

```javascript
/**
 * Leadero Item Tracker 集成测试
 *
 * 在真实 Zotero 内运行（通过 `npx zotero-plugin test`）。
 * 验证 track → check → change detected → event persisted → untrack 全流程。
 */

const expect = window.expect;
const assert = window.assert;

describe('Item Tracker', function () {
  this.timeout(60000);

  let testItemId = null;

  before(async function () {
    // 创建一个测试用 Zotero Item，url 指向稳定可访问的页面。
    const item = new Zotero.Item('webpage');
    item.setField('title', 'Item Tracker Test Page');
    item.setField('url', 'https://example.com/');
    await item.saveTx();
    testItemId = item.id;
    assert(testItemId, 'test item should be created');
  });

  after(async function () {
    // 清理：取消追踪 + 删除测试 Item。
    try {
      await Zotero.Leadero.hooks.onShortcuts('untrackItem');
    } catch { /* ignore */ }
    if (testItemId) {
      const item = await Zotero.Items.getAsync(testItemId);
      if (item) await item.eraseTx();
    }
  });

  it('schema v2: legacy tables dropped, new tables exist', async function () {
    const legacyTracks = await Zotero.DB.queryAsync(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='leadero_page_tracks'`
    );
    expect(legacyTracks.length).to.equal(0);

    const newTracks = await Zotero.DB.queryAsync(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='leadero_item_tracks'`
    );
    expect(newTracks.length).to.equal(1);
  });

  it('trackItem creates a TrackedItem row and seeds baseline', async function () {
    const ChangeTracker = await import('../../src/core/tracking/ChangeTracker');
    const result = await ChangeTracker.ChangeTracker.trackItem({
      itemId: testItemId,
      mode: 'passive',  // passive to avoid scheduled cron firing
      frequency: 'daily',
    });
    expect(result).to.exist;
    expect(result.itemId).to.equal(testItemId);
    expect(result.monitoringMode).to.equal('passive');
  });

  it('checkItem with isInitial seeds lastHash without firing event', async function () {
    const ChangeTracker = await import('../../src/core/tracking/ChangeTracker');
    const Store = await import('../../src/core/tracking/TrackingStore');
    await ChangeTracker.ChangeTracker.checkItem(testItemId, { isInitial: true });
    const track = await Store.getTrack(testItemId);
    expect(track.lastHash.length).to.be.greaterThan(0);
    expect(track.changeCount).to.equal(0);
  });

  it('listAllTracks returns the tracked item', async function () {
    const Store = await import('../../src/core/tracking/TrackingStore');
    const all = await Store.listAllTracks();
    const found = all.find((t) => t.itemId === testItemId);
    expect(found).to.exist;
  });

  it('untrackItem removes tracking state and events', async function () {
    const ChangeTracker = await import('../../src/core/tracking/ChangeTracker');
    const Store = await import('../../src/core/tracking/TrackingStore');
    const removed = await ChangeTracker.ChangeTracker.untrackItem(testItemId);
    expect(removed).to.be.true;
    const track = await Store.getTrack(testItemId);
    expect(track).to.be.null;
  });

  it('trackItem rejects Item without URL', async function () {
    const item = new Zotero.Item('journalArticle');
    item.setField('title', 'No URL');
    await item.saveTx();
    try {
      const ChangeTracker = await import('../../src/core/tracking/ChangeTracker');
      const result = await ChangeTracker.ChangeTracker.trackItem({
        itemId: item.id,
      });
      expect(result).to.be.null;
    } finally {
      await item.eraseTx();
    }
  });

  it('trackItem rejects file:// URLs', async function () {
    const item = new Zotero.Item('webpage');
    item.setField('title', 'Local file');
    item.setField('url', 'file:///tmp/foo.html');
    await item.saveTx();
    try {
      const ChangeTracker = await import('../../src/core/tracking/ChangeTracker');
      const result = await ChangeTracker.ChangeTracker.trackItem({
        itemId: item.id,
      });
      expect(result).to.be.null;
    } finally {
      await item.eraseTx();
    }
  });
});
```

- [ ] **Step 2: 运行测试**

Run: `npx zotero-plugin test --exit-on-finish`
Expected: 所有测试 PASS。

如果某些测试失败，先看错误信息再修——可能是 HiddenBrowser / Translator / GitHub API 在测试环境的限制。对于无法在测试环境验证的部分（如真实 GitHub API rate limit），用 mock 或 skip。

- [ ] **Step 3: Commit**

```bash
git add test/item-tracker.spec.js
git commit -m "✅ test(tracking): integration test for track→check→untrack flow"
```

---

### Task 18: 端到端构建验证 + manual smoke test

**Files:** (no file changes — verification only)

- [ ] **Step 1: 完整构建**

Run: `npm run build`
Expected: 构建成功，无错误。

- [ ] **Step 2: 部署到 Zotero 并启动**

Run: `npm run restart`
Expected: Zotero 启动，Leadero 加载，无 console error。

- [ ] **Step 3: 手动 smoke test**

按以下顺序操作，每步在 Zotero UI 验证：

1. **添加测试 Item**：在 Zotero 用 web connector 抓取一个 GitHub repo 页面（如 `github.com/microsoft/typescript`）作为 Item。
2. **右键 → Track this item**：弹出 mode/frequency 选择，选 active+daily。
3. **打开 Leadero 窗口（Tools → Leadero → Item Tracker Dashboard）**：看到刚追踪的 Item 出现在列表，状态 "active · daily"。
4. **点 "Check now"**：触发立即检查，1-2 秒后状态更新（首次 baseline，应显示 "Up to date"）。
5. **测试变化检测**（可选）：手动改 Item.url 指向另一个 GitHub repo，再点 Check now，应触发 URL 变更 baseline 重置。
6. **测试 Notifier 级联**：删除追踪的 Zotero Item，确认 Leadero Dashboard 中对应条目也消失（refresh 后）。
7. **测试 i18n**：切换 Zotero 语言为中文，确认菜单和 Dashboard 文案显示中文。

每个步骤如果有失败，记录到 `tmp/item-tracker-smoke-test.log` 并修复。

- [ ] **Step 4: 最终 commit（如有修复）**

如果 smoke test 发现问题并修复，分别 commit：
```bash
git add <修复的文件>
git commit -m "🐛 fix(tracking): <具体问题>"
```

---

## Self-Review Checklist

实施完成后，对照 spec 检查：

- [ ] Spec §2.1（以 Zotero Item 为基座）：TrackingStore 不存 title/url 元数据，从 Zotero.Item 实时读 → ✓（handlers/listTrackedItems 已实时读）
- [ ] Spec §2.2（严格只追踪 Item）：track-item 只接受 itemId，不接受 url → ✓
- [ ] Spec §2.3（不用 AI）：删除 summarizeChange / buildDiffTool / PromptToolExecutor → ✓（ChangeTracker.ts 完全重写，无 AI 调用）
- [ ] Spec §2.4（Backend 自动选择）：无 backendHint 字段 → ✓（TrackedItem 接口无此字段）
- [ ] Spec §2.5（二元开关）：monitoring_mode: active|passive → ✓
- [ ] Spec §2.6（schema v1→v2 DROP 旧表）：TrackingStore.initialize 实现 → ✓
- [ ] Spec §2.7（FeedBackend 去掉）：仅 3 个 Backend → ✓
- [ ] Spec §4 数据模型：表结构、字段一致 → ✓
- [ ] Spec §5 Backend 接口：selectBackend / fetch / detectChange → ✓
- [ ] Spec §6.4 url 变化处理：runCheck 中检测 lastSeenUrl → ✓
- [ ] Spec §7.1 右键菜单：Track/Untrack/Check now → ✓
- [ ] Spec §7.2 Dashboard 重构：移除 AddTargetForm → ✓
- [ ] Spec §8 五个原子工具：track/untrack/list/list-changes/check-now → ✓
- [ ] Spec §9 错误处理：BackendError / 失败计数 / 降级 scrape → ✓

---

## 风险提示（实施时注意）

1. **破坏性 schema migration**：升级 Leadero 会丢失现有 Page Monitor 数据。Release note 必须显著提示。
2. **Translator API 行为**：`Zotero.Translate.Web` 的具体调用细节可能需要按实际 Zotero 版本调整。实施 Task 5 时如遇 API 不匹配，参考 `D:\github_code\zotero\chrome\content\zotero\xpcom\translation\translate.js` 的实际签名。
3. **HiddenBrowser 资源清理**：TranslatorBackend 当前实现没显式销毁 HiddenBrowser。如果发现内存泄漏，加入 `browser.destroy()` 调用（参考 `D:\github_code\zotero` 的 HiddenBrowser 文档）。
4. **GitHub API rate limit**：未认证请求 60/小时。如果用户追踪多个 repo，会很快耗尽。后续可考虑支持 GITHUB_TOKEN 配置（YAGNI 暂不做）。
5. **Notifier observer 时机**：必须在 `hooks.onLoad` 注册，不能在模块加载时。Task 9 已强调。
6. **i18n key 命名**：所有 tracker- 前缀的 key 必须三层同步（FTL + 自动生成的 d.ts + 自动生成的 locale-keys.generated.ts）。
