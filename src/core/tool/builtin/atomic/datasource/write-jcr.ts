/**
 * JCR write tools — 6 atomic ops + 1 dry-run + 1 import-rows.
 *
 * All writes are followed by an audit-log entry (and a snapshot for ops that
 * destroy data: clear / delete / import). Per Plan 1 review, the underlying
 * Store methods (insert / updateByKey / deleteByKey / clear / importRows) each
 * open their own transaction — therefore write tools cannot wrap them in an
 * outer transaction (Zotero DB forbids nested executeTransaction). Instead
 * the write happens first, then snapshot+audit run in a single follow-up
 * transaction. This leaves a tiny window where the write succeeded but the
 * audit row is missing; the trade-off is documented in the plan and accepted
 * for simplicity.
 *
 * Approval logic lives in the caller (datasource-manager sub-agent), not here.
 *
 * Every handler returns a structured envelope:
 *   { success: true, ...result } | { success: false, error, message }
 *
 * Dynamic imports keep ToolManager initialization cheap and decouple from
 * DB readiness.
 *
 * @module core/tool/builtin/atomic/datasource/write-jcr
 */

// Relative depth from src/core/tool/builtin/atomic/datasource/ to:
//   src/core/data/                         -> ../../../../data/
//   src/core/data/utils/                   -> ../../../../data/utils/

const TABLE = 'leadero_impact_factors';

import type {
  StructuredFilter,
  FilterLogic,
} from '../../../../data/utils/filters';

interface WriteContext {
  agentId?: string;
  sessionId?: string;
}

function keyToString(key: { jcr_year: number; journal_name: string }): string {
  return JSON.stringify(key);
}

/**
 * Insert a single JCR record. No snapshot (inserts don't destroy prior data).
 */
export async function jcrInsert(
  args: { record: Record<string, unknown> } & WriteContext,
): Promise<any> {
  try {
    const { default: store } = await import('../../../../data/JCRStore');
    const result = await store.insert(args.record as any);
    if (result.status === 'inserted') {
      const { writeAuditAndSnapshot } = await import(
        '../../../../data/utils/audit'
      );
      await writeAuditAndSnapshot({
        ctx: args,
        tableName: TABLE,
        operation: 'insert',
        recordKey: JSON.stringify(pickKey(args.record)),
        after: args.record,
        affectedCount: 1,
      });
    }
    return { success: true, ...result };
  } catch (e: any) {
    return {
      success: false,
      error: 'INSERT_FAILED',
      message: String(e?.message ?? e),
    };
  }
}

/**
 * Update a JCR record by composite key (jcr_year + journal_name).
 * Captures the pre-image in both snapshot and audit log.
 */
export async function jcrUpdate(
  args: {
    key: { jcr_year: number; journal_name: string };
    changes: Record<string, unknown>;
  } & WriteContext,
): Promise<any> {
  try {
    const { default: store } = await import('../../../../data/JCRStore');
    const result = await store.updateByKey(args.key, args.changes);
    if (result.status === 'updated' && result.before) {
      const { writeAuditAndSnapshot } = await import(
        '../../../../data/utils/audit'
      );
      await writeAuditAndSnapshot({
        ctx: args,
        tableName: TABLE,
        operation: 'update',
        recordKey: keyToString(args.key),
        before: result.before as Record<string, unknown>,
        after: args.changes,
        affectedCount: 1,
        snapshotReason: 'pre-update',
      });
    }
    return { success: true, ...result };
  } catch (e: any) {
    return {
      success: false,
      error: 'UPDATE_FAILED',
      message: String(e?.message ?? e),
    };
  }
}

/**
 * Delete a JCR record by composite key. Snapshots the pre-image row.
 */
export async function jcrDelete(
  args: { key: { jcr_year: number; journal_name: string } } & WriteContext,
): Promise<any> {
  try {
    const { default: store } = await import('../../../../data/JCRStore');
    const result = await store.deleteByKey(args.key);
    if (result.status === 'deleted' && result.before) {
      const { writeAuditAndSnapshot } = await import(
        '../../../../data/utils/audit'
      );
      await writeAuditAndSnapshot({
        ctx: args,
        tableName: TABLE,
        operation: 'delete',
        recordKey: keyToString(args.key),
        before: result.before as Record<string, unknown>,
        affectedCount: 1,
        snapshotReason: 'pre-delete',
      });
    }
    return { success: true, ...result };
  } catch (e: any) {
    return {
      success: false,
      error: 'DELETE_FAILED',
      message: String(e?.message ?? e),
    };
  }
}

/**
 * Clear JCR rows. Captures the rows about to be deleted BEFORE calling
 * store.clear so restoreSnapshot can later undo the clear. Caller must scope
 * via structured filters; omitting them clears the whole table.
 */
export async function jcrClear(
  args: {
    filters?: StructuredFilter[];
    filterLogic?: FilterLogic;
  } & WriteContext,
): Promise<any> {
  try {
    const { default: store } = await import('../../../../data/JCRStore');
    const { buildTableWhere } = await import(
      '../../../../data/utils/filters'
    );
    const { queryPlain } = await import('../../../../data/queryPlain');
    // Capture rows BEFORE clear — store.clear runs in its own transaction and
    // cannot be wrapped in an outer one, so we must read the pre-clear state
    // out-of-band. Only the rows matching whereClause are snapshotted so
    // restore re-inserts exactly what was removed.
    // C-1: structured filters → column-validated, bound-parameter WHERE.
    const where = await buildTableWhere(TABLE, args.filters, args.filterLogic);
    const snapshotRows = where
      ? await queryPlain(`SELECT * FROM ${TABLE} WHERE ${where.sql}`, where.params)
      : await queryPlain(`SELECT * FROM ${TABLE}`);
    const result = await store.clear(args.filters, args.filterLogic);
    const { writeAuditAndSnapshot } = await import(
      '../../../../data/utils/audit'
    );
    const { snapshotId } = await writeAuditAndSnapshot({
      ctx: args,
      tableName: TABLE,
      operation: 'clear',
      recordKey: args.filters ? JSON.stringify(args.filters) : null,
      affectedCount: result.deleted,
      fullTableSnapshot: true,
      snapshotReason: 'pre-clear',
      snapshotRows,
    });
    return { success: true, ...result, snapshotId };
  } catch (e: any) {
    return {
      success: false,
      error: 'CLEAR_FAILED',
      message: String(e?.message ?? e),
    };
  }
}

/**
 * Export JCR data. Read-only — no audit entry.
 */
export async function jcrExport(args: {
  year?: number;
  format?: 'json' | 'csv';
  filters?: StructuredFilter[];
  filterLogic?: FilterLogic;
}): Promise<any> {
  try {
    const { default: store } = await import('../../../../data/JCRStore');
    const result = await store.exportData(args);
    return { success: true, ...result };
  } catch (e: any) {
    return {
      success: false,
      error: 'EXPORT_FAILED',
      message: String(e?.message ?? e),
    };
  }
}

/**
 * Dry-run import: classify rows into insert/update/noop/older-overwrite.
 * Stores the rows + report under a planToken (TTL 10 min) so a subsequent
 * jcrImportRows call can re-use them without re-parsing / re-classifying.
 */
export async function jcrDryRun(
  args: { rows: Array<Record<string, unknown>> } & WriteContext,
): Promise<any> {
  try {
    const { default: store } = await import('../../../../data/JCRStore');
    const report = await store.dryRunImport(args.rows as any);
    const { savePlan } = await import('../../../../data/utils/planStore');
    const planToken = await savePlan({
      rows: args.rows,
      plan: report,
      agentId: args.agentId,
    });
    return { success: true, report, planToken };
  } catch (e: any) {
    return {
      success: false,
      error: 'DRY_RUN_FAILED',
      message: String(e?.message ?? e),
    };
  }
}

/**
 * Bulk import rows. Accepts either a planToken (re-uses rows saved by a prior
 * dry-run) or an explicit rows array. Snapshots the full table first
 * (pre-import) so the bulk operation can be rolled back via restore-snapshot.
 */
export async function jcrImportRows(
  args: { planToken?: string; rows?: Array<Record<string, unknown>> } & WriteContext,
): Promise<any> {
  try {
    let rows = args.rows;
    if (args.planToken) {
      const { getPlan } = await import('../../../../data/utils/planStore');
      const plan = await getPlan(args.planToken);
      if (!plan) {
        return {
          success: false,
          error: 'PLAN_EXPIRED',
          message: 'planToken not found or expired',
        };
      }
      rows = plan.rows;
    }
    if (!rows) {
      return {
        success: false,
        error: 'NO_ROWS',
        message: 'Either planToken or rows required',
      };
    }

    const { default: store } = await import('../../../../data/JCRStore');
    const result = await store.importRows(rows as any);
    const { writeAuditAndSnapshot } = await import(
      '../../../../data/utils/audit'
    );
    const { snapshotId } = await writeAuditAndSnapshot({
      ctx: args,
      tableName: TABLE,
      operation: 'import',
      recordKey: null,
      affectedCount: result.inserted,
      fullTableSnapshot: true,
      snapshotReason: 'pre-import',
    });
    return { success: true, ...result, snapshotId };
  } catch (e: any) {
    return {
      success: false,
      error: 'IMPORT_FAILED',
      message: String(e?.message ?? e),
    };
  }
}

function pickKey(record: Record<string, unknown>): Record<string, unknown> {
  return { jcr_year: record.jcr_year, journal_name: record.journal_name };
}
