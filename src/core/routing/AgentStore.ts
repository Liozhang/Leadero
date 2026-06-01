
import type { AgentConfig, RouteBinding } from "./types";

const AGENTS_TABLE = "leadero_agents";
const ROUTES_TABLE = "leadero_routes";
const SCHEMA_VERSION = 2;
const SCHEMA_PREF_KEY = "extensions.zotero.leadero.agentsSchemaVersion";

export async function initialize(): Promise<void> {
  const currentVersion = (Zotero.Prefs.get(SCHEMA_PREF_KEY, true) as number) || 0;

  if (currentVersion < SCHEMA_VERSION) {
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `CREATE TABLE IF NOT EXISTS ${AGENTS_TABLE} (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          is_default INTEGER DEFAULT 0,
          updated_at INTEGER NOT NULL
        )`,
      );
      await Zotero.DB.queryAsync(
        `CREATE TABLE IF NOT EXISTS ${ROUTES_TABLE} (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          priority INTEGER DEFAULT 0,
          updated_at INTEGER NOT NULL
        )`,
      );

      // Schema upgrade: clear stale agents/routes so they get re-seeded
      if (currentVersion > 0 && currentVersion < SCHEMA_VERSION) {
        await Zotero.DB.queryAsync(`DELETE FROM ${AGENTS_TABLE}`);
        await Zotero.DB.queryAsync(`DELETE FROM ${ROUTES_TABLE}`);
      }
    });

    Zotero.Prefs.set(SCHEMA_PREF_KEY, SCHEMA_VERSION, true);
  }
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
  } catch {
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
  } catch {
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
  const result = await (Zotero.DB as any).queryAsync(
    `DELETE FROM ${AGENTS_TABLE} WHERE id = ?`,
    [id],
  );
  return result?.changes > 0;
}

export async function getAgentCount(): Promise<number> {
  const rows = await (Zotero.DB as any).queryAsync(
    `SELECT COUNT(*) as count FROM ${AGENTS_TABLE}`,
  );
  return rows?.[0]?.count ?? 0;
}

// ==================== Route CRUD ====================

export async function listBindings(): Promise<RouteBinding[]> {
  const rows = await (Zotero.DB as any).queryAsync(
    `SELECT data FROM ${ROUTES_TABLE} ORDER BY priority DESC, updated_at DESC`,
  );
  return (rows || []).map((r: any) => JSON.parse(r.data)).filter(Boolean);
}

export async function getBinding(id: string): Promise<RouteBinding | null> {
  const rows = await (Zotero.DB as any).queryAsync(
    `SELECT data FROM ${ROUTES_TABLE} WHERE id = ?`,
    [id],
  );
  if (!rows?.length) return null;
  try {
    return JSON.parse(rows[0].data);
  } catch {
    return null;
  }
}

export async function saveBinding(binding: RouteBinding, priority: number = 0): Promise<void> {
  const data = JSON.stringify(binding);
  const now = Date.now();
  await (Zotero.DB as any).queryAsync(
    `INSERT OR REPLACE INTO ${ROUTES_TABLE} (id, data, priority, updated_at)
     VALUES (?, ?, ?, ?)`,
    [binding.id, data, priority, now],
  );
}

export async function removeBinding(id: string): Promise<boolean> {
  const result = await (Zotero.DB as any).queryAsync(
    `DELETE FROM ${ROUTES_TABLE} WHERE id = ?`,
    [id],
  );
  return result?.changes > 0;
}
