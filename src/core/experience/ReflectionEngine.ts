/**
 * ReflectionEngine — Self-evaluation for the Agent's cognitive loop.
 *
 * Two evaluation modes:
 *   Heuristic (no LLM):  After each tool failure, quick confidence scoring
 *                         based on failure frequency + error type.
 *   LLM-driven:           At session end, analyze full conversation for
 *                         satisfaction, issues, and improvement suggestions.
 *
 * Reflections are stored in the `reflections` table for cross-session learning.
 */

import type { ReflectionTrigger, ReflectionEntry, ErrorType } from "../../types/experience";

const GLOBAL_SOUL_ID = "__global__";

class ReflectionEngine {
  /**
   * Quick heuristic evaluation after a tool failure.
   * Returns confidence [0-1] based on failure patterns — lower confidence
   * means the tool likely failed for a systemic reason, not just bad luck.
   */
  async evaluateToolFailure(params: {
    toolId: string;
    errorType: ErrorType;
    errorDetail?: string;
    sessionId: string;
  }): Promise<{ confidence: number; shouldRetry: boolean }> {
    let confidence = 0.7; // baseline

    // Error type affects confidence
    switch (params.errorType) {
      case "validation":
        confidence = 0.2; // Almost certainly won't fix itself on retry
        break;
      case "timeout":
        confidence = 0.5; // May succeed with shorter request
        break;
      case "rate_limit":
        confidence = 0.6; // Backoff should help
        break;
      case "empty_result":
        confidence = 0.4; // Query issue, not transient
        break;
      case "api_error":
        confidence = 0.3; // Provider issue, may persist
        break;
      case "auth_error":
        confidence = 0.1; // Won't fix without config change
        break;
      default:
        confidence = 0.5;
    }

    // Check historical failure rate for this tool
    try {
      const { default: skillMetricsManager } = await import("../experience/SkillMetricsManager");
      const metric = await skillMetricsManager.getMetric(params.toolId);
      if (metric && metric.totalCalls >= 5) {
        const successRate = metric.successCount / metric.totalCalls;
        confidence = confidence * 0.6 + successRate * 0.4; // blend with history
      }
    } catch {
      // Can't get history — use pure heuristic confidence
    }

    const shouldRetry = confidence >= 0.4;

    // Store the quick reflection
    await this.storeReflection({
      sessionId: params.sessionId,
      soulId: GLOBAL_SOUL_ID,
      triggerType: "tool_failure",
      confidence,
      issues: [{
        type: params.errorType,
        severity: confidence < 0.3 ? "high" : confidence < 0.5 ? "medium" : "low",
        detail: `Tool ${params.toolId} failed with ${params.errorType}${params.errorDetail ? `: ${params.errorDetail.slice(0, 200)}` : ""}`,
      }],
      outcomeSummary: shouldRetry
        ? `Confidence ${Math.round(confidence * 100)}% — retry may help`
        : `Confidence ${Math.round(confidence * 100)}% — retry unlikely to help`,
    });

    return { confidence, shouldRetry };
  }

  /**
   * LLM-driven session-end global reflection.
   * Analyzes the full conversation to assess satisfaction, identify issues,
   * and generate improvement suggestions for future sessions.
   *
   * @param sessionId - The session being reflected on
   * @param messages - Full conversation transcript
   * @param toolActions - Summary of tools called during the session
   */
  async evaluateSessionEnd(params: {
    sessionId: string;
    messages: Array<{ role: string; content: string }>;
    toolActions?: Array<{ name: string; success: boolean; error?: string }>;
  }): Promise<void> {
    // Heuristic pre-assessment (always runs)
    const heuristic = this.heuristicSessionAssessment(params.toolActions);

    // LLM deep reflection (if provider available)
    let llmReflection: {
      satisfaction?: number;
      issues?: Array<{ type: string; severity: "low" | "medium" | "high"; detail: string }>;
      improvements?: string[];
      summary?: string;
    } | null = null;

    try {
      const AIProviderRegistry = (await import("../ai/AIProviderRegistry")).default;
      const provider = AIProviderRegistry.getProviderForFeature("chat");
      if (provider && provider.execute) {
        const transcript = params.messages
          .slice(-20) // Last 20 messages for context
          .map((m) => `${m.role}: ${m.content?.slice(0, 200) || ""}`)
          .join("\n");

        const prompt = `You are an agent self-evaluation system. Analyze this conversation excerpt and assess:

1. Estimated user satisfaction (0.0-1.0) based on whether the user's questions were answered, whether tool calls were appropriate, and whether there were errors.
2. 1-3 key issues that affected the interaction quality.
3. 1-3 actionable improvements for future similar sessions.

Conversation:
${transcript.slice(0, 3000)}

Respond in JSON:
{ "satisfaction": 0.8, "issues": [{"type": "...", "severity": "low|medium|high", "detail": "..."}], "improvements": ["..."] }`;

        const response = await provider.execute({
          messages: [{ role: "user", content: prompt }],
          temperature: 0.1,
          maxTokens: 400,
        });

        const text = typeof response.content === "string"
          ? response.content
          : JSON.stringify(response.content);

        try {
          const cleaned = text.replace(/```(?:json)?\s*\n?/gi, "").replace(/\n?```\s*$/gi, "").trim();
          llmReflection = JSON.parse(cleaned);
        } catch {
          // JSON parse failed — use heuristic only
        }
      }
    } catch {
      // LLM unavailable — use heuristic only
    }

    // Combine heuristic and LLM
    const satisfaction = llmReflection?.satisfaction ?? heuristic.satisfaction;
    const issues = llmReflection?.issues ?? heuristic.issues;
    const improvements = llmReflection?.improvements ?? heuristic.improvements;

    await this.storeReflection({
      sessionId: params.sessionId,
      soulId: GLOBAL_SOUL_ID,
      triggerType: "session_end",
      satisfaction,
      issues,
      improvements,
      outcomeSummary: llmReflection?.summary ?? heuristic.summary,
    });
  }

  /**
   * Build an experience insights block for system prompt injection.
   * Injects recent reflection insights to help the AI learn from past sessions.
   */
  async buildInsightsBlock(sessionId?: string): Promise<string> {
    if (!sessionId) return "";

    try {
      const rows = (await Zotero.DB.queryAsync(
        `SELECT * FROM reflections WHERE session_id != ? AND trigger_type = 'session_end'
         ORDER BY created_at DESC LIMIT 3`,
        [sessionId],
      )) as Array<any>;

      if (!rows || rows.length === 0) return "";

      const improvements = new Set<string>();
      for (const r of rows) {
        try {
          const parsed = JSON.parse(r.improvements || "[]");
          for (const imp of parsed) {
            if (improvements.size < 5) improvements.add(imp as string);
          }
        } catch { /* ignore */ }
      }

      if (improvements.size === 0) return "";

      const lines = [...improvements].map((i) => `- ${i}`);
      return `## Recent Improvement Suggestions\n${lines.join("\n")}\n\nConsider these when approaching similar tasks.`;
    } catch {
      return "";
    }
  }

  // ── Private helpers ──────────────────────────────────

  /**
   * Heuristic session assessment — always runs, no LLM needed.
   */
  private heuristicSessionAssessment(toolActions?: Array<{ name: string; success: boolean; error?: string }>): {
    satisfaction: number;
    issues: Array<{ type: string; severity: "low" | "medium" | "high"; detail: string }>;
    improvements: string[];
    summary: string;
  } {
    const actions = toolActions || [];

    const totalTools = actions.length;
    const failed = actions.filter((a) => !a.success);
    const failureRate = totalTools > 0 ? failed.length / totalTools : 0;

    let satisfaction = 1.0;
    if (failureRate > 0) satisfaction -= failureRate * 0.5;
    if (totalTools === 0) satisfaction -= 0.1; // No tool use might mean limited exploration

    const issues: Array<{ type: string; severity: "low" | "medium" | "high"; detail: string }> = [];
    for (const f of failed.slice(0, 3)) {
      issues.push({
        type: "tool_failure",
        severity: "medium",
        detail: `Tool "${f.name}" failed${f.error ? `: ${f.error.slice(0, 100)}` : ""}`,
      });
    }

    if (totalTools > 10) {
      issues.push({
        type: "efficiency",
        severity: "low",
        detail: `${totalTools} tool calls made — consider whether some could be consolidated`,
      });
    }

    const improvements: string[] = [];
    // Group failed tools by name
    const failedNames = new Set(failed.map((f) => f.name));
    if (failedNames.size > 0) {
      improvements.push(`Review error handling for: ${[...failedNames].join(", ")}`);
    }

    const summary = totalTools > 0
      ? `Used ${totalTools} tools (${totalTools - failed.length} succeeded, ${failed.length} failed). Estimated satisfaction: ${Math.round(satisfaction * 100)}%`
      : "No tools used in this session.";

    return {
      satisfaction: Math.round(satisfaction * 100) / 100,
      issues,
      improvements,
      summary,
    };
  }

  private async storeReflection(entry: Omit<ReflectionEntry, "id" | "createdAt">): Promise<void> {
    try {
      const id = `ref_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const createdAt = Date.now();

      await Zotero.DB.queryAsync(
        `INSERT INTO reflections
          (id, session_id, soul_id, trigger_type, confidence, satisfaction,
           issues, improvements, outcome_summary, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, entry.sessionId, entry.soulId, entry.triggerType,
          entry.confidence ?? null, entry.satisfaction ?? null,
          entry.issues ? JSON.stringify(entry.issues) : null,
          entry.improvements ? JSON.stringify(entry.improvements) : null,
          entry.outcomeSummary || null,
          createdAt,
        ],
      );
    } catch {
      // Reflection storage is best-effort
    }
  }
}

export default new ReflectionEngine();
