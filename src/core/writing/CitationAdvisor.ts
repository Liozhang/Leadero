/**
 * Citation Advisor - Real-time citation suggestions for writing
 *
 * Analyzes text content and suggests relevant citations from the Zotero library.
 */

import { log, logError } from "../../utils/logger";

export interface CitationSuggestion {
  itemId: number;
  title: string;
  authors: string;
  year: string;
  reason: string;
  relevanceScore: number;
  suggestedContext?: string;
}

class CitationAdvisor {
  /**
   * Suggest citations for a given text passage
   */
  async suggestCitations(
    text: string,
    maxSuggestions: number = 5,
  ): Promise<CitationSuggestion[]> {
    if (!text || text.length < 20) return [];

    try {
      // Step 1: Find relevant items via semantic search
      let candidates: Array<{ itemId: number; similarity: number }> = [];

      try {
        const SemanticSearch = (await import("../search/SemanticSearch")).default;
        const results = await SemanticSearch.searchByQuery(text.slice(0, 500), {
          threshold: 0.65,
          limit: 20,
        });
        candidates = results.map((r) => ({ itemId: r.itemID, similarity: r.similarity }));
      } catch {
        // Fallback to keyword search
        candidates = await this.keywordSearch(text);
      }

      if (candidates.length === 0) return [];

      // Step 2: Use AI to rank and explain why each should be cited
      const items = Zotero.Items.get(candidates.map((c) => c.itemId)).filter(Boolean);
      const itemSummaries = items
        .slice(0, 15)
        .map((item) => {
          const title = item.getField("title") || "";
          const abstract = (item.getField("abstractNote") || "").slice(0, 200);
          const creators = (item.getCreators() || [])
            .map((c: any) => c.lastName || c.name)
            .slice(0, 3)
            .join(", ");
          const year = item.getField("date")?.slice(0, 4) || "";
          return "[" + item.id + "] " + creators + " (" + year + ") " + title + ": " + abstract;
        })
        .join("\n");

      try {
        const AgentEngine = (await import("../agent/AgentEngine")).default;
        const result = await AgentEngine.execute({
          message:
            "I'm writing an academic paper. Based on this text passage, suggest which of the following papers should be cited.\n\n" +
            "Text: \"" + text.slice(0, 1000) + "\"\n\n" +
            "Available papers:\n" + itemSummaries + "\n\n" +
            "Select the " + maxSuggestions + " most relevant papers. " +
            "For each, explain WHY it should be cited and WHERE in the text.\n\n" +
            'Respond in JSON: [{"itemId":123,"reason":"...","suggestedContext":"..."}]',
        });

        const cleaned = result.content.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
        const parsed = JSON.parse(cleaned);

        return parsed.slice(0, maxSuggestions).map((p: any) => {
          const item = Zotero.Items.get(p.itemId);
          const candidate = candidates.find((c) => c.itemId === p.itemId);
          return {
            itemId: p.itemId,
            title: item?.getField("title") || "",
            authors: (item?.getCreators() || []).map((c: any) => c.lastName || c.name).join(", "),
            year: item?.getField("date")?.slice(0, 4) || "",
            reason: p.reason || "Relevant to your text",
            relevanceScore: candidate?.similarity || 0.7,
            suggestedContext: p.suggestedContext,
          };
        });
      } catch {
        // Fallback: return candidates with basic info
        return candidates.slice(0, maxSuggestions).map((c) => {
          const item = Zotero.Items.get(c.itemId);
          return {
            itemId: c.itemId,
            title: item?.getField("title") || "",
            authors: (item?.getCreators() || []).map((cr: any) => cr.lastName || cr.name).join(", "),
            year: item?.getField("date")?.slice(0, 4) || "",
            reason: "Semantically related to your text",
            relevanceScore: c.similarity,
          };
        });
      }
    } catch (e) {
      logError("CitationAdvisor.suggestCitations error:", e);
      return [];
    }
  }

  /**
   * Check if existing citations are sufficient for the given text
   */
  async checkCitations(
    text: string,
    existingCitationIds: number[],
  ): Promise<{
    sufficient: boolean;
    missing: Array<{ topic: string; suggestedIds: number[] }>;
    overCited: number[];
  }> {
    try {
      const AgentEngine = (await import("../agent/AgentEngine")).default;
      const citedItems = Zotero.Items.get(existingCitationIds).filter(Boolean);
      const citedTitles = citedItems.map((i) => "- [" + i.id + "] " + (i.getField("title") || "")).join("\n");

      const result = await AgentEngine.execute({
        message:
          "Check this academic text for citation completeness. " +
          "Identify claims that need citations but don't have them, " +
          "and citations that may not be necessary.\n\n" +
          "Text: \"" + text.slice(0, 1500) + "\"\n\n" +
          "Current citations:\n" + citedTitles + "\n\n" +
          'Respond in JSON: {"sufficient":true/false,"missing":[{"topic":"...","suggestedIds":[1,2]}],"overCited":[3]}',
      });

      const cleaned = result.content.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
      return JSON.parse(cleaned);
    } catch (e) {
      logError("CitationAdvisor.checkCitations error:", e);
      return { sufficient: true, missing: [], overCited: [] };
    }
  }

  private async keywordSearch(text: string): Promise<Array<{ itemId: number; similarity: number }>> {
    const keywords = text
      .toLowerCase()
      .split(/[^a-z0-9\u4e00-\u9fff]+/)
      .filter((w) => w.length > 3)
      .slice(0, 5);

    if (keywords.length === 0) return [];

    const results: Map<number, number> = new Map();
    for (const kw of keywords) {
      const s = new (Zotero as any).Search();
      s.addCondition("fulltextWord", "contains", kw);
      const ids = await s.search();
      for (const id of ids) {
        results.set(id, (results.get(id) || 0) + 1);
      }
    }

    const maxCount = Math.max(...results.values(), 1);
    return Array.from(results.entries())
      .map(([itemId, count]) => ({ itemId, similarity: count / maxCount }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 20);
  }
}

export default new CitationAdvisor();
