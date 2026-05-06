/**
 * MemoryPrefetcher — Inject recent session summaries into system prompt.
 *
 * Provides "cold start" personalization by including the last 2 session
 * summaries so the agent knows what was discussed previously.
 * Zero overhead when no summaries exist.
 *
 * Also extracts tool usage and error info from structured summaries,
 * replacing the previous separate experience block system.
 */

import MemoryManager from "../memory/MemoryManager";

class MemoryPrefetcher {
  /**
   * Build a <recent-sessions> block for injection into the system prompt.
   * Returns empty string if no summaries exist.
   */
  async buildRecentSessionsBlock(): Promise<string> {
    const summaries = await MemoryManager.getRecentSummaries(2);
    if (summaries.length === 0) return "";

    const lines: string[] = [];
    for (const entry of summaries) {
      try {
        const data = JSON.parse(entry.content);
        if (data.summary) {
          const topics = data.topics?.length
            ? ` (topics: ${data.topics.join(", ")})`
            : "";
          let line = `- ${data.summary}${topics}`;

          // Extract pending tasks from structured summaries for cold-start continuity
          if (data.structured?.pendingTasks?.length) {
            line += `\n  Pending: ${data.structured.pendingTasks.join("; ")}`;
          }

          lines.push(line);
        }
      } catch {
        // Skip malformed entries
      }
    }

    if (lines.length === 0) return "";

    return `\n\n<recent-sessions>\nPrevious session context:\n${lines.join("\n")}\n</recent-sessions>`;
  }

  /**
   * Build an experience context block from structured session summaries.
   * Extracts tool usage and error info, replacing the previous
   * FailurePatternAnalyzer + StrategyLearner system.
   */
  async buildExperienceBlock(): Promise<string> {
    const summaries = await MemoryManager.getRecentSummaries(2);
    if (summaries.length === 0) return "";

    const toolErrors: string[] = [];
    const toolsUsed = new Map<string, number>();

    for (const entry of summaries) {
      try {
        const data = JSON.parse(entry.content);
        const s = data.structured;
        if (!s) continue;

        if (s.toolsUsed?.length) {
          for (const tool of s.toolsUsed) {
            toolsUsed.set(tool, (toolsUsed.get(tool) || 0) + 1);
          }
        }

        if (s.errors?.length) {
          for (const err of s.errors) {
            toolErrors.push(err);
          }
        }
      } catch {
        // Skip malformed entries
      }
    }

    const parts: string[] = [];

    if (toolsUsed.size > 0) {
      const toolList = [...toolsUsed.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([tool, count]) => `${tool} (${count}x)`)
        .join(", ");
      parts.push(`Recent tool usage: ${toolList}`);
    }

    if (toolErrors.length > 0) {
      const errorList = toolErrors.slice(0, 3).map(e => `- ${e}`).join("\n");
      parts.push(`Recent errors encountered:\n${errorList}`);
    }

    if (parts.length === 0) return "";
    return `\n\n<recent-experience>\n${parts.join("\n\n")}\n</recent-experience>`;
  }
}

export default new MemoryPrefetcher();
