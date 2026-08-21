
import type { AgentConfig } from "./types";

const AGENTS_TABLE = "leadero_agents";
const SCHEMA_VERSION = 3;

export async function initialize(): Promise<void> {
  await Zotero.DB.executeTransaction(async () => {
    // Ensure versions table exists
    await Zotero.DB.queryAsync(
      `CREATE TABLE IF NOT EXISTS leadero_schema_versions (name TEXT PRIMARY KEY, version INTEGER NOT NULL)`
    );

    // Read current schema version from DB
    const rows = await Zotero.DB.queryAsync(
      "SELECT version FROM leadero_schema_versions WHERE name = ?", ["agent"]
    );
    const currentVersion = ((rows as unknown[])[0] as any)?.version ?? 0;

    if (currentVersion < SCHEMA_VERSION) {
      await Zotero.DB.queryAsync(
        `CREATE TABLE IF NOT EXISTS ${AGENTS_TABLE} (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          is_default INTEGER DEFAULT 0,
          updated_at INTEGER NOT NULL
        )`,
      );

      // Schema upgrade: clear stale agents so they get re-seeded
      if (currentVersion > 0 && currentVersion < SCHEMA_VERSION) {
        await Zotero.DB.queryAsync(`DELETE FROM ${AGENTS_TABLE}`);
      }

      await Zotero.DB.queryAsync(
        "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
        ["agent", SCHEMA_VERSION]
      );
    }
  });
}

// ==================== Agent CRUD ====================

export async function listAgents(): Promise<AgentConfig[]> {
  const rows = await (Zotero.DB as any).queryAsync(
    `SELECT data FROM ${AGENTS_TABLE} ORDER BY is_default DESC, updated_at DESC`,
  );
  return (rows || []).map((r: any) => JSON.parse(r.data)).filter(Boolean);
}

export async function getAgent(id: string): Promise<AgentConfig | null> {
  const rows = await (Zotero.DB as any).queryAsync(
    `SELECT data FROM ${AGENTS_TABLE} WHERE id = ?`,
    [id],
  );
  if (!rows?.length) return null;
  try {
    return JSON.parse(rows[0].data);
  } catch (e) {
    Zotero.debug("[Leadero] src\core\routing\AgentStore: " + e);
    return null;
  }
}

export async function getDefaultAgent(): Promise<AgentConfig | null> {
  const rows = await (Zotero.DB as any).queryAsync(
    `SELECT data FROM ${AGENTS_TABLE} WHERE is_default = 1 LIMIT 1`,
  );
  if (!rows?.length) return null;
  try {
    return JSON.parse(rows[0].data);
  } catch (e) {
    Zotero.debug("[Leadero] src\core\routing\AgentStore: " + e);
    return null;
  }
}

export async function saveAgent(config: AgentConfig): Promise<void> {
  const data = JSON.stringify(config);
  const now = Date.now();
  await (Zotero.DB as any).queryAsync(
    `INSERT OR REPLACE INTO ${AGENTS_TABLE} (id, data, is_default, updated_at)
     VALUES (?, ?, ?, ?)`,
    [config.id, data, config.default ? 1 : 0, now],
  );
}

export async function removeAgent(id: string): Promise<boolean> {
  // L-42: Zotero.DB.queryAsync returns undefined for DELETE (no `changes`
  // property), so `result?.changes > 0` was always false. Check existence
  // first to return an honest boolean.
  const existing = await getAgent(id);
  if (!existing) return false;
  await (Zotero.DB as any).queryAsync(
    `DELETE FROM ${AGENTS_TABLE} WHERE id = ?`,
    [id],
  );
  return true;
}

export async function getAgentCount(): Promise<number> {
  const rows = await (Zotero.DB as any).queryAsync(
    `SELECT COUNT(*) as count FROM ${AGENTS_TABLE}`,
  );
  return rows?.[0]?.count ?? 0;
}
