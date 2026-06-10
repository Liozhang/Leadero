/**
 * PaperRecommendService — Aggregates recommendation data from multiple sources
 * for the sidebar recommendation panel.
 *
 * Data sources:
 *   - Citations: extract-paper-references → local library match
 *   - Cited By: Semantic Scholar cited-by API (requires DOI)
 *   - Similar: SemanticSearch.findSimilarItems (local embedding)
 *   - In Library: SemanticSearch.findSimilarItems with high threshold (after Similar completes)
 *
 * Results are cached per itemId to avoid redundant computation.
 */

import type { SemanticSearchResult } from '../search/SemanticSearch';

// ── Types ────────────────────────────────────────────────────────

export interface RecommendedPaper {
  itemId?: number;
  title: string;
  authors?: string;
  year?: number;
  doi?: string;
  url?: string;
  source: 'citations' | 'cited_by' | 'similar' | 'in_library';
  confidence?: number;
  /** Whether this paper exists in the user's Zotero library */
  inLibrary?: boolean;
}

export interface RecommendCategory {
  key: 'citations' | 'cited_by' | 'similar' | 'in_library';
  label: string;
  papers: RecommendedPaper[];
  loading: boolean;
  error?: string;
}

export interface RecommendationResult {
  itemId: number;
  doi?: string;
  categories: RecommendCategory[];
}

// ── Cache ─────────────────────────────────────────────────────────

const cache = new Map<number, RecommendationResult>();
const cacheTimestamps = new Map<number, number>();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

function getCached(itemId: number): RecommendationResult | null {
  const entry = cache.get(itemId);
  if (!entry) return null;
  const ts = cacheTimestamps.get(itemId) || 0;
  if (Date.now() - ts > CACHE_TTL) {
    cache.delete(itemId);
    cacheTimestamps.delete(itemId);
    return null;
  }
  return entry;
}

function setCached(itemId: number, result: RecommendationResult): void {
  cache.set(itemId, result);
  cacheTimestamps.set(itemId, Date.now());
}

// ── Helpers ──────────────────────────────────────────────────────

function getSelectedItemId(): number | null {
  try {
    const zp = (Zotero as any).getActiveZoteroPane?.();
    if (!zp) return null;
    const selected = zp.getSelectedItems();
    if (!selected?.length) return null;
    return selected[0].id;
  } catch {
    return null;
  }
}

async function getItemDOI(itemId: number): Promise<string | undefined> {
  try {
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) return undefined;
    return (item as any).getField('DOI') || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Match references against local library using Zotero quick search.
 * Returns papers that exist in the library.
 */
async function matchReferencesInLibrary(
  references: Array<{ title?: string; doi?: string; authors?: string; year?: number }>,
): Promise<Array<{ itemId: number; title: string; year?: string }>> {
  if (references.length === 0) return [];

  const titleRefs = references.filter(r => r.title && r.title.length > 5);
  if (titleRefs.length === 0) return [];

  const matches: Array<{ itemId: number; title: string; year?: string }> = [];

  // Search in small batches to avoid overly complex queries
  const BATCH = 5;
  for (let i = 0; i < titleRefs.length && matches.length < 20; i += BATCH) {
    const batch = titleRefs.slice(i, i + BATCH);
    try {
      const s = new Zotero.Search();
      s.addCondition('joinMode', 'any');
      for (const ref of batch) {
        s.addCondition('title', 'contains', ref.title!.slice(0, 60));
      }
      const ids = await s.search();
      for (const id of ids) {
        if (matches.length >= 20) break;
        const item = Zotero.Items.get(id);
        if (item) {
          matches.push({
            itemId: id,
            title: item.getDisplayTitle(),
            year: (item as any).getField('date')?.slice(0, 4) || undefined,
          });
        }
      }
    } catch { /* search failed, continue */ }
  }

  return matches;
}

// ── Service ───────────────────────────────────────────────────────

export const PaperRecommendService = {
  /**
   * Get current selected item ID from Zotero.
   */
  getSelectedItemId,

  /**
   * Fetch recommendations for the given item.
   * Local sources (similar, in_library) start immediately.
   * Async sources (citations, cited_by) load in background.
   */
  async getRecommendations(itemId: number): Promise<RecommendationResult> {
    // Check cache
    const cached = getCached(itemId);
    if (cached) return cached;

    const doi = await getItemDOI(itemId);

    // Initialize categories
    const categories: RecommendCategory[] = [
      { key: 'citations', label: 'Citations', papers: [], loading: true },
      { key: 'cited_by', label: 'Cited By', papers: [], loading: true },
      { key: 'similar', label: 'Similar', papers: [], loading: true },
      { key: 'in_library', label: 'In Library', papers: [], loading: true },
    ];

    const result: RecommendationResult = { itemId, doi, categories };
    setCached(itemId, result);

    // Fire local sources: similar first, then in_library (depends on similar)
    this.fetchSimilar(itemId, categories).then(() => {
      this.fetchInLibrary(itemId, categories);
    });

    // Fire async sources in parallel
    this.fetchCitations(itemId, categories);
    if (doi) {
      this.fetchCitedBy(itemId, doi, categories);
    } else {
      const cat = categories.find(c => c.key === 'cited_by');
      if (cat) { cat.loading = false; cat.error = 'no_doi'; }
    }

    return result;
  },

  /**
   * Fetch similar papers via SemanticSearch.findSimilarItems.
   */
  async fetchSimilar(itemId: number, categories: RecommendCategory[]): Promise<void> {
    const cat = categories.find(c => c.key === 'similar');
    if (!cat) return;

    try {
      const { default: semanticSearch } = await import('../search/SemanticSearch');
      const results: SemanticSearchResult[] = await semanticSearch.findSimilarItems(itemId, {
        threshold: 0.5,
        limit: 10,
        excludeSelf: true,
      });

      cat.papers = results.map(r => ({
        itemId: r.itemID,
        title: r.title || `Item #${r.itemID}`,
        source: 'similar' as const,
        inLibrary: true,
        confidence: r.similarity,
      }));
    } catch (e: any) {
      cat.error = e.message || String(e);
    } finally {
      cat.loading = false;
    }
  },

  /**
   * Fetch papers in library that are highly similar (threshold 0.65+).
   * Runs AFTER fetchSimilar completes to avoid reading intermediate state.
   */
  async fetchInLibrary(itemId: number, categories: RecommendCategory[]): Promise<void> {
    const cat = categories.find(c => c.key === 'in_library');
    const similarCat = categories.find(c => c.key === 'similar');
    if (!cat || !similarCat) return;

    try {
      const { default: semanticSearch } = await import('../search/SemanticSearch');
      const results: SemanticSearchResult[] = await semanticSearch.findSimilarItems(itemId, {
        threshold: 0.65,
        limit: 15,
        excludeSelf: true,
      });

      // De-duplicate against similar category (now complete since we're chained after it)
      const similarIds = new Set(similarCat.papers.map(p => p.itemId));
      cat.papers = results
        .filter(r => !similarIds.has(r.itemID))
        .map(r => ({
          itemId: r.itemID,
          title: r.title || `Item #${r.itemID}`,
          source: 'in_library' as const,
          inLibrary: true,
          confidence: r.similarity,
        }));
    } catch (e: any) {
      cat.error = e.message || String(e);
    } finally {
      cat.loading = false;
    }
  },

  /**
   * Extract references from the paper and match against local library.
   */
  async fetchCitations(itemId: number, categories: RecommendCategory[]): Promise<void> {
    const cat = categories.find(c => c.key === 'citations');
    if (!cat) return;

    try {
      const { executeSkill } = await import('../skill/builtin/registry');
      const result = await executeSkill.extractPaperReferences({ itemId, limit: 50 });

      if (result.success && result.references?.length > 0) {
        const matches = await matchReferencesInLibrary(result.references);
        cat.papers = matches;

        // Also include unmatched refs as non-library items (first 10)
        const matchedTitles = new Set(matches.map(m => m.title));
        const unmatched = result.references
          .filter(r => r.title && !matchedTitles.has(r.title))
          .slice(0, 10)
          .map(r => ({
            title: r.title!,
            authors: r.authors,
            year: r.year,
            doi: r.doi,
            source: 'citations' as const,
            inLibrary: false,
          }));
        cat.papers.push(...unmatched);
      } else {
        cat.papers = [];
      }
    } catch (e: any) {
      cat.error = e.message || String(e);
    } finally {
      cat.loading = false;
    }
  },

  /**
   * Fetch cited-by data from Semantic Scholar API.
   */
  async fetchCitedBy(itemId: number, doi: string, categories: RecommendCategory[]): Promise<void> {
    const cat = categories.find(c => c.key === 'cited_by');
    if (!cat) return;

    try {
      const response = await fetch(
        `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(doi)}/citations?fields=title,authors,year,citationCount,externalIds&limit=15`,
        { headers: { 'Accept': 'application/json' } },
      );

      if (!response.ok) {
        throw new Error(`Semantic Scholar API returned ${response.status}`);
      }

      const data = await response.json() as any;
      const citingPapers: RecommendedPaper[] = (data.data || data.citations || []).map((c: any) => {
        const paper = c.citedPaper || c;
        return {
          title: paper.title || 'Untitled',
          authors: paper.authors?.map((a: any) => a.name).join(', '),
          year: paper.year,
          doi: paper.externalIds?.DOI,
          source: 'cited_by' as const,
          inLibrary: false,
          confidence: paper.citationCount ? Math.min(1, paper.citationCount / 100) : undefined,
        };
      });

      // Try to match citing papers against local library
      const matches = await matchReferencesInLibrary(
        citingPapers.map(p => ({ title: p.title, doi: p.doi })),
      );
      const matchedTitles = new Set(matches.map(m => m.title));

      cat.papers = [
        ...matches.map(m => ({ ...m, source: 'cited_by' as const, inLibrary: true })),
        ...citingPapers.filter(p => !matchedTitles.has(p.title)).slice(0, 10),
      ];
    } catch (e: any) {
      cat.error = e.message || String(e);
    } finally {
      cat.loading = false;
    }
  },

  /**
   * Invalidate cache for a specific item.
   */
  invalidateCache(itemId: number): void {
    cache.delete(itemId);
    cacheTimestamps.delete(itemId);
  },

  /**
   * Clear all cached data.
   */
  clearCache(): void {
    cache.clear();
    cacheTimestamps.clear();
  },
};
