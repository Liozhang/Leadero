/**
 * BeallsListSchema — Database schema for Beall's List predatory journal data.
 *
 * Creates three tables:
 *   - leadero_bealls_journals: standalone predatory journals + hijacked journals
 *   - leadero_bealls_publishers: predatory publishers
 *   - leadero_bealls_metrics: misleading metrics organizations
 *
 * Data sourced from stop-predatory-journals/stop-predatory-journals.github.io
 *
 * @module core/data/BeallsListSchema
 */

import { tableExists } from "./utils/schema";

const SCHEMA_VERSION = 2;
const PREF_KEY = "beallsList.schemaVersion";

class BeallsListSchema {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    let currentVersion =
      (Zotero.Prefs.get(PREF_KEY, true) as number) ?? 0;

    // Self-heal: pref may claim "migrated" while tables are actually missing
    // (DB reset, manual DROP, profile pref/DB desync). v1 = journals+publishers,
    // v2 adds metrics; only require the tables the current pref level claims.
    if (currentVersion >= 1) {
      const journalsOk = await tableExists("leadero_bealls_journals");
      const publishersOk = await tableExists("leadero_bealls_publishers");
      const metricsOk =
        currentVersion < 2 || (await tableExists("leadero_bealls_metrics"));
      if (!(journalsOk && publishersOk && metricsOk)) {
        currentVersion = 0;
      }
    }

    if (currentVersion >= SCHEMA_VERSION) {
      this.initialized = true;
      return;
    }

    try {
      await Zotero.DB.executeTransaction(async () => {
        if (currentVersion < 1) {
          await Zotero.DB.queryAsync(`
            CREATE TABLE IF NOT EXISTS leadero_bealls_journals (
              id                INTEGER PRIMARY KEY AUTOINCREMENT,
              journal_name      TEXT,
              journal_url       TEXT,
              category          TEXT NOT NULL DEFAULT 'standalone',
              extra             TEXT,
              UNIQUE(journal_name, category)
            )
          `);

          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_bealls_journals_name
            ON leadero_bealls_journals(journal_name)
          `);

          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_bealls_journals_category
            ON leadero_bealls_journals(category)
          `);

          await Zotero.DB.queryAsync(`
            CREATE TABLE IF NOT EXISTS leadero_bealls_publishers (
              id                INTEGER PRIMARY KEY AUTOINCREMENT,
              publisher_name    TEXT,
              publisher_url     TEXT,
              UNIQUE(publisher_name)
            )
          `);

          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_bealls_publishers_name
            ON leadero_bealls_publishers(publisher_name)
          `);
        }

        if (currentVersion < 2) {
          await Zotero.DB.queryAsync(`
            CREATE TABLE IF NOT EXISTS leadero_bealls_metrics (
              id                INTEGER PRIMARY KEY AUTOINCREMENT,
              metric_name       TEXT,
              metric_url        TEXT,
              UNIQUE(metric_name)
            )
          `);

          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_bealls_metrics_name
            ON leadero_bealls_metrics(metric_name)
          `);
        }
      });

      Zotero.Prefs.set(PREF_KEY, SCHEMA_VERSION, true);
      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] BeallsListSchema initialize error: " + e);
    }
  }
}

export default new BeallsListSchema();
