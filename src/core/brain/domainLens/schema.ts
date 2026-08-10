/**
 * LensSchema - Database schema initialization for Domain Lens
 *
 * Creates four tables backing the Domain Lens feature:
 *   - leadero_lens_inquiries            (analysis questions / scopes)
 *   - leadero_brain_property_annotations (importance / necessity / novelty /
 *                                        consensus scores per target)
 *   - leadero_external_sources          (imported non-Zotero text)
 *   - leadero_brain_contradictions      (detected conflicting claims)
 *
 * Follows the same pattern as BrainSchema.initialize(): version is persisted
 * in leadero_schema_versions (per-module row "lens"), and all DDL runs inside
 * a single Zotero.DB.executeTransaction so CREATE TABLE IF NOT EXISTS is
 * idempotent across reloads.
 *
 * @module core/brain/domainLens/schema
 */

const SCHEMA_VERSION = 1;

class LensSchema {
  async initialize(): Promise<void> {
    // v1 has no column migrations yet, so we don't gate DDL on the stored
    // version — CREATE TABLE IF NOT EXISTS makes the run idempotent. When a
    // future bump adds ALTER TABLE migrations, reintroduce the version read
    // (see BrainSchema for the canonical pattern).
    try {
      await Zotero.DB.executeTransaction(async () => {
        // === leadero_lens_inquiries ===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_lens_inquiries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            question TEXT NOT NULL,
            scope_type TEXT NOT NULL,
            scope TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            created_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            last_run_at INTEGER
          )
        `);

        // === leadero_brain_property_annotations ===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_brain_property_annotations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            inquiry_id INTEGER NOT NULL REFERENCES leadero_lens_inquiries(id) ON DELETE CASCADE,
            target_type TEXT NOT NULL,
            target_id INTEGER NOT NULL,
            importance REAL,
            importance_reason TEXT,
            necessity REAL,
            necessity_reason TEXT,
            novelty REAL,
            novelty_reason TEXT,
            consensus_state TEXT,
            consensus_reason TEXT,
            computed_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            UNIQUE(inquiry_id, target_type, target_id)
          )
        `);
        await Zotero.DB.queryAsync(
          `CREATE INDEX IF NOT EXISTS idx_lens_anno_inquiry ON leadero_brain_property_annotations(inquiry_id)`,
        );
        await Zotero.DB.queryAsync(
          `CREATE INDEX IF NOT EXISTS idx_lens_anno_target ON leadero_brain_property_annotations(target_type, target_id)`,
        );

        // === leadero_external_sources ===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_external_sources (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source_kind TEXT NOT NULL,
            ref TEXT,
            title TEXT,
            raw_text TEXT NOT NULL,
            added_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
          )
        `);

        // === leadero_brain_contradictions ===
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_brain_contradictions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            inquiry_id INTEGER REFERENCES leadero_lens_inquiries(id) ON DELETE SET NULL,
            claim_id INTEGER,
            type TEXT NOT NULL,
            severity REAL NOT NULL DEFAULT 0.5,
            stance_a TEXT,
            stance_b TEXT,
            evidence_a_ids TEXT,
            evidence_b_ids TEXT,
            detected_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            resolved_at INTEGER,
            resolution TEXT,
            status TEXT NOT NULL DEFAULT 'active'
          )
        `);
        await Zotero.DB.queryAsync(
          `CREATE INDEX IF NOT EXISTS idx_brain_contradictions_claim ON leadero_brain_contradictions(claim_id)`,
        );
        await Zotero.DB.queryAsync(
          `CREATE INDEX IF NOT EXISTS idx_brain_contradictions_status ON leadero_brain_contradictions(status)`,
        );
        await Zotero.DB.queryAsync(
          `CREATE INDEX IF NOT EXISTS idx_brain_contradictions_type ON leadero_brain_contradictions(type)`,
        );

        // Persist schema version. leadero_schema_versions is created by
        // BrainSchema; CREATE TABLE IF NOT EXISTS here keeps LensSchema
        // self-sufficient if it ever initializes first.
        await Zotero.DB.queryAsync(
          `CREATE TABLE IF NOT EXISTS leadero_schema_versions (
            name TEXT PRIMARY KEY,
            version INTEGER NOT NULL
          )`,
        );
        await Zotero.DB.queryAsync(
          "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
          ["lens", SCHEMA_VERSION],
        );
      });
    } catch (e) {
      Zotero.debug("[Leadero] LensSchema initialize error: " + e);
      throw e;
    }
  }
}

export default new LensSchema();
