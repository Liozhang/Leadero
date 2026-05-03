/**
 * StrategyLearner — Discovers cross-session strategies from experience data.
 *
 * Two-tier approach:
 *   1. Heuristic rules: cluster by (tool_id pattern, context) → success rate
 *   2. LLM-assisted: periodically scan aggregated patterns for semantic insights
 *
 * Strategies are persisted in session_strategies table and injected into
 * the system prompt via ContextBuilder when relevant to the current task.
 */

import type { SessionStrategy } from "../../types/experience";

const MIN_SAMPLES_FOR_STRATEGY = 5;
const GLOBAL_SOUL_ID = "__global__";

class StrategyLearner {
  /**
   * Discover strategies from recent experience data.
   * Heuristic phase: group by tool co-occurrence + context patterns.
   */
  async discoverStrategies(options?: {
    minSamples?: number;
    daysBack?: number;
  }): Promise<SessionStrategy[]> {
    const daysBack = options?.daysBack ?? 30;
    const minSamples = options?.minSamples ?? MIN_SAMPLES_FOR_STRATEGY;

    const { default: experienceStore } = await import("../experience/ExperienceStore");
    const { default: skillMetricsManager } = await import("../experience/SkillMetricsManager");

    const entries = await experienceStore.getRecentEntries(daysBack, 500);
    if (entries.length < minSamples) return [];

    const metrics = await skillMetricsManager.getAllMetrics();

    const strategies: SessionStrategy[] = [];

    // Strategy 1: Tool reliability ranking
    const reliableTools = metrics
      .filter((m) => m.totalCalls >= 3)
      .sort((a, b) => {
        const rateA = a.totalCalls > 0 ? a.successCount / a.totalCalls : 0;
        const rateB = b.totalCalls > 0 ? b.successCount / b.totalCalls : 0;
        return rateB - rateA;
      });

    const unreliableTools = metrics
      .filter((m) => m.totalCalls >= 3 && m.failCount > 0)
      .sort((a, b) => {
        const rateA = a.totalCalls > 0 ? a.successCount / a.totalCalls : 0;
        const rateB = b.totalCalls > 0 ? b.successCount / b.totalCalls : 0;
        return rateA - rateB;
      });

    if (reliableTools.length >= 3) {
      const top3 = reliableTools.slice(0, 3);
      strategies.push(this.makeStrategy(
        "prefer-reliable-tools",
        `Top 3 most reliable tools: ${top3.map((t) => `${t.toolId} (${Math.round(t.successCount / t.totalCalls * 100)}%)`).join(", ")}`,
        top3.map((t) => t.toolId),
        unreliableTools.slice(0, 3).map((t) => t.toolId),
        top3[0]?.totalCalls || 0,
      ));
    }

    // Strategy 2: Search tool patterns (Chinese vs English)
    const searchEntries = entries.filter((e) =>
      e.toolId === "search-academic-literature" || e.toolId === "search-library" || e.toolId === "search-web",
    );
    if (searchEntries.length >= minSamples) {
      const chineseEntries = searchEntries.filter((e) =>
        e.inputSummary && /[\u4e00-\u9fff]/.test(e.inputSummary),
      );
      const englishEntries = searchEntries.filter((e) =>
        e.inputSummary && !/[\u4e00-\u9fff]/.test(e.inputSummary),
      );

      if (chineseEntries.length >= 3 && englishEntries.length >= 3) {
        const cnSuccess = chineseEntries.filter((e) => e.success).length / chineseEntries.length;
        const enSuccess = englishEntries.filter((e) => e.success).length / englishEntries.length;

        if (Math.abs(cnSuccess - enSuccess) > 0.15) {
          const better = cnSuccess > enSuccess ? "Chinese" : "English";
          const worse = cnSuccess > enSuccess ? "English" : "Chinese";
          strategies.push(this.makeStrategy(
            "search-language-preference",
            `${better} queries succeed more often (${Math.round(Math.max(cnSuccess, enSuccess) * 100)}% vs ${Math.round(Math.min(cnSuccess, enSuccess) * 100)}%). Consider translating ${worse} queries.`,
            cnSuccess > enSuccess
              ? ["search-academic-literature", "search-library"]
              : ["search-web"],
            [],
            searchEntries.length,
          ));
        }
      }
    }

    // Strategy 3: Write operations that commonly fail
    const writeFailures = entries.filter((e) =>
      !e.success && ["create-note", "update-tags", "update-item-field", "append-to-note"].includes(e.toolId),
    );
    if (writeFailures.length >= 3) {
      const byTool = new Map<string, number>();
      for (const wf of writeFailures) {
        byTool.set(wf.toolId, (byTool.get(wf.toolId) || 0) + 1);
      }
      const topFailTool = [...byTool.entries()].sort((a, b) => b[1] - a[1])[0];
      if (topFailTool && topFailTool[1] >= 3) {
        strategies.push(this.makeStrategy(
          "write-tool-caution",
          `${topFailTool[0]} has failed ${topFailTool[1]} times recently. Verify item existence and field validity before using.`,
          [topFailTool[0]],
          [],
          topFailTool[1],
        ));
      }
    }

    // Persist discovered strategies
    await this.persistStrategies(strategies);

    return strategies;
  }

  /**
   * Suggest strategies relevant to a query context.
   * Called by ContextBuilder to inject into system prompt.
   */
  async suggestStrategy(context?: {
    toolIds?: string[];
    query?: string;
  }): Promise<SessionStrategy[]> {
    const strategies = await this.getActiveStrategies();
    if (strategies.length === 0) return [];

    const relevant: SessionStrategy[] = [];

    for (const s of strategies) {
      // Match by tool overlap
      if (context?.toolIds && s.recommendedTools.some((t) => context.toolIds!.includes(t))) {
        relevant.push(s);
        continue;
      }
      if (context?.toolIds && s.avoidedTools.some((t) => context.toolIds!.includes(t))) {
        relevant.push(s);
        continue;
      }
      // Match by query language
      if (context?.query && s.strategyKey === "search-language-preference") {
        relevant.push(s);
      }
    }

    return relevant.slice(0, 3);
  }

  /**
   * Build a strategy hints block for system prompt injection.
   */
  async buildStrategyHintsBlock(context?: {
    toolIds?: string[];
    query?: string;
  }): Promise<string> {
    const relevant = await this.suggestStrategy(context);
    if (relevant.length === 0) return "";

    const lines = relevant.map((s) => `- ${s.patternDesc}`);
    return `## Strategy Hints (learned from past sessions)\n${lines.join("\n")}`;
  }

  // ── LLM-assisted deep strategy discovery ─────────────

  /**
   * Use LLM to analyze aggregated failure/success data for non-obvious patterns.
   * Called periodically (not every session) to keep costs low.
   */
  async deepAnalyze(transcript?: string): Promise<string | null> {
    try {
      const { default: experienceStore } = await import("../experience/ExperienceStore");
      const { default: failurePatterns } = await import("../experience/FailurePatternAnalyzer");
      const AIProviderRegistry = (await import("../ai/AIProviderRegistry")).default;

      const provider = AIProviderRegistry.getProviderForFeature("chat");
      if (!provider || !provider.execute) return null;

      const patterns = await failurePatterns.detectPatterns();
      const stats = await experienceStore.query({ limit: 100 });

      const successRate = stats.length > 0
        ? stats.filter((s) => s.success).length / stats.length
        : 0;

      const patternText = patterns.length > 0
        ? patterns.map((p) => `- ${p.errorType} on ${p.toolIds.join(", ")} (${p.frequency}x): ${p.suggestedFix || "no fix suggested"}`).join("\n")
        : "No failure patterns detected.";

      const toolSummary = this.buildToolSummary(stats);

      const prompt = `Analyze this agent execution data and identify 1-3 actionable strategies for improvement:

Overall success rate: ${Math.round(successRate * 100)}% (${stats.length} calls)

Tool performance:
${toolSummary}

Failure patterns:
${patternText}

${transcript ? `Session context: ${transcript.slice(0, 500)}` : ""}

Respond with 1-3 concise strategy recommendations in this format:
- [Strategy Name]: [One sentence describing the pattern and recommendation]`;

      const response = await provider.execute({
        messages: [{ role: "user", content: prompt }],
        temperature: 0.1,
        maxTokens: 300,
      });

      return typeof response.content === "string" ? response.content : null;
    } catch {
      return null;
    }
  }

  // ── Private helpers ──────────────────────────────────

  private makeStrategy(
    key: string,
    desc: string,
    recommended: string[],
    avoided: string[],
    sampleCount: number,
  ): SessionStrategy {
    const now = Date.now();
    return {
      id: `strat_${key}_${now}`,
      soulId: GLOBAL_SOUL_ID,
      strategyKey: key,
      patternDesc: desc,
      successRate: 0,
      sampleCount,
      recommendedTools: recommended,
      avoidedTools: avoided,
      lastUsedAt: now,
      createdAt: now,
      updatedAt: now,
    };
  }

  private async getActiveStrategies(): Promise<SessionStrategy[]> {
    try {
      const rows = (await Zotero.DB.queryAsync(
        "SELECT * FROM session_strategies WHERE soul_id = ? ORDER BY updated_at DESC LIMIT 10",
        [GLOBAL_SOUL_ID],
      )) as Array<any>;

      return (rows || []).map((r: any) => ({
        id: r.id,
        soulId: r.soul_id,
        strategyKey: r.strategy_key,
        patternDesc: r.pattern_desc,
        successRate: r.success_rate || 0,
        sampleCount: r.sample_count || 0,
        recommendedTools: JSON.parse(r.recommended_tools || "[]"),
        avoidedTools: JSON.parse(r.avoided_tools || "[]"),
        contextHints: r.context_hints ? JSON.parse(r.context_hints) : undefined,
        lastUsedAt: r.last_used_at ?? null,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));
    } catch {
      return [];
    }
  }

  private async persistStrategies(strategies: SessionStrategy[]): Promise<void> {
    for (const s of strategies) {
      try {
        await Zotero.DB.queryAsync(
          `INSERT OR REPLACE INTO session_strategies
            (id, soul_id, strategy_key, pattern_desc, success_rate, sample_count,
             recommended_tools, avoided_tools, context_hints, last_used_at,
             created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            s.id, s.soulId, s.strategyKey, s.patternDesc, s.successRate,
            s.sampleCount, JSON.stringify(s.recommendedTools),
            JSON.stringify(s.avoidedTools),
            s.contextHints ? JSON.stringify(s.contextHints) : null,
            s.lastUsedAt ?? null, s.createdAt, s.updatedAt,
          ],
        );
      } catch {
        // Persist failure shouldn't block discovery
      }
    }
  }

  private buildToolSummary(entries: Array<{ toolId: string; success: boolean }>): string {
    const grouped = new Map<string, { total: number; success: number }>();
    for (const e of entries) {
      const g = grouped.get(e.toolId) || { total: 0, success: 0 };
      g.total++;
      if (e.success) g.success++;
      grouped.set(e.toolId, g);
    }

    return [...grouped.entries()]
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 10)
      .map(([tool, stats]) =>
        `- ${tool}: ${stats.success}/${stats.total} (${Math.round(stats.success / stats.total * 100)}%)`,
      )
      .join("\n");
  }
}

export default new StrategyLearner();
