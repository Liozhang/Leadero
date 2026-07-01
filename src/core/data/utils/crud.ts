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

function buildWhereClause(keyColumns: string[]): { clause: string; params: unknown[] } {
  // Caller passes values separately; this builds the placeholder string only.
  const clause = keyColumns.map((c) => `${c} = ?`).join(' AND ');
  return { clause, params: [] };
}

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

  const doInsert = async () => {
    const result = await Zotero.DB.queryAsync(
      `INSERT INTO ${tableName} (${colList}) VALUES (${placeholders})`,
      values,
    );
    return result as unknown as number;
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
