/**
 * Reading Scheduler - AI-powered reading recommendations
 *
 * Suggests what to read next based on research topics, current progress,
 * and relevance analysis via AgentEngine.
 */

import ReadingProgressManager, { type ReadingProgressEntry } from "./ReadingProgress";
import { log, logError } from "../../utils/logger";

export interface ReadingSuggestion {
  itemId: number;
  title: string;
  reason: string;
  priority: number;
  relevanceScore: number;
}

class ReadingScheduler {
  /**
   * Suggest next items to read based on current research context
   */
  async suggestNextReads(count: number = 5): Promise<ReadingSuggestion[]> {
    try {
      // Get unread items with highest priority
      const unread = await ReadingProgressManager.getReadingList({ status: "unread" });
      const reading = await ReadingProgressManager.getReadingList({ status: "reading" });

      // Also get items from Zotero library that aren't tracked yet
      const trackedIds = new Set([...unread, ...reading].map((e) => e.itemId));
      const zoteroItems = await this.getUntrackedItems(trackedIds);

      // Combine candidates
      const candidates = [
        ...reading.slice(0, 10),
        ...unread.slice(0, 20),
        ...zoteroItems.slice(0, 20),
      ];

      if (candidates.length === 0) {
        return [];
      }

      // Score and rank using AI
      const suggestions = await this.rankWithAI(candidates, count);
      return suggestions;
    } catch (e) {
      logError("ReadingScheduler.suggestNextReads error:", e);
      return [];
    }
  }

  /**
   * Estimate reading time for an item (rough estimate based on pages)
   */
  estimateReadingTime(itemId: number): { minutes: number; pages: number } {
    const item = Zotero.Items.get(itemId);
    if (!item) return { minutes: 0, pages: 0 };

    const pages = this.estimatePages(item);
    // Average academic reading speed: ~2 minutes per page
    return { minutes: pages * 2, pages };
  }

  /**
   * Generate a weekly reading plan
   */
  async generateWeeklyPlan(): Promise<Array<{ day: string; suggestions: ReadingSuggestion[] }>> {
    const allSuggestions = await this.suggestNextReads(14);
    const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

    // Distribute 2 per day
    return days.map((day, i) => ({
      day,
      suggestions: allSuggestions.slice(i * 2, (i + 1) * 2),
    }));
  }

  // ==================== Private ====================

  private async getUntrackedItems(excludeIds: Set<number>): Promise<ReadingProgressEntry[]> {
    try {
      const s = new (Zotero as any).Search();
      s.addCondition("itemType", "is", "journalArticle");
      const ids = await s.search();

      return ids
        .filter((id: number) => !excludeIds.has(id))
        .slice(0, 20)
        .map((id: number) => ({
          itemId: id,
          status: "unread" as const,
          progress: 0,
          lastPage: 0,
          totalPages: 0,
          priority: 0,
          updatedAt: Date.now(),
        }));
    } catch {
      return [];
    }
  }

  private async rankWithAI(
    candidates: ReadingProgressEntry[],
    count: number,
  ): Promise<ReadingSuggestion[]> {
    // Build item summaries for AI ranking
    const summaries: Array<{ itemId: number; title: string; abstract: string }> = [];

    for (const entry of candidates) {
      const item = Zotero.Items.get(entry.itemId);
      if (!item) continue;
      summaries.push({
        itemId: entry.itemId,
        title: item.getField("title") || "Untitled",
        abstract: (item.getField("abstractNote") || "").slice(0, 200),
      });
    }

    if (summaries.length === 0) return [];

    // Use AI to rank
    try {
      const AgentEngine = (await import("../agent/AgentEngine")).default;
      const prompt =
        "Rank these papers by reading priority for a researcher. " +
        "Consider: research novelty, methodology importance, relevance to common research themes. " +
        "Return a JSON array of objects with fields: itemId (number), reason (string), priority (1-5).\n\n" +
        "Papers:\n" +
        summaries.map((s, i) => `${i + 1}. [ID:${s.itemId}] ${s.title}\n   ${s.abstract}`).join("\n\n") +
        "\n\nReturn only the JSON array, no other text.";

      const result = await AgentEngine.execute({ message: prompt });

      try {
        const cleaned = result.content.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
        const ranked = JSON.parse(cleaned);
        return ranked.slice(0, count).map((r: any) => {
          const summary = summaries.find((s) => s.itemId === r.itemId);
          return {
            itemId: r.itemId,
            title: summary?.title || "",
            reason: r.reason || "",
            priority: r.priority || 3,
            relevanceScore: 0.8,
          };
        });
      } catch {
        // Fallback: return first N items without AI ranking
        return summaries.slice(0, count).map((s) => ({
          itemId: s.itemId,
          title: s.title,
          reason: "Added to reading list",
          priority: 3,
          relevanceScore: 0.5,
        }));
      }
    } catch (e) {
      logError("ReadingScheduler rankWithAI error:", e);
      return candidates.slice(0, count).map((c) => ({
        itemId: c.itemId,
        title: Zotero.Items.get(c.itemId)?.getField("title") || "Untitled",
        reason: "In your library",
        priority: c.priority,
        relevanceScore: 0.5,
      }));
    }
  }

  private estimatePages(item: Zotero.Item): number {
    const pages = item.getField("pages");
    if (pages) {
      const match = pages.match(/(\d+)-(\d+)/);
      if (match) return parseInt(match[2]) - parseInt(match[1]);
      const num = parseInt(pages);
      if (!isNaN(num)) return num;
    }
    return 15; // Default estimate
  }
}

export default new ReadingScheduler();
