/**
 * WarningListStore — Query API for international journal warning list data.
 *
 * Provides lookup by journal name (normalized uppercase exact match).
 * Returns warning records across all years (2020-2025).
 *
 * @module core/data/WarningListStore
 */

import { SAFE_BATCH_SIZE as BATCH_SIZE } from "../../utils/constants";

import { queryPlain } from "./queryPlain";
import {
  insertRecord,
  updateRecord,
  deleteRecord,
  dryRunImport as dryRunImportUtil,
  importRows as importRowsUtil,
  clearTable,
  type InsertResult,
  type UpdateResult,
  type DeleteResult,
  type ConflictReport,
} from "./utils/crud";

/** Warning record returned from database */
export interface WarningRecord {
  id: number;
  journal_name: string;
  warning_year: number;
  warning_level: string | null;
  warning_level_en: string | null;
  warning_reason: string | null;
  warning_reason_en: string | null;
}

/**
 * Normalize journal name: trim, collapse whitespace, uppercase.
 */
function normalizeJournalName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toUpperCase();
}

class WarningListStore {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
  }

  /**
   * Lookup all warning records for a journal across all years.
   */
  async lookup(journalName: string): Promise<WarningRecord[]> {
    if (!journalName) return [];
    const normalized = normalizeJournalName(journalName);

    try {
      const rows = await queryPlain(
        `SELECT * FROM leadero_journal_warnings WHERE journal_name = ?`,
        [normalized],
      );
      return rows?.map(row => ({
        id: row.id,
        journal_name: row.journal_name,
        warning_year: row.warning_year,
        warning_level: row.warning_level ?? null,
        warning_level_en: row.warning_level_en ?? null,
        warning_reason: row.warning_reason ?? null,
        warning_reason_en: row.warning_reason_en ?? null,
      })) ?? [];
    } catch {
      return [];
    }
  }

  /**
   * Check if a journal has any warning record.
   */
  async isWarning(journalName: string): Promise<boolean> {
    if (!journalName) return false;
    const normalized = normalizeJournalName(journalName);

    try {
      const rows = await queryPlain(
        `SELECT 1 AS found FROM leadero_journal_warnings WHERE journal_name = ? LIMIT 1`,
        [normalized],
      );
      return rows?.length > 0;
    } catch {
      return false;
    }
  }

  /**
   * Batch lookup warnings by journal names. Used for prefetching.
   * Returns Map<normalizedUppercaseName, WarningRecord> (latest year per journal).
   */
  async batchLookupWarnings(names: string[]): Promise<Map<string, WarningRecord>> {
    if (names.length === 0) return new Map();

    const result = new Map<string, WarningRecord>();
    const uniqueUpper = [...new Set(names.map(n => normalizeJournalName(n)))];

    for (let i = 0; i < uniqueUpper.length; i += BATCH_SIZE) {
      const batch = uniqueUpper.slice(i, i + BATCH_SIZE);
      const placeholders = batch.map(() => '?').join(',');
      const rows = await queryPlain(
        `SELECT * FROM leadero_journal_warnings
         WHERE journal_name IN (${placeholders})
         ORDER BY warning_year DESC`,
        [...batch],
      );
      for (const row of rows) {
        if (row.journal_name && !result.has(row.journal_name.toUpperCase())) {
          result.set(row.journal_name.toUpperCase(), {
            id: row.id,
            journal_name: row.journal_name,
            warning_year: row.warning_year,
            warning_level: row.warning_level ?? null,
            warning_level_en: row.warning_level_en ?? null,
            warning_reason: row.warning_reason ?? null,
            warning_reason_en: row.warning_reason_en ?? null,
          });
        }
      }
    }

    return result;
  }

  /**
   * Get the total number of warning records.
   */
  async getCount(): Promise<number> {
    try {
      const rows = await queryPlain(
        `SELECT COUNT(*) AS cnt FROM leadero_journal_warnings`
      );
      return rows?.[0]?.cnt ?? 0;
    } catch {
      return 0;
    }
  }

  /** Insert a single record. Returns inserted or already-exists. */
  async insert(
    record: Partial<WarningRecord> & Pick<WarningRecord, 'journal_name' | 'warning_year'>,
  ): Promise<InsertResult> {
    return insertRecord({
      tableName: 'leadero_journal_warnings',
      columns: [
        'journal_name', 'warning_year',
        'warning_level', 'warning_level_en',
        'warning_reason', 'warning_reason_en',
      ],
      record,
      keyColumns: ['journal_name', 'warning_year'],
      yearColumn: 'warning_year',
    });
  }

  /** Update by composite key. */
  async updateByKey(
    key: { journal_name: string; warning_year: number },
    changes: Partial<WarningRecord>,
  ): Promise<UpdateResult> {
    return updateRecord({
      tableName: 'leadero_journal_warnings',
      keyColumns: ['journal_name', 'warning_year'],
      keyValues: [key.journal_name, key.warning_year],
      changes,
      yearColumn: 'warning_year',
    });
  }

  /** Delete by composite key. */
  async deleteByKey(key: { journal_name: string; warning_year: number }): Promise<DeleteResult> {
    return deleteRecord({
      tableName: 'leadero_journal_warnings',
      keyColumns: ['journal_name', 'warning_year'],
      keyValues: [key.journal_name, key.warning_year],
    });
  }

  /** Clear rows. Pass whereClause to scope; omit to clear entire table. */
  async clear(whereClause?: string): Promise<{ deleted: number }> {
    return clearTable('leadero_journal_warnings', whereClause);
  }

  /** Export current data. Returns JSON or CSV string. */
  async exportData(opts?: {
    year?: number;
    format?: 'json' | 'csv';
    whereClause?: string;
  }): Promise<{
    format: 'json' | 'csv';
    year?: number;
    count: number;
    content: string;
    columns: string[];
  }> {
    const format = opts?.format ?? 'json';
    const where = opts?.whereClause ?? (opts?.year ? `warning_year = ${opts.year}` : '');
    const sql = where
      ? `SELECT * FROM leadero_journal_warnings WHERE ${where}`
      : `SELECT * FROM leadero_journal_warnings`;
    const rows = await queryPlain(sql);

    if (format === 'json') {
      return {
        format: 'json',
        year: opts?.year,
        count: rows.length,
        content: JSON.stringify({ year: opts?.year, data: rows }),
        columns: Object.keys(rows[0] ?? {}),
      };
    }
    // CSV
    const columns = Object.keys(rows[0] ?? {});
    const header = columns.join(',');
    const lines = rows.map((r) => columns.map((c) => csvEscape(r[c])).join(','));
    return {
      format: 'csv',
      year: opts?.year,
      count: rows.length,
      content: [header, ...lines].join('\n'),
      columns,
    };
  }

  /** Dry-run import: classify rows into insert/update/noop/older-overwrite. */
  async dryRunImport(rows: Array<Partial<WarningRecord>>): Promise<ConflictReport> {
    return dryRunImportUtil({
      tableName: 'leadero_journal_warnings',
      keyColumns: ['journal_name', 'warning_year'],
      yearColumn: 'warning_year',
      rows: rows as Array<Record<string, unknown>>,
    });
  }

  /** Bulk import rows. Replaces the old importData signature. */
  async importRows(
    rows: Array<Partial<WarningRecord>>,
  ): Promise<{ inserted: number; updated: number; skipped: number }> {
    return importRowsUtil({
      tableName: 'leadero_journal_warnings',
      columns: [
        'journal_name', 'warning_year',
        'warning_level', 'warning_level_en',
        'warning_reason', 'warning_reason_en',
      ],
      rows: rows as Array<Record<string, unknown>>,
      mode: 'insert-or-ignore',
    });
  }
}

/** CSV escape helper: quote/escape per RFC 4180 when value contains comma, quote, or newline. */
function csvEscape(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export default new WarningListStore();
