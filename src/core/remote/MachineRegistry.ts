import { createMachineTable, MACHINE_TABLE } from "./machineSchema";
import type { Machine } from "./types";

function rowToMachine(row: Record<string, any>): Machine {
  return {
    id: row.id,
    name: row.name,
    host: row.host,
    port: row.port as number,
    user: row.user,
    authType: row.auth_type as Machine["authType"],
    authRef: row.auth_ref || "",
    tags: (row.tags as string || "").split(",").map((t: string) => t.trim()).filter(Boolean),
    workingDir: row.working_dir || undefined,
    poolSize: row.pool_size as number,
    isDefault: !!row.is_default,
    enabled: !!row.enabled,
    createdAt: row.created_at as number,
    updatedAt: row.updated_at as number,
  };
}

export class MachineRegistry {
  private static _instance: MachineRegistry | null = null;
  private initialized = false;

  static getInstance(): MachineRegistry {
    if (!MachineRegistry._instance) {
      MachineRegistry._instance = new MachineRegistry();
    }
    return MachineRegistry._instance;
  }

  async initialize(): Promise<void> {
    await createMachineTable();
    this.initialized = true;
  }

  private ensureInit(): void {
    if (!this.initialized) {
      throw new Error("MachineRegistry not initialized. Call initialize() first.");
    }
  }

  async listMachines(): Promise<Machine[]> {
    this.ensureInit();
    const rows = await Zotero.DB.queryAsync(`SELECT * FROM ${MACHINE_TABLE} ORDER BY created_at`);
    return (rows as any[]).map(rowToMachine);
  }

  async getMachine(id: string): Promise<Machine | null> {
    this.ensureInit();
    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM ${MACHINE_TABLE} WHERE id = ?`, [id]
    );
    if (!rows || (rows as unknown[]).length === 0) return null;
    return rowToMachine(((rows as unknown[])[0] as any));
  }

  async saveMachine(machine: Machine): Promise<void> {
    this.ensureInit();
    const now = Date.now();
    const tagsStr = machine.tags.join(",");

    await Zotero.DB.executeTransaction(async () => {
      if (machine.isDefault) {
        await Zotero.DB.queryAsync(
          `UPDATE ${MACHINE_TABLE} SET is_default = 0 WHERE is_default = 1`
        );
      }
      await Zotero.DB.queryAsync(
        `INSERT OR REPLACE INTO ${MACHINE_TABLE}
         (id, name, host, port, user, auth_type, auth_ref, tags, working_dir,
          pool_size, is_default, enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          machine.id, machine.name, machine.host, machine.port, machine.user,
          machine.authType, machine.authRef, tagsStr, machine.workingDir || null,
          machine.poolSize, machine.isDefault ? 1 : 0, machine.enabled ? 1 : 0,
          machine.createdAt || now, now,
        ]
      );
    });
  }

  async removeMachine(id: string): Promise<void> {
    this.ensureInit();
    await Zotero.DB.queryAsync(`DELETE FROM ${MACHINE_TABLE} WHERE id = ?`, [id]);
  }

  async setDefaultMachine(id: string): Promise<void> {
    this.ensureInit();
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `UPDATE ${MACHINE_TABLE} SET is_default = 0 WHERE is_default = 1`
      );
      await Zotero.DB.queryAsync(
        `UPDATE ${MACHINE_TABLE} SET is_default = 1 WHERE id = ?`, [id]
      );
    });
  }

  async getByTags(tags: string[]): Promise<Machine[]> {
    this.ensureInit();
    const allMachines = await this.listMachines();
    const lowerTags = tags.map((t) => t.toLowerCase());
    return allMachines.filter(
      (m) =>
        m.enabled &&
        m.tags.some((t) => lowerTags.includes(t.toLowerCase()))
    );
  }
}

export default MachineRegistry.getInstance();
