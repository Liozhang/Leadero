/**
 * Cron Job Store - SQLite persistence for cron jobs
 *
 * Uses Zotero.DB for all database operations.
 */

import type { CronJob, CronJobState } from "./types";
import { getNextRun } from "./CronParser";
import { log, logError } from "../../utils/logger";

const TABLE_NAME = "zotero_claw_cron";

/**
 * Initialize the cron store (create table)
 */
export async function initialize(): Promise<void> {
  await (Zotero.DB as any).queryAsync(
    `CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      next_run INTEGER,
      updated_at INTEGER NOT NULL
    )`,
  );
  log("CronStore initialized");
}

/**
 * List all cron jobs
 */
export async function list(): Promise<CronJob[]> {
  const rows = await (Zotero.DB as any).queryAsync(
    `SELECT data FROM ${TABLE_NAME} ORDER BY updated_at DESC`,
  );
  return rows.map((row: any) => {
    try {
      return JSON.parse(row.data) as CronJob;
    } catch {
      logError(`Failed to parse cron job: ${row.id}`);
      return null;
    }
  }).filter(Boolean);
}

/**
 * Get a single cron job by ID
 */
export async function get(id: string): Promise<CronJob | null> {
  const rows = await (Zotero.DB as any).queryAsync(
    `SELECT data FROM ${TABLE_NAME} WHERE id = ?`,
    [id],
  );
  if (!rows || rows.length === 0) return null;
  try {
    return JSON.parse(rows[0].data) as CronJob;
  } catch {
    return null;
  }
}

/**
 * Save (upsert) a cron job
 */
export async function save(job: CronJob): Promise<void> {
  const data = JSON.stringify(job);
  const now = Date.now();

  await (Zotero.DB as any).queryAsync(
    `INSERT OR REPLACE INTO ${TABLE_NAME} (id, data, enabled, next_run, updated_at)
     VALUES (?, ?, ?, ?, ?)`,
    [job.id, data, job.enabled ? 1 : 0, job.state.nextRunAt ?? null, now],
  );
}

/**
 * Remove a cron job
 */
export async function remove(id: string): Promise<boolean> {
  const result = await (Zotero.DB as any).queryAsync(
    `DELETE FROM ${TABLE_NAME} WHERE id = ?`,
    [id],
  );
  return result?.changes > 0;
}

/**
 * Update only the state portion of a job
 */
export async function updateState(id: string, state: CronJobState): Promise<void> {
  const existing = await get(id);
  if (!existing) return;

  existing.state = { ...existing.state, ...state };
  existing.updatedAt = Date.now();
  await save(existing);
}

/**
 * Get all enabled jobs with their next run times
 */
export async function listEnabled(): Promise<CronJob[]> {
  const rows = await (Zotero.DB as any).queryAsync(
    `SELECT data FROM ${TABLE_NAME} WHERE enabled = 1`,
  );
  return rows.map((row: any) => {
    try {
      return JSON.parse(row.data) as CronJob;
    } catch {
      return null;
    }
  }).filter(Boolean);
}

/**
 * Generate a unique job ID
 */
export function generateId(): string {
  return `cron_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
