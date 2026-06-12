/**
 * ItemMetricsSchema — Database schema for cached bibliometric item metrics.
 *
 * Creates one table: leadero_item_metrics.
 * Caches JCR lookups per Zotero item to avoid repeated DB queries during column rendering.
 *
 * @module core/data/ItemMetricsSchema
 */

const SCHEMA_VERSION = 1;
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
      });

      Zotero.Prefs.set(PREF_KEY, SCHEMA_VERSION, true);
      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] ItemMetricsSchema initialize error: " + e);
    }
  }
}

export default new ItemMetricsSchema();