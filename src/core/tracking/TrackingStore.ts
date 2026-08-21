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
  } catch (e) {
    Zotero.debug("[Leadero] TrackingStore: " + e);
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
    } catch (e) {
      Zotero.debug("[Leadero] TrackingStore: " + e);
      // Ignore corrupt track data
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
    } catch (e) {
      Zotero.debug("[Leadero] TrackingStore: " + e);
      // Ignore corrupt track data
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

  try {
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
  } catch (e) {
    Zotero.debug("[Leadero] TrackingStore: " + e);
    return null;
  }
}

export async function deleteTrack(itemId: number): Promise<boolean> {
  await initialize();
  let changed = false;
  await Zotero.DB.executeTransaction(async () => {
    // Zotero.DB.queryAsync returns undefined for non-SELECT statements,
    // so use SELECT COUNT to check existence before deleting.
    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS cnt FROM ${TRACKS_TABLE} WHERE item_id = ?`,
      [itemId],
    ) as Array<{ cnt: number }>;
    changed = rows.length > 0 && rows[0].cnt > 0;

    await Zotero.DB.queryAsync(
      `DELETE FROM ${TRACKS_TABLE} WHERE item_id = ?`,
      [itemId],
    );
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
  if (filter.from !== undefined) {
    clauses.push('detected_at >= ?');
    params.push(filter.from);
  }
  if (filter.to !== undefined) {
    clauses.push('detected_at < ?');
    params.push(filter.to);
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
    } catch (e) {
      Zotero.debug("[Leadero] TrackingStore: " + e);
      // Ignore corrupt event data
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

/** Total event count for a given item (or all items when itemId is omitted). */
export async function countEvents(itemId?: number): Promise<number> {
  await initialize();
  const rows = itemId
    ? ((await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS n FROM ${EVENTS_TABLE} WHERE item_id = ?`,
        [itemId],
      )) as Array<{ n: number }> | undefined)
    : ((await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS n FROM ${EVENTS_TABLE}`,
      )) as Array<{ n: number }> | undefined);
  return rows?.[0]?.n ?? 0;
}

/** Count events for an item within [fromMs, toMs). For weeklyChange (7-day window). */
export async function countEventsInTimeRange(itemId: number, fromMs: number, toMs: number): Promise<number> {
  await initialize();
  const rows = (await Zotero.DB.queryAsync(
    `SELECT COUNT(*) AS n FROM ${EVENTS_TABLE} WHERE item_id = ? AND detected_at >= ? AND detected_at < ?`,
    [itemId, fromMs, toMs],
  )) as Array<{ n: number }> | undefined;
  return rows?.[0]?.n ?? 0;
}

export async function markEventRead(eventId: string): Promise<void> {
  await initialize();
  await Zotero.DB.executeTransaction(async () => {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT data FROM ${EVENTS_TABLE} WHERE id = ?`,
      [eventId],
    )) as Array<{ data: string }> | undefined;
    if (!rows || rows.length === 0) return;
    try {
      const event = JSON.parse(rows[0].data) as ItemChangeEvent;
      event.read = true;
      await Zotero.DB.queryAsync(
        `UPDATE ${EVENTS_TABLE} SET read = 1, data = ? WHERE id = ?`,
        [JSON.stringify(event), eventId],
      );
    } catch (e) {
      Zotero.debug("[Leadero] TrackingStore: " + e);
      // corrupted JSON — just update the column
      await Zotero.DB.queryAsync(
        `UPDATE ${EVENTS_TABLE} SET read = 1 WHERE id = ?`,
        [eventId],
      );
    }
  });
}
