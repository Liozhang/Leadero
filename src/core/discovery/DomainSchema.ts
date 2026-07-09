/**
 * DomainSchema — Database schema initialization for Domain Discovery.
 *
 * Creates and migrates eight tables:
 *   leadero_domains, leadero_domain_entities, leadero_entity_relations,
 *   leadero_domain_activities, leadero_entity_evidence, leadero_mining_runs.
 *
 * Follows the BrainSchema pattern.
 *
 * @module core/discovery/DomainSchema
 */

const SCHEMA_VERSION = 5;

class DomainSchema {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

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

        // Read schema version from DB (fallback to 0 if never migrated)
        await Zotero.DB.queryAsync(
          `CREATE TABLE IF NOT EXISTS leadero_schema_versions (name TEXT PRIMARY KEY, version INTEGER NOT NULL)`
        );
        const versionRows = await Zotero.DB.queryAsync(
          "SELECT version FROM leadero_schema_versions WHERE name = ?", ["domain"]
        );
        const currentVersion = (((versionRows as unknown[]))[0] as any)?.version ?? 0;

        // ── v2: leadero_entity_evidence + leadero_mining_runs + domain columns ──
        if (currentVersion < 2) {
          await Zotero.DB.queryAsync(`
            CREATE TABLE IF NOT EXISTS leadero_entity_evidence (
              id              INTEGER PRIMARY KEY AUTOINCREMENT,
              entity_id       INTEGER NOT NULL REFERENCES leadero_domain_entities(id) ON DELETE CASCADE,
              domain_id       TEXT NOT NULL REFERENCES leadero_domains(id) ON DELETE CASCADE,
              evidence_type   TEXT NOT NULL,
              source          TEXT NOT NULL,
              title           TEXT NOT NULL,
              note_id          INTEGER,
              parent_item_id   INTEGER,
              excerpt         TEXT,
              confidence      TEXT NOT NULL DEFAULT 'medium',
              mining_run_id   TEXT,
              created_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
            )
          `);
          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_evidence_entity_time
            ON leadero_entity_evidence(entity_id, created_at DESC)
          `);
          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_evidence_domain
            ON leadero_entity_evidence(domain_id)
          `);
          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_evidence_mining_run
            ON leadero_entity_evidence(mining_run_id)
          `);
          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_evidence_parent_item
            ON leadero_entity_evidence(parent_item_id)
          `);

          await Zotero.DB.queryAsync(`
            CREATE TABLE IF NOT EXISTS leadero_mining_runs (
              id              TEXT PRIMARY KEY,
              domain_id       TEXT NOT NULL REFERENCES leadero_domains(id) ON DELETE CASCADE,
              run_type        TEXT NOT NULL,
              mode            TEXT NOT NULL,
              status          TEXT NOT NULL DEFAULT 'running',
              entities_found  INTEGER NOT NULL DEFAULT 0,
              entities_updated INTEGER NOT NULL DEFAULT 0,
              evidence_added  INTEGER NOT NULL DEFAULT 0,
              started_at      INTEGER NOT NULL,
              completed_at    INTEGER,
              error           TEXT
            )
          `);

          // PRAGMA check before ALTER to avoid "duplicate column" errors on
          // partially-migrated databases
          const cols = await Zotero.DB.queryAsync(
            "PRAGMA table_info(leadero_domains)"
          );
          const colNames = new Set((cols as unknown[]).map((c: any) => c.name));
          if (!colNames.has("last_mining_run_id")) {
            await Zotero.DB.queryAsync(
              "ALTER TABLE leadero_domains ADD COLUMN last_mining_run_id TEXT"
            );
          }
          if (!colNames.has("last_mining_at")) {
            await Zotero.DB.queryAsync(
              "ALTER TABLE leadero_domains ADD COLUMN last_mining_at INTEGER"
            );
          }

          // Invalidate column cache so queryPlain() picks up new columns
          const { invalidateTableColumnsCache } = await import('./DomainEntityStore');
          invalidateTableColumnsCache('leadero_domains');
        }

        // ── v3: leadero_domain_dimensions (per-domain dimension config) ──
        if (currentVersion < 3) {
          await Zotero.DB.queryAsync(`
            CREATE TABLE IF NOT EXISTS leadero_domain_dimensions (
              domain_id   TEXT PRIMARY KEY REFERENCES leadero_domains(id) ON DELETE CASCADE,
              dimensions  TEXT NOT NULL,
              updated_at  INTEGER NOT NULL
            )
          `);
        }

        // ── v4: collection_id on leadero_domains ──
        if (currentVersion < 4) {
          const cols = await Zotero.DB.queryAsync(
            "PRAGMA table_info(leadero_domains)"
          );
          const colNames = new Set((cols as unknown[]).map((c: any) => c.name));
          if (!colNames.has("collection_id")) {
            await Zotero.DB.queryAsync(
              "ALTER TABLE leadero_domains ADD COLUMN collection_id INTEGER"
            );
          }
          const { invalidateTableColumnsCache } = await import('./DomainEntityStore');
          invalidateTableColumnsCache('leadero_domains');
        }

        // ── v5: drop orphan note_id column from leadero_entity_evidence ──
        if (currentVersion < 5) {
          const cols = await Zotero.DB.queryAsync(
            "PRAGMA table_info(leadero_entity_evidence)"
          );
          const colNames = new Set((cols as unknown[]).map((c: any) => c.name));
          if (colNames.has("note_id")) {
            await Zotero.DB.queryAsync(
              "ALTER TABLE leadero_entity_evidence DROP COLUMN note_id"
            );
          }
        }

        // Persist schema version in DB (transactional with schema changes)
        await Zotero.DB.queryAsync(
          "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
          ["domain", SCHEMA_VERSION]
        );
      });

      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] DomainSchema initialize error: " + e);
      throw e;
    }
  }
}

export default new DomainSchema();
