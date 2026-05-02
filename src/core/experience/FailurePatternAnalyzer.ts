/**
 * FailurePatternAnalyzer — Detects recurring failure clusters from experience_log.
 *
 * Scans recent failures grouped by (error_type, tool_id) and surfaces patterns
 * that repeat frequently enough to warrant attention. Pure heuristic — no LLM.
 *
 * A pattern is detected when:
 *   - Same (error_type, tool_id) appears >= MIN_FREQUENCY times
 *   - Within the lookback window (default 30 days)
 */

import type { FailurePattern, ErrorType } from "../../types/experience";

const MIN_FREQUENCY = 3;
const DEFAULT_LOOKBACK_DAYS = 30;

class FailurePatternAnalyzer {
  /**
   * Scan recent failures and detect recurring patterns.
   */
  async detectPatterns(options?: {
    lookbackDays?: number;
    minFrequency?: number;
  }): Promise<FailurePattern[]> {
    const lookbackDays = options?.lookbackDays ?? DEFAULT_LOOKBACK_DAYS;
    const minFreq = options?.minFrequency ?? MIN_FREQUENCY;
    const since = Date.now() - lookbackDays * 24 * 60 * 60 * 1000;

    const { default: experienceStore } = await import("../experience/ExperienceStore");
    const failures = await experienceStore.query({ success: false, since, limit: 500 });

    if (failures.length === 0) return [];

    // Group by (error_type, tool_id)
    const groups = new Map<string, {
      errorType: ErrorType;
      toolIds: Set<string>;
      count: number;
      sampleInputs: string[];
      lastObserved: number;
    }>();

    for (const f of failures) {
      const errorType = f.errorType || "unknown";
      const toolId = f.toolId;
      const key = `${errorType}::${toolId}`;

      let group = groups.get(key);
      if (!group) {
        group = {
          errorType,
          toolIds: new Set(),
          count: 0,
          sampleInputs: [],
          lastObserved: 0,
        };
        groups.set(key, group);
      }

      group.toolIds.add(toolId);
      group.count++;
      if (group.sampleInputs.length < 3 && f.inputSummary) {
        group.sampleInputs.push(f.inputSummary);
      }
      if (f.createdAt > group.lastObserved) {
        group.lastObserved = f.createdAt;
      }
    }

    // Filter patterns meeting minimum frequency
    const patterns: FailurePattern[] = [];
    for (const [, group] of groups) {
      if (group.count < minFreq) continue;

      // Detect conditions from sample inputs
      const conditions: Record<string, string> = {};
      const samples = group.sampleInputs.filter(Boolean);
      if (samples.length >= 2) {
        if (samples.every((s) => /[\u4e00-\u9fff]/.test(s))) {
          conditions.queryLanguage = "zh-CN";
        }
        const avgLen = samples.reduce((sum, s) => sum + s.length, 0) / samples.length;
        if (avgLen > 100) {
          conditions.avgInputLength = "long";
        } else if (avgLen < 20) {
          conditions.avgInputLength = "short";
        }
      }

      patterns.push({
        errorType: group.errorType,
        toolIds: Array.from(group.toolIds),
        frequency: group.count,
        sampleInputs: group.sampleInputs,
        conditions: Object.keys(conditions).length > 0 ? conditions : undefined,
        suggestedFix: this.suggestFix(group.errorType, Array.from(group.toolIds)),
        lastObserved: group.lastObserved,
      });
    }

    // Sort by frequency (most frequent first)
    return patterns.sort((a, b) => b.frequency - a.frequency);
  }

  /**
   * Get patterns for a specific tool only.
   */
  async getPatternsForTool(toolId: string): Promise<FailurePattern[]> {
    const all = await this.detectPatterns();
    return all.filter((p) => p.toolIds.includes(toolId));
  }

  /**
   * Get a summary of failure patterns suitable for system prompt injection.
   */
  async buildPatternsBlock(): Promise<string> {
    const patterns = await this.detectPatterns({ minFrequency: 3 });
    if (patterns.length === 0) return "";

    const topPatterns = patterns.slice(0, 5);
    const lines = topPatterns.map((p) => {
      const tools = p.toolIds.join(", ");
      const fix = p.suggestedFix ? ` → ${p.suggestedFix}` : "";
      return `- **${p.errorType}** on ${tools} (${p.frequency}x)${fix}`;
    });

    return `## Known Failure Patterns\n${lines.join("\n")}\n\nWhen using these tools, consider the patterns above.`;
  }

  // ── Heuristic fix suggestions ────────────────────────

  private suggestFix(errorType: ErrorType, toolIds: string[]): string | undefined {
    switch (errorType) {
      case "empty_result":
        return "Try broader search terms or verify the item/library exists before calling";
      case "validation":
        return "Check parameter types and required fields before calling";
      case "timeout":
        return "Consider reducing result size or splitting into smaller requests";
      case "rate_limit":
        return "Space out calls or reduce concurrency";
      case "auth_error":
        return "Check API key / provider configuration";
      case "api_error":
        return "Fall back to alternative provider or retry with backoff";
      default:
        return undefined;
    }
  }
}

export default new FailurePatternAnalyzer();
