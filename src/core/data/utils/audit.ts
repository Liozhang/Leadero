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
