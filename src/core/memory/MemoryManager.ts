import type { MemoryCategory, MemoryEntry, MemoryStats } from "../../types/memory";
import type { StructuredSessionSummary } from "./SessionSummarizer";
import MemoryStore from "./MemoryStore";

const GLOBAL_SOUL_ID = "__global__";
const RULES_SOFT_LIMIT = 200;

class MemoryManager {
  private initialized = false;
  private maxHistory = 200;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    await MemoryStore.initialize();
    this.initialized = true;
  }

  // --- Rules (always-injected behavioral rules) ---

  async addRule(content: string): Promise<{ success: boolean; id?: string; warning?: string }> {
    const count = await MemoryStore.getCount(GLOBAL_SOUL_ID, "rules");
    if (count >= RULES_SOFT_LIMIT) {
      return { success: false, warning: "rules_exceeded" };
    }

    const id = `rule_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await MemoryStore.create({
      id,
      soulId: GLOBAL_SOUL_ID,
      tier: "rules",
      key: id,
      content,
      timestamp: Date.now(),
    });
    return { success: true, id };
  }

  async removeRule(id: string): Promise<void> {
    await MemoryStore.delete(id);
  }

  async getRules(): Promise<MemoryEntry[]> {
    return MemoryStore.query({
      soulId: GLOBAL_SOUL_ID,
      tier: "rules",
    });
  }

  // --- Facts (long-term memory) ---

  async addFact(key: string, content: string, expiresAt?: number, category?: MemoryCategory): Promise<MemoryEntry> {
    const MAX_CONTENT_LENGTH = 500;
    if (content.length > MAX_CONTENT_LENGTH) {
      content = content.slice(0, MAX_CONTENT_LENGTH) + "...";
    }

    const entry: MemoryEntry = {
      id: `fact_${key}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      soulId: GLOBAL_SOUL_ID,
      tier: "facts",
      key,
      content,
      timestamp: Date.now(),
      updatedAt: Date.now(),
      expiresAt,
      category,
    };

    await MemoryStore.create(entry);
    return entry;
  }

  async getFacts(): Promise<MemoryEntry[]> {
    return MemoryStore.getFacts(GLOBAL_SOUL_ID);
  }

  async getFactsByCategory(category: MemoryCategory): Promise<MemoryEntry[]> {
    const now = Date.now();
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_memory WHERE soul_id = ? AND tier = ? AND category = ? AND (expires_at IS NULL OR expires_at > ?) ORDER BY timestamp DESC`,
      [GLOBAL_SOUL_ID, "facts", category, now],
    )) as Array<any>;
    return (rows || []).map((r: any) => MemoryStore.rowToEntry(r));
  }

  async getFactByKey(key: string): Promise<MemoryEntry | undefined> {
    return MemoryStore.getByKey(GLOBAL_SOUL_ID, key, "facts");
  }

  async updateFact(id: string, content: string): Promise<void> {
    await MemoryStore.update(id, { content });
  }

  async removeFact(id: string): Promise<boolean> {
    const existing = await MemoryStore.get(id);
    if (!existing || existing.tier !== "facts") return false;
    await MemoryStore.delete(id);
    return true;
  }

  // --- Stats & Cleanup ---

  async getStats(): Promise<MemoryStats> {
    return MemoryStore.getStats();
  }

  async clearAllMemory(): Promise<void> {
    await MemoryStore.clearAllMemory();
  }

  async buildRulesContext(): Promise<string> {
    const rules = await this.getRules();
    if (rules.length === 0) return "";

    // Hard cap: keep most recent rules when exceeding limit
    const MAX_RULES_IN_PROMPT = 100;
    const active = rules.length > MAX_RULES_IN_PROMPT
      ? rules.slice(-MAX_RULES_IN_PROMPT)
      : rules;

    const lines = active.map((r) => `- ${r.content}`);
    return `\n\n<user-rules>\nThe following are behavioral rules about this user. Always follow them:\n${lines.join("\n")}\n</user-rules>`;
  }

  // --- Summaries (session-level summaries) ---

  async addSummary(sessionId: string, summary: string, topics: string[], structured?: StructuredSessionSummary): Promise<void> {
    const content = JSON.stringify({ summary, topics, ...(structured ? { structured } : {}) });
    const id = `summary_${sessionId}_${Date.now()}`;
    await MemoryStore.create({
      id,
      soulId: GLOBAL_SOUL_ID,
      tier: "summary",
      key: sessionId,
      content,
      timestamp: Date.now(),
    });
  }

  async getRecentSummaries(limit: number = 10): Promise<MemoryEntry[]> {
    return MemoryStore.query({
      soulId: GLOBAL_SOUL_ID,
      tier: "summary",
      limit,
    });
  }

  // ── Memory quality tracking ──────────────────────────

  /**
   * Record that a memory was retrieved for use in a session.
   * Called by MemoryPrefetcher when it loads recent sessions.
   */
  async trackMemoryUse(memoryId: string, sessionId: string, rank?: number): Promise<void> {
    const id = `mq_${memoryId}_${sessionId}_${Date.now()}`;
    try {
      await Zotero.DB.queryAsync(
        `INSERT INTO memory_qualities
          (id, memory_id, session_id, was_used, retrieval_rank, created_at)
         VALUES (?, ?, ?, 1, ?, ?)`,
        [id, memoryId, sessionId, rank ?? null, Date.now()],
      );
    } catch {
      // Best-effort tracking
    }
  }

  /**
   * Mark a memory as relevant or irrelevant based on session outcome.
   */
  async updateMemoryRelevance(memoryId: string, relevant: boolean, score?: number): Promise<void> {
    try {
      await Zotero.DB.queryAsync(
        `UPDATE memory_qualities SET was_relevant = ?, relevance_score = ?
         WHERE memory_id = ? AND was_relevant = -1`,
        [relevant ? 1 : 0, score ?? null, memoryId],
      );
    } catch {
      // Best-effort
    }
  }

  /**
   * Get quality stats for a specific memory.
   */
  async getMemoryQuality(memoryId: string): Promise<{
    timesUsed: number;
    timesRelevant: number;
    avgRelevanceScore: number;
  } | null> {
    try {
      const rows = (await Zotero.DB.queryAsync(
        `SELECT
           COUNT(*) as used,
           SUM(CASE WHEN was_relevant = 1 THEN 1 ELSE 0 END) as relevant,
           AVG(relevance_score) as avg_score
         FROM memory_qualities WHERE memory_id = ?`,
        [memoryId],
      )) as Array<any>;

      const r = rows?.[0];
      if (!r || r.used === 0) return null;

      return {
        timesUsed: r.used,
        timesRelevant: r.relevant || 0,
        avgRelevanceScore: r.avg_score || 0,
      };
    } catch {
      return null;
    }
  }
}

export default new MemoryManager();
