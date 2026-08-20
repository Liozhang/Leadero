/**
 * Zotero Fulltext API Integration
 *
 * Full-text search capabilities for AI-powered content analysis
 */

import { rewriteQuery } from './QueryRewriter';

export interface FulltextResult {
  itemID: number;
  text: string;
  snippet?: string;
  score?: number;
}

export interface FulltextSearchOptions {
  itemIDs?: number[];
  collectionID?: number[];
  maxResults?: number;
  snippetLength?: number;
}

class FulltextSearch {
  /**
   * Use Zotero's indexed fulltext search to find matching items,
   * then extract snippets only from the matches — avoids scanning
   * the entire library via Zotero.Items.getAll().
   */
  async searchText(
    query: string,
    options: FulltextSearchOptions = {}
  ): Promise<FulltextResult[]> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      return [];
    }

    try {
      // Rewrite vague queries for better retrieval
      const effectiveQuery = await rewriteQuery(query);

      const results: FulltextResult[] = [];
      const maxResults = options.maxResults || 50;

      // If explicit itemIDs are provided, search within those items only
      if (options.itemIDs && options.itemIDs.length > 0) {
        for (const itemID of options.itemIDs) {
          const itemResults = await this.searchInItem(itemID, effectiveQuery, options);
          results.push(...itemResults);
          if (results.length >= maxResults) break;
        }
        return results.slice(0, maxResults);
      }

      // Detect CJK queries — Zotero's fulltextWord index doesn't handle
      // unsegmented CJK text well (no word boundaries). Fall back to SQL LIKE.
      const hasCJK = /[\u4e00-\u9fff\u3040-\u309f\u30a0-\u30ff\uac00-\ud7af]/.test(effectiveQuery);
      if (hasCJK) {
        return this.searchTextBySQL(effectiveQuery, options, maxResults);
      }

      // Use Zotero's indexed search to find matching items efficiently
      const search = new Zotero.Search();
      (search as any).libraryID = Zotero.Libraries.userLibraryID;

      // Split the query into individual words/terms for fulltextWord search
      const terms = effectiveQuery
        .split(/\s+/)
        .filter(t => t.length > 1);

      if (terms.length === 0) {
        return [];
      }

      // Add fulltextWord conditions — use 'any' mode so at least one term matches
      for (const term of terms) {
        (search as any).addCondition("fulltextWord", "contains", term);
      }

      // Scope to collection if specified
      if (options.collectionID && options.collectionID.length > 0) {
        for (const collectionID of options.collectionID) {
          (search as any).addCondition("collectionID", "is", String(collectionID));
        }
      }

      // Only search regular items (not child attachments/notes directly)
      (search as any).addCondition("itemType", "isNot", "attachment");

      const matchedIDs: number[] = await search.search();

      // Extract snippets from matched items only
      for (const id of matchedIDs) {
        const numericID = typeof id === "number" ? id : parseInt(id);
        if (isNaN(numericID)) continue;

        const itemResults = await this.searchInItem(numericID, effectiveQuery, options);
        results.push(...itemResults);
        if (results.length >= maxResults) break;
      }

      return results.slice(0, maxResults);
    } catch (_e) {
      return [];
    }
  }

  /**
   * CJK fallback: search via SQL LIKE on fulltextItemContent.
   * Used when the query contains CJK characters that fulltextWord can't handle.
   */
  private async searchTextBySQL(
    query: string,
    options: FulltextSearchOptions,
    maxResults: number,
  ): Promise<FulltextResult[]> {
    try {
      const queryLower = query.toLowerCase();
      let sql = `SELECT fic.itemID, fic.content FROM fulltextItemContent fic`;
      const params: any[] = [];

      // Join with items to filter by collection if needed
      if (options.collectionID && options.collectionID.length > 0) {
        sql += ` JOIN collectionItems ci ON fic.itemID = ci.itemID`;
        const placeholders = options.collectionID.map(() => '?').join(',');
        sql += ` WHERE ci.collectionID IN (${placeholders})`;
        params.push(...options.collectionID);
        sql += ` AND fic.content LIKE ?`;
      } else {
        sql += ` WHERE fic.content LIKE ?`;
      }
      params.push(`%${queryLower}%`);

      sql += ` LIMIT ?`;
      params.push(maxResults);

      const rows = await Zotero.DB.queryAsync(sql, params);
      const results: FulltextResult[] = [];

      for (const row of rows as Array<{ itemID: number; content: string }>) {
        const content = (row.content || "").toLowerCase();
        const idx = content.indexOf(queryLower);
        if (idx === -1) continue;

        const snippetLength = options.snippetLength || 200;
        const start = Math.max(0, idx - snippetLength / 2);
        const end = Math.min(row.content.length, idx + query.length + snippetLength / 2);
        const snippet = row.content.substring(start, end);

        results.push({
          itemID: row.itemID,
          text: query,
          snippet: `...${snippet}...`,
          score: this.calculateRelevance(snippet, query),
        });
      }

      return results;
    } catch (e) {
      Zotero.debug("[Leadero] FulltextSearch.searchInItem failed: " + e);
      return [];
    }
  }

  async searchInItem(
    itemID: number,
    query: string,
    options: FulltextSearchOptions = {}
  ): Promise<FulltextResult[]> {
    try {
      const text = await this.getItemContent(itemID);
      if (!text) {
        return [];
      }

      const results: FulltextResult[] = [];
      const queryLower = query.toLowerCase();
      const textLower = text.toLowerCase();

      let index = 0;
      while ((index = textLower.indexOf(queryLower, index)) !== -1) {
        const snippetLength = options.snippetLength || 200;
        const start = Math.max(0, index - snippetLength / 2);
        const end = Math.min(text.length, index + query.length + snippetLength / 2);
        const snippet = text.substring(start, end);

        results.push({
          itemID,
          text: query,
          snippet: `...${snippet}...`,
          score: this.calculateRelevance(snippet, query),
        });

        index += query.length;
      }

      return results;
    } catch (_e) {
      return [];
    }
  }

  async getItemContent(itemID: number): Promise<string | null> {
    try {
      const { getFirstPdfAttachment, getPdfFullText } = await import('../pdf/PdfTextProvider');
      const attId = getFirstPdfAttachment(itemID);
      if (!attId) return null;
      const result = await getPdfFullText(attId, null);
      return result.text;
    } catch (e) {
      // Per-item parse failure in an aggregate search — log it, skip the item.
      Zotero.debug(`[Leadero] fulltext search: PDF parse failed for item ${itemID}: ${e instanceof Error ? e.message : e}`);
      return null;
    }
  }

  async hasContent(itemID: number): Promise<boolean> {
    try {
      const content = await this.getItemContent(itemID);
      return !!content;
    } catch (_e) {
      return false;
    }
  }

  async getItemsWithContent(itemIDs?: number[]): Promise<number[]> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      return [];
    }

    // If specific itemIDs are provided, check those
    if (itemIDs && itemIDs.length > 0) {
      const withContent: number[] = [];
      for (const itemID of itemIDs) {
        if (await this.hasContent(itemID)) {
          withContent.push(itemID);
        }
      }
      return withContent;
    }

    // No explicit IDs — query the fulltextItems table directly via SQL
    // instead of loading all library items into memory
    try {
      const sql = "SELECT DISTINCT itemID FROM fulltextItems WHERE indexedChars > 0 LIMIT 5000";
      const rows: Array<{ itemID: number }> = await Zotero.DB.queryAsync(sql);
      return rows.map((r) => r.itemID);
    } catch (e) {
      Zotero.debug("[Leadero] FulltextSearch.getAllIndexedItemIds failed: " + e);
      return [];
    }
  }

  private calculateRelevance(snippet: string, query: string): number {
    let score = 0;

    // Exact match gets highest score
    if (snippet.toLowerCase().includes(query.toLowerCase())) {
      score += 10;
    }

    const words = query.toLowerCase().split(/\s+/);
    const snippetLower = snippet.toLowerCase();

    for (const word of words) {
      if (snippetLower.includes(word)) {
        score += 2;
      }
    }

    // Shorter snippets (more focused) get slightly higher score
    score += Math.max(0, 5 - snippet.length / 100);

    return score;
  }

  async findSimilar(
    itemID: number,
    maxResults: number = 5
  ): Promise<Array<{ itemID: number; similarity: number }>> {
    const content = await this.getItemContent(itemID);
    if (!content) {
      return [];
    }

    // Extract key terms from content
    const terms = this.extractKeyTerms(content);

    // Search for items containing these terms
    const query = terms.slice(0, 5).join(" ");
    const results = await this.searchText(query, {
      maxResults: maxResults * 2,
    });

    const similarities: Array<{ itemID: number; similarity: number }> = [];

    for (const result of results) {
      if (result.itemID === itemID) continue; // Skip self

      let matchCount = 0;
      for (const term of terms) {
        if (result.snippet && result.snippet.toLowerCase().includes(term.toLowerCase())) {
          matchCount++;
        }
      }

      const similarity = matchCount / terms.length;
      if (similarity > 0.1) { // Only include items with some similarity
        similarities.push({ itemID: result.itemID, similarity });
      }
    }

    // Sort by similarity and return top results
    return similarities
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, maxResults);
  }

  private extractKeyTerms(text: string): string[] {
    const hasCJK = /[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u309f\u30a0-\u30ff\uac00-\ud7af]/.test(text);

    if (hasCJK) {
      // For CJK text, use fixed-length substrings instead of word frequency
      const cjk = text.replace(/[^\u4e00-\u9fff\u3400-\u4dbf\u3040-\u309f\u30a0-\u30ff\uac00-\ud7af]/g, "");
      const terms = new Set<string>();
      const windowSize = 4;
      if (cjk.length < windowSize) {
        // Short CJK text: use char unigrams as fallback
        for (const ch of cjk) terms.add(ch);
      } else {
        for (let i = 0; i <= cjk.length - windowSize; i++) {
          terms.add(cjk.slice(i, i + windowSize));
        }
      }
      return Array.from(terms).slice(0, 20);
    }

    // Simple extraction: get words that appear frequently and are longer
    const words = text
      .toLowerCase()
      .replace(/[^\w\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 4);

    const frequency: Record<string, number> = {};
    for (const word of words) {
      frequency[word] = (frequency[word] ?? 0) + 1;
    }

    const sorted = Object.entries(frequency)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map((entry) => entry[0]);

    return sorted;
  }
}

export default new FulltextSearch();
