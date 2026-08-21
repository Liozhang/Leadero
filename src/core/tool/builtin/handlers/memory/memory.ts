/** memory tool handlers — user profile, facts, rules, session summaries. */

import { toErrorMessage } from '../../../../../utils/error';

const handlers = {

  async updateUserProfile(args: {
    dimension: string;
    observation: string;
  }): Promise<{ success: boolean; error?: string }> {
    const validDimensions = ["research_domain", "reading_style", "interaction_style", "output_preference", "tool_preference", "language_style"];
    if (!validDimensions.includes(args.dimension)) {
      return { success: false, error: `Invalid dimension: ${args.dimension}` };
    }
    try {
      const { addObservation } = await import("../../atomic/profile-observer");
      await addObservation(
        args.dimension as import("../../../../../types/memory").ProfileDimension,
        args.observation,
      );
      return { success: true };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  async extractUserProfile(_args: unknown, _context?: any): Promise<{
    success: boolean;
    dimensions?: Record<string, { score: number; summary: string; observations: string[] }>;
    features?: import("../../../../../types/memory").FeatureSet;
    source?: import("../../../../../types/memory").UserModelSource;
    facts?: Array<{ key: string; value: string }>;
    overallSummary?: string;
    sessionCount?: number;
    error?: string;
  }> {
    try {
      const ProfileManager = (await import("../../../../memory/ProfileManager")).default;
      // extract() = pure-code features first, agent pipeline as enhancement.
      // Works with zero LLM configured.
      const result = await ProfileManager.extract();
      return {
        success: true,
        dimensions: result.dimensions,
        features: result.features,
        source: result.source,
        facts: result.facts,
        overallSummary: result.overall_summary,
        sessionCount: result.sessionCount,
      };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  async rememberUserFact(args: {
    key: string;
    content: string;
    ttl?: string;
    category?: string;
  }): Promise<{ success: boolean; id?: string; rejected?: string; autoRenamed?: boolean; newKey?: string; error?: string }> {
    if (!args.key || !args.content) return { success: false, error: "Key and content required" };
    try {
      const { rememberFact } = await import("../../atomic/memory-observer");
      const result = await rememberFact(args.key, args.content, args.ttl, args.category);
      if (result.rejected) {
        return { success: false, rejected: result.rejected };
      }
      return { success: true, id: result.id, autoRenamed: result.autoRenamed, newKey: result.newKey };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  async getUserMemory(_args?: Record<string, never>): Promise<{
    facts: Array<{ id: string; key: string; content: string }>;
    profile: Record<string, string[]>;
  }> {
    try {
      const { getFacts, getProfileSummary } = await import("../../atomic/memory-observer");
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
      const { searchMemory } = await import("../../atomic/memory-observer");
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
  }): Promise<{ success: boolean; error?: string }> {
    if (!args.factId) return { success: false, error: "factId required" };
    try {
      const { forgetFact } = await import("../../atomic/memory-observer");
      return { success: await forgetFact(args.factId) };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  async clearUserProfile(_args: unknown, _context?: any): Promise<{ success: boolean; error?: string }> {
    try {
      const ProfileManager = (await import("../../../../memory/ProfileManager")).default;
      await ProfileManager.clearProfile();
      return { success: true };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  async setUserRule(args: { content: string }): Promise<{ success: boolean; id?: string; warning?: string; error?: string }> {
    if (!args.content || args.content.trim().length === 0) return { success: false, error: "Content required" };
    try {
      const MemoryManager = (await import("../../../../memory/MemoryManager")).default;
      return await MemoryManager.addRule(args.content.trim());
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  async removeUserRule(args: { ruleId: string }): Promise<{ success: boolean; error?: string }> {
    if (!args.ruleId) return { success: false, error: "ruleId required" };
    try {
      const MemoryManager = (await import("../../../../memory/MemoryManager")).default;
      await MemoryManager.removeRule(args.ruleId);
      return { success: true };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  async getRecentSummaries(args?: { limit?: number }): Promise<{ summaries: Array<{ sessionId: string; summary: string; topics: string[] }> }> {
    try {
      const MemoryManager = (await import("../../../../memory/MemoryManager")).default;
      const limit = args?.limit ?? 10;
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

  async recordKnowledge(args: {
    concept: string;
    description: string;
    related?: string[];
    sources?: string[];
  }): Promise<{ success: boolean; key?: string; error?: string }> {
    try {
      const MemoryManager = (await import("../../../../memory/MemoryManager")).default;
      await MemoryManager.initialize();
      const entry = await MemoryManager.addKnowledge(
        args.concept,
        args.description,
        args.related || [],
        args.sources || [],
      );
      return { success: true, key: entry.key };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  async searchRecordedKnowledge(args: {
    concept: string;
  }): Promise<{ found: boolean; entries?: Array<{ concept: string; description: string; related: string[]; sources: string[] }> }> {
    try {
      const MemoryManager = (await import("../../../../memory/MemoryManager")).default;
      await MemoryManager.initialize();
      const entries = await MemoryManager.queryKnowledge(args.concept);
      if (entries.length === 0) return { found: false };

      const parsed = entries.map(e => {
        try { return JSON.parse(e.content); } catch {           return { concept: e.key, description: e.content, related: [], sources: [] }; }
      });

      return { found: true, entries: parsed };
    } catch {
      return { found: false };
    }
  },

};

export default handlers;
