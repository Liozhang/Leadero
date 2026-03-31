/**
 * Journal Advisor - Recommend journals for manuscript submission
 *
 * Analyzes a paper's content, methodology, and topic to recommend
 * suitable journals, considering the user's existing library patterns.
 */

import { log, logError } from "../../utils/logger";

export interface JournalRecommendation {
  journal: string;
  reason: string;
  fitScore: number;
  openAccess: boolean;
  estimatedImpact?: string;
}

class JournalAdvisor {
  /**
   * Recommend journals for a paper
   */
  async recommendJournals(
    itemId: number,
    options: { field?: string; openAccess?: boolean } = {},
  ): Promise<JournalRecommendation[]> {
    const item = Zotero.Items.get(itemId);
    if (!item) throw new Error("Item not found: " + itemId);

    const title = item.getField("title") || "";
    const abstract = item.getField("abstractNote") || "";
    const tags = (item.getTags() || []).map((t: any) => t.tag).join(", ");

    // Analyze journal distribution in the user's library
    const libraryJournals = await this.analyzeLibraryJournals();
    const topJournals = libraryJournals.slice(0, 10).map((j) => j.journal).join(", ");

    try {
      const AgentEngine = (await import("../agent/AgentEngine")).default;
      const result = await AgentEngine.execute({
        message:
          "Based on this paper's topic, methodology, and scope, recommend 5 suitable journals for submission.\n\n" +
          "Paper: " + title + "\n" +
          "Abstract: " + abstract.slice(0, 500) + "\n" +
          "Tags: " + tags + "\n" +
          (options.field ? "Field: " + options.field + "\n" : "") +
          (options.openAccess ? "Requirement: Open Access preferred\n" : "") +
          "\nUser's library journal distribution: " + topJournals + "\n\n" +
          'Respond in JSON: [{"journal":"...","reason":"...","fitScore":0.9,"openAccess":true,"estimatedImpact":"Q1"}]',
      });

      try {
        const cleaned = result.content.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
        return JSON.parse(cleaned);
      } catch {
        return [];
      }
    } catch (e) {
      logError("JournalAdvisor.recommendJournals error:", e);
      return [];
    }
  }

  /**
   * Analyze how well a specific journal fits the paper
   */
  async analyzeJournalFit(
    itemId: number,
    journalName: string,
  ): Promise<{
    fitScore: number;
    strengths: string[];
    concerns: string[];
    recommendation: string;
  }> {
    const item = Zotero.Items.get(itemId);
    if (!item) throw new Error("Item not found");

    // Get stats for this journal from library
    const stats = await this.getJournalStats(journalName);

    try {
      const AgentEngine = (await import("../agent/AgentEngine")).default;
      const result = await AgentEngine.execute({
        message:
          "Analyze the fit between this paper and the journal \"" + journalName + "\".\n\n" +
          "Paper: " + (item.getField("title") || "") + "\n" +
          "Abstract: " + (item.getField("abstractNote") || "").slice(0, 400) + "\n" +
          "Journal stats from library: " + stats.totalPapers + " papers, " +
          "topics: " + stats.topTopics.join(", ") + "\n\n" +
          'Respond in JSON: {"fitScore":0.8,"strengths":["..."],"concerns":["..."],"recommendation":"..."}',
      });

      const cleaned = result.content.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
      return JSON.parse(cleaned);
    } catch (e) {
      logError("JournalAdvisor.analyzeJournalFit error:", e);
      return { fitScore: 0, strengths: [], concerns: [], recommendation: "Analysis failed" };
    }
  }

  /**
   * Get statistics about a journal from the user's library
   */
  async getJournalStats(journalName: string): Promise<{
    totalPapers: number;
    topTopics: string[];
    yearRange: { min: string; max: string };
  }> {
    try {
      const s = new (Zotero as any).Search();
      s.addCondition("publicationTitle", "contains", journalName);
      const ids = await s.search();
      const items = Zotero.Items.get(ids).filter(Boolean);

      const tags = new Map<string, number>();
      let minYear = "9999";
      let maxYear = "0000";

      for (const item of items) {
        const year = item.getField("date")?.slice(0, 4) || "";
        if (year) {
          if (year < minYear) minYear = year;
          if (year > maxYear) maxYear = year;
        }
        for (const tag of item.getTags() || []) {
          tags.set(tag.tag, (tags.get(tag.tag) || 0) + 1);
        }
      }

      const topTopics = Array.from(tags.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([tag]) => tag);

      return {
        totalPapers: items.length,
        topTopics,
        yearRange: { min: minYear === "9999" ? "" : minYear, max: maxYear === "0000" ? "" : maxYear },
      };
    } catch {
      return { totalPapers: 0, topTopics: [], yearRange: { min: "", max: "" } };
    }
  }

  private async analyzeLibraryJournals(): Promise<
    Array<{ journal: string; count: number }>
  > {
    try {
      const s = new (Zotero as any).Search();
      s.addCondition("itemType", "is", "journalArticle");
      const ids = await s.search();
      const items = Zotero.Items.get(ids).filter(Boolean);

      const journalCounts = new Map<string, number>();
      for (const item of items) {
        const journal = item.getField("publicationTitle") || "";
        if (journal) {
          journalCounts.set(journal, (journalCounts.get(journal) || 0) + 1);
        }
      }

      return Array.from(journalCounts.entries())
        .map(([journal, count]) => ({ journal, count }))
        .sort((a, b) => b.count - a.count);
    } catch {
      return [];
    }
  }
}

export default new JournalAdvisor();
