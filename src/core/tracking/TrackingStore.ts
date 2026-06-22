/**
 * TrackingStore — SQLite persistence for Page Monitor targets and events.
 *
 * Mirrors CronStore's schema-versioned migration pattern: tables live under
 * their own `leadero_schema_versions` entry, INSERT+SELECT paths run inside
 * transactions, and JSON payloads are stored verbatim so the TypeScript
 * interfaces round-trip losslessly.
 *
 * @module core/tracking/TrackingStore
 */

import type {
  TrackingTarget,
  ChangeEvent,
  TrackingTargetCreate,
  TrackingTargetPatch,
} from './types';

const TARGETS_TABLE = 'leadero_page_tracks';
const EVENTS_TABLE = 'leadero_page_changes';
const SCHEMA_VERSION = 1;

const MAX_CONTENT_SNAPSHOT = 10000;

let _initialized = false;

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

    if (currentVersion < SCHEMA_VERSION) {
      await Zotero.DB.queryAsync(
        `CREATE TABLE IF NOT EXISTS ${TARGETS_TABLE} (` +
          `id TEXT PRIMARY KEY,` +
          `data TEXT NOT NULL,` +
          `enabled INTEGER NOT NULL DEFAULT 1,` +
          `updated_at INTEGER NOT NULL` +
          `)`,
      );

      await Zotero.DB.queryAsync(
        `CREATE TABLE IF NOT EXISTS ${EVENTS_TABLE} (` +
          `id TEXT PRIMARY KEY,` +
          `track_id TEXT NOT NULL,` +
          `detected_at INTEGER NOT NULL,` +
          `read INTEGER NOT NULL DEFAULT 0,` +
          `data TEXT NOT NULL` +
          `)`,
      );

      // Cascade-friendly lookup indexes (kept lightweight — no FK enforcement
      // in Zotero's SQLite build to avoid migration friction).
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_${EVENTS_TABLE}_track ` +
          `ON ${EVENTS_TABLE}(track_id, detected_at)`,
      );
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_${EVENTS_TABLE}_unread ` +
          `ON ${EVENTS_TABLE}(read, detected_at)`,
      );

      await Zotero.DB.queryAsync(
        `INSERT OR REPLACE INTO leadero_schema_versions (name, version) ` +
          `VALUES (?, ?)`,
        ['tracking', SCHEMA_VERSION],
      );
    }
  });

  _initialized = true;
}

export function generateTargetId(): string {
  return `track_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function generateEventId(): string {
  return `chg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function truncateContent(text: string): string {
  if (typeof text !== 'string') return '';
  return text.length > MAX_CONTENT_SNAPSHOT
    ? text.slice(0, MAX_CONTENT_SNAPSHOT)
    : text;
}

// ── Target CRUD ───────────────────────────────────────────────────────

export async function listTargets(): Promise<TrackingTarget[]> {
  await initialize();
  const rows = (await Zotero.DB.queryAsync(
    `SELECT data FROM ${TARGETS_TABLE} ORDER BY updated_at DESC`,
  )) as Array<{ data: string }> | undefined;
  if (!rows || rows.length === 0) return [];

  const out: TrackingTarget[] = [];
  for (const row of rows) {
    try {
      out.push(JSON.parse(row.data) as TrackingTarget);
    } catch {
      // skip corrupted row
    }
  }
  return out;
}

export async function listEnabledTargets(): Promise<TrackingTarget[]> {
  await initialize();
  const rows = (await Zotero.DB.queryAsync(
    `SELECT data FROM ${TARGETS_TABLE} WHERE enabled = 1`,
  )) as Array<{ data: string }> | undefined;
  if (!rows || rows.length === 0) return [];

  const out: TrackingTarget[] = [];
  for (const row of rows) {
    try {
      out.push(JSON.parse(row.data) as TrackingTarget);
    } catch {
      // skip
    }
  }
  return out;
}

export async function getTarget(id: string): Promise<TrackingTarget | null> {
  await initialize();
  const rows = (await Zotero.DB.queryAsync(
    `SELECT data FROM ${TARGETS_TABLE} WHERE id = ?`,
    [id],
  )) as Array<{ data: string }> | undefined;
  if (!rows || rows.length === 0) return null;
  try {
    return JSON.parse(rows[0].data) as TrackingTarget;
  } catch {
    return null;
  }
}

export async function createTarget(
  input: TrackingTargetCreate & { schedule: string },
): Promise<TrackingTarget> {
  await initialize();
  const now = Date.now();
  const target: TrackingTarget = {
    id: generateTargetId(),
    url: input.url,
    name: input.name || input.url,
    selector: input.selector,
    schedule: input.schedule,
    frequency: input.frequency ?? 'daily',
    lastHash: '',
    lastContent: '',
    lastChecked: 0,
    changeCount: 0,
    enabled: true,
    createdAt: now,
    updatedAt: now,
  };

  await Zotero.DB.executeTransaction(async () => {
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO ${TARGETS_TABLE} ` +
        `(id, data, enabled, updated_at) VALUES (?, ?, ?, ?)`,
      [target.id, JSON.stringify(target), 1, now],
    );
  });

  return target;
}

export async function updateTarget(
  id: string,
  patch: TrackingTargetPatch,
): Promise<TrackingTarget | null> {
  await initialize();
  const existing = await getTarget(id);
  if (!existing) return null;

  const updated: TrackingTarget = {
    ...existing,
    ...patch,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: Date.now(),
    lastContent: truncateContent(
      patch.lastContent ?? existing.lastContent,
    ),
  };

  await Zotero.DB.queryAsync(
    `INSERT OR REPLACE INTO ${TARGETS_TABLE} ` +
      `(id, data, enabled, updated_at) VALUES (?, ?, ?, ?)`,
    [
      updated.id,
      JSON.stringify(updated),
      updated.enabled ? 1 : 0,
      updated.updatedAt,
    ],
  );

  return updated;
}

export async function deleteTarget(id: string): Promise<boolean> {
  await initialize();
  // Cascade delete events inside a single transaction.
  let changed = false;
  await Zotero.DB.executeTransaction(async () => {
    const res = (await Zotero.DB.queryAsync(
      `DELETE FROM ${TARGETS_TABLE} WHERE id = ?`,
      [id],
    )) as { changes?: number } | undefined;
    changed = (res?.changes ?? 0) > 0;

    await Zotero.DB.queryAsync(
      `DELETE FROM ${EVENTS_TABLE} WHERE track_id = ?`,
      [id],
    );
  });
  return changed;
}

// ── Change events ─────────────────────────────────────────────────────

export async function listEvents(
  trackId?: string,
  limit = 100,
  offset = 0,
): Promise<ChangeEvent[]> {
  await initialize();
  const cap = Math.max(1, Math.min(limit, 500));
  const safeOffset = Math.max(0, offset);
  const rows = trackId
    ? ((await Zotero.DB.queryAsync(
        `SELECT data FROM ${EVENTS_TABLE} ` +
          `WHERE track_id = ? ORDER BY detected_at DESC LIMIT ? OFFSET ?`,
        [trackId, cap, safeOffset],
      )) as Array<{ data: string }> | undefined)
    : ((await Zotero.DB.queryAsync(
        `SELECT data FROM ${EVENTS_TABLE} ` +
          `ORDER BY detected_at DESC LIMIT ? OFFSET ?`,
        [cap, safeOffset],
      )) as Array<{ data: string }> | undefined);

  if (!rows || rows.length === 0) return [];
  const out: ChangeEvent[] = [];
  for (const row of rows) {
    try {
      out.push(JSON.parse(row.data) as ChangeEvent);
    } catch {
      // skip
    }
  }
  return out;
}

export async function countEvents(trackId?: string): Promise<number> {
  await initialize();
  const rows = trackId
    ? ((await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS n FROM ${EVENTS_TABLE} WHERE track_id = ?`,
        [trackId],
      )) as Array<{ n: number }> | undefined)
    : ((await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS n FROM ${EVENTS_TABLE}`,
      )) as Array<{ n: number }> | undefined);
  return rows?.[0]?.n ?? 0;
}

export async function addEvent(event: ChangeEvent): Promise<void> {
  await initialize();
  await Zotero.DB.queryAsync(
    `INSERT OR REPLACE INTO ${EVENTS_TABLE} ` +
      `(id, track_id, detected_at, read, data) VALUES (?, ?, ?, ?, ?)`,
    [
      event.id,
      event.trackId,
      event.detectedAt,
      event.read ? 1 : 0,
      JSON.stringify(event),
    ],
  );
}

export async function markEventRead(eventId: string): Promise<void> {
  await initialize();
  const existing = await getEvent(eventId);
  if (!existing) return;
  const updated: ChangeEvent = { ...existing, read: true };
  await Zotero.DB.queryAsync(
    `UPDATE ${EVENTS_TABLE} SET read = 1, data = ? WHERE id = ?`,
    [JSON.stringify(updated), eventId],
  );
}

export async function getEvent(eventId: string): Promise<ChangeEvent | null> {
  await initialize();
  const rows = (await Zotero.DB.queryAsync(
    `SELECT data FROM ${EVENTS_TABLE} WHERE id = ?`,
    [eventId],
  )) as Array<{ data: string }> | undefined;
  if (!rows || rows.length === 0) return null;
  try {
    return JSON.parse(rows[0].data) as ChangeEvent;
  } catch {
    return null;
  }
}

export async function getUnreadCount(trackId?: string): Promise<number> {
  await initialize();
  const rows = trackId
    ? ((await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS n FROM ${EVENTS_TABLE} ` +
          `WHERE read = 0 AND track_id = ?`,
        [trackId],
      )) as Array<{ n: number }> | undefined)
    : ((await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS n FROM ${EVENTS_TABLE} WHERE read = 0`,
      )) as Array<{ n: number }> | undefined);
  return rows?.[0]?.n ?? 0;
}

export async function deleteEvent(eventId: string): Promise<boolean> {
  await initialize();
  const res = (await Zotero.DB.queryAsync(
    `DELETE FROM ${EVENTS_TABLE} WHERE id = ?`,
    [eventId],
  )) as { changes?: number } | undefined;
  return (res?.changes ?? 0) > 0;
}
