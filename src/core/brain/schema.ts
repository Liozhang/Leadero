/**
 * BrainSchema - Database schema initialization for Academic Brain
 *
 * Creates and migrates three tables: knowledge, relations, processing_log.
 * Follows the same pattern as EmbeddingStore.initialize().
 *
 * Schema version is persisted in leadero_schema_versions (per-module row "brain"),
 * replacing the older Prefs-based key. Column migrations use PRAGMA table_info
 * checks inside the version gate so missing columns are added idempotently
 * without try/catch swallowing errors.
 *
 * @module core/brain/schema
 */

const SCHEMA_VERSION = 8;

class BrainSchema {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Read current schema version from DB (not Prefs). The versions table is
    // created lazily inside the transaction below, so on a fresh install the
    // SELECT returns no rows and currentVersion falls back to 0.
    let currentVersion = 0;
    try {
      const versionRows = await Zotero.DB.queryAsync(
        "SELECT version FROM leadero_schema_versions WHERE name = ?",
        ["brain"]
      );
      currentVersion = (((versionRows as unknown[]))[0] as any)?.version ?? 0;
    } catch (e) {
      Zotero.debug("[Leadero] schema.initialize: version read failed (treating as v0): " + e);
      // Table may not exist yet on first run; treat as v0 and let the
      // transaction below create it.
      currentVersion = 0;
    }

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

        // Versioned migration: only run PRAGMA + ALTER when the stored
        // version is behind, so steady-state startups skip this block.
        if (currentVersion < SCHEMA_VERSION) {
          const cols = await Zotero.DB.queryAsync(
            "PRAGMA table_info(leadero_academic_knowledge)"
          );
          const colNames = new Set((cols as unknown[]).map((c: any) => c.name));

          const migrations: Array<[string, string]> = [
            ["source_item_ids", "TEXT"],
            ["is_hidden", "INTEGER NOT NULL DEFAULT 0"],
            ["knowledge_type", "TEXT NOT NULL DEFAULT 'method'"],
            ["last_verified_at", "INTEGER"],
            // P3-#14: BeliefRevisor status field. Concepts start as 'active'.
            // 'deprecated' is set when a high-severity conflict resolves against
            // the concept; 'superseded' is reserved for merge / replace flows.
            // BeliefRevisor basic version only READS this column (does not write);
            // future revisions will flip the status as conflicts are confirmed.
            ["status", "TEXT NOT NULL DEFAULT 'active'"],
            // Paper Anatomy (v7): concept-level aggregation from the three
            // extraction layers. Written by UncertaintyStore.aggregateForConcept.
            ["modality", "TEXT NOT NULL DEFAULT 'probable'"],
            ["evidence_strength", "REAL NOT NULL DEFAULT 0"],
            ["uncertainty_score", "REAL NOT NULL DEFAULT 0"],
          ];
          for (const [col, type] of migrations) {
            if (!colNames.has(col)) {
              await Zotero.DB.queryAsync(
                `ALTER TABLE leadero_academic_knowledge ADD COLUMN ${col} ${type}`
              );
            }
          }

          // knowledge_type index (CREATE INDEX IF NOT EXISTS is idempotent)
          await Zotero.DB.queryAsync(
            "CREATE INDEX IF NOT EXISTS idx_brain_knowledge_type ON leadero_academic_knowledge(knowledge_type)"
          );
        }

        // === Paper Anatomy: three new tables (v7) ===

        // 1. Toulmin arguments (claim-level)
        // H-5: source_item_id is NOT NULL DEFAULT 0 (0 = "no source item").
        // The previous nullable column made UNIQUE(claim_id, source_item_id)
        // a no-op for pipeline-written rows (SQLite NULLs are pairwise
        // distinct → every UPSERT inserted a fresh duplicate).
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_arguments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            claim_id TEXT NOT NULL,
            claim_text TEXT NOT NULL,
            source_item_id INTEGER NOT NULL DEFAULT 0,
            datum TEXT,
            warrant TEXT,
            backing TEXT,
            qualifier TEXT,
            rebuttal TEXT,
            argument_type TEXT,
            modality TEXT NOT NULL DEFAULT 'probable',
            confidence REAL NOT NULL DEFAULT 0.5,
            section TEXT,
            location_hint TEXT,
            created_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            UNIQUE(claim_id, source_item_id)
          )
        `);
        await Zotero.DB.queryAsync(
          "CREATE INDEX IF NOT EXISTS idx_arguments_claim ON leadero_arguments(claim_id)"
        );
        await Zotero.DB.queryAsync(
          "CREATE INDEX IF NOT EXISTS idx_arguments_item ON leadero_arguments(source_item_id)"
        );
        await Zotero.DB.queryAsync(
          "CREATE INDEX IF NOT EXISTS idx_arguments_modality ON leadero_arguments(modality)"
        );

        // H-5 v8 migration: existing installs still have a nullable
        // source_item_id (NULLs are pairwise distinct in SQLite → the UNIQUE
        // constraint never fired for pipeline rows → duplicate accumulation).
        // Detect via PRAGMA and rebuild with the NOT NULL DEFAULT 0 shape,
        // deduplicating to the highest-confidence row per (claim_id, source).
        const argCols = (await Zotero.DB.queryAsync(
          "PRAGMA table_info(leadero_arguments)"
        )) as any[];
        const srcCol = argCols.find((c: any) => c.name === "source_item_id");
        if (srcCol && srcCol.notnull === 0) {
          await Zotero.DB.queryAsync(`
            CREATE TABLE leadero_arguments_v8 (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              claim_id TEXT NOT NULL,
              claim_text TEXT NOT NULL,
              source_item_id INTEGER NOT NULL DEFAULT 0,
              datum TEXT, warrant TEXT, backing TEXT, qualifier TEXT, rebuttal TEXT,
              argument_type TEXT,
              modality TEXT NOT NULL DEFAULT 'probable',
              confidence REAL NOT NULL DEFAULT 0.5,
              section TEXT, location_hint TEXT,
              created_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
              updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
              UNIQUE(claim_id, source_item_id)
            )
          `);
          // SQLite's bare-column rule: with MAX(confidence) in the GROUP BY
          // select, the other columns come from the max-confidence row.
          await Zotero.DB.queryAsync(`
            INSERT INTO leadero_arguments_v8
              (claim_id, claim_text, source_item_id, datum, warrant, backing,
               qualifier, rebuttal, argument_type, modality, confidence,
               section, location_hint, created_at, updated_at)
            SELECT claim_id, claim_text, COALESCE(source_item_id, 0),
                   datum, warrant, backing, qualifier, rebuttal, argument_type,
                   modality, MAX(confidence), section, location_hint,
                   MIN(created_at), MAX(updated_at)
            FROM leadero_arguments
            GROUP BY claim_id, COALESCE(source_item_id, 0)
          `);
          await Zotero.DB.queryAsync("DROP TABLE leadero_arguments");
          await Zotero.DB.queryAsync(
            "ALTER TABLE leadero_arguments_v8 RENAME TO leadero_arguments"
          );
          // Indexes above were attached to the dropped table — recreate.
          await Zotero.DB.queryAsync(
            "CREATE INDEX IF NOT EXISTS idx_arguments_claim ON leadero_arguments(claim_id)"
          );
          await Zotero.DB.queryAsync(
            "CREATE INDEX IF NOT EXISTS idx_arguments_item ON leadero_arguments(source_item_id)"
          );
          await Zotero.DB.queryAsync(
            "CREATE INDEX IF NOT EXISTS idx_arguments_modality ON leadero_arguments(modality)"
          );
        }

        // 2. Paper structures — PMR four-tuple (paper-level singleton)
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_paper_structures (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id INTEGER NOT NULL UNIQUE,
            problem TEXT,
            problem_keywords TEXT,
            method TEXT,
            method_keywords TEXT,
            method_type TEXT,
            result TEXT,
            result_metrics TEXT,
            limitation TEXT,
            design_type TEXT,
            domain_overlay TEXT,
            reproducibility TEXT,
            extracted_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
          )
        `);
        await Zotero.DB.queryAsync(
          "CREATE INDEX IF NOT EXISTS idx_pmr_item ON leadero_paper_structures(item_id)"
        );
        await Zotero.DB.queryAsync(
          "CREATE INDEX IF NOT EXISTS idx_pmr_design ON leadero_paper_structures(method_type)"
        );

        // 3. Uncertainty signals (claim / concept / result level)
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_uncertainty_signals (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            target_type TEXT NOT NULL,
            target_id TEXT NOT NULL,
            signal_type TEXT NOT NULL,
            modality TEXT,
            hedging_words TEXT,
            confidence REAL,
            reason TEXT,
            source_item_id INTEGER,
            detected_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            UNIQUE(target_type, target_id, signal_type)
          )
        `);
        await Zotero.DB.queryAsync(
          "CREATE INDEX IF NOT EXISTS idx_uncertainty_target ON leadero_uncertainty_signals(target_type, target_id)"
        );
        await Zotero.DB.queryAsync(
          "CREATE INDEX IF NOT EXISTS idx_uncertainty_modality ON leadero_uncertainty_signals(modality)"
        );

        // Persist schema version in DB.
        await Zotero.DB.queryAsync(
          `CREATE TABLE IF NOT EXISTS leadero_schema_versions (
            name TEXT PRIMARY KEY,
            version INTEGER NOT NULL
          )`
        );
        await Zotero.DB.queryAsync(
          "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
          ["brain", SCHEMA_VERSION]
        );
      });

      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] BrainSchema initialize error: " + e);
      throw e;
    }
  }
}

export default new BrainSchema();
