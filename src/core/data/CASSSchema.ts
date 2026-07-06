/**
 * CASSSchema — Database schema initialization for CAS (Chinese Academy of Sciences) journal quartile data.
 *
 * Creates one table: leadero_cass_quartiles.
 * Stores major category quartile (1-4) with rank/total, Top flag, and up to 6 minor categories as JSON.
 *
 * @module core/data/CASSSchema
 */

import { tableExists } from "./utils/schema";

const SCHEMA_VERSION = 2;
const PREF_KEY = "cass.schemaVersion";

class CASSSchema {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    let currentVersion =
      (Zotero.Prefs.get(PREF_KEY, true) as number) ?? 0;

    // Self-heal: pref may claim "migrated" while the table is actually missing
    // (DB reset, manual DROP, profile pref/DB desync). Force full re-migration.
    if (currentVersion >= 1 && !(await tableExists("leadero_cass_quartiles"))) {
      currentVersion = 0;
    }

    if (currentVersion >= SCHEMA_VERSION) {
      this.initialized = true;
      return;
    }

    try {
      await Zotero.DB.executeTransaction(async () => {
        if (currentVersion < 1) {
          await Zotero.DB.queryAsync(`
            CREATE TABLE IF NOT EXISTS leadero_cass_quartiles (
              id                INTEGER PRIMARY KEY AUTOINCREMENT,
              cass_year         INTEGER NOT NULL,
              journal_name      TEXT NOT NULL,
              issn              TEXT,
              eissn             TEXT,
              is_review         INTEGER DEFAULT 0,
              is_oa             INTEGER DEFAULT 0,
              wos_category      TEXT,
              major_category    TEXT NOT NULL,
              major_category_en TEXT,
              major_quartile    INTEGER NOT NULL,
              major_rank        INTEGER,
              major_total       INTEGER,
              is_top            INTEGER DEFAULT 0,
              minor_categories  TEXT,
              UNIQUE(cass_year, journal_name)
            )
          `);

          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_cass_quartiles_issn
            ON leadero_cass_quartiles(issn)
          `);

          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_cass_quartiles_eissn
            ON leadero_cass_quartiles(eissn)
          `);

          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_cass_quartiles_name
            ON leadero_cass_quartiles(journal_name)
          `);

          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_cass_quartiles_year
            ON leadero_cass_quartiles(cass_year)
          `);
        }

        if (currentVersion < 2) {
          // Partial unique index for ISSN-based dedup (v2)
          await Zotero.DB.queryAsync(`
            CREATE UNIQUE INDEX IF NOT EXISTS idx_cass_quartiles_year_issn
            ON leadero_cass_quartiles(cass_year, issn)
            WHERE issn IS NOT NULL
          `);
        }
      });

      Zotero.Prefs.set(PREF_KEY, SCHEMA_VERSION, true);
      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] CASSSchema initialize error: " + e);
    }
  }
}

export default new CASSSchema();
