/**
 * Cron Job Store - SQLite persistence for cron jobs
 *
 * Uses Zotero.DB for all database operations.
 */

import type { CronJob, CronJobState } from "./types";

const TABLE_NAME = "leadero_cron";
const SCHEMA_VERSION = 1;

export async function initialize(): Promise<void> {
  await Zotero.DB.executeTransaction(async () => {
    // Ensure versions table exists
    await Zotero.DB.queryAsync(
      `CREATE TABLE IF NOT EXISTS leadero_schema_versions (name TEXT PRIMARY KEY, version INTEGER NOT NULL)`
    );

    // Read current schema version from DB
    const rows = await Zotero.DB.queryAsync(
      "SELECT version FROM leadero_schema_versions WHERE name = ?", ["cron"]
    );
    const currentVersion = (((rows as unknown[]))[0] as any)?.version ?? 0;

    if (currentVersion < SCHEMA_VERSION) {
      await Zotero.DB.queryAsync(
        `CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          next_run INTEGER,
          updated_at INTEGER NOT NULL
        )`,
      );

      await Zotero.DB.queryAsync(
        "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
        ["cron", SCHEMA_VERSION]
      );
    }
  });
}

export async function list(): Promise<CronJob[]> {
  const rows = await (Zotero.DB as any).queryAsync(
    `SELECT data FROM ${TABLE_NAME} ORDER BY updated_at DESC`,
  );
  return rows.map((row: any) => {
    try {
      return JSON.parse(row.data) as CronJob;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\cron\CronStore: " + e);
      return null;
    }
  }).filter(Boolean);
}

export async function get(id: string): Promise<CronJob | null> {
  const rows = await (Zotero.DB as any).queryAsync(
    `SELECT data FROM ${TABLE_NAME} WHERE id = ?`,
    [id],
  );
  if (!rows || rows.length === 0) return null;
  try {
    return JSON.parse(rows[0].data) as CronJob;
  } catch (e) {
    Zotero.debug("[Leadero] src\core\cron\CronStore: " + e);
    return null;
  }
}

export async function save(job: CronJob): Promise<void> {
  const data = JSON.stringify(job);
  const now = Date.now();

  await (Zotero.DB as any).queryAsync(
    `INSERT OR REPLACE INTO ${TABLE_NAME} (id, data, enabled, next_run, updated_at)
     VALUES (?, ?, ?, ?, ?)`,
    [job.id, data, job.enabled ? 1 : 0, job.state.nextRunAt ?? null, now],
  );
}

export async function remove(id: string): Promise<boolean> {
  // Zotero's queryAsync returns undefined for non-SELECT statements (no
  // `changes` property), so `result?.changes > 0` was always false. Check
  // existence first to return an honest boolean.
  const existing = await get(id);
  if (!existing) return false;
  await (Zotero.DB as any).queryAsync(
    `DELETE FROM ${TABLE_NAME} WHERE id = ?`,
    [id],
  );
  return true;
}

export async function updateState(id: string, state: CronJobState): Promise<void> {
  const existing = await get(id);
  if (!existing) return;

  existing.state = { ...existing.state, ...state };
  existing.updatedAt = Date.now();
  await save(existing);
}

export async function listEnabled(): Promise<CronJob[]> {
  const rows = await (Zotero.DB as any).queryAsync(
    `SELECT data FROM ${TABLE_NAME} WHERE enabled = 1`,
  );
  return rows.map((row: any) => {
    try {
      return JSON.parse(row.data) as CronJob;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\cron\CronStore: " + e);
      return null;
    }
  }).filter(Boolean);
}

export function generateId(): string {
  return `cron_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
