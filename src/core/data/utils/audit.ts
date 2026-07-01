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

import { queryPlain } from "../queryPlain";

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

/**
 * Write a snapshot of current table state (full or per-row) for restore-on-undo.
 *
 * @param opts.rows If provided, snapshot only these rows. If omitted, snapshot all rows.
 * @param tx        When true, participate in caller's transaction (no nested
 *                  executeTransaction). When false/undefined, run in own transaction.
 */
export async function writeSnapshot(
  opts: {
    tableName: string;
    reason: 'pre-update' | 'pre-clear' | 'pre-import' | 'pre-delete';
    agentId: string | null;
    rows?: Array<Record<string, unknown>>;
  },
  tx?: boolean,
): Promise<number> {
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
