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
    // Fallback: no pre-captured rows were passed. Current callers always
    // pre-capture (see writeAuditAndSnapshot's snapshotRows param), so this
    // path is a safety net. The tables snapshotted are fixed-size reference
    // data (JCR/CASS/Bealls), not user-library content, so an unbounded read
    // is bounded in practice. A row-count cap guards against future misuse.
    snapshotRows = await queryPlain(`SELECT * FROM ${opts.tableName} LIMIT 50000`);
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
 * Write an audit entry (and snapshot when applicable) inside a single
 * transaction. Called AFTER the underlying store mutation succeeds.
 *
 * Extracted from the per-datasource write tools (jcr/cass/warning/bealls),
 * which each previously carried a local copy — byte-identical for jcr/cass/
 * warning (modulo the TABLE constant) and parameterized for bealls. The
 * unified signature takes `tableName` explicitly so the same helper serves
 * single-table and multi-table datasources.
 *
 * Why a follow-up transaction (not wrapping the mutation): the underlying
 * Store methods (insert / updateByKey / deleteByKey / clear / importRows) each
 * open their OWN transaction, and Zotero DB forbids nested executeTransaction.
 * The mutation runs first, then snapshot + audit log run together here. This
 * leaves a tiny window where the write succeeded but the audit row is missing;
 * the trade-off is documented in the plan and accepted for simplicity.
 *
 * `before` is the pre-image of the affected row (populates both the snapshot
 * when given and the audit `before`). `after` is the post-image (or null for
 * delete/clear).
 *
 * For clear: `snapshotRows` MUST be captured BEFORE store.clear runs and passed
 * in — by the time this helper executes the rows are already wiped, so without
 * the pre-captured copy the snapshot would reflect the post-clear empty table
 * and restoreSnapshot could not recover the deleted data.
 */
export async function writeAuditAndSnapshot(opts: {
  ctx: { agentId?: string };
  tableName: string;
  operation: 'insert' | 'update' | 'delete' | 'clear' | 'import';
  recordKey: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  affectedCount: number;
  /** When set, write a per-row snapshot with this reason before the audit row. */
  snapshotReason?: 'pre-update' | 'pre-clear' | 'pre-import' | 'pre-delete';
  /**
   * When true (clear / import), snapshot whole-table state. Mutually exclusive
   * with per-row snapshotReason in practice — callers pick one mode.
   */
  fullTableSnapshot?: boolean;
  /** Pre-captured rows for the snapshot (see clear caveat above). */
  snapshotRows?: Array<Record<string, unknown>>;
}): Promise<{ snapshotId: number | null }> {
  return Zotero.DB.executeTransaction(async () => {
    let snapshotId: number | null = null;

    if (opts.fullTableSnapshot) {
      snapshotId = await writeSnapshot(
        {
          tableName: opts.tableName,
          reason: opts.snapshotReason ?? 'pre-clear',
          agentId: opts.ctx.agentId ?? null,
          rows: opts.snapshotRows,
        },
        /* tx= */ true,
      );
    } else if (opts.snapshotReason && opts.before) {
      snapshotId = await writeSnapshot(
        {
          tableName: opts.tableName,
          reason: opts.snapshotReason,
          agentId: opts.ctx.agentId ?? null,
          rows: [opts.before],
        },
        /* tx= */ true,
      );
    }

    await writeAuditLog(
      {
        agentId: opts.ctx.agentId ?? null,
        operation: opts.operation,
        tableName: opts.tableName,
        recordKey: opts.recordKey,
        before: opts.before ?? null,
        after: opts.after ?? null,
        affectedCount: opts.affectedCount,
        snapshotId,
      },
      /* tx= */ true,
    );

    return { snapshotId };
  });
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

      // Count rows before insert. SQLite changes() is unreliable across
      // Zotero's wrapped connection, so we compute the delta explicitly.
      const beforeRow = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS c FROM ${tableName}`,
      );
      const beforeCount = Number(beforeRow[0]?.c ?? 0);

      await Zotero.DB.queryAsync(sql, params);

      const afterRow = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS c FROM ${tableName}`,
      );
      const afterCount = Number(afterRow[0]?.c ?? 0);
      restored += afterCount - beforeCount;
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
