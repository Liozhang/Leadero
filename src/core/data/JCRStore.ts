/**
 * JCRStore — Query API for JCR Impact Factor data.
 *
 * Provides lookup by ISSN/eISSN (exact) and journal name.
 * Default queries use the latest available year.
 *
 * @module core/data/JCRStore
 */

import { SAFE_BATCH_SIZE as BATCH_SIZE } from "../../utils/constants";

import { queryPlain } from "./queryPlain";

/** JCR record returned from database */
export interface JCRRecord {
  id: number;
  jcr_year: number;
  journal_name: string;
  abbreviated_name: string | null;
  publisher: string | null;
  issn: string | null;
  eissn: string | null;
  total_cites: number | null;
  total_articles: number | null;
  citable_items: number | null;
  cited_half_life: number | null;
  citing_half_life: number | null;
  jif: number | null;
  five_year_jif: number | null;
  jif_without_self: number | null;
  jci: number | null;
  jif_quartile: string | null;
  jif_rank: number | null;
}

/**
 * Normalize ISSN: strip hyphens and whitespace, uppercase.
 */
function normalizeISSN(issn: string): string {
  return issn.replace(/[-\s]/g, "").toUpperCase();
}

/**
 * Column order for import data tuples.
 * Must match the output of scripts/import-jcr.cjs.
 */
const IMPORT_COLUMNS = [
  "jcr_year", "journal_name", "abbreviated_name", "publisher",
  "issn", "eissn", "total_cites", "total_articles", "citable_items",
  "cited_half_life", "citing_half_life", "jif", "five_year_jif",
  "jif_without_self", "jci", "jif_quartile", "jif_rank",
];

class JCRStore {
  private initialized = false;
  private _latestYear: number | null = null;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    // Schema is initialized separately by JCRSchema in hooks.ts Phase 1.
    // Store is ready to use once initialize() returns.
    this.initialized = true;
  }

  /**
   * Get the latest JCR year available in the database.
   * Result is cached per-instance; invalidate via resetLatestYear().
   */
  async getLatestYear(): Promise<number | null> {
    if (this._latestYear !== null) return this._latestYear;
    try {
      const rows = await queryPlain(
        `SELECT MAX(jcr_year) AS max_year FROM leadero_impact_factors`
      );
      this._latestYear = rows?.[0]?.max_year ?? null;
      return this._latestYear;
    } catch {
      return null;
    }
  }

  /** Invalidate cached year (e.g. after data reimport). */
  resetLatestYear(): void {
    this._latestYear = null;
  }

  /**
   * Lookup a journal by normalized ISSN. Uses latest year by default.
   */
  async lookupByISSN(issn: string, year?: number): Promise<JCRRecord | null> {
    if (!issn) return null;
    const normalized = normalizeISSN(issn);
    const targetYear = year ?? await this.getLatestYear();
    if (!targetYear) return null;

    const rows = await queryPlain(
      `SELECT * FROM leadero_impact_factors
       WHERE jcr_year = ? AND issn = ?
       LIMIT 1`,
      [targetYear, normalized],
    );
    return rows?.[0] ?? null;
  }

  /**
   * Lookup a journal by normalized eISSN. Uses latest year by default.
   */
  async lookupByEISSN(eissn: string, year?: number): Promise<JCRRecord | null> {
    if (!eissn) return null;
    const normalized = normalizeISSN(eissn);
    const targetYear = year ?? await this.getLatestYear();
    if (!targetYear) return null;

    const rows = await queryPlain(
      `SELECT * FROM leadero_impact_factors
       WHERE jcr_year = ? AND eissn = ?
       LIMIT 1`,
      [targetYear, normalized],
    );
    return rows?.[0] ?? null;
  }

  /**
   * Lookup a journal by exact journal name (case-insensitive; input is auto-uppercased before query).
   */
  async lookupByName(journalName: string, year?: number): Promise<JCRRecord | null> {
    if (!journalName) return null;
    const targetYear = year ?? await this.getLatestYear();
    if (!targetYear) return null;

    const rows = await queryPlain(
      `SELECT * FROM leadero_impact_factors
       WHERE jcr_year = ? AND journal_name = ?
       LIMIT 1`,
      [targetYear, journalName.toUpperCase()],
    );
    return rows?.[0] ?? null;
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
  ): Promise<JCRRecord | null> {
    if (options.issn) {
      const result = await this.lookupByISSN(options.issn, options.year);
      if (result) return result;
    }

    if (options.eissn) {
      const result = await this.lookupByEISSN(options.eissn, options.year);
      if (result) return result;
    }

    if (options.journalName) {
      const result = await this.lookupByName(options.journalName, options.year);
      if (result) return result;
    }

    return null;
  }

  /**
   * Batch lookup quartiles by journal names. Used for prefetching before scoring.
   * Returns Map<normalizedUppercaseName, quartile>.
   */
  async batchLookupQuartiles(
    names: string[],
    year?: number
  ): Promise<Map<string, string>> {
    const targetYear = year ?? await this.getLatestYear();
    if (!targetYear || names.length === 0) return new Map();

    const result = new Map<string, string>();
    const uniqueUpper = [...new Set(names.map(n => n.toUpperCase()))];

    for (let i = 0; i < uniqueUpper.length; i += BATCH_SIZE) {
      const batch = uniqueUpper.slice(i, i + BATCH_SIZE);
      const placeholders = batch.map(() => '?').join(',');
      const rows = await queryPlain(
        `SELECT journal_name, jif_quartile FROM leadero_impact_factors
         WHERE jcr_year = ? AND journal_name IN (${placeholders})`,
        [targetYear, ...batch],
      );
      for (const row of rows) {
        if (row.jif_quartile && row.journal_name
            && row.jif_quartile !== "N/A" && row.jif_quartile.length <= 2) {
          result.set(row.journal_name.toUpperCase(), row.jif_quartile);
        }
      }
    }

    return result;
  }

  /**
   * Get the total number of JCR records for a given year.
   */
  async getCount(year?: number): Promise<number> {
    try {
      const targetYear = year ?? await this.getLatestYear();
      if (!targetYear) return 0;
      const rows = await queryPlain(
        `SELECT COUNT(*) AS cnt FROM leadero_impact_factors WHERE jcr_year = ?`,
        [targetYear],
      );
      return rows?.[0]?.cnt ?? 0;
    } catch {
      return 0;
    }
  }

  /**
   * Check if JCR data exists for a given year.
   */
  async hasData(year?: number): Promise<boolean> {
    return (await this.getCount(year)) > 0;
  }

  /**
   * Import JCR data from tuple arrays (generated by scripts/import-jcr.cjs).
   * Uses parameterized INSERT within a transaction.
   */
  async importData(rows: (string | number | null)[][]): Promise<number> {
    if (rows.length === 0) return 0;

    let imported = 0;
    const cols = IMPORT_COLUMNS.join(', ');
    const colPlaceholders = IMPORT_COLUMNS.map(() => '?').join(', ');
    const INSERT_CHUNK = Math.max(1, Math.floor(900 / IMPORT_COLUMNS.length)); // 900/17=52

    await Zotero.DB.executeTransaction(async () => {
      for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
        const batch = rows.slice(i, i + INSERT_CHUNK);
        try {
          const rowPlaceholders = batch.map(() => `(${colPlaceholders})`).join(',');
          const params = batch.flat();
          const result = await Zotero.DB.queryAsync(
            `INSERT OR IGNORE INTO leadero_impact_factors (${cols}) VALUES ${rowPlaceholders}`,
            params,
          );
          imported += batch.length;
        } catch {
          // Fallback: batch INSERT failed (e.g. malformed row), insert one by one
          for (const row of batch) {
            try {
              await Zotero.DB.queryAsync(
                `INSERT OR IGNORE INTO leadero_impact_factors (${cols}) VALUES (${colPlaceholders})`,
                row,
              );
              imported++;
            } catch { /* skip */ }
          }
        }
      }
    });

    // Invalidate cached year so subsequent lookups see the newly imported data
    this.resetLatestYear();

    return imported;
  }
}

export default new JCRStore();
