/**
 * Audit log query + snapshot restore tools.
 *
 * listAuditLog — parameterized query against `leadero_audit_log` with optional
 *   filters (tableName / operation / agentId / sinceTimestamp) and a hard
 *   LIMIT cap (500) to prevent unbounded result sets.
 * restoreSnapshot — delegates to utils/audit.restoreSnapshot, then writes an
 *   audit-log entry documenting the restore itself (operation='import', which
 *   is the closest existing union member; the recordKey carries the
 *   snapshotId so the restore is traceable to its source snapshot).
 *
 * All user-controlled values flow through bound parameters (?), never string
 * interpolation — so there is no SQL-injection surface. The previous Plan 1
 * pitfall (raw LIKE in beforeEach) is avoided: every filter uses `= ?` or
 * `>= ?`.
 *
 * @module core/tool/builtin/atomic/datasource/audit
 */

// Relative depth from src/core/tool/builtin/atomic/datasource/ to:
//   src/core/data/                       -> ../../../../data/
//   src/core/data/queryPlain             -> ../../../../data/queryPlain
//   src/core/data/utils/audit            -> ../../../../data/utils/audit

export async function listAuditLog(args: {
  tableName?: string;
  operation?: string;
  agentId?: string;
  limit?: number;
  sinceTimestamp?: number;
}): Promise<any> {
  try {
    const { queryPlain } = await import('../../../../data/queryPlain');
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
      [...params, limit],
    );
    return { success: true, entries: rows, count: rows.length };
  } catch (e: any) {
    return { success: false, error: 'QUERY_FAILED', message: String(e?.message ?? e) };
  }
}

export async function restoreSnapshot(args: { snapshotId: number; agentId?: string }): Promise<any> {
  const { restoreSnapshot: doRestore, writeAuditLog } = await import('../../../../data/utils/audit');
  try {
    const result = await doRestore(args.snapshotId);
    // Audit the restore itself. operation='import' is the closest member of
    // the existing AuditEntry union; tableName='(restore)' makes these rows
    // distinguishable from real imports.
    await writeAuditLog({
      agentId: args.agentId ?? null,
      operation: 'import',
      tableName: '(restore)',
      recordKey: JSON.stringify({ snapshotId: args.snapshotId }),
      before: null,
      after: { restored: result.restored },
      affectedCount: result.restored,
      snapshotId: args.snapshotId,
    });
    return { success: true, ...result };
  } catch (e: any) {
    return { success: false, error: 'RESTORE_FAILED', message: String(e?.message ?? e) };
  }
}
