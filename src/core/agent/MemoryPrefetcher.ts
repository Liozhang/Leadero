/**
 * MemoryPrefetcher — Inject recent session summaries into system prompt.
 *
 * Provides "cold start" personalization by including the last 2 session
 * summaries so the agent knows what was discussed previously.
 * Zero overhead when no summaries exist.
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
}

export default new MemoryPrefetcher();
