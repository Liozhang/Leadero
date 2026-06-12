/**
 * BrainSchema - Database schema initialization for Academic Brain
 *
 * Creates and migrates three tables: knowledge, relations, processing_log.
 * Follows the same pattern as EmbeddingStore.initialize().
 *
 * @module core/brain/schema
 */

const SCHEMA_VERSION = 5;
const PREF_KEY = "brain.schemaVersion";

class BrainSchema {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    const currentVersion =
      (Zotero.Prefs.get(PREF_KEY, true) as number) || 0;

    try {
      await Zotero.DB.executeTransaction(async () => {
        // === leadero_academic_knowledge ===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_academic_knowledge (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            concept TEXT NOT NULL,
            description TEXT NOT NULL,
            level TEXT NOT NULL DEFAULT 'L2',
            domain TEXT,
            confidence REAL NOT NULL DEFAULT 0.8,
            keywords TEXT,
            metadata TEXT,
            created_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            UNIQUE(concept, domain)
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_brain_knowledge_concept
          ON leadero_academic_knowledge(concept)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_brain_knowledge_domain
          ON leadero_academic_knowledge(domain)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_brain_knowledge_level
          ON leadero_academic_knowledge(level)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_brain_knowledge_confidence
          ON leadero_academic_knowledge(confidence)
        `);

        // === leadero_knowledge_relations ===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_knowledge_relations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source_id INTEGER NOT NULL REFERENCES leadero_academic_knowledge(id) ON DELETE CASCADE,
            target_id INTEGER NOT NULL REFERENCES leadero_academic_knowledge(id) ON DELETE CASCADE,
            relation_type TEXT NOT NULL DEFAULT 'related_to',
            strength REAL NOT NULL DEFAULT 0.5,
            description TEXT,
            created_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            UNIQUE(source_id, target_id, relation_type)
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_brain_relations_source
          ON leadero_knowledge_relations(source_id)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_brain_relations_target
          ON leadero_knowledge_relations(target_id)
        `);

        // === leadero_knowledge_processing_log ===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_knowledge_processing_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id INTEGER,
            source_type TEXT NOT NULL,
            concepts_extracted INTEGER NOT NULL DEFAULT 0,
            relations_extracted INTEGER NOT NULL DEFAULT 0,
            tokens_used INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'success',
            error_message TEXT,
            processed_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            UNIQUE(item_id, source_type)
          )
        `);

        // v1 -> v2: add source_item_ids to knowledge table
        if (currentVersion < 2) {
          try {
            await Zotero.DB.queryAsync(
              "ALTER TABLE leadero_academic_knowledge ADD COLUMN source_item_ids TEXT"
            );
          } catch { /* column may already exist */ }
        }

        // v2 -> v3: add is_hidden flag to knowledge table
        if (currentVersion < 3) {
          try {
            await Zotero.DB.queryAsync(
              "ALTER TABLE leadero_academic_knowledge ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0"
            );
          } catch { /* column may already exist */ }
        }

        // v3 -> v4: add knowledge_type column + index (two-dimensional classification)
        if (currentVersion < 4) {
          try {
            await Zotero.DB.queryAsync(
              "ALTER TABLE leadero_academic_knowledge ADD COLUMN knowledge_type TEXT NOT NULL DEFAULT 'method'"
            );
            await Zotero.DB.queryAsync(
              "CREATE INDEX IF NOT EXISTS idx_brain_knowledge_type ON leadero_academic_knowledge(knowledge_type)"
            );
          } catch { /* column may already exist */ }
        }

        // v4 -> v5: add last_verified_at column for temporal decay
        if (currentVersion < 5) {
          try {
            await Zotero.DB.queryAsync(
              "ALTER TABLE leadero_academic_knowledge ADD COLUMN last_verified_at INTEGER"
            );
          } catch { /* column may already exist */ }
        }
      });

      Zotero.Prefs.set(PREF_KEY, SCHEMA_VERSION, true);
      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] BrainSchema initialize error: " + e);
    }
  }
}

export default new BrainSchema();
