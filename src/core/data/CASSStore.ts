/**
 * CASSStore — Query API for CAS (Chinese Academy of Sciences) journal quartile data.
 *
 * Provides lookup by ISSN/eISSN (exact) and journal name.
 * Default queries use the latest available year.
 *
 * @module core/data/CASSStore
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

/** Minor category entry parsed from JSON */
export interface CASSMinorCategory {
  /** English subject name */
  n: string;
  /** Chinese subject name */
  nc: string;
  /** Quartile 1-4 */
  q: number;
  /** Rank within subject */
  r: number | null;
  /** Total journals in subject */
  t: number | null;
}

/** CASS record returned from database */
export interface CASSRecord {
  id: number;
  cass_year: number;
  journal_name: string;
  issn: string | null;
  eissn: string | null;
  is_review: boolean;
  is_oa: boolean;
  wos_category: string | null;
  major_category: string;
  major_category_en: string | null;
  major_quartile: number;
  major_rank: number | null;
  major_total: number | null;
  is_top: boolean;
  minor_categories: CASSMinorCategory[];
}

/** Compact data for batch prefetch (avoids parsing JSON for every item) */
export interface CASSQuartileInfo {
  quartile: number;
  category: string;
  categoryEn: string | null;
  isTop: boolean;
}

/**
 * Normalize ISSN: strip hyphens and whitespace, uppercase.
 */
function normalizeISSN(issn: string): string {
  return issn.replace(/[-\s]/g, "").toUpperCase();
}

/**
 * Normalize journal name: trim, collapse whitespace, uppercase.
 */
function normalizeJournalName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toUpperCase();
}

/**
 * Parse minor categories JSON string into typed array.
 */
function parseMinorCategories(json: string | null): CASSMinorCategory[] {
  if (!json) return [];
  try {
    const raw: Array<{n?: string; nc?: string; q?: number; r?: number; t?: number}> = JSON.parse(json);
    return raw.map(entry => ({
      n: entry.n ?? "",
      nc: entry.nc ?? "",
      q: entry.q ?? 0,
      r: entry.r ?? null,
      t: entry.t ?? null,
    }));
  } catch {
    return [];
  }
}

class CASSStore {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
  }

  /**
   * Get the latest CASS year available in the database.
   */
  async getLatestYear(): Promise<number | null> {
    try {
      const rows = await queryPlain(
        `SELECT MAX(cass_year) AS max_year FROM leadero_cass_quartiles`
      );
      return rows?.[0]?.max_year ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Combined lookup: ISSN → eISSN → journal name. Primary entry point.
   */
  async lookup(
    options: {
      issn?: string;
      eissn?: string;
      journalName?: string;
      year?: number;
    }
  ): Promise<CASSRecord | null> {
    const targetYear = options.year ?? await this.getLatestYear();
    if (!targetYear) return null;

    if (options.issn) {
      const normalized = normalizeISSN(options.issn);
      const rows = await queryPlain(
        `SELECT * FROM leadero_cass_quartiles
         WHERE cass_year = ? AND issn = ?
         LIMIT 1`,
        [targetYear, normalized],
      );
      if (rows?.[0]) return this.toRecord(rows[0]);
    }

    if (options.eissn) {
      const normalized = normalizeISSN(options.eissn);
      const rows = await queryPlain(
        `SELECT * FROM leadero_cass_quartiles
         WHERE cass_year = ? AND eissn = ?
         LIMIT 1`,
        [targetYear, normalized],
      );
      if (rows?.[0]) return this.toRecord(rows[0]);
    }

    if (options.journalName) {
      const normalized = normalizeJournalName(options.journalName);
      const rows = await queryPlain(
        `SELECT * FROM leadero_cass_quartiles
         WHERE cass_year = ? AND journal_name = ?
         LIMIT 1`,
        [targetYear, normalized],
      );
      if (rows?.[0]) return this.toRecord(rows[0]);
    }

    return null;
  }

  /**
   * Batch lookup quartiles by journal names. Used for prefetching before scoring.
   * Returns Map<normalizedUppercaseName, CASSQuartileInfo>.
   */
  async batchLookupQuartiles(
    names: string[],
    year?: number
  ): Promise<Map<string, CASSQuartileInfo>> {
    const targetYear = year ?? await this.getLatestYear();
    if (!targetYear || names.length === 0) return new Map();

    const result = new Map<string, CASSQuartileInfo>();
    const uniqueUpper = [...new Set(names.map(n => normalizeJournalName(n)))];

    for (let i = 0; i < uniqueUpper.length; i += BATCH_SIZE) {
      const batch = uniqueUpper.slice(i, i + BATCH_SIZE);
      const placeholders = batch.map(() => '?').join(',');
      const rows = await queryPlain(
        `SELECT journal_name, major_quartile, major_category, major_category_en, is_top
         FROM leadero_cass_quartiles
         WHERE cass_year = ? AND journal_name IN (${placeholders})`,
        [targetYear, ...batch],
      );
      for (const row of rows) {
        if (row.journal_name && row.major_quartile) {
          result.set(row.journal_name.toUpperCase(), {
            quartile: row.major_quartile as number,
            category: row.major_category ?? "",
            categoryEn: row.major_category_en ?? null,
            isTop: row.is_top === 1,
          });
        }
      }
    }

    return result;
  }

  /**
   * Batch lookup full CASS records by ISSN/eISSN. Each DB record is keyed by
   * BOTH its normalized issn and eissn. Returns Map<normalizedIssn, CASSRecord>.
   * Used by literature search enrichment.
   */
  async batchLookupByIssn(
    issns: string[],
    year?: number
  ): Promise<Map<string, CASSRecord>> {
    const result = new Map<string, CASSRecord>();
    if (!issns || issns.length === 0) return result;

    const targetYear = year ?? await this.getLatestYear();
    if (!targetYear) return result;

    const normalized = [...new Set(issns.map(s => normalizeISSN(s)).filter(Boolean))];
    if (normalized.length === 0) return result;

    for (let i = 0; i < normalized.length; i += BATCH_SIZE) {
      const batch = normalized.slice(i, i + BATCH_SIZE);
      const placeholders = batch.map(() => '?').join(',');
      const rows = await queryPlain(
        `SELECT * FROM leadero_cass_quartiles
         WHERE cass_year = ? AND (issn IN (${placeholders}) OR eissn IN (${placeholders}))`,
        [targetYear, ...batch, ...batch],
      );
      for (const row of rows) {
        const rec = this.toRecord(row);
        if (rec.issn) result.set(normalizeISSN(rec.issn), rec);
        if (rec.eissn) result.set(normalizeISSN(rec.eissn), rec);
      }
    }
    return result;
  }

  /**
   * Get the total number of CASS records for a given year.
   */
  async getCount(year?: number): Promise<number> {
    try {
      const targetYear = year ?? await this.getLatestYear();
      if (!targetYear) return 0;
      const rows = await queryPlain(
        `SELECT COUNT(*) AS cnt FROM leadero_cass_quartiles WHERE cass_year = ?`,
        [targetYear],
      );
      return rows?.[0]?.cnt ?? 0;
    } catch {
      return 0;
    }
  }

  /**
   * Check if CASS data exists for a given year.
   */
  async hasData(year?: number): Promise<boolean> {
    return (await this.getCount(year)) > 0;
  }

  /** Insert a single record. Returns inserted or already-exists. */
  async insert(
    record: Partial<CASSRecord> & Pick<CASSRecord, 'cass_year' | 'journal_name' | 'major_category' | 'major_quartile'>,
  ): Promise<InsertResult> {
    const result = await insertRecord({
      tableName: 'leadero_cass_quartiles',
      columns: [
        'cass_year', 'journal_name', 'issn', 'eissn', 'is_review', 'is_oa',
        'wos_category', 'major_category', 'major_category_en', 'major_quartile',
        'major_rank', 'major_total', 'is_top', 'minor_categories',
      ],
      record,
      keyColumns: ['cass_year', 'journal_name'],
      yearColumn: 'cass_year',
    });
    return result;
  }

  /** Update by composite key. */
  async updateByKey(
    key: { cass_year: number; journal_name: string },
    changes: Partial<CASSRecord>,
  ): Promise<UpdateResult> {
    return updateRecord({
      tableName: 'leadero_cass_quartiles',
      keyColumns: ['cass_year', 'journal_name'],
      keyValues: [key.cass_year, key.journal_name],
      changes,
      yearColumn: 'cass_year',
    });
  }

  /** Delete by composite key. */
  async deleteByKey(key: { cass_year: number; journal_name: string }): Promise<DeleteResult> {
    return deleteRecord({
      tableName: 'leadero_cass_quartiles',
      keyColumns: ['cass_year', 'journal_name'],
      keyValues: [key.cass_year, key.journal_name],
    });
  }

  /** Clear rows. Pass whereClause to scope; omit to clear entire table. */
  async clear(whereClause?: string): Promise<{ deleted: number }> {
    return clearTable('leadero_cass_quartiles', whereClause);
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
    const where = opts?.whereClause ?? (opts?.year ? `cass_year = ${opts.year}` : '');
    const sql = where
      ? `SELECT * FROM leadero_cass_quartiles WHERE ${where}`
      : `SELECT * FROM leadero_cass_quartiles`;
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
  async dryRunImport(rows: Array<Partial<CASSRecord>>): Promise<ConflictReport> {
    return dryRunImportUtil({
      tableName: 'leadero_cass_quartiles',
      keyColumns: ['cass_year', 'journal_name'],
      yearColumn: 'cass_year',
      rows: rows as Array<Record<string, unknown>>,
    });
  }

  /** Bulk import rows. Replaces the old importData signature. */
  async importRows(
    rows: Array<Partial<CASSRecord>>,
  ): Promise<{ inserted: number; updated: number; skipped: number }> {
    return importRowsUtil({
      tableName: 'leadero_cass_quartiles',
      columns: [
        'cass_year', 'journal_name', 'issn', 'eissn', 'is_review', 'is_oa',
        'wos_category', 'major_category', 'major_category_en', 'major_quartile',
        'major_rank', 'major_total', 'is_top', 'minor_categories',
      ],
      rows: rows as Array<Record<string, unknown>>,
      mode: 'insert-or-ignore',
    });
  }

  /** Convert a raw DB row to a typed CASSRecord */
  private toRecord(row: any): CASSRecord {
    return {
      id: row.id,
      cass_year: row.cass_year,
      journal_name: row.journal_name,
      issn: row.issn ?? null,
      eissn: row.eissn ?? null,
      is_review: row.is_review === 1,
      is_oa: row.is_oa === 1,
      wos_category: row.wos_category ?? null,
      major_category: row.major_category,
      major_category_en: row.major_category_en ?? null,
      major_quartile: row.major_quartile,
      major_rank: row.major_rank ?? null,
      major_total: row.major_total ?? null,
      is_top: row.is_top === 1,
      minor_categories: parseMinorCategories(row.minor_categories),
    };
  }
}

/** CSV escape helper: quote/escape per RFC 4180 when value contains comma, quote, or newline. */
function csvEscape(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export default new CASSStore();
