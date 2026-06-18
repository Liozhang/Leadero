/** memory skill handlers — user profile, facts, rules, session summaries. */

const handlers = {

  async updateUserProfile(args: {
    dimension: string;
    observation: string;
  }): Promise<{ success: boolean }> {
    const validDimensions = ["research_domain", "reading_style", "interaction_style", "output_preference", "tool_preference", "language_style"];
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

  async extractUserProfile(_args: {}, _context?: any): Promise<{
    success: boolean;
    dimensions?: Record<string, { score: number; summary: string; observations: string[] }>;
    facts?: Array<{ key: string; value: string }>;
    overallSummary?: string;
    sessionCount?: number;
    error?: string;
  }> {
    try {
      const ProfileManager = (await import("../../../memory/ProfileManager")).default;
      const result = await ProfileManager.buildFromAllSessions();
      return {
        success: true,
        dimensions: result.dimensions,
        facts: result.facts,
        overallSummary: result.overall_summary,
        sessionCount: result.sessionCount,
      };
    } catch (e: any) {
      return { success: false, error: e.message || String(e) };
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

  async clearUserProfile(_args: {}, _context?: any): Promise<{ success: boolean; error?: string }> {
    try {
      const ProfileManager = (await import("../../../memory/ProfileManager")).default;
      await ProfileManager.clearProfile();
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message || String(e) };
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

  // ── Experience system handlers ───────────────────────

  async getSkillStats(_args?: Record<string, never>): Promise<{
    tools: Array<{ toolId: string; totalCalls: number; successRate: number; avgDurationMs: number }>;
    overall: { totalCalls: number; overallSuccessRate: number };
  }> {
    try {
      const { default: skillMetricsManager } = await import("../../../experience/SkillMetricsManager");
      const all = await skillMetricsManager.getAllMetrics();

      const tools = all.map((m) => ({
        toolId: m.toolId,
        totalCalls: m.totalCalls,
        successRate: m.totalCalls > 0 ? Math.round(m.successCount / m.totalCalls * 100) / 100 : 0,
        avgDurationMs: m.avgDurationMs,
      }));

      const totalCalls = all.reduce((sum, m) => sum + m.totalCalls, 0);
      const totalSuccess = all.reduce((sum, m) => sum + m.successCount, 0);

      return {
        tools: tools.sort((a, b) => b.totalCalls - a.totalCalls),
        overall: {
          totalCalls,
          overallSuccessRate: totalCalls > 0 ? Math.round(totalSuccess / totalCalls * 100) / 100 : 0,
        },
      };
    } catch {
      return { tools: [], overall: { totalCalls: 0, overallSuccessRate: 0 } };
    }
  },

  async getFailurePatterns(_args?: Record<string, never>): Promise<{
    patterns: Array<{ errorType: string; toolIds: string[]; frequency: number; suggestedFix?: string }>;
  }> {
    try {
      const { default: failurePatterns } = await import("../../../experience/FailurePatternAnalyzer");
      const patterns = await failurePatterns.detectPatterns();
      return {
        patterns: patterns.map((p) => ({
          errorType: p.errorType,
          toolIds: p.toolIds,
          frequency: p.frequency,
          suggestedFix: p.suggestedFix,
        })),
      };
    } catch {
      return { patterns: [] };
    }
  },

  async diagnoseTool(args: { toolId: string }): Promise<{
    toolId: string;
    exists: boolean;
    stats?: { totalCalls: number; successRate: number; avgDurationMs: number; dominantError?: string };
    recentFailures?: string[];
    failurePatterns?: Array<{ errorType: string; frequency: number }>;
  }> {
    try {
      const { default: skillMetricsManager } = await import("../../../experience/SkillMetricsManager");
      const { default: experienceStore } = await import("../../../experience/ExperienceStore");

      const [metric, recentFails] = await Promise.all([
        skillMetricsManager.getMetric(args.toolId),
        experienceStore.getRecentFailures(args.toolId, 10),
      ]);

      if (!metric) {
        return { toolId: args.toolId, exists: false };
      }

      return {
        toolId: args.toolId,
        exists: true,
        stats: {
          totalCalls: metric.totalCalls,
          successRate: metric.totalCalls > 0 ? Math.round(metric.successCount / metric.totalCalls * 100) / 100 : 0,
          avgDurationMs: metric.avgDurationMs,
          dominantError: metric.dominantError,
        },
        recentFailures: recentFails.map((f) => f.errorDetail || "Unknown error"),
        failurePatterns: metric.errorPatterns
          .filter((p) => p.count >= 2)
          .map((p) => ({ errorType: p.errorType, frequency: p.count })),
      };
    } catch {
      return { toolId: args.toolId, exists: false };
    }
  },

  async getExperienceInsights(_args?: Record<string, never>): Promise<{
    topTools: Array<{ toolId: string; successRate: number; totalCalls: number }>;
    worstTools: Array<{ toolId: string; successRate: number; totalCalls: number; dominantError?: string }>;
    failurePatterns: Array<{ errorType: string; toolIds: string[]; frequency: number }>;
  }> {
    try {
      const { default: skillMetricsManager } = await import("../../../experience/SkillMetricsManager");
      const { default: failurePatterns } = await import("../../../experience/FailurePatternAnalyzer");

      const [top, worst, patterns] = await Promise.all([
        skillMetricsManager.getTopTools(5),
        skillMetricsManager.getWorstTools(5),
        failurePatterns.detectPatterns({ minFrequency: 2 }),
      ]);

      return {
        topTools: top,
        worstTools: worst,
        failurePatterns: patterns.map((p) => ({
          errorType: p.errorType,
          toolIds: p.toolIds,
          frequency: p.frequency,
        })),
      };
    } catch {
      return { topTools: [], worstTools: [], failurePatterns: [] };
    }
  },

  async recordKnowledge(args: {
    concept: string;
    description: string;
    related?: string[];
    sources?: string[];
  }): Promise<{ success: boolean; key?: string }> {
    try {
      const MemoryManager = (await import("../../../memory/MemoryManager")).default;
      await MemoryManager.initialize();
      const entry = await MemoryManager.addKnowledge(
        args.concept,
        args.description,
        args.related || [],
        args.sources || [],
      );
      return { success: true, key: entry.key };
    } catch {
      return { success: false };
    }
  },

  async searchRecordedKnowledge(args: {
    concept: string;
  }): Promise<{ found: boolean; entries?: Array<{ concept: string; description: string; related: string[]; sources: string[] }> }> {
    try {
      const MemoryManager = (await import("../../../memory/MemoryManager")).default;
      await MemoryManager.initialize();
      const entries = await MemoryManager.queryKnowledge(args.concept);
      if (entries.length === 0) return { found: false };

      const parsed = entries.map(e => {
        try { return JSON.parse(e.content); } catch { return { concept: e.key, description: e.content, related: [], sources: [] }; }
      });

      return { found: true, entries: parsed };
    } catch {
      return { found: false };
    }
  },

};

export default handlers;
