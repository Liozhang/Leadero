/**
 * LibraryContext - Weak signal from Zotero library injected into Research flow
 *
 * Quality-gated: only activates when >= 5 related items with similarity >= 0.6
 * are found. Extracts verified keywords and core authors from those items.
 *
 * Design constraints:
 * - Library may be empty — does not depend on existing items
 * - Library quality may be low — does not trust content blindly
 * - Library concepts may be wrong — only uses cross-validated terms
 *
 * All outputs are explicitly labeled as "reference only".
 */

import semanticSearch from '../search/SemanticSearch';
import { safeDebug } from '../../utils/logger';

export interface LibraryContext {
  /** Related items from embedding search */
  relatedItems: Array<{ itemId: number; title: string; similarity: number }>;
  /** Verified domain keywords (appeared in >= 2 items' titles/tags) */
  verifiedKeywords: string[];
  /** Core authors (appeared in >= 2 items) */
  coreAuthors: string[];
  /** Whether this context passed quality gating */
  isValid: boolean;
}

const INVALID_CONTEXT: LibraryContext = {
  relatedItems: [],
  verifiedKeywords: [],
  coreAuthors: [],
  isValid: false,
};

/** Minimum number of related items to pass quality gate */
const MIN_RELATED_ITEMS = 5;
/** Minimum embedding similarity threshold */
const SIMILARITY_THRESHOLD = 0.6;
/** Maximum items to search */
const SEARCH_LIMIT = 20;
/** Minimum number of different items a term must appear in to be "verified" */
const MIN_CROSS_VALIDATION = 2;

export class LibraryContextBuilder {
  /**
   * Build library context from Zotero library.
   * Returns invalid context if quality gates not met.
   */
  async build(question: string, collectionId?: number): Promise<LibraryContext> {
    try {
      // Step 1: Embedding search for related items
      const results = await semanticSearch.searchByQuery(question, {
        collectionID: collectionId,
        threshold: SIMILARITY_THRESHOLD,
        limit: SEARCH_LIMIT,
      });

      // Step 2: Quality gate — must have enough related items
      if (results.length < MIN_RELATED_ITEMS) {
        return INVALID_CONTEXT;
      }

      // Step 3: Collect metadata from all related items
      const itemMetadata: Array<{
        itemId: number;
        title: string;
        similarity: number;
        tags: string[];
        titleKeywords: string[];
        authors: string[];
      }> = [];

      for (const result of results) {
        const item = Zotero.Items.get(result.itemID);
        if (!item) continue;

        const title = result.title || item.getDisplayName() || '';
        const tags = item.getTags().map((t: any) => t.tag as string);
        const titleKeywords = this.extractTitleKeywords(title);
        const authors = this.extractAuthors(item);

        itemMetadata.push({
          itemId: result.itemID,
          title,
          similarity: result.similarity,
          tags,
          titleKeywords,
          authors,
        });
      }

      if (itemMetadata.length < MIN_RELATED_ITEMS) {
        return INVALID_CONTEXT;
      }

      // Step 4: Cross-validate keywords — only keep those in >= 2 items
      const verifiedKeywords = this.crossValidateTerms(
        itemMetadata.map(m => [...m.tags, ...m.titleKeywords]),
      );

      // Step 5: Cross-validate authors — only keep those in >= 2 items
      const coreAuthors = this.crossValidateTerms(
        itemMetadata.map(m => m.authors),
      );

      return {
        relatedItems: itemMetadata.map(m => ({
          itemId: m.itemId,
          title: m.title,
          similarity: m.similarity,
        })),
        verifiedKeywords,
        coreAuthors,
        isValid: true,
      };
    } catch (e) {
      safeDebug("[Leadero] LibraryContext: " + e);
      return INVALID_CONTEXT;
    }
  }

  /**
   * Extract keywords from a title.
   * English words >= 4 characters, Chinese words >= 2 characters.
   */
  private extractTitleKeywords(title: string): string[] {
    const keywords: string[] = [];

    // English words (>= 4 chars, alphabetic, lowercase normalized)
    const englishWords = title.match(/[a-zA-Z]{4,}/g);
    if (englishWords) {
      // Filter common stop words
      const stopWords = new Set([
        'that', 'this', 'with', 'from', 'have', 'been', 'were', 'they',
        'their', 'which', 'would', 'there', 'could', 'other', 'about',
        'than', 'these', 'some', 'very', 'when', 'what', 'your', 'also',
      ]);
      for (const word of englishWords) {
        const lower = word.toLowerCase();
        if (!stopWords.has(lower)) {
          keywords.push(lower);
        }
      }
    }

    // Chinese characters (>= 2 chars consecutive)
    const chineseMatches = title.match(/[\u4e00-\u9fff]{2,}/g);
    if (chineseMatches) {
      // Also extract bigrams for longer Chinese phrases
      for (const phrase of chineseMatches) {
        if (phrase.length <= 4) {
          keywords.push(phrase);
        } else {
          // Extract overlapping bigrams for longer phrases
          for (let i = 0; i <= phrase.length - 2; i++) {
            keywords.push(phrase.slice(i, i + 2));
          }
        }
      }
    }

    return keywords;
  }

  /**
   * Extract author names from a Zotero item.
   */
  private extractAuthors(item: any): string[] {
    try {
      const creators = item.getCreators();
      return creators
        .map((c: any) => {
          const parts = [c.firstName, c.lastName].filter(Boolean);
          return parts.join(' ').trim();
        })
        .filter((name: string) => name.length > 1);
    } catch (e) {
      safeDebug("[Leadero] LibraryContext: " + e);
      return [];
    }
  }

  /**
   * Cross-validate terms across items.
   * Only keeps terms that appear in >= MIN_CROSS_VALIDATION different items.
   */
  private crossValidateTerms(termSets: string[][]): string[] {
    const termItemCount = new Map<string, number>();

    for (const terms of termSets) {
      // Use Set to count each item only once per term
      const uniqueTerms = new Set(terms.map(t => t.toLowerCase()));
      for (const term of uniqueTerms) {
        termItemCount.set(term, (termItemCount.get(term) ?? 0) + 1);
      }
    }

    return [...termItemCount.entries()]
      .filter(([, count]) => count >= MIN_CROSS_VALIDATION)
      .sort((a, b) => b[1] - a[1]) // Sort by frequency descending
      .slice(0, 15) // Cap at 15 to avoid noise
      .map(([term]) => term);
  }
}
