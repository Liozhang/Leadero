/**
 * Citation Advisor - Real-time citation suggestions for writing
 *
 * Analyzes text content and suggests relevant citations from the Zotero library.
 */

import type {
  ParagraphCitation,
  ParagraphCitationEntry,
} from "../citation/InlineCitationFormatter";
import {
  assignCitationNumbers,
  aggregateBibliography,
} from "../citation/InlineCitationFormatter";

export interface InlineCitationsResult {
  results: ParagraphCitation[];
  citedItemIds: number[];
  bibliography: string;
  /** True if the input had more paragraphs than MAX_PARAGRAPHS — only the
   *  first MAX_PARAGRAPHS were processed. Agent should warn the user. */
  truncated?: boolean;
  /** Total paragraphs in the input (before truncation). */
  totalParagraphs?: number;
}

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
   * Hard cap on the number of paragraphs processed in a single
   * findInlineCitations call. Each paragraph triggers a full-library semantic
   * search (2-5s each) — without this cap, a 100-paragraph draft would
   * freeze the agent for 5-8 minutes and flood its context with candidates.
   */
  private static readonly MAX_PARAGRAPHS = 50;

  /**
   * Max concurrent paragraph searches. OpenAI embedding API tolerates 5+,
   * but findInlineCitations also hits Zotero.Search for fallback and shares
   * the EmbeddingsManager worker pool with other features — 3 is a safe
   * middle ground. Local ONNX mode ignores this (embedBatch forces serial).
   */
  private static readonly SEARCH_CONCURRENCY = 3;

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
      return [];
    }
  }

  async checkCitations(
    text: string,
    existingCitationIds: number[],
  ): Promise<{
    error?: string;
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
      return {
        error: `Citation check failed: ${(e as Error).message || "AI analysis unavailable"}`,
        sufficient: false,
        missing: [],
        overCited: [],
      };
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

  /**
   * Find inline citations for a multi-paragraph document.
   *
   * Splits the text into paragraphs, runs semantic search for each,
   * assigns stable numeric citation numbers (by first appearance order),
   * and generates a CSL-formatted bibliography.
   *
   * Paragraphs with no candidates get empty citations (留空不标).
   */
  async findInlineCitations(
    text: string,
    options: {
      threshold?: number;
      maxPerParagraph?: number;
      collectionId?: number;
      style?: string;
    } = {},
  ): Promise<InlineCitationsResult> {
    const maxPerParagraph = Math.max(1, options.maxPerParagraph ?? 3);
    const {
      threshold = 0.65,
      collectionId,
      style = "apa",
    } = options;

    if (!text || text.trim().length < 20) {
      return { results: [], citedItemIds: [], bibliography: "" };
    }

    const allParagraphs = this.splitParagraphs(text);
    const truncated = allParagraphs.length > CitationAdvisor.MAX_PARAGRAPHS;
    const paragraphs = truncated
      ? allParagraphs.slice(0, CitationAdvisor.MAX_PARAGRAPHS)
      : allParagraphs;
    const results: ParagraphCitation[] = new Array(paragraphs.length);

    // Concurrent worker pool: each worker grabs the next paragraph index and
    // runs its semantic+keyword search. Bounded concurrency avoids swamping
    // the embedding API while still parallelising I/O-bound searches.
    let cursor = 0;
    const worker = async () => {
      while (cursor < paragraphs.length) {
        const i = cursor++;
        const para = paragraphs[i];
        const candidates = await this.searchCandidatesForParagraph(
          para,
          threshold,
          collectionId,
        );

        const citations: ParagraphCitationEntry[] = candidates
          .slice(0, maxPerParagraph)
          .map((c) => {
            const item = Zotero.Items.get(c.itemId);
            return {
              itemId: c.itemId,
              title: item?.getField("title") || "",
              similarity: c.similarity,
              matchedField: c.matchedField,
            };
          });

        results[i] = {
          paragraphIndex: i,
          paragraphPreview: para.length > 80 ? para.slice(0, 80) + "..." : para,
          citations,
        };
      }
    };

    const workerCount = Math.min(
      CitationAdvisor.SEARCH_CONCURRENCY,
      paragraphs.length,
    );
    await Promise.all(
      Array.from({ length: workerCount }, () => worker()),
    );

    const { citedItemIds } = assignCitationNumbers(results);
    const bibliography = await aggregateBibliography(citedItemIds, style);

    return {
      results,
      citedItemIds,
      bibliography,
      truncated,
      totalParagraphs: allParagraphs.length,
    };
  }

  /**
   * Split text into paragraphs for citation search.
   *
   * Strategy:
   * - Primary: split on 2+ newlines
   * - Secondary: long single-line paragraphs (>200 chars) split on sentence boundaries
   *   (CJK 。．！？ and English .!?), with short sentences merged to fill ~200 char chunks
   * - Merge: short fragments (<30 chars) attached to previous paragraph
   *   (avoids treating headings as standalone paragraphs)
   */
  private splitParagraphs(text: string): string[] {
    const initial = text
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    const refined: string[] = [];
    for (const para of initial) {
      // Long single-line paragraph: split on sentence boundaries
      // Note: CJK text typically has no whitespace after sentence-ending punctuation,
      // so we split on the punctuation itself (zero-width lookbehind).
      if (para.length > 200 && !/\n/.test(para)) {
        const sentences = para
          .split(/(?<=[。．!?\.])/)
          .map((s) => s.trim())
          .filter(Boolean);

        let buffer = "";
        for (const sentence of sentences) {
          if (buffer.length + sentence.length < 200) {
            buffer += (buffer ? " " : "") + sentence;
          } else {
            if (buffer) refined.push(buffer);
            buffer = sentence;
          }
        }
        if (buffer) refined.push(buffer);
      } else {
        refined.push(para);
      }
    }

    // Merge short fragments into previous paragraph
    const merged: string[] = [];
    for (const para of refined) {
      if (para.length < 30 && merged.length > 0) {
        merged[merged.length - 1] += " " + para;
      } else {
        merged.push(para);
      }
    }

    return merged;
  }

  /**
   * Search candidates for a single paragraph.
   *
   * Strategy (reused from suggestCitations):
   * 1. Semantic search via SemanticSearch.searchByQuery
   * 2. Fallback to keyword search if semantic returns nothing
   *
   * Note: skips the AI ranking step (too expensive per-paragraph).
   * AI review happens once at tool-output consumption time.
   */
  private async searchCandidatesForParagraph(
    paragraph: string,
    threshold: number,
    collectionId?: number,
  ): Promise<
    Array<{ itemId: number; similarity: number; matchedField: "semantic" | "keyword" }>
  > {
    const queryText = paragraph.slice(0, 500);
    const candidates: Array<{
      itemId: number;
      similarity: number;
      matchedField: "semantic" | "keyword";
    }> = [];

    try {
      const SemanticSearch = (await import("../search/SemanticSearch")).default;
      const searchOptions: {
        threshold: number;
        limit: number;
        collectionID?: number;
      } = { threshold, limit: 5 };
      if (collectionId != null) searchOptions.collectionID = collectionId;

      const results = await SemanticSearch.searchByQuery(queryText, searchOptions);
      for (const r of results) {
        candidates.push({
          itemId: r.itemID,
          similarity: r.similarity,
          matchedField: "semantic",
        });
      }
    } catch {
      // semantic search failed, fall through to keyword
    }

    if (candidates.length === 0) {
      try {
        const kwResults = await this.keywordSearch(queryText);
        for (const r of kwResults) {
          candidates.push({
            itemId: r.itemId,
            similarity: r.similarity,
            matchedField: "keyword",
          });
        }
      } catch {
        // give up silently
      }
    }

    return candidates;
  }
}

export default new CitationAdvisor();
