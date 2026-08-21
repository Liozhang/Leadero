/**
 * TrackingSchema — Database schema initialization for the unified tracking system.
 *
 * Creates four tables that replace the legacy dual tracking model
 * (item_tracks/item_changes + leadero_domain_entities/activities):
 *   - leadero_entities         : unified tracked subjects (item, researcher, ...)
 *   - leadero_tracking_events  : unified event stream with a `digested` flag for
 *                                research backflow (see injectIncrementalEvidence)
 *   - leadero_themes           : view-only grouping (replaces leadero_domains for tracking)
 *   - leadero_theme_entities   : many-to-many + is_key flag
 *
 * Legacy tables are intentionally left untouched (no migration, no reads) per the
 * "ignore backward compatibility" decision — users rebuild tracking in the new schema.
 *
 * Follows the BrainSchema pattern: read version outside the transaction (tolerant of a
 * missing versions table), CREATE TABLE IF NOT EXISTS + version-gated migrations inside
 * the transaction, then persist the version row.
 *
 * @module core/tracking/schema/TrackingSchema
 */

const SCHEMA_VERSION = 1;

class TrackingSchema {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Read current schema version from DB. The versions table is created lazily
    // inside the transaction below, so on a fresh install the SELECT returns no
    // rows and currentVersion falls back to 0.
    let currentVersion = 0;
    try {
      const versionRows = await Zotero.DB.queryAsync(
        "SELECT version FROM leadero_schema_versions WHERE name = ?",
        ["tracking"]
      );
      currentVersion = (((versionRows as unknown[]))[0] as any)?.version ?? 0;
    } catch (e) {
      Zotero.debug("[Leadero] TrackingSchema: " + e);
      // Table may not exist yet on first run; treat as v0 and let the
      // transaction below create it.
      currentVersion = 0;
    }

    try {
      await Zotero.DB.executeTransaction(async () => {
        // === leadero_entities ===
        // Unified tracked subject. `kind` distinguishes Zotero Items ('item', with
        // metadata.zoteroItemId) from discovered entities ('researcher', etc.).
        // `strategies` is a JSON array of TrackingStrategy[] (multi-source fallback).
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_entities (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            kind            TEXT NOT NULL,
            name            TEXT NOT NULL,
            aliases         TEXT,
            description     TEXT NOT NULL DEFAULT '',
            metadata        TEXT,
            strategies      TEXT,
            status          TEXT NOT NULL DEFAULT 'idle',
            last_active_at  INTEGER,
            source          TEXT NOT NULL DEFAULT 'ai',
            created_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            updated_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            UNIQUE(kind, name)
          )
        `);

        await Zotero.DB.queryAsync(
          `CREATE INDEX IF NOT EXISTS idx_entities_kind ON leadero_entities(kind)`
        );
        await Zotero.DB.queryAsync(
          `CREATE INDEX IF NOT EXISTS idx_entities_status ON leadero_entities(status)`
        );

        // === leadero_tracking_events ===
        // Unified event stream. `digested` is the research-backflow anchor:
        // injectIncrementalEvidence reads undigested events and marks them
        // consumed so they are not re-injected on the next research run.
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_tracking_events (
            id            TEXT PRIMARY KEY,
            entity_id     INTEGER NOT NULL REFERENCES leadero_entities(id) ON DELETE CASCADE,
            strategy_idx  INTEGER NOT NULL DEFAULT 0,
            change_type   TEXT NOT NULL,
            summary       TEXT NOT NULL,
            detail        TEXT,
            detected_at   INTEGER NOT NULL,
            importance    TEXT NOT NULL DEFAULT 'medium',
            read          INTEGER NOT NULL DEFAULT 0,
            digested      INTEGER NOT NULL DEFAULT 0
          )
        `);

        await Zotero.DB.queryAsync(
          `CREATE INDEX IF NOT EXISTS idx_events_entity_time ON leadero_tracking_events(entity_id, detected_at)`
        );
        await Zotero.DB.queryAsync(
          `CREATE INDEX IF NOT EXISTS idx_events_unread ON leadero_tracking_events(read, detected_at)`
        );
        await Zotero.DB.queryAsync(
          `CREATE INDEX IF NOT EXISTS idx_events_undigested ON leadero_tracking_events(digested, detected_at)`
        );

        // === leadero_themes ===
        // View-only grouping of entities. Does NOT own tracking strategies
        // (entities are global; themes only filter which activities to show).
        // `last_research_at` is the backflow time cursor.
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_themes (
            id              TEXT PRIMARY KEY,
            name            TEXT NOT NULL,
            seed_keywords   TEXT,
            seed_paper_ids  TEXT,
            scope           TEXT,
            collection_id   INTEGER,
            last_research_at INTEGER,
            config          TEXT,
            created_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            updated_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
          )
        `);

        // === leadero_theme_entities ===
        // Many-to-many association. `is_key` marks key entities (anchors) that
        // receive priority in research backflow. Entities are shared globally;
        // detaching a theme-entity link does NOT delete the entity or stop tracking.
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_theme_entities (
            theme_id    TEXT NOT NULL REFERENCES leadero_themes(id) ON DELETE CASCADE,
            entity_id   INTEGER NOT NULL REFERENCES leadero_entities(id) ON DELETE CASCADE,
            is_key      INTEGER NOT NULL DEFAULT 0,
            added_at    INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            PRIMARY KEY (theme_id, entity_id)
          )
        `);

        await Zotero.DB.queryAsync(
          `CREATE INDEX IF NOT EXISTS idx_theme_entities_entity ON leadero_theme_entities(entity_id)`
        );

        // Versioned migrations: only run when the stored version is behind.
        // Steady-state startups skip this block.
        if (currentVersion < SCHEMA_VERSION) {
          // No column migrations yet for v1; future versions add ALTER/PRAGMA
          // checks here, guarded by `if (currentVersion < N)`.
        }

        // Persist schema version in DB (shared table, created defensively).
        await Zotero.DB.queryAsync(
          `CREATE TABLE IF NOT EXISTS leadero_schema_versions (
            name TEXT PRIMARY KEY,
            version INTEGER NOT NULL
          )`
        );
        await Zotero.DB.queryAsync(
          "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
          ["tracking", SCHEMA_VERSION]
        );
      });

      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] TrackingSchema initialize error: " + e);
      throw e;
    }
  }
}

export default new TrackingSchema();
