export const MACHINE_TABLE = "leadero_machines";

export async function createMachineTable(): Promise<void> {
  await Zotero.DB.queryAsync(`
    CREATE TABLE IF NOT EXISTS ${MACHINE_TABLE} (
      id           TEXT PRIMARY KEY,
      name         TEXT NOT NULL,
      host         TEXT NOT NULL,
      port         INTEGER NOT NULL DEFAULT 22,
      user         TEXT NOT NULL,
      auth_type    TEXT NOT NULL DEFAULT 'key',
      auth_ref     TEXT DEFAULT '',
      tags         TEXT NOT NULL DEFAULT '',
      working_dir  TEXT DEFAULT '',
      pool_size    INTEGER NOT NULL DEFAULT 2,
      is_default   INTEGER NOT NULL DEFAULT 0,
      enabled      INTEGER NOT NULL DEFAULT 1,
      created_at   INTEGER NOT NULL,
      updated_at   INTEGER NOT NULL
    )
  `) as any;
}
