/**
 * DomainSchema — Database schema initialization for Domain Discovery.
 *
 * Creates and migrates four tables:
 *   leadero_domains, leadero_domain_entities, leadero_entity_relations, leadero_domain_activities.
 *
 * Follows the BrainSchema pattern.
 *
 * @module core/discovery/DomainSchema
 */

const SCHEMA_VERSION = 1;
const PREF_KEY = "discovery.schemaVersion";

class DomainSchema {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    const currentVersion =
      (Zotero.Prefs.get(PREF_KEY, true) as number) || 0;

    try {
      await Zotero.DB.executeTransaction(async () => {
        // === leadero_domains ===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_domains (
            id            TEXT PRIMARY KEY,
            name          TEXT NOT NULL,
            seed_keywords TEXT,
            seed_paper_ids TEXT,
            scope         TEXT,
            status        TEXT NOT NULL DEFAULT 'draft',
            mining_progress TEXT,
            config        TEXT,
            created_at    INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            updated_at    INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
          )
        `);

        // === leadero_domain_entities ===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_domain_entities (
            id                INTEGER PRIMARY KEY AUTOINCREMENT,
            entity_type       TEXT NOT NULL,
            name              TEXT NOT NULL,
            aliases           TEXT,
            description       TEXT NOT NULL,
            domain_id         TEXT NOT NULL REFERENCES leadero_domains(id) ON DELETE CASCADE,
            domain_name       TEXT NOT NULL,
            metadata          TEXT,
            confidence        REAL NOT NULL DEFAULT 0.8,
            relevance_score   REAL NOT NULL DEFAULT 0,
            mention_count     INTEGER NOT NULL DEFAULT 1,
            related_item_ids  TEXT,
            is_in_library     INTEGER NOT NULL DEFAULT 0,
            source            TEXT NOT NULL DEFAULT 'ai',
            source_urls       TEXT,
            source_queries    TEXT,
            last_active_at    INTEGER,
            created_at        INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            updated_at        INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            UNIQUE(entity_type, name, domain_id)
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_discovery_entities_domain
          ON leadero_domain_entities(domain_id)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_discovery_entities_type
          ON leadero_domain_entities(entity_type)
        `);

        // === leadero_entity_relations ===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_entity_relations (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            source_type   TEXT NOT NULL,
            source_name   TEXT NOT NULL,
            target_type   TEXT NOT NULL,
            target_name   TEXT NOT NULL,
            relation_type TEXT NOT NULL,
            strength      REAL NOT NULL DEFAULT 0.5,
            evidence      TEXT,
            domain_id     TEXT NOT NULL REFERENCES leadero_domains(id) ON DELETE CASCADE,
            created_at    INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            UNIQUE(source_type, source_name, target_type, target_name, relation_type, domain_id)
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_discovery_relations_domain
          ON leadero_entity_relations(domain_id)
        `);

        // === leadero_domain_activities ===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_domain_activities (
            id                  INTEGER PRIMARY KEY AUTOINCREMENT,
            domain_id           TEXT NOT NULL REFERENCES leadero_domains(id) ON DELETE CASCADE,
            activity_type       TEXT NOT NULL,
            title               TEXT NOT NULL,
            description         TEXT,
            importance          TEXT NOT NULL DEFAULT 'medium',
            related_entity_ids  TEXT,
            timestamp           INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            is_read             INTEGER NOT NULL DEFAULT 0
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_discovery_activities_domain
          ON leadero_domain_activities(domain_id, timestamp)
        `);

        // Future migrations: if (currentVersion < 2) { ... }
      });

      Zotero.Prefs.set(PREF_KEY, SCHEMA_VERSION, true);
      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] DomainSchema initialize error: " + e);
    }
  }
}

export default new DomainSchema();