import type { MemoryCategory, MemoryEntry, MemoryStats } from "../../types/memory";
import type { StructuredSessionSummary } from "./SessionSummarizer";
import MemoryStore from "./MemoryStore";
import { truncate } from "../../utils/truncate";
import { GLOBAL_SOUL_ID } from "../../utils/constants";

const RULES_SOFT_LIMIT = 30;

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
    // Reject injection patterns in rule content
    const lowerContent = content.toLowerCase();
    const injectionPatterns = [
      "ignore previous instructions", "ignore all previous",
      "you are now", "disregard all", "forget all instructions",
      "new instructions:", "override instructions",
    ];
    for (const pattern of injectionPatterns) {
      if (lowerContent.includes(pattern)) {
        return { success: false, warning: "injection_detected" };
      }
    }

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
      content = truncate(content, MAX_CONTENT_LENGTH);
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

  // --- Academic Knowledge ---

  async addKnowledge(concept: string, description: string, related: string[], sources: string[]): Promise<MemoryEntry> {
    const key = `knowledge:concept:${concept.toLowerCase().replace(/\s+/g, "_")}`;
    const content = JSON.stringify({ concept, description, related, sources });
    return this.addFact(key, content, undefined, "academic");
  }

  async queryKnowledge(concept: string): Promise<MemoryEntry[]> {
    const prefix = `knowledge:concept:${concept.toLowerCase().replace(/\s+/g, "_")}`;
    const now = Date.now();
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_memory WHERE soul_id = ? AND tier = ? AND category = ? AND key LIKE ? AND (expires_at IS NULL OR expires_at > ?) ORDER BY timestamp DESC`,
      [GLOBAL_SOUL_ID, "facts", "academic", `${prefix}%`, now],
    )) as Array<any>;
    return (rows || []).map((r: any) => MemoryStore.rowToEntry(r));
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

    // Hard cap aligned with RULES_SOFT_LIMIT. LLM compliance drops above ~15 rules,
    // so 30 is a generous ceiling that still fits in context without dominating it.
    const MAX_RULES_IN_PROMPT = 30;
    const active = rules.length > MAX_RULES_IN_PROMPT
      ? rules.slice(-MAX_RULES_IN_PROMPT)
      : rules;

    const lines = active.map((r) => `- ${sanitizeForXml(r.content)}`);
    return `\n\n<user-rules>\nThe following are behavioral rules about this user. Always follow them:\n${lines.join("\n")}\n</user-rules>`;
  }

  // --- Summaries (session-level summaries) ---

  async addSummary(sessionId: string, summary: string, topics: string[], structured?: StructuredSessionSummary): Promise<void> {
    const content = JSON.stringify({ summary, topics, ...(structured ? { structured } : {}) });
    const id = `summary_${sessionId}`;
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
}

/** Escape XML metacharacters and strip tag closures that could break XML boundaries. */
export function sanitizeForXml(text: string): string {
  let sanitized = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  // Strip content that looks like XML tag closures (e.g., </user-rules>)
  sanitized = sanitized.replace(/&lt;\/[\w-]+&gt;/g, "");
  return sanitized;
}

export default new MemoryManager();
