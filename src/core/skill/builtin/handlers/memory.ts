/** memory skill handlers — user profile, facts, rules, session summaries. */

const handlers = {

  async updateUserProfile(args: {
    dimension: string;
    observation: string;
  }): Promise<{ success: boolean }> {
    const validDimensions = ["research_context", "cognitive_profile", "psychological_traits", "behavioral_patterns", "workflow_preferences"];
    if (!validDimensions.includes(args.dimension)) {
      return { success: false };
    }
    try {
      const { addObservation } = await import("../atomic/profile-observer");
      await addObservation(
        args.dimension as import("../../../../types/memory").ProfileDimension,
        args.observation,
      );
      return { success: true };
    } catch {
      return { success: false };
    }
  },

  async extractUserProfile(_args: {}, _context?: any): Promise<string> {
    try {
      const { buildFromAllSessions } = await import("../../../memory/ProfileBuilder");
      const result = await buildFromAllSessions();
      return JSON.stringify(result);
    } catch (e: any) {
      return "Profile extraction failed: " + (e.message || String(e));
    }
  },

  async rememberUserFact(args: {
    key: string;
    content: string;
    ttl?: string;
    category?: string;
  }): Promise<{ success: boolean; id?: string; rejected?: string; autoRenamed?: boolean; newKey?: string }> {
    if (!args.key || !args.content) return { success: false };
    try {
      const { rememberFact } = await import("../atomic/memory-observer");
      const result = await rememberFact(args.key, args.content, args.ttl, args.category);
      if (result.rejected) {
        return { success: false, rejected: result.rejected };
      }
      return { success: true, id: result.id, autoRenamed: result.autoRenamed, newKey: result.newKey };
    } catch {
      return { success: false };
    }
  },

  async getUserMemory(args?: Record<string, never>): Promise<{
    facts: Array<{ id: string; key: string; content: string }>;
    profile: Record<string, string[]>;
  }> {
    try {
      const { getFacts, getProfileSummary } = await import("../atomic/memory-observer");
      const [facts, profile] = await Promise.all([getFacts(), getProfileSummary()]);
      return { facts, profile };
    } catch {
      return { facts: [], profile: {} };
    }
  },

  async searchUserMemory(args: {
    keywords: string | string[];
    limit?: number;
    dimension?: string;
  }): Promise<{ results: Array<{ source: string; dimension?: string; id?: string; key?: string; content: string; score: number }> }> {
    const keywords = Array.isArray(args.keywords) ? args.keywords : [args.keywords];
    if (!keywords || keywords.length === 0 || keywords.every(k => !k)) return { results: [] };
    try {
      const { searchMemory } = await import("../atomic/memory-observer");
      const results = await searchMemory(keywords, {
        limit: args.limit,
        dimension: args.dimension,
      });
      return { results };
    } catch {
      return { results: [] };
    }
  },

  async forgetUserFact(args: {
    factId: string;
  }): Promise<{ success: boolean }> {
    if (!args.factId) return { success: false };
    try {
      const { forgetFact } = await import("../atomic/memory-observer");
      return { success: await forgetFact(args.factId) };
    } catch {
      return { success: false };
    }
  },

  async setUserRule(args: { content: string }): Promise<{ success: boolean; id?: string; warning?: string }> {
    if (!args.content || args.content.trim().length === 0) return { success: false };
    try {
      const MemoryManager = (await import("../../../memory/MemoryManager")).default;
      return await MemoryManager.addRule(args.content.trim());
    } catch {
      return { success: false };
    }
  },

  async removeUserRule(args: { ruleId: string }): Promise<{ success: boolean }> {
    if (!args.ruleId) return { success: false };
    try {
      const MemoryManager = (await import("../../../memory/MemoryManager")).default;
      await MemoryManager.removeRule(args.ruleId);
      return { success: true };
    } catch {
      return { success: false };
    }
  },

  async getRecentSummaries(args?: { limit?: number }): Promise<{ summaries: Array<{ sessionId: string; summary: string; topics: string[] }> }> {
    try {
      const MemoryManager = (await import("../../../memory/MemoryManager")).default;
      const limit = args?.limit || 10;
      const entries = await MemoryManager.getRecentSummaries(limit);
      const summaries = entries.map((e) => {
        try {
          const parsed = JSON.parse(e.content);
          return { sessionId: e.key, summary: parsed.summary || "", topics: parsed.topics || [] };
        } catch {
          return { sessionId: e.key, summary: e.content, topics: [] };
        }
      });
      return { summaries };
    } catch {
      return { summaries: [] };
    }
  },

};

export default handlers;
