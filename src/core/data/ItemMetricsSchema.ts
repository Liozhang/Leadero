/**
 * ItemMetricsSchema — Database schema for cached bibliometric item metrics.
 *
 * Creates one table: leadero_item_metrics.
 * Caches JCR lookups per Zotero item to avoid repeated DB queries during column rendering.
 *
 * @module core/data/ItemMetricsSchema
 */

import { invalidateColumnCache } from "./queryPlain";

const SCHEMA_VERSION = 3;
const PREF_KEY = "itemMetrics.schemaVersion";

class ItemMetricsSchema {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    const currentVersion =
      (Zotero.Prefs.get(PREF_KEY, true) as number) || 0;

    if (currentVersion >= SCHEMA_VERSION) {
      this.initialized = true;
      return;
    }

    try {
      await Zotero.DB.executeTransaction(async () => {
        // v1: initial schema
        if (currentVersion < 1) {
          await Zotero.DB.queryAsync(`
            CREATE TABLE IF NOT EXISTS leadero_item_metrics (
              item_id          INTEGER PRIMARY KEY,
              jif              REAL,
              jif_quartile     TEXT,
              citation_count   INTEGER,
              citation_source  TEXT,
              last_updated     INTEGER NOT NULL
            )
          `);

          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_item_metrics_updated
            ON leadero_item_metrics(last_updated)
          `);
        }

        // v2: CASS quartile + warning status
        if (currentVersion < 2) {
          await Zotero.DB.queryAsync(
            `ALTER TABLE leadero_item_metrics ADD COLUMN cass_quartile INTEGER`
          );
          await Zotero.DB.queryAsync(
            `ALTER TABLE leadero_item_metrics ADD COLUMN cass_category TEXT`
          );
          await Zotero.DB.queryAsync(
            `ALTER TABLE leadero_item_metrics ADD COLUMN cass_category_en TEXT`
          );
          await Zotero.DB.queryAsync(
            `ALTER TABLE leadero_item_metrics ADD COLUMN cass_is_top INTEGER DEFAULT 0`
          );
          await Zotero.DB.queryAsync(
            `ALTER TABLE leadero_item_metrics ADD COLUMN is_warning INTEGER DEFAULT 0`
          );
          await Zotero.DB.queryAsync(
            `ALTER TABLE leadero_item_metrics ADD COLUMN warning_level TEXT`
          );
          await Zotero.DB.queryAsync(
            `ALTER TABLE leadero_item_metrics ADD COLUMN warning_year INTEGER`
          );
        }

        // v3: Citation tracking fields (prev count for growth comparison,
        // stagnant timestamp, and stop flag to avoid wasting API quota
        // on papers that no longer accrue citations).
        if (currentVersion < 3) {
          await Zotero.DB.queryAsync(
            `ALTER TABLE leadero_item_metrics ADD COLUMN citation_prev_count INTEGER`
          );
          await Zotero.DB.queryAsync(
            `ALTER TABLE leadero_item_metrics ADD COLUMN citation_stagnant_since INTEGER`
          );
          await Zotero.DB.queryAsync(
            `ALTER TABLE leadero_item_metrics ADD COLUMN citation_tracking_stopped INTEGER DEFAULT 0`
          );
        }
      });

      // Invalidate column cache so SELECT * sees newly added columns immediately
      invalidateColumnCache("leadero_item_metrics");

      Zotero.Prefs.set(PREF_KEY, SCHEMA_VERSION, true);
      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] ItemMetricsSchema initialize error: " + e);
    }
  }
}

export default new ItemMetricsSchema();