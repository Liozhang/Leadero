/**
 * Datasource write / mutation tool definitions.
 *
 * Covers JCR / CASS / Warning (CRUD + clear + export + dry-run + import-rows
 * each), Bealls (per-table CRUD for journals / publishers / metrics +
 * clear-all + export + dry-run + import-rows), plus audit (list-audit-log +
 * restore-snapshot).
 *
 * Handlers live in ../atomic/datasource/write-*.ts and ../atomic/datasource/
 * audit.ts; query handlers (jcrQuery / cassQuery / warningQuery / beallsQuery)
 * are shared with the read-side definitions file and are NOT re-listed here.
 *
 * @module core/tool/builtin/definitions/datasource-write
 */

import type { ToolConfig, ToolParameter } from "../../../../types/tool";

const now = Date.now();

/**
 * Build a ToolConfig for a datasource write/audit tool.
 * `category` is fixed to "datasource-write" so preset whitelists / i18n can
 * scope this group cleanly.
 */
const T = (
  id: string,
  name: string,
  description: string,
  handler: string,
  parameters: ToolParameter[],
): ToolConfig => ({
  id,
  name,
  description,
  category: "datasource-write",
  parameters,
  handler,
  isPreset: true,
  createdAt: now,
  updatedAt: now,
});

// --- Reusable parameter blocks -------------------------------------------

const recordParam: ToolParameter = {
  name: "record",
  type: "object",
  description: "Record fields (varies by datasource)",
  required: true,
};

const keyParam: ToolParameter = {
  name: "key",
  type: "object",
  description: "Composite key identifying the record",
  required: true,
};

const changesParam: ToolParameter = {
  name: "changes",
  type: "object",
  description: "Fields to update",
  required: true,
};

// C-1: raw SQL `whereClause` replaced by structured filters — field names are
// validated against the target table's real columns and all values are bound
// parameters. `items` documents the element shape for the LLM.
const filtersParam: ToolParameter = {
  name: "filters",
  type: "array",
  description:
    "Structured row filters: [{field, op, value}] — op is one of eq/ne/gt/lt/ge/le/like/in; in takes an array value. Omit for whole table.",
  required: false,
  items: {
    field: "string (a real column of the table)",
    op: "eq | ne | gt | lt | ge | le | like | in",
    value: "string | number | (string|number)[] for op=in",
  },
};
const filterLogicParam: ToolParameter = {
  name: "filterLogic",
  type: "string",
  description: "How to combine filters: and (default) or or",
  required: false,
  enum: ["and", "or"],
};

const planTokenParam: ToolParameter = {
  name: "planToken",
  type: "string",
  description: "Token from dry-run; reuse plan without re-parsing",
  required: false,
};

const rowsParam: ToolParameter = {
  name: "rows",
  type: "array",
  description: "Rows to import",
  required: false,
};

// --- Tool definitions ----------------------------------------------------

const definitions: ToolConfig[] = [
  // --- JCR (6 + 1 dry-run) ---
  T("jcr-insert", "JCR Insert", "Insert a JCR impact factor record", "jcrInsert", [recordParam]),
  T("jcr-update", "JCR Update", "Update a JCR record by key", "jcrUpdate", [keyParam, changesParam]),
  T("jcr-delete", "JCR Delete", "Delete a JCR record by key", "jcrDelete", [keyParam]),
  T("jcr-clear", "JCR Clear", "Clear JCR rows (structured filters optional)", "jcrClear", [filtersParam, filterLogicParam]),
  T("jcr-export", "JCR Export", "Export JCR data as JSON/CSV", "jcrExport", [filtersParam, filterLogicParam]),
  T("jcr-import-rows", "JCR Import Rows", "Bulk insert (requires planToken or rows)", "jcrImportRows", [
    planTokenParam,
    rowsParam,
  ]),
  T("jcr-dry-run", "JCR Dry-Run", "Classify rows + return planToken", "jcrDryRun", [rowsParam]),

  // --- CASS (6 + 1 dry-run) ---
  T("cass-insert", "CASS Insert", "Insert a CASS quartile record", "cassInsert", [recordParam]),
  T("cass-update", "CASS Update", "Update a CASS record by key", "cassUpdate", [keyParam, changesParam]),
  T("cass-delete", "CASS Delete", "Delete a CASS record by key", "cassDelete", [keyParam]),
  T("cass-clear", "CASS Clear", "Clear CASS rows", "cassClear", [filtersParam, filterLogicParam]),
  T("cass-export", "CASS Export", "Export CASS data", "cassExport", [filtersParam, filterLogicParam]),
  T("cass-import-rows", "CASS Import Rows", "Bulk insert", "cassImportRows", [planTokenParam, rowsParam]),
  T("cass-dry-run", "CASS Dry-Run", "Classify rows + return planToken", "cassDryRun", [rowsParam]),

  // --- Warning (6 + 1 dry-run) ---
  T("warning-insert", "Warning Insert", "Insert warning list record", "warningInsert", [recordParam]),
  T("warning-update", "Warning Update", "Update warning record", "warningUpdate", [keyParam, changesParam]),
  T("warning-delete", "Warning Delete", "Delete warning record", "warningDelete", [keyParam]),
  T("warning-clear", "Warning Clear", "Clear warning rows", "warningClear", [filtersParam, filterLogicParam]),
  T("warning-export", "Warning Export", "Export warning data", "warningExport", [filtersParam, filterLogicParam]),
  T("warning-import-rows", "Warning Import Rows", "Bulk insert", "warningImportRows", [planTokenParam, rowsParam]),
  T("warning-dry-run", "Warning Dry-Run", "Classify rows + return planToken", "warningDryRun", [rowsParam]),

  // --- Bealls (12 CRUD + 1 clear-all + 1 export + 1 dry-run + 1 import = 16) ---
  T("bealls-journals-insert", "Bealls Journals Insert", "Insert predatory journal", "beallsJournalsInsert", [recordParam]),
  T("bealls-journals-update", "Bealls Journals Update", "Update predatory journal", "beallsJournalsUpdate", [keyParam, changesParam]),
  T("bealls-journals-delete", "Bealls Journals Delete", "Delete predatory journal", "beallsJournalsDelete", [keyParam]),
  T("bealls-journals-clear", "Bealls Journals Clear", "Clear predatory journals", "beallsJournalsClear", [filtersParam, filterLogicParam]),
  T("bealls-publishers-insert", "Bealls Publishers Insert", "Insert predatory publisher", "beallsPublishersInsert", [recordParam]),
  T("bealls-publishers-update", "Bealls Publishers Update", "Update predatory publisher", "beallsPublishersUpdate", [keyParam, changesParam]),
  T("bealls-publishers-delete", "Bealls Publishers Delete", "Delete predatory publisher", "beallsPublishersDelete", [keyParam]),
  T("bealls-publishers-clear", "Bealls Publishers Clear", "Clear predatory publishers", "beallsPublishersClear", [filtersParam, filterLogicParam]),
  T("bealls-metrics-insert", "Bealls Metrics Insert", "Insert misleading metric", "beallsMetricsInsert", [recordParam]),
  T("bealls-metrics-update", "Bealls Metrics Update", "Update misleading metric", "beallsMetricsUpdate", [keyParam, changesParam]),
  T("bealls-metrics-delete", "Bealls Metrics Delete", "Delete misleading metric", "beallsMetricsDelete", [keyParam]),
  T("bealls-metrics-clear", "Bealls Metrics Clear", "Clear misleading metrics", "beallsMetricsClear", [filtersParam, filterLogicParam]),
  T("bealls-clear-all", "Bealls Clear All", "Clear all three Bealls tables (DANGEROUS)", "beallsClearAll", [
    {
      name: "journalsFilters",
      type: "array",
      description: "Structured filters for the journals table (omit to clear it fully)",
      required: false,
      items: filtersParam.items,
    },
    {
      name: "publishersFilters",
      type: "array",
      description: "Structured filters for the publishers table (omit to clear it fully)",
      required: false,
      items: filtersParam.items,
    },
    {
      name: "metricsFilters",
      type: "array",
      description: "Structured filters for the metrics table (omit to clear it fully)",
      required: false,
      items: filtersParam.items,
    },
    filterLogicParam,
  ]),
  T("bealls-export", "Bealls Export", "Export Bealls data (one or all tables)", "beallsExport", [
    {
      name: "table",
      type: "string",
      description: "Target Bealls table (omit to export all three)",
      required: false,
      enum: ["journals", "publishers", "metrics"],
    },
    filtersParam,
    filterLogicParam,
  ]),
  T("bealls-dry-run", "Bealls Dry-Run", "Classify rows for a specific table + return planToken", "beallsDryRun", [
    {
      name: "table",
      type: "string",
      description: "Target Bealls table for this dry-run",
      required: true,
      enum: ["journals", "publishers", "metrics"],
    },
    rowsParam,
  ]),
  T("bealls-import-rows", "Bealls Import Rows", "Bulk insert (4 buckets: standalone/publishers/hijacked/misleading)", "beallsImportRows", [planTokenParam, rowsParam]),

  // --- Audit / Restore (2) ---
  T("list-audit-log", "List Audit Log", "Query audit log entries", "listAuditLog", [
    { name: "tableName", type: "string", description: "Filter by table name (optional)", required: false },
    { name: "operation", type: "string", description: "Filter by operation (insert/update/delete/clear/import)", required: false },
    { name: "limit", type: "number", description: "Max rows to return (default 100)", required: false },
  ]),
  T("restore-snapshot", "Restore Snapshot", "Restore rows from a prior snapshot", "restoreSnapshot", [
    { name: "snapshotId", type: "number", description: "Snapshot ID from audit log", required: true },
  ]),
];

export default definitions;
