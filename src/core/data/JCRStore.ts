/**
 * JCRStore — Query API for JCR Impact Factor data.
 *
 * Provides lookup by ISSN/eISSN (exact) and journal name.
 * Default queries use the latest available year.
 *
 * @module core/data/JCRStore
 */

const BATCH_SIZE = 900;

const _tableColumnsCache = new Map<string, string[]>();

async function getTableColumns(tableName: string): Promise<string[]> {
  const cached = _tableColumnsCache.get(tableName);
  if (cached) return cached;

  const cols: string[] = [];
  await Zotero.DB.queryAsync(`PRAGMA table_info(${tableName})`, undefined, {
    onRow: (row: any) => {
      try {
        const name = row.getResultByIndex(1);
        if (typeof name === 'string') cols.push(name);
      } catch { /* skip */ }
    },
  });
  _tableColumnsCache.set(tableName, cols);
  return cols;
}

function parseSelectColumns(colPart: string): string[] {
  return colPart.split(',').map(c => {
    const trimmed = c.trim();
    const asMatch = trimmed.match(/(?:\bAS\s+)?(\w+)\s*$/i);
    return asMatch ? asMatch[1] : trimmed;
  });
}

async function queryPlain(sql: string, params?: any[]): Promise<any[]> {
  let columns: string[] = [];
  const selectMatch = sql.trim().match(/^SELECT\s+(.+?)\s+FROM\s+(\w+)/i);
  if (selectMatch) {
    const colPart = selectMatch[1].trim();
    const tableName = selectMatch[2].trim();
    if (colPart !== '*') {
      columns = parseSelectColumns(colPart);
    } else {
      columns = await getTableColumns(tableName);
    }
  }

  if (columns.length === 0) {
    throw new Error(`queryPlain: unable to resolve columns for: ${sql.slice(0, 80)}`);
  }

  const rows: any[] = [];
  await Zotero.DB.queryAsync(sql, params, {
    onRow: (row: any) => {
      const obj: any = {};
      for (let i = 0; i < columns.length; i++) {
        try {
          obj[columns[i]] = row.getResultByIndex(i);
        } catch {
          try { obj[columns[i]] = row.getResultByName(columns[i]); } catch { /* skip */ }
        }
      }
      rows.push(obj);
    },
  });
  return rows;
}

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

  async initialize(): Promise<void> {
    if (this.initialized) return;
    // Schema is initialized separately by JCRSchema in hooks.ts Phase 1.
    // Store is ready to use once initialize() returns.
    this.initialized = true;
  }

  /**
   * Get the latest JCR year available in the database.
   */
  async getLatestYear(): Promise<number | null> {
    try {
      const rows = await queryPlain(
        `SELECT MAX(jcr_year) AS max_year FROM leadero_impact_factors`
      );
      return rows?.[0]?.max_year ?? null;
    } catch {
      return null;
    }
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
   * Lookup a journal by exact journal name (case-sensitive, uppercase as stored).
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
    const placeholders = IMPORT_COLUMNS.map(() => '?').join(', ');

    await Zotero.DB.executeTransaction(async () => {
      for (const row of rows) {
        try {
          await Zotero.DB.queryAsync(
            `INSERT OR IGNORE INTO leadero_impact_factors (${IMPORT_COLUMNS.join(', ')})
             VALUES (${placeholders})`,
            row,
          );
          imported++;
        } catch {
          // Skip on constraint violation or malformed row
        }
      }
    });

    return imported;
  }
}

export default new JCRStore();
