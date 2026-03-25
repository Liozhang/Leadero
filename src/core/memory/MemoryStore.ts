import type { MemoryEntry, MemoryQuery, MemoryStats } from "../../types/memory";
import { log, logError } from "../../utils/logger";

/**
 * Persistent memory storage using Zotero.DB.
 * Two tables: zotero_claw_memory (main) and zotero_claw_souls (for custom souls).
 */
class MemoryStore {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      await Zotero.DB.executeTransaction(async () => {
        // Main memory table
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS zotero_claw_memory (
            id TEXT PRIMARY KEY,
            soul_id TEXT NOT NULL,
            tier TEXT NOT NULL,
            key TEXT,
            content TEXT NOT NULL,
            timestamp INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
          )
        `);

        // Index for fast soul+tier queries
        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_claw_memory_soul_tier
          ON zotero_claw_memory (soul_id, tier)
        `);

        // Custom souls table
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS zotero_claw_souls (
            soul_id TEXT PRIMARY KEY,
            data TEXT NOT NULL,
            updated_at INTEGER NOT NULL,
            deleted INTEGER NOT NULL DEFAULT 0
          )
        `);
      });

      this.initialized = true;
      log("MemoryStore initialized");
    } catch (e) {
      logError("Failed to initialize MemoryStore:", e);
      throw e;
    }
  }

  // --- CRUD Operations ---

  async create(entry: Omit<MemoryEntry, "updatedAt">): Promise<void> {
    const now = Date.now();
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO zotero_claw_memory
        (id, soul_id, tier, key, content, timestamp, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.id,
        entry.soulId,
        entry.tier,
        entry.key || null,
        entry.content,
        entry.timestamp || now,
        now,
      ],
    );
  }

  async get(id: string): Promise<MemoryEntry | undefined> {
    const rows = (await Zotero.DB.queryAsync(
      "SELECT * FROM zotero_claw_memory WHERE id = ?",
      [id],
    )) as Array<any>;

    if (!rows || rows.length === 0) return undefined;
    return this.rowToEntry(rows[0]);
  }

  async update(id: string, updates: Partial<MemoryEntry>): Promise<void> {
    const existing = await this.get(id);
    if (!existing) return;

    const content = updates.content ?? existing.content;
    const key = updates.key !== undefined ? updates.key : existing.key;
    const now = Date.now();

    await Zotero.DB.queryAsync(
      `UPDATE zotero_claw_memory SET content = ?, key = ?, updated_at = ? WHERE id = ?`,
      [content, key, now, id],
    );
  }

  async delete(id: string): Promise<void> {
    await Zotero.DB.queryAsync(
      "DELETE FROM zotero_claw_memory WHERE id = ?",
      [id],
    );
  }

  // --- Query Operations ---

  async query(query: MemoryQuery): Promise<MemoryEntry[]> {
    let sql = "SELECT * FROM zotero_claw_memory WHERE soul_id = ?";
    const params: any[] = [query.soulId];

    if (query.tier) {
      sql += " AND tier = ?";
      params.push(query.tier);
    }

    if (query.key) {
      sql += " AND key = ?";
      params.push(query.key);
    }

    sql += " ORDER BY timestamp DESC";

    if (query.limit) {
      sql += " LIMIT ?";
      params.push(query.limit);
    }

    if (query.offset) {
      sql += " OFFSET ?";
      params.push(query.offset);
    }

    const rows = (await Zotero.DB.queryAsync(sql, params)) as Array<any>;
    return (rows || []).map((r) => this.rowToEntry(r));
  }

  async getRecentHistory(
    soulId: string,
    limit: number = 20,
  ): Promise<MemoryEntry[]> {
    return this.query({
      soulId,
      tier: "history",
      limit,
    });
  }

  async getFacts(soulId: string): Promise<MemoryEntry[]> {
    return this.query({
      soulId,
      tier: "facts",
    });
  }

  // --- Stats ---

  async getStats(): Promise<MemoryStats> {
    const rows = (await Zotero.DB.queryAsync(
      "SELECT soul_id, tier, COUNT(*) as count FROM zotero_claw_memory GROUP BY soul_id, tier",
    )) as Array<any>;

    const stats: MemoryStats = {
      totalFacts: 0,
      totalHistory: 0,
      bySoul: {},
    };

    for (const row of rows || []) {
      if (!stats.bySoul[row.soul_id]) {
        stats.bySoul[row.soul_id] = { facts: 0, history: 0 };
      }
      if (row.tier === "facts") {
        stats.totalFacts += row.count;
        stats.bySoul[row.soul_id].facts = row.count;
      } else {
        stats.totalHistory += row.count;
        stats.bySoul[row.soul_id].history = row.count;
      }
    }

    return stats;
  }

  // --- Cleanup ---

  async clearSoulMemory(soulId: string): Promise<void> {
    await Zotero.DB.queryAsync(
      "DELETE FROM zotero_claw_memory WHERE soul_id = ?",
      [soulId],
    );
  }

  async clearAllMemory(): Promise<void> {
    await Zotero.DB.queryAsync("DELETE FROM zotero_claw_memory");
  }

  /**
   * Consolidate history: keep only the last N entries, extract key facts from older ones.
   */
  async consolidateHistory(
    soulId: string,
    keepCount: number = 20,
  ): Promise<void> {
    const allHistory = await this.query({
      soulId,
      tier: "history",
    });

    if (allHistory.length <= keepCount) return;

    // allHistory is sorted DESC (newest first at index 0)
    // We want to keep the N most recent entries, which are the first keepCount entries
    // So we remove entries from index keepCount onwards (the oldest ones)
    const toRemove = allHistory.slice(keepCount);
    for (const entry of toRemove) {
      await this.delete(entry.id);
    }

    log(
      `Consolidated history for soul ${soulId}: kept ${keepCount} most recent, removed ${toRemove.length} oldest entries`,
    );
  }

  private rowToEntry(row: any): MemoryEntry {
    return {
      id: row.id,
      soulId: row.soul_id,
      tier: row.tier,
      key: row.key,
      content: row.content,
      timestamp: row.timestamp,
      updatedAt: row.updated_at,
    };
  }
}

export default new MemoryStore();
