/**
 * MemoryPrefetcher — Inject recent session summaries into system prompt.
 *
 * Provides "cold start" personalization by including recent session
 * summaries so the agent knows what was discussed previously.
 * Dynamically adjusts summary count based on context window size.
 * Zero overhead when no summaries exist.
 *
 * Also extracts tool usage and error info from structured summaries,
 * replacing the previous separate experience block system.
 */

import MemoryManager from "../memory/MemoryManager";

/** Maximum SQLite variable limit (leaving safety margin). */
const SQLITE_MAX_VARS = 900;

/** Map context window size to number of session summaries to fetch. */
function getSummaryLimit(contextWindow?: number): number {
  if (!contextWindow) return 2;
  if (contextWindow >= 128_000) return 6;
  if (contextWindow >= 32_000) return 4;
  return 2;
}

export interface PrefetchedSummaryData {
  summary: string;
  topics: string[];
  structured?: {
    toolsUsed?: string[];
    errors?: string[];
    pendingTasks?: string[];
    [key: string]: any;
  };
}

export interface PrefetchedSummaries {
  entries: Array<{ raw: any; data: PrefetchedSummaryData }>;
  recentSessionsBlock: string;
  experienceBlock: string;
}

class MemoryPrefetcher {
  /** Cached summary data to avoid duplicate DB queries within a single buildPromptBlocks call. */
  private cachedEntries: Array<{ data: PrefetchedSummaryData }> | null = null;

  /**
   * Fetch summaries once and build both context blocks.
   * Returns a combined result to avoid querying the DB twice.
   */
  async prefetchSummaries(contextWindow?: number): Promise<PrefetchedSummaries> {
    const limit = getSummaryLimit(contextWindow);
    const summaries = await MemoryManager.getRecentSummaries(limit);

    const entries: Array<{ raw: any; data: PrefetchedSummaryData }> = [];
    for (const entry of summaries) {
      try {
        const data: PrefetchedSummaryData = JSON.parse(entry.content);
        if (data.summary) {
          entries.push({ raw: entry, data });
        }
      } catch {
        // Skip malformed entries
        Zotero.debug(`[Leadero] MemoryPrefetcher: skipping malformed summary entry`);
      }
    }

    return {
      entries,
      recentSessionsBlock: this.formatRecentSessions(entries),
      experienceBlock: this.formatExperience(entries),
    };
  }

  /**
   * Build a <recent-sessions> block for injection into the system prompt.
   * Returns empty string if no summaries exist.
   */
  async fetchRecentSessionsBlock(contextWindow?: number): Promise<string> {
    const entries = await this.getOrFetchEntries(contextWindow);
    return this.formatRecentSessions(entries);
  }

  /**
   * Build an experience context block from structured session summaries.
   */
  async fetchExperienceBlock(contextWindow?: number): Promise<string> {
    const entries = await this.getOrFetchEntries(contextWindow);
    return this.formatExperience(entries);
  }

  /**
   * Fetch and cache entries for this build cycle, or return cached entries.
   * Both fetchRecentSessionsBlock and fetchExperienceBlock share this cache.
   */
  private async getOrFetchEntries(contextWindow?: number): Promise<Array<{ data: PrefetchedSummaryData }>> {
    if (this.cachedEntries !== null) return this.cachedEntries;

    const limit = getSummaryLimit(contextWindow);
    const summaries = await MemoryManager.getRecentSummaries(limit);

    const entries: Array<{ data: PrefetchedSummaryData }> = [];
    for (const entry of summaries) {
      try {
        const data: PrefetchedSummaryData = JSON.parse(entry.content);
        if (data.summary) entries.push({ data });
      } catch { Zotero.debug('[Leadero] MemoryPrefetcher: skipping malformed cached entry'); }
    }
    this.cachedEntries = entries;
    return entries;
  }

  /** Clear the entry cache (call after prompt building completes). */
  clearCache(): void {
    this.cachedEntries = null;
  }

  // ── Private formatters ──

  private formatRecentSessions(
    entries: Array<{ data: PrefetchedSummaryData }>,
  ): string {
    const lines: string[] = [];
    for (const { data } of entries) {
      const topics = data.topics?.length
        ? ` (topics: ${data.topics.join(", ")})`
        : "";
      let line = `- ${data.summary}${topics}`;
      if (data.structured?.pendingTasks?.length) {
        line += `\n  Pending: ${data.structured.pendingTasks.join("; ")}`;
      }
      lines.push(line);
    }
    if (lines.length === 0) return "";
    return `\n\n<recent-sessions>\nPrevious session context:\n${lines.join("\n")}\n</recent-sessions>`;
  }

  private formatExperience(
    entries: Array<{ data: PrefetchedSummaryData }>,
  ): string {
    const toolErrors: string[] = [];
    const toolsUsed = new Map<string, number>();

    for (const { data } of entries) {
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
