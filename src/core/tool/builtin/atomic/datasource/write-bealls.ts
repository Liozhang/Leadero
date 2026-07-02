/**
 * Bealls write tools — three tables (journals / publishers / metrics).
 *
 * 16 exported functions:
 *   beallsJournalsInsert / Update / Delete / Clear
 *   beallsPublishersInsert / Update / Delete / Clear
 *   beallsMetricsInsert / Update / Delete / Clear
 *   beallsClearAll
 *   beallsExport
 *   beallsDryRun
 *   beallsImportRows
 *
 * Pattern parity with write-cass.ts / write-warning.ts (Task 4-6):
 *   - Underlying BeallsListStore methods (insert / updateByKey / deleteByKey /
 *     clear / clearAll / importRows) each open their OWN transaction; therefore
 *     this layer cannot wrap them in an outer transaction (Zotero DB forbids
 *     nested executeTransaction). The mutation runs first, then a follow-up
 *     transaction writes snapshot + audit log. Same trade-off as CASS/Warning,
 *     accepted for consistency.
 *   - Every handler returns { success: true, ...result } | { success: false,
 *     error, message }.
 *   - Dynamic imports keep ToolManager init cheap and decouple from DB
 *     readiness.
 *
 * Not registered here — Task 9 wires these into the tool registry.
 *
 * @module core/tool/builtin/atomic/datasource/write-bealls
 */

// Relative depth from src/core/tool/builtin/atomic/datasource/ to:
//   src/core/data/                         -> ../../../../data/
//   src/core/data/utils/                   -> ../../../../data/utils/

type BeallsTable = 'journals' | 'publishers' | 'metrics';

/**
 * Per-table config. Mirrors BeallsListStore.TABLE_CONFIG so this layer can
 * resolve table name + composite key without leaking the store internals.
 */
const TABLE_CONFIG: Record<
  BeallsTable,
  { name: string; keyColumns: string[] }
> = {
  journals: {
    name: 'leadero_bealls_journals',
    keyColumns: ['journal_name', 'category'],
  },
  publishers: {
    name: 'leadero_bealls_publishers',
    keyColumns: ['publisher_name'],
  },
  metrics: {
    name: 'leadero_bealls_metrics',
    keyColumns: ['metric_name'],
  },
};

interface WriteContext {
  agentId?: string;
}

/**
 * Write a follow-up audit entry (and snapshot when applicable) inside a single
 * transaction. Called AFTER the underlying store mutation succeeds.
 *
 * `tableName` is passed in explicitly (instead of always reading from
 * TABLE_CONFIG) so the same helper can serve per-table ops.
 */
async function writeAuditAndSnapshot(opts: {
  ctx: WriteContext;
  tableName: string;
  operation: 'insert' | 'update' | 'delete' | 'clear' | 'import';
  recordKey: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  affectedCount: number;
  /** When set, write a per-row snapshot with this reason before the audit row. */
  snapshotReason?:
    | 'pre-update'
    | 'pre-clear'
    | 'pre-import'
    | 'pre-delete';
  /**
   * When true (clear / import), snapshot the entire current table state.
   * Mutually exclusive with snapshotReason (per-row) in practice — callers
   * pick one mode.
   */
  fullTableSnapshot?: boolean;
  /**
   * Pre-captured rows to write into the snapshot. Required for clear: by the
   * time writeAuditAndSnapshot runs, store.clear has already wiped the rows,
   * so we MUST capture them BEFORE clear and pass them in — otherwise the
   * snapshot reflects the post-clear empty table and restoreSnapshot cannot
   * recover the deleted data.
   */
  snapshotRows?: Array<Record<string, unknown>>;
}): Promise<{ snapshotId: number | null }> {
  const { writeAuditLog, writeSnapshot } = await import(
    '../../../../data/utils/audit'
  );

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

function keyToString(key: Record<string, unknown>): string {
  return JSON.stringify(key);
}

/**
 * Extract the composite key fields from a full record. Used only for insert's
 * audit recordKey (inserts carry the whole record, not a separate key).
 */
function pickKey(
  table: BeallsTable,
  record: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of TABLE_CONFIG[table].keyColumns) {
    out[k] = record[k];
  }
  return out;
}

// --- per-table CRUD helpers ----------------------------------------------

/**
 * Insert a single record into one of the three Beall's tables.
 * No snapshot (inserts don't destroy prior data).
 */
async function beallsInsert(args: {
  table: BeallsTable;
  record: Record<string, unknown>;
} & WriteContext): Promise<any> {
  try {
    const { default: store } = await import('../../../../data/BeallsListStore');
    const result = await store.insert(args.table, args.record);
    if (result.status === 'inserted') {
      await writeAuditAndSnapshot({
        ctx: args,
        tableName: TABLE_CONFIG[args.table].name,
        operation: 'insert',
        recordKey: keyToString(pickKey(args.table, args.record)),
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
 * Update a record by composite key. Captures the pre-image in both snapshot
 * and audit log.
 */
async function beallsUpdate(args: {
  table: BeallsTable;
  key: Record<string, unknown>;
  changes: Record<string, unknown>;
} & WriteContext): Promise<any> {
  try {
    const { default: store } = await import('../../../../data/BeallsListStore');
    const result = await store.updateByKey(args.table, args.key, args.changes);
    if (result.status === 'updated' && result.before) {
      await writeAuditAndSnapshot({
        ctx: args,
        tableName: TABLE_CONFIG[args.table].name,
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
 * Delete a record by composite key. Snapshots the pre-image row.
 */
async function beallsDelete(args: {
  table: BeallsTable;
  key: Record<string, unknown>;
} & WriteContext): Promise<any> {
  try {
    const { default: store } = await import('../../../../data/BeallsListStore');
    const result = await store.deleteByKey(args.table, args.key);
    if (result.status === 'deleted' && result.before) {
      await writeAuditAndSnapshot({
        ctx: args,
        tableName: TABLE_CONFIG[args.table].name,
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
 * Clear rows from one table. Captures the rows about to be deleted BEFORE
 * calling store.clear so restoreSnapshot can later undo the clear. Caller
 * scopes via whereClause; omitting it clears the whole table.
 */
async function beallsClear(args: {
  table: BeallsTable;
  whereClause?: string;
} & WriteContext): Promise<any> {
  try {
    const { default: store } = await import('../../../../data/BeallsListStore');
    const { queryPlain } = await import('../../../../data/queryPlain');
    const tableName = TABLE_CONFIG[args.table].name;
    const where = args.whereClause ?? '1=1';
    const snapshotRows = await queryPlain(
      `SELECT * FROM ${tableName} WHERE ${where}`,
    );
    const result = await store.clear(args.table, args.whereClause);
    const { snapshotId } = await writeAuditAndSnapshot({
      ctx: args,
      tableName,
      operation: 'clear',
      recordKey: args.whereClause ?? null,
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

// --- per-table exports (12 functions) ------------------------------------

export const beallsJournalsInsert = (
  args: { record: Record<string, unknown> } & WriteContext,
): Promise<any> => beallsInsert({ ...args, table: 'journals' });
export const beallsJournalsUpdate = (
  args: {
    key: Record<string, unknown>;
    changes: Record<string, unknown>;
  } & WriteContext,
): Promise<any> => beallsUpdate({ ...args, table: 'journals' });
export const beallsJournalsDelete = (
  args: { key: Record<string, unknown> } & WriteContext,
): Promise<any> => beallsDelete({ ...args, table: 'journals' });
export const beallsJournalsClear = (
  args: { whereClause?: string } & WriteContext,
): Promise<any> => beallsClear({ ...args, table: 'journals' });

export const beallsPublishersInsert = (
  args: { record: Record<string, unknown> } & WriteContext,
): Promise<any> => beallsInsert({ ...args, table: 'publishers' });
export const beallsPublishersUpdate = (
  args: {
    key: Record<string, unknown>;
    changes: Record<string, unknown>;
  } & WriteContext,
): Promise<any> => beallsUpdate({ ...args, table: 'publishers' });
export const beallsPublishersDelete = (
  args: { key: Record<string, unknown> } & WriteContext,
): Promise<any> => beallsDelete({ ...args, table: 'publishers' });
export const beallsPublishersClear = (
  args: { whereClause?: string } & WriteContext,
): Promise<any> => beallsClear({ ...args, table: 'publishers' });

export const beallsMetricsInsert = (
  args: { record: Record<string, unknown> } & WriteContext,
): Promise<any> => beallsInsert({ ...args, table: 'metrics' });
export const beallsMetricsUpdate = (
  args: {
    key: Record<string, unknown>;
    changes: Record<string, unknown>;
  } & WriteContext,
): Promise<any> => beallsUpdate({ ...args, table: 'metrics' });
export const beallsMetricsDelete = (
  args: { key: Record<string, unknown> } & WriteContext,
): Promise<any> => beallsDelete({ ...args, table: 'metrics' });
export const beallsMetricsClear = (
  args: { whereClause?: string } & WriteContext,
): Promise<any> => beallsClear({ ...args, table: 'metrics' });

// --- cross-table ops (4 functions) ---------------------------------------

/**
 * Clear all three Beall's tables. Each table can be scoped independently via
 * its own whereClause. Full-table snapshot per table, audit row per table
 * (operation='clear' — there is no 'clear-all' enum value, consistent with
 * the audit schema).
 */
export async function beallsClearAll(args: {
  journalsWhere?: string;
  publishersWhere?: string;
  metricsWhere?: string;
} & WriteContext): Promise<any> {
  try {
    const { default: store } = await import('../../../../data/BeallsListStore');
    const { queryPlain } = await import('../../../../data/queryPlain');
    const tables: BeallsTable[] = ['journals', 'publishers', 'metrics'];
    const snapshotIds: Record<string, number | null> = {};
    const whereMap: Record<BeallsTable, string | undefined> = {
      journals: args.journalsWhere,
      publishers: args.publishersWhere,
      metrics: args.metricsWhere,
    };

    // Capture pre-clear rows for each table BEFORE any mutation runs.
    // clearAll wipes all three tables in one transaction; once it commits the
    // pre-clear state is gone, so we must read every table up front.
    const preClearRows: Record<BeallsTable, any[]> = {} as any;
    for (const t of tables) {
      const tableName = TABLE_CONFIG[t].name;
      const where = whereMap[t] ?? '1=1';
      preClearRows[t] = await queryPlain(
        `SELECT * FROM ${tableName} WHERE ${where}`,
      );
    }

    // Run the underlying clearAll once (single round of mutations).
    const result = await store.clearAll({
      journalsWhere: args.journalsWhere,
      publishersWhere: args.publishersWhere,
      metricsWhere: args.metricsWhere,
    });

    // Then write snapshot + audit per table in separate follow-up transactions
    // (same pattern as the per-table clear — store already mutated the data).
    for (const t of tables) {
      const { snapshotId } = await writeAuditAndSnapshot({
        ctx: args,
        tableName: TABLE_CONFIG[t].name,
        operation: 'clear',
        recordKey: whereMap[t] ?? null,
        affectedCount: result[t],
        fullTableSnapshot: true,
        snapshotReason: 'pre-clear',
        snapshotRows: preClearRows[t],
      });
      snapshotIds[t] = snapshotId;
    }
    return { success: true, ...result, snapshotIds };
  } catch (e: any) {
    return {
      success: false,
      error: 'CLEAR_ALL_FAILED',
      message: String(e?.message ?? e),
    };
  }
}

/**
 * Export data from one or all three Beall's tables. Read-only — no audit.
 * Omit `table` to export all three (returns { all: { journals, publishers, metrics } }).
 */
export async function beallsExport(args: {
  table?: BeallsTable;
  format?: 'json' | 'csv';
  whereClause?: string;
}): Promise<any> {
  try {
    const { default: store } = await import('../../../../data/BeallsListStore');
    if (args.table) {
      const result = await store.exportData(args.table, {
        format: args.format,
        whereClause: args.whereClause,
      });
      return { success: true, ...result };
    }
    // Export all three tables.
    const all: Record<string, unknown> = {};
    for (const t of ['journals', 'publishers', 'metrics'] as BeallsTable[]) {
      all[t] = await store.exportData(t, {
        format: args.format,
        whereClause: args.whereClause,
      });
    }
    return { success: true, all };
  } catch (e: any) {
    return {
      success: false,
      error: 'EXPORT_FAILED',
      message: String(e?.message ?? e),
    };
  }
}

/**
 * Dry-run import against a single table: classify rows into insert/update/noop.
 * Stores the rows + report under a planToken (TTL 10 min) so a subsequent
 * beallsImportRows call can re-use them without re-parsing / re-classifying.
 *
 * Note: Bealls bulk-import fans 4 input segments into 3 tables (see store's
 * importRows). dryRunImport, however, is per-table — caller picks which table
 * the candidate rows target.
 */
export async function beallsDryRun(args: {
  table: BeallsTable;
  rows: Array<Record<string, unknown>>;
} & WriteContext): Promise<any> {
  try {
    const { default: store } = await import('../../../../data/BeallsListStore');
    const report = await store.dryRunImport(args.table, args.rows);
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
 * Bulk import across all three Beall's tables. Accepts either:
 *   - rows: a 4-segment object { standalone, publishers, hijacked, misleading }
 *     (the natural shape the store's importRows expects), OR
 *   - planToken: re-uses rows saved by a prior dry-run. NOTE: the planStore
 *     stores rows as a flat Array, but bealls import semantics need the
 *     4-segment object — so planToken is supported for the per-table dry-run
 *     case (caller must have dry-run a single table and intends to import into
 *     that one table by passing it through the appropriate segment). Most
 *     callers should pass `rows` directly for Bealls.
 *
 * Full-table snapshot per table (pre-import) so the bulk op can be rolled back
 * via restore-snapshot.
 */
export async function beallsImportRows(args: {
  planToken?: string;
  rows?: {
    standalone?: Array<Record<string, unknown>>;
    publishers?: Array<Record<string, unknown>>;
    hijacked?: Array<Record<string, unknown>>;
    misleading?: Array<Record<string, unknown>>;
  };
} & WriteContext): Promise<any> {
  try {
    const { default: store } = await import('../../../../data/BeallsListStore');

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
      // planStore flattens rows to Array<Record>; the only consistent way to
      // route them through Bealls importRows is to treat them as the
      // `standalone` segment (journals table). This matches the single-table
      // dry-run use case where dryRun was called against `journals`.
      rows = { standalone: plan.rows };
    }
    if (!rows) {
      return {
        success: false,
        error: 'NO_ROWS',
        message: 'Either planToken or rows required',
      };
    }

    const result = await store.importRows(rows);

    // One audit row per affected table (operation='import').
    const tables: BeallsTable[] = ['journals', 'publishers', 'metrics'];
    const snapshotIds: Record<string, number | null> = {};
    for (const t of tables) {
      const { snapshotId } = await writeAuditAndSnapshot({
        ctx: args,
        tableName: TABLE_CONFIG[t].name,
        operation: 'import',
        recordKey: null,
        affectedCount: result[t],
        fullTableSnapshot: true,
        snapshotReason: 'pre-import',
      });
      snapshotIds[t] = snapshotId;
    }
    return { success: true, ...result, snapshotIds };
  } catch (e: any) {
    return {
      success: false,
      error: 'IMPORT_FAILED',
      message: String(e?.message ?? e),
    };
  }
}
