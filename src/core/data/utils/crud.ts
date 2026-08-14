/**
 * Generic CRUD utilities for Leadero datasource tables.
 *
 * All functions accept an optional `tx` (Zotero transaction) — when passed,
 * the operation participates in the caller's transaction; when omitted,
 * a fresh transaction is created.
 *
 * IN-clause batching (SQLite ≤ 999 params) is handled internally; callers
 * pass arbitrary-length arrays without chunking.
 *
 * @module core/data/utils/crud
 */

import { queryPlain } from "../queryPlain";

const SAFE_BATCH_SIZE = 900;

// --- Result types ---

export interface InsertResult {
  status: 'inserted' | 'already-exists';
  id?: number;
  existingId?: number;
}

export interface UpdateResult {
  status: 'updated' | 'noop' | 'not-found' | 'older-overwrite-warning';
  before?: Record<string, unknown>;
}

export interface DeleteResult {
  status: 'deleted' | 'not-found';
  before?: Record<string, unknown>;
}

export interface ConflictReport {
  insertCount: number;
  updateCount: number;
  noopCount: number;
  olderOverwrites: Array<{ existing: Record<string, unknown>; incoming: Record<string, unknown> }>;
}

// --- Helpers ---

async function queryByKey(
  tableName: string,
  keyColumns: string[],
  keyValues: unknown[],
): Promise<Record<string, unknown> | null> {
  const where = keyColumns.map((c) => `${c} = ?`).join(' AND ');
  const rows = await queryPlain(
    `SELECT * FROM ${tableName} WHERE ${where} LIMIT 1`,
    keyValues,
  );
  return rows[0] ?? null;
}

// --- insertRecord ---

export async function insertRecord(opts: {
  tableName: string;
  columns: string[];
  record: Record<string, unknown>;
  keyColumns: string[];
  yearColumn?: string;
}, tx?: any): Promise<InsertResult> {
  const { tableName, columns, record, keyColumns } = opts;
  if (keyColumns.length === 0) {
    throw new Error('insertRecord: keyColumns required');
  }

  const keyValues = keyColumns.map((c) => record[c]);
  const existing = await queryByKey(tableName, keyColumns, keyValues);
  if (existing) {
    return { status: 'already-exists', existingId: existing.id as number };
  }

  const colList = columns.join(', ');
  const placeholders = columns.map(() => '?').join(', ');
  const values = columns.map((c) => record[c] ?? null);

  // Zotero.DB.queryAsync(INSERT) does NOT return lastInsertRowID reliably
  // (returns undefined across Zotero 7/8/9). Must explicitly SELECT last_insert_rowid()
  // within the same transaction to obtain the new row's id.
  const doInsert = async (): Promise<number> => {
    await Zotero.DB.queryAsync(
      `INSERT INTO ${tableName} (${colList}) VALUES (${placeholders})`,
      values,
    );
    const row = await Zotero.DB.queryAsync(`SELECT last_insert_rowid() AS id`);
    return Number(row[0]?.id ?? 0);
  };

  let newId: number;
  if (tx) {
    newId = await doInsert();
  } else {
    newId = await Zotero.DB.executeTransaction(doInsert);
  }

  return { status: 'inserted', id: newId };
}

// --- updateRecord ---

export async function updateRecord(opts: {
  tableName: string;
  keyColumns: string[];
  keyValues: unknown[];
  changes: Record<string, unknown>;
  yearColumn?: string;
}, tx?: any): Promise<UpdateResult> {
  const { tableName, keyColumns, keyValues, changes } = opts;

  const existing = await queryByKey(tableName, keyColumns, keyValues);
  if (!existing) {
    return { status: 'not-found' };
  }

  // noop detection: every change value matches existing value
  let allSame = true;
  for (const [col, val] of Object.entries(changes)) {
    if (existing[col] !== val) {
      allSame = false;
      break;
    }
  }
  if (allSame && Object.keys(changes).length > 0) {
    return { status: 'noop', before: existing };
  }

  const setClause = Object.keys(changes)
    .map((c) => `${c} = ?`)
    .join(', ');
  const setValues = Object.values(changes);
  const whereClause = keyColumns.map((c) => `${c} = ?`).join(' AND ');

  const doUpdate = async () => {
    await Zotero.DB.queryAsync(
      `UPDATE ${tableName} SET ${setClause} WHERE ${whereClause}`,
      [...setValues, ...keyValues],
    );
  };

  if (tx) {
    await doUpdate();
  } else {
    await Zotero.DB.executeTransaction(doUpdate);
  }

  return { status: 'updated', before: existing };
}

// --- deleteRecord ---

export async function deleteRecord(opts: {
  tableName: string;
  keyColumns: string[];
  keyValues: unknown[];
}, tx?: any): Promise<DeleteResult> {
  const { tableName, keyColumns, keyValues } = opts;

  const existing = await queryByKey(tableName, keyColumns, keyValues);
  if (!existing) {
    return { status: 'not-found' };
  }

  const whereClause = keyColumns.map((c) => `${c} = ?`).join(' AND ');
  const doDelete = async () => {
    await Zotero.DB.queryAsync(
      `DELETE FROM ${tableName} WHERE ${whereClause}`,
      keyValues,
    );
  };

  if (tx) {
    await doDelete();
  } else {
    await Zotero.DB.executeTransaction(doDelete);
  }

  return { status: 'deleted', before: existing };
}

// --- dryRunImport ---

/**
 * Classify incoming rows against existing data into 4 buckets.
 *
 * - insertCount: key not in DB → would INSERT
 * - updateCount: key in DB, content differs, year >= existing → would UPDATE
 * - noopCount: key in DB, content identical → would skip
 * - olderOverwrites[]: key in DB but incoming year < existing year → dangerous, must ask user
 *
 * IN-clause batching: rows split internally into chunks of SAFE_BATCH_SIZE
 * per keyColumn to avoid SQLite's 999-param limit.
 *
 * Note: SQLite row-value IN syntax `(c1, c2) IN ((?,?),...)` requires SQLite 3.15+.
 */
export async function dryRunImport(opts: {
  tableName: string;
  keyColumns: string[];
  yearColumn?: string;
  rows: Array<Record<string, unknown>>;
}): Promise<ConflictReport> {
  const { tableName, keyColumns, yearColumn, rows } = opts;
  if (rows.length === 0) {
    return { insertCount: 0, updateCount: 0, noopCount: 0, olderOverwrites: [] };
  }

  // Index existing rows by composite key string (joined with NUL to avoid key collision)
  const existingByKey = new Map<string, Record<string, unknown>>();
  for (let i = 0; i < rows.length; i += SAFE_BATCH_SIZE) {
    const batch = rows.slice(i, i + SAFE_BATCH_SIZE);
    // Composite row-value IN: SELECT * WHERE (k1, k2) IN ((?,?),...)
    const placeholders = batch
      .map(() => `(${keyColumns.map(() => '?').join(', ')})`)
      .join(', ');
    const params: unknown[] = [];
    for (const r of batch) {
      for (const c of keyColumns) params.push(r[c]);
    }
    const keyCols = keyColumns.join(', ');
    const matched = await queryPlain(
      `SELECT * FROM ${tableName} WHERE (${keyCols}) IN (${placeholders})`,
      params,
    );
    for (const row of matched) {
      const k = keyColumns.map((c) => String(row[c])).join('\u0000');
      existingByKey.set(k, row);
    }
  }

  const report: ConflictReport = {
    insertCount: 0,
    updateCount: 0,
    noopCount: 0,
    olderOverwrites: [],
  };

  for (const incoming of rows) {
    const k = keyColumns.map((c) => String(incoming[c])).join('\u0000');
    const existing = existingByKey.get(k);
    if (!existing) {
      report.insertCount += 1;
      continue;
    }

    // Older-overwrite: incoming year < existing year (same business key, different year row)
    if (yearColumn) {
      const existingYear = Number(existing[yearColumn]);
      const incomingYear = Number(incoming[yearColumn]);
      // Same keyColumns but yearColumn differs → would create new row (insert), not overwrite.
      // Older-overwrite only applies when yearColumn is NOT in keyColumns
      // (i.e., key is ISSN only, yearColumn is data column).
      if (!keyColumns.includes(yearColumn) && incomingYear < existingYear) {
        report.olderOverwrites.push({ existing, incoming });
        continue;
      }
    }

    // Content comparison: every column of incoming row
    let allSame = true;
    for (const col of Object.keys(incoming)) {
      if (incoming[col] !== existing[col]) {
        allSame = false;
        break;
      }
    }
    if (allSame) {
      report.noopCount += 1;
    } else {
      report.updateCount += 1;
    }
  }

  return report;
}

// --- importRows ---

/**
 * Bulk-insert rows atomically. IN-clause 999 limit handled by chunking
 * based on columnCount.
 *
 * Modes:
 *   - 'insert-or-ignore': INSERT OR IGNORE, skip conflicts
 *   - 'upsert': INSERT ... ON CONFLICT(...) DO UPDATE (requires UNIQUE constraint)
 *
 * Failure rolls back all rows in this call.
 */
export async function importRows(opts: {
  tableName: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  mode: 'insert-or-ignore' | 'upsert';
  conflictColumns?: string[]; // required for 'upsert'
}, tx?: any): Promise<{ inserted: number; updated: number; skipped: number }> {
  const { tableName, columns, rows, mode } = opts;
  if (rows.length === 0) {
    return { inserted: 0, updated: 0, skipped: 0 };
  }

  // Chunk size: ensure columnCount * chunkSize ≤ SAFE_BATCH_SIZE
  const chunkSize = Math.max(1, Math.floor(SAFE_BATCH_SIZE / columns.length));
  const colList = columns.join(', ');

  const doImport = async () => {
    let inserted = 0;
    const updated = 0;
    let skipped = 0;

    for (let i = 0; i < rows.length; i += chunkSize) {
      const batch = rows.slice(i, i + chunkSize);
      const placeholders = batch
        .map(() => `(${columns.map(() => '?').join(', ')})`)
        .join(', ');
      const params: unknown[] = [];
      for (const r of batch) {
        for (const c of columns) params.push(r[c] ?? null);
      }

      let sql: string;
      if (mode === 'insert-or-ignore') {
        sql = `INSERT OR IGNORE INTO ${tableName} (${colList}) VALUES ${placeholders}`;
      } else if (mode === 'upsert') {
        const conflictCols = (opts.conflictColumns ?? columns).join(', ');
        const updateSet = columns
          .filter((c) => !(opts.conflictColumns ?? columns).includes(c))
          .map((c) => `${c} = excluded.${c}`)
          .join(', ');
        sql = `INSERT INTO ${tableName} (${colList}) VALUES ${placeholders}
               ON CONFLICT(${conflictCols}) DO UPDATE SET ${updateSet}`;
      } else {
        throw new Error(`importRows: unknown mode ${mode}`);
      }

      // Count rows in this table BEFORE the insert (within same tx) so we can
      // compute the actual delta after. SQLite changes() is unreliable across
      // Zotero's wrapped connection (returns wrong counts in some tx contexts).
      const beforeRow = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS c FROM ${tableName}`
      );
      const beforeCount = Number(beforeRow[0]?.c ?? 0);

      await Zotero.DB.queryAsync(sql, params);

      const afterRow = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS c FROM ${tableName}`
      );
      const afterCount = Number(afterRow[0]?.c ?? 0);
      const delta = Math.max(0, afterCount - beforeCount);
      inserted += delta;
      skipped += batch.length - delta;
    }

    return { inserted, updated, skipped };
  };

  if (tx) {
    return doImport();
  }
  return Zotero.DB.executeTransaction(doImport);
}

// --- clearTable ---

/**
 * Clear rows from a table. Caller is responsible for taking a snapshot first
 * (writeSnapshot) and writing audit log after — this function only does the DELETE.
 *
 * C-1: scoping is a BuiltWhere (bound parameters) produced by utils/filters —
 * raw SQL strings are no longer accepted on this path.
 *
 * @param where Optional bound WHERE fragment. Use undefined to clear the
 *   entire table.
 */
export async function clearTable(
  tableName: string,
  where?: { sql: string; params: (string | number)[] } | null,
  tx?: any,
): Promise<{ deleted: number }> {
  const whereSql = where ? `WHERE ${where.sql}` : '';
  const params = where?.params ?? [];

  const doClear = async () => {
    // Count rows before delete. SQLite changes() is unreliable across
    // Zotero's wrapped connection, so we compute the delta explicitly.
    const beforeRow = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS c FROM ${tableName} ${whereSql}`,
      params,
    );
    const beforeCount = Number(beforeRow[0]?.c ?? 0);

    await Zotero.DB.queryAsync(`DELETE FROM ${tableName} ${whereSql}`, params);

    return { deleted: beforeCount };
  };

  if (tx) {
    return doClear();
  }
  return Zotero.DB.executeTransaction(doClear);
}
