/**
 * WarningListSchema — Database schema for international journal warning list data.
 *
 * Creates one table: leadero_journal_warnings.
 * Stores warning records by year (2020-2025), with both Chinese and English
 * level/reason fields (translated at import time).
 *
 * @module core/data/WarningListSchema
 */

import { tableExists } from "./utils/schema";

const SCHEMA_VERSION = 1;
const PREF_KEY = "warningList.schemaVersion";

class WarningListSchema {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    let currentVersion =
      (Zotero.Prefs.get(PREF_KEY, true) as number) ?? 0;

    // Self-heal: pref may claim "migrated" while the table is actually missing
    // (DB reset, manual DROP, profile pref/DB desync). Force full re-migration.
    if (currentVersion >= 1 && !(await tableExists("leadero_journal_warnings"))) {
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
            CREATE TABLE IF NOT EXISTS leadero_journal_warnings (
              id                INTEGER PRIMARY KEY AUTOINCREMENT,
              journal_name      TEXT NOT NULL,
              warning_year      INTEGER NOT NULL,
              warning_level     TEXT,
              warning_level_en  TEXT,
              warning_reason    TEXT,
              warning_reason_en TEXT,
              UNIQUE(journal_name, warning_year)
            )
          `);

          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_journal_warnings_name
            ON leadero_journal_warnings(journal_name)
          `);

          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_journal_warnings_year
            ON leadero_journal_warnings(warning_year)
          `);
        }
      });

      Zotero.Prefs.set(PREF_KEY, SCHEMA_VERSION, true);
      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] WarningListSchema initialize error: " + e);
    }
  }
}

export default new WarningListSchema();
