/**
 * AuditSchema — Database schema for audit log + datasource snapshots.
 *
 * Two tables:
 *   - leadero_audit_log: every write op (insert/update/delete/clear/import/export)
 *   - leadero_datasource_snapshots: full-table or per-row JSON snapshots taken
 *     before destructive operations; used for restore.
 *
 * @module core/data/AuditSchema
 */

const SCHEMA_VERSION = 1;
const PREF_KEY = "audit.schemaVersion";

class AuditSchema {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    const currentVersion =
      (Zotero.Prefs.get(PREF_KEY, true) as number) ?? 0;

    try {
      await Zotero.DB.executeTransaction(async () => {
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_audit_log (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp       INTEGER NOT NULL,
            agent_id        TEXT,
            operation       TEXT NOT NULL,
            table_name      TEXT NOT NULL,
            record_key      TEXT,
            before          TEXT,
            after           TEXT,
            affected_count  INTEGER DEFAULT 1,
            snapshot_id     INTEGER
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_audit_log_ts
          ON leadero_audit_log(timestamp)
        `);
        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_audit_log_table
          ON leadero_audit_log(table_name)
        `);
        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_audit_log_agent
          ON leadero_audit_log(agent_id)
        `);

        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_datasource_snapshots (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp   INTEGER NOT NULL,
            agent_id    TEXT,
            table_name  TEXT NOT NULL,
            reason      TEXT NOT NULL,
            row_count   INTEGER NOT NULL,
            data        TEXT NOT NULL
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_snapshots_ts
          ON leadero_datasource_snapshots(timestamp)
        `);
        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_snapshots_table
          ON leadero_datasource_snapshots(table_name)
        `);
      });

      Zotero.Prefs.set(PREF_KEY, SCHEMA_VERSION, true);
      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] AuditSchema initialize error: " + e);
    }
  }
}

export default new AuditSchema();
