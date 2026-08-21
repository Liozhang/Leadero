/**
 * ProtocolSchema - Database schema initialization for Methods
 *
 * Creates and migrates five tables:
 * - leadero_protocols: Protocol metadata + flexible parameter dictionary
 * - leadero_pipelines: Pipeline metadata + markdown source
 * - leadero_pipeline_steps: Parsed step sequence per pipeline
 * - leadero_protocol_versions: Protocol version snapshots (audit trail)
 * - leadero_pipeline_versions: Pipeline version snapshots
 *
 * Schema version is persisted in leadero_schema_versions (per-module row "protocol"),
 * shared pattern with BrainSchema.
 *
 * @module core/protocol/ProtocolSchema
 */

const SCHEMA_VERSION = 1;
const SCHEMA_NAME = 'protocol';

class ProtocolSchema {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    let currentVersion: number;
    try {
      const versionRows = await Zotero.DB.queryAsync(
        "SELECT version FROM leadero_schema_versions WHERE name = ?",
        [SCHEMA_NAME]
      );
      currentVersion = ((versionRows as unknown[])[0] as any)?.version ?? 0;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\protocol\ProtocolSchema: " + e);
      currentVersion = 0;
    }

    if (currentVersion >= SCHEMA_VERSION) return;

    try {
      await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `CREATE TABLE IF NOT EXISTS leadero_schema_versions (name TEXT PRIMARY KEY, version INTEGER NOT NULL)`
      );

      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_protocols (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          category TEXT NOT NULL,
          subcategory TEXT,
          purpose TEXT,
          parameters TEXT NOT NULL,
          steps TEXT,
          source_type TEXT NOT NULL,
          source_item_id INTEGER,
          source_url TEXT,
          source_ref TEXT,
          source_file_path TEXT,
          source_file_name TEXT,
          source_attachment_item_id INTEGER,
          source_fetched_at INTEGER,
          parent_protocol_id TEXT,
          version INTEGER NOT NULL DEFAULT 1,
          is_preset INTEGER NOT NULL DEFAULT 0,
          tags TEXT,
          execution_count INTEGER NOT NULL DEFAULT 0,
          last_executed_at INTEGER,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          deleted INTEGER NOT NULL DEFAULT 0
        )
      `);
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_protocols_category ON leadero_protocols(category)`
      );
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_protocols_source ON leadero_protocols(source_type, source_item_id)`
      );

      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_pipelines (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          description TEXT,
          category TEXT,
          markdown_source TEXT NOT NULL,
          source_type TEXT,
          source_item_id INTEGER,
          parent_pipeline_id TEXT,
          version INTEGER NOT NULL DEFAULT 1,
          is_preset INTEGER NOT NULL DEFAULT 0,
          tags TEXT,
          execution_count INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          deleted INTEGER NOT NULL DEFAULT 0
        )
      `);
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_pipelines_category ON leadero_pipelines(category)`
      );

      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_pipeline_steps (
          id TEXT PRIMARY KEY,
          pipeline_id TEXT NOT NULL,
          step_order INTEGER NOT NULL,
          protocol_id TEXT,
          raw_text TEXT NOT NULL,
          parameters_override TEXT,
          branch_label TEXT,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (pipeline_id) REFERENCES leadero_pipelines(id)
        )
      `);
      await Zotero.DB.queryAsync(
        `CREATE INDEX IF NOT EXISTS idx_pipeline_steps_pipeline ON leadero_pipeline_steps(pipeline_id, step_order)`
      );

      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_protocol_versions (
          id TEXT PRIMARY KEY,
          protocol_id TEXT NOT NULL,
          version INTEGER NOT NULL,
          snapshot TEXT NOT NULL,
          change_summary TEXT,
          changed_by TEXT,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (protocol_id) REFERENCES leadero_protocols(id)
        )
      `);

      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_pipeline_versions (
          id TEXT PRIMARY KEY,
          pipeline_id TEXT NOT NULL,
          version INTEGER NOT NULL,
          snapshot TEXT NOT NULL,
          change_summary TEXT,
          changed_by TEXT,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (pipeline_id) REFERENCES leadero_pipelines(id)
        )
      `);

      await Zotero.DB.queryAsync(
        "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
        [SCHEMA_NAME, SCHEMA_VERSION]
      );
    });

      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] ProtocolSchema initialize error: " + e);
      throw e;
    }
  }
}

export default new ProtocolSchema();
