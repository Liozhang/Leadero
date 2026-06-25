/**
 * JCRSchema — Database schema initialization for JCR Impact Factor data.
 *
 * Creates one table: leadero_impact_factors.
 * Supports multi-year data via UNIQUE(jcr_year, issn/journal_name).
 *
 * @module core/data/JCRSchema
 */

const SCHEMA_VERSION = 1;
const PREF_KEY = "jcr.schemaVersion";

class JCRSchema {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    const currentVersion =
      (Zotero.Prefs.get(PREF_KEY, true) as number) ?? 0;

    try {
      await Zotero.DB.executeTransaction(async () => {
        // === leadero_impact_factors ===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_impact_factors (
            id                  INTEGER PRIMARY KEY AUTOINCREMENT,
            jcr_year            INTEGER NOT NULL,
            journal_name        TEXT NOT NULL,
            abbreviated_name    TEXT,
            publisher           TEXT,
            issn                TEXT,
            eissn               TEXT,
            total_cites         INTEGER,
            total_articles      INTEGER,
            citable_items       INTEGER,
            cited_half_life     REAL,
            citing_half_life    REAL,
            jif                 REAL,
            five_year_jif       REAL,
            jif_without_self    REAL,
            jci                 REAL,
            jif_quartile        TEXT,
            jif_rank            INTEGER,
            UNIQUE(jcr_year, issn),
            UNIQUE(jcr_year, journal_name)
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_impact_factors_issn
          ON leadero_impact_factors(issn)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_impact_factors_eissn
          ON leadero_impact_factors(eissn)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_impact_factors_name
          ON leadero_impact_factors(journal_name)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_impact_factors_year
          ON leadero_impact_factors(jcr_year)
        `);
      });

      Zotero.Prefs.set(PREF_KEY, SCHEMA_VERSION, true);
      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] JCRSchema initialize error: " + e);
    }
  }
}

export default new JCRSchema();
