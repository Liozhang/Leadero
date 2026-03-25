import type { MemoryEntry, MemoryStats } from "../../types/memory";
import MemoryStore from "./MemoryStore";
import { log } from "../../utils/logger";

class MemoryManager {
  private initialized = false;
  private maxHistoryPerSoul = 20;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    await MemoryStore.initialize();
    this.initialized = true;
    log("MemoryManager initialized");
  }

  // --- Facts (long-term memory) ---

  async addFact(
    soulId: string,
    key: string,
    content: string,
  ): Promise<MemoryEntry> {
    const entry: MemoryEntry = {
      id: `fact_${soulId}_${key}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      soulId,
      tier: "facts",
      key,
      content,
      timestamp: Date.now(),
      updatedAt: Date.now(),
    };

    await MemoryStore.create(entry);
    log(`Added fact for soul ${soulId}: ${key}`);
    return entry;
  }

  async getFacts(soulId: string): Promise<MemoryEntry[]> {
    return MemoryStore.getFacts(soulId);
  }

  async updateFact(id: string, content: string): Promise<void> {
    await MemoryStore.update(id, { content });
  }

  async removeFact(id: string): Promise<void> {
    await MemoryStore.delete(id);
  }

  // --- History (short-term conversation log) ---

  async addHistoryEntry(
    soulId: string,
    role: string,
    content: string,
  ): Promise<MemoryEntry> {
    const entry: MemoryEntry = {
      id: `hist_${soulId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      soulId,
      tier: "history",
      key: role,
      content,
      timestamp: Date.now(),
      updatedAt: Date.now(),
    };

    await MemoryStore.create(entry);

    // Check if we need to consolidate
    const historyCount = (await MemoryStore.getRecentHistory(soulId, 1000)).length;
    if (historyCount > this.maxHistoryPerSoul) {
      await MemoryStore.consolidateHistory(soulId, this.maxHistoryPerSoul);
    }

    return entry;
  }

  async getRecentHistory(
    soulId: string,
    limit: number = 20,
  ): Promise<MemoryEntry[]> {
    return MemoryStore.getRecentHistory(soulId, limit);
  }

  // --- Stats & Cleanup ---

  async getStats(): Promise<MemoryStats> {
    return MemoryStore.getStats();
  }

  async clearSoulMemory(soulId: string): Promise<void> {
    await MemoryStore.clearSoulMemory(soulId);
    log(`Cleared memory for soul: ${soulId}`);
  }

  async clearAllMemory(): Promise<void> {
    await MemoryStore.clearAllMemory();
    log("Cleared all memory");
  }

  /**
   * Build memory context string for system prompt.
   */
  async buildMemoryContext(soulId: string): Promise<string> {
    const facts = await this.getFacts(soulId);
    const history = await this.getRecentHistory(soulId, 10);

    let context = "";

    if (facts.length > 0) {
      context += "\n## Known Facts About the User\n";
      for (const fact of facts) {
        context += `- ${fact.key}: ${fact.content}\n`;
      }
    }

    if (history.length > 0) {
      context += "\n## Recent Conversation\n";
      for (const entry of history.slice(-6)) {
        const role = entry.key === "user" ? "User" : "Assistant";
        context += `${role}: ${entry.content.slice(0, 200)}${entry.content.length > 200 ? "..." : ""}\n`;
      }
    }

    return context;
  }
}

export default new MemoryManager();
