import type { MemoryEntry, MemoryStats } from "../../types/memory";
import MemoryStore from "./MemoryStore";

const GLOBAL_SOUL_ID = "__global__";

class MemoryManager {
  private initialized = false;
  private maxHistory = 200;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    await MemoryStore.initialize();
    this.initialized = true;
  }

  // --- Facts (long-term memory) ---

  async addFact(key: string, content: string): Promise<MemoryEntry> {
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
    };

    await MemoryStore.create(entry);
    return entry;
  }

  async getFacts(): Promise<MemoryEntry[]> {
    return MemoryStore.getFacts(GLOBAL_SOUL_ID);
  }

  async updateFact(id: string, content: string): Promise<void> {
    await MemoryStore.update(id, { content });
  }

  async removeFact(id: string): Promise<void> {
    await MemoryStore.delete(id);
  }

  // --- History (short-term conversation log) ---

  async addHistoryEntry(role: string, content: string): Promise<MemoryEntry> {
    const entry: MemoryEntry = {
      id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      soulId: GLOBAL_SOUL_ID,
      tier: "history",
      key: role,
      content,
      timestamp: Date.now(),
      updatedAt: Date.now(),
    };

    await MemoryStore.create(entry);

    const historyCount = (await MemoryStore.getRecentHistory(GLOBAL_SOUL_ID, 1000)).length;
    if (historyCount > this.maxHistory) {
      await MemoryStore.consolidateHistory(GLOBAL_SOUL_ID, this.maxHistory);
    }

    return entry;
  }

  async getRecentHistory(limit: number = 20): Promise<MemoryEntry[]> {
    return MemoryStore.getRecentHistory(GLOBAL_SOUL_ID, limit);
  }

  // --- Stats & Cleanup ---

  async getStats(): Promise<MemoryStats> {
    return MemoryStore.getStats();
  }

  async clearAllMemory(): Promise<void> {
    await MemoryStore.clearAllMemory();
  }

  async buildMemoryContext(): Promise<string> {
    const facts = await this.getFacts();
    const history = await this.getRecentHistory(10);

    let context = "";

    if (facts.length > 0) {
      context += "\n## Things Remembered About the User\n";
      context += "The following was learned from previous conversations. Use it if relevant to the current task, ignore otherwise.\n";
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

    if (!context) return "";

    return `<memory-context>\n[System note: The following is recalled memory context, NOT new user input.]\n\n${context}\n</memory-context>`;
  }
}

export default new MemoryManager();
