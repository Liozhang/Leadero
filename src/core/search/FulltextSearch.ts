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

      let itemIDs: number[] = [];

      if (options.itemIDs && options.itemIDs.length > 0) {
        itemIDs = options.itemIDs;
      } else if (options.collectionID && options.collectionID.length > 0) {
        for (const collectionID of options.collectionID) {
          const collection = await Zotero.Collections.getAsync(collectionID);
          if (collection) {
            const items = await collection.getChildItems();
            itemIDs.push(...items.map((i: Zotero.Item) => i.id));
          }
        }
      } else {
        const allItems = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
        itemIDs = allItems.map((i: Zotero.Item) => i.id);
      }

      for (const itemID of itemIDs) {
        const itemResults = await this.searchInItem(itemID, effectiveQuery, options);
        results.push(...itemResults);

        if (options.maxResults && results.length >= options.maxResults) {
          break;
        }
      }

      return results;
    } catch (e) {
      return [];
    }
  }

  async searchInItem(
    itemID: number,
    query: string,
    options: FulltextSearchOptions = {}
  ): Promise<FulltextResult[]> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      return [];
    }

    try {
      const text = await Fulltext.getItemContent(itemID);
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
    } catch (e) {
      return [];
    }
  }

  async getItemContent(itemID: number): Promise<string | null> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      return null;
    }

    try {
      const content = await Fulltext.getItemContent(itemID);
      return content || null;
    } catch (e) {
      return null;
    }
  }

  async hasContent(itemID: number): Promise<boolean> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      return false;
    }

    try {
      const hasContent = await Fulltext.getItemContent(itemID);
      return !!hasContent;
    } catch (e) {
      return false;
    }
  }

  async getItemsWithContent(itemIDs?: number[]): Promise<number[]> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      return [];
    }

    const itemsToCheck = itemIDs || await Zotero.Items.getAll(
      Zotero.Libraries.userLibraryID
    );

    const itemsToCheckFinal = itemIDs || (itemsToCheck as Zotero.Item[]).map((i) => i.id);

    const withContent: number[] = [];

    for (const itemID of itemsToCheckFinal) {
      if (await this.hasContent(itemID)) {
        withContent.push(itemID);
      }
    }

    return withContent;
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
    // Simple extraction: get words that appear frequently and are longer
    const words = text
      .toLowerCase()
      .replace(/[^\w\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 4);

    const frequency: Record<string, number> = {};
    for (const word of words) {
      frequency[word] = (frequency[word] || 0) + 1;
    }

    const sorted = Object.entries(frequency)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map((entry) => entry[0]);

    return sorted;
  }
}

export default new FulltextSearch();
