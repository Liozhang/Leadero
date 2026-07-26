/**
 * AuditSchema — Database schema for audit log + datasource snapshots.
 *
 * Two tables:
 *   - leadero_audit_log: every write op (insert/update/delete/clear/import/export)
 *   - leadero_datasource_snapshots: full-table or per-row JSON snapshots taken
 *     before destructive operations; used for restore.
 */

import { createSchema } from "./schemaBase";
import { tableExists } from "./utils/schema";

const SCHEMA_VERSION = 1;
const PREF_KEY = "audit.schemaVersion";

export default createSchema({
  version: SCHEMA_VERSION,
  prefKey: PREF_KEY,
  selfHeal: async () => {
    const logOk = await tableExists("leadero_audit_log");
    const snapOk = await tableExists("leadero_datasource_snapshots");
    return !(logOk && snapOk);
  },
  up: (from, _to) => {
    const steps: (() => Promise<unknown>)[] = [];
    if (from < 1) {
      steps.push(
        () => Zotero.DB.queryAsync(`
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
        `),
        () => Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_audit_log_ts
          ON leadero_audit_log(timestamp)
        `),
        () => Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_audit_log_table
          ON leadero_audit_log(table_name)
        `),
        () => Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_audit_log_agent
          ON leadero_audit_log(agent_id)
        `),
        () => Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_datasource_snapshots (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp   INTEGER NOT NULL,
            agent_id    TEXT,
            table_name  TEXT NOT NULL,
            reason      TEXT NOT NULL,
            row_count   INTEGER NOT NULL,
            data        TEXT NOT NULL
          )
        `),
        () => Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_snapshots_ts
          ON leadero_datasource_snapshots(timestamp)
        `),
        () => Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_snapshots_table
          ON leadero_datasource_snapshots(table_name)
        `),
      );
    }
    return steps;
  },
});
