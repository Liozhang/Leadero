/**
 * ItemMetricsSchema — Database schema for cached bibliometric item metrics.
 *
 * Creates one table: leadero_item_metrics.
 * Caches JCR lookups per Zotero item to avoid repeated DB queries during column rendering.
 *
 * Uses PRAGMA table_info to detect missing columns instead of a version pref,
 * so schema state is always consistent with the actual database.
 *
 * @module core/data/ItemMetricsSchema
 */

import { invalidateColumnCache } from "./queryPlain";

/** Columns added after the initial v1 schema, used for incremental migration. */
const MIGRATION_COLUMNS: Record<string, string> = {
  // v2: CASS quartile + warning status
  cass_quartile: "INTEGER",
  cass_category: "TEXT",
  cass_category_en: "TEXT",
  cass_is_top: "INTEGER DEFAULT 0",
  is_warning: "INTEGER DEFAULT 0",
  warning_level: "TEXT",
  warning_year: "INTEGER",
  // v3: Citation tracking fields
  citation_prev_count: "INTEGER",
  citation_stagnant_since: "INTEGER",
  citation_tracking_stopped: "INTEGER DEFAULT 0",
};

class ItemMetricsSchema {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      await Zotero.DB.executeTransaction(async () => {
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_item_metrics (
            item_id                    INTEGER PRIMARY KEY,
            jif                        REAL,
            jif_quartile               TEXT,
            cass_quartile              INTEGER,
            cass_category              TEXT,
            cass_category_en           TEXT,
            cass_is_top                INTEGER DEFAULT 0,
            is_warning                 INTEGER DEFAULT 0,
            warning_level              TEXT,
            warning_year               INTEGER,
            citation_count             INTEGER,
            citation_source            TEXT,
            citation_prev_count        INTEGER,
            citation_stagnant_since    INTEGER,
            citation_tracking_stopped  INTEGER DEFAULT 0,
            last_updated               INTEGER NOT NULL
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_item_metrics_updated
          ON leadero_item_metrics(last_updated)
        `);

        // Add any columns missing from tables created by older schema versions
        const rows = await Zotero.DB.queryAsync(
          `PRAGMA table_info(leadero_item_metrics)`
        );
        const existingCols = new Set((rows as unknown[]).map((r: any) => r.name));

        const validCols = new Set(Object.keys(MIGRATION_COLUMNS));
        for (const [colName, colType] of Object.entries(MIGRATION_COLUMNS)) {
          if (!validCols.has(colName)) continue;
          if (!existingCols.has(colName)) {
            await Zotero.DB.queryAsync(
              `ALTER TABLE leadero_item_metrics ADD COLUMN ${colName} ${colType}`
            );
          }
        }
      });

      invalidateColumnCache("leadero_item_metrics");
      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] ItemMetricsSchema initialize error: " + e);
    }
  }
}

export default new ItemMetricsSchema();