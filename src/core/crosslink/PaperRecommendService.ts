/**
 * PaperRecommendService — Aggregates recommendation data from multiple sources
 * for the sidebar recommendation panel.
 *
 * Data sources:
 *   - Citations: extract-paper-references → DOI-first local library match
 *   - Cited By: Semantic Scholar cited-by API (requires DOI)
 *   - Similar: SemanticSearch.findSimilarItems (local embedding, threshold 0.5)
 *   - In Library: SemanticSearch.findSimilarItems (threshold 0.65, deduped vs Similar)
 *
 * Results are cached per itemId. getRecommendations() returns a deep copy
 * so async fetchers can mutate internal state without affecting callers.
 */

import type { SemanticSearchResult } from '../search/SemanticSearch';
import { toErrorMessage } from '../../utils/error';
import { getPrefDynamic } from '../../utils/prefs';
import { LEADERO_HTTP_HEADERS } from '../../utils/httpHeaders';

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
  /** Whether the paper's journal is on the warning list */
  isWarning?: boolean;
}

export interface RecommendCategory {
  key: 'citations' | 'cited_by' | 'similar' | 'in_library';
  papers: RecommendedPaper[];
  loading: boolean;
  error?: string;
}

export interface RecommendationResult {
  itemId: number;
  doi?: string;
  categories: RecommendCategory[];
}

// ── Cache (immutable snapshots) ──────────────────────────────────

const cache = new Map<number, RecommendationResult>();
const cacheTimestamps = new Map<number, number>();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

function getCached(itemId: number): RecommendationResult | null {
  const entry = cache.get(itemId);
  if (!entry) return null;
  const ts = cacheTimestamps.get(itemId) ?? 0;
  if (Date.now() - ts > CACHE_TTL) {
    cache.delete(itemId);
    cacheTimestamps.delete(itemId);
    return null;
  }
  return entry;
}

function setCached(itemId: number, result: RecommendationResult): void {
  // Store a deep copy so async mutations on the live object don't corrupt cache
  cache.set(itemId, JSON.parse(JSON.stringify(result)));
  cacheTimestamps.set(itemId, Date.now());
}

/** Return a deep copy so callers can read safely while async fetchers mutate */
function snapshot(result: RecommendationResult): RecommendationResult {
  return JSON.parse(JSON.stringify(result));
}

// ── Helpers ──────────────────────────────────────────────────────

function getSelectedItemId(): number | null {
  try {
    const zp = (Zotero as any).getActiveZoteroPane?.();
    if (!zp) return null;
    const selected = zp.getSelectedItems();
    if (!selected?.length) return null;
    return selected[0].id;
  } catch (e) {
    Zotero.debug("[Leadero] src\core\crosslink\PaperRecommendService: " + e);
    return null;
  }
}

async function getItemDOI(itemId: number): Promise<string | undefined> {
  try {
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) return undefined;
    return (item as any).getField('DOI') || undefined;
  } catch (e) {
    Zotero.debug("[Leadero] src\core\crosslink\PaperRecommendService: " + e);
    return undefined;
  }
}

/**
 * Match references against local library.
 * Strategy: DOI match first (exact), then title match (one-by-one, joinMode all).
 * DOI matches are exact and reliable. Title matches use full title with
 * joinMode=all (AND semantics) to avoid false positives from short prefixes.
 */
async function matchReferencesInLibrary(
  references: Array<{ title?: string; doi?: string; authors?: string; year?: number }>,
): Promise<Array<{ itemId: number; title: string; year?: string; doi?: string }>> {
  if (references.length === 0) return [];

  const matches: Array<{ itemId: number; title: string; year?: string; doi?: string }> = [];
  const matchedDOIs = new Set<string>();
  const unmatchedByTitle: Array<{ title: string }> = [];

  // Pass 1: DOI exact match via Zotero.Search
  const doiRefs = references.filter(r => r.doi);
  if (doiRefs.length > 0) {
    try {
      const s = new Zotero.Search();
      s.addCondition('joinMode', 'any', '');
      for (const ref of doiRefs) {
        s.addCondition('DOI', 'is', ref.doi!);
      }
      const ids = await s.search();
      for (const id of ids) {
        if (matches.length >= 20) break;
        const item = Zotero.Items.get(id);
        if (item) {
          const itemDOI = (item as any).getField('DOI') || '';
          matchedDOIs.add(itemDOI);
          matches.push({
            itemId: id,
            title: item.getDisplayTitle(),
            year: (item as any).getField('date')?.slice(0, 4) || undefined,
            doi: itemDOI || undefined,
          });
        }
      }
    } catch (e) {       Zotero.debug("[Leadero] src\core\crosslink\PaperRecommendService: " + e);  /* search failed, continue with title matching */ }
  }

  // Pass 2: Title match for refs without DOI (or whose DOI didn't match)
  for (const ref of references) {
    if (matches.length >= 20) break;
    if (!ref.title || ref.title.length <= 5) continue;
    // Skip if DOI already matched
    if (ref.doi && matchedDOIs.has(ref.doi)) continue;

    unmatchedByTitle.push({ title: ref.title });
  }

  // Search title refs one-by-one with full title to avoid prefix false positives
  const BATCH = 3;
  for (let i = 0; i < unmatchedByTitle.length && matches.length < 20; i += BATCH) {
    const batch = unmatchedByTitle.slice(i, i + BATCH);
    try {
      const s = new Zotero.Search();
      s.addCondition('joinMode', 'all', '');
      for (const ref of batch) {
        s.addCondition('title', 'contains', ref.title);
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
    } catch (e) {       Zotero.debug("[Leadero] src\core\crosslink\PaperRecommendService: " + e);  /* search failed, continue */ }
  }

  return matches;
}

/**
 * Call Semantic Scholar API via Zotero.HTTP (respects proxy, timeout, API key).
 */
async function s2Citations(doi: string): Promise<any | null> {
  try {
    const url = `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(doi)}/citations?fields=title,year,externalIds,citationCount&limit=15`;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...LEADERO_HTTP_HEADERS,
    };
    const ssKey = getPrefDynamic('apis.semanticScholar.apiKey') as string;
    if (ssKey) headers['x-api-key'] = ssKey;

    const resp = await Zotero.HTTP.request('GET', url, {
      headers,
      timeout: 30000,
      errorDelayMax: 0,
    } as any);

    if (resp.status === 429 || resp.status >= 500) return null;
    if (resp.status !== 200) return null;
    return JSON.parse(resp.responseText ?? '');
  } catch (e) {
    Zotero.debug("[Leadero] src\core\crosslink\PaperRecommendService: " + e);
    return null;
  }
}

/** Log-scale confidence from citation count: maps [1, 10000] → [0.1, 1.0] */
function citationConfidence(count: number): number {
  if (count <= 0) return 0;
  return Math.min(1, 0.1 + 0.9 * Math.log10(count + 1) / 4);
}

// ── Service ───────────────────────────────────────────────────────

export const PaperRecommendService = {
  getSelectedItemId,

  /**
   * Fetch recommendations for the given item.
   * Returns an immutable snapshot — async fetchers mutate internal state
   * which is stored in cache separately.
   */
  async getRecommendations(itemId: number): Promise<RecommendationResult> {
    const cached = getCached(itemId);
    if (cached) return snapshot(cached);

    const doi = await getItemDOI(itemId);

    // Internal mutable state (not exposed to callers)
    const categories: RecommendCategory[] = [
      { key: 'citations', papers: [], loading: true },
      { key: 'cited_by', papers: [], loading: true },
      { key: 'similar', papers: [], loading: true },
      { key: 'in_library', papers: [], loading: true },
    ];

    const result: RecommendationResult = { itemId, doi, categories };

    // Seed cache with empty result so subsequent calls return snapshot while loading
    setCached(itemId, result);

    // Local sources: similar → in_library (chained)
    this.fetchSimilar(itemId, categories).then(() => {
      this.fetchInLibrary(itemId, categories);
      this.refreshCache(itemId, categories);
    });

    // Async sources (fire and refresh cache when each completes)
    this.fetchCitations(itemId, categories).then(() => {
      this.refreshCache(itemId, categories);
    });

    if (doi) {
      this.fetchCitedBy(doi, categories).then(() => {
        this.refreshCache(itemId, categories);
      });
    } else {
      const cat = categories.find(c => c.key === 'cited_by');
      if (cat) { cat.loading = false; cat.error = 'no_doi'; }
      this.refreshCache(itemId, categories);
    }

    return snapshot(result);
  },

  /** Update cache with current category state after a fetcher completes */
  refreshCache(itemId: number, categories: RecommendCategory[]): void {
    // Batch-check warning status for unmarked papers, then cache
    this.markWarnings(categories).then(() => {
      setCached(itemId, { itemId, doi: getCached(itemId)?.doi, categories });
    });
  },

  /**
   * Batch-check warning list for all papers whose isWarning is not yet set.
   * Collects publicationTitle from in-library items, then marks results.
   */
  async markWarnings(categories: RecommendCategory[]): Promise<void> {
    try {
      const { default: warningStore } = await import('../data/WarningListStore');
      const needsCheck: RecommendedPaper[] = [];
      for (const cat of categories) {
        for (const paper of cat.papers) {
          if (paper.isWarning === undefined && paper.inLibrary && paper.itemId) {
            needsCheck.push(paper);
          }
        }
      }
      if (needsCheck.length === 0) return;

      // Fetch publicationTitle for each item
      const nameMap = new Map<number, string>();
      for (const paper of needsCheck) {
        try {
          const item = Zotero.Items.get(paper.itemId!);
          if (item) {
            const pub = item.getField('publicationTitle');
            if (pub) nameMap.set(paper.itemId!, pub);
          }
        } catch (e) {           Zotero.debug("[Leadero] src\core\crosslink\PaperRecommendService: " + e);  /* skip */ }
      }

      if (nameMap.size === 0) {
        // No publication titles available — mark all as not warning
        for (const paper of needsCheck) paper.isWarning = false;
        return;
      }

      const names = [...nameMap.values()];
      const warningMap = await warningStore.batchLookupWarnings(names);

      for (const paper of needsCheck) {
        const pub = nameMap.get(paper.itemId!);
        if (pub) {
          paper.isWarning = warningMap.has(pub.toUpperCase());
        } else {
          paper.isWarning = false;
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] src\core\crosslink\PaperRecommendService: " + e);
      // Warning store not available — skip marking
    }
  },

  /**
   * Fetch similar papers via SemanticSearch (threshold 0.5).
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
      cat.error = toErrorMessage(e);
    } finally {
      cat.loading = false;
    }
  },

  /**
   * Fetch highly similar papers (threshold 0.65+) not already in Similar.
   * Runs AFTER fetchSimilar to enable dedup.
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
      cat.error = toErrorMessage(e);
    } finally {
      cat.loading = false;
    }
  },

  /**
   * Extract references from the paper and match against local library.
   * DOI-first matching for accuracy.
   */
  async fetchCitations(itemId: number, categories: RecommendCategory[]): Promise<void> {
    const cat = categories.find(c => c.key === 'citations');
    if (!cat) return;

    try {
      const { executeTool } = await import('../tool/builtin/registry');
      const result = await executeTool.extractPaperReferences({ itemId, limit: 50 });

      if (result.success && result.references?.length > 0) {
        const matches = await matchReferencesInLibrary(result.references);
        cat.papers = matches.map(m => ({
          itemId: m.itemId,
          title: m.title,
          year: m.year ? parseInt(m.year) : undefined,
          doi: m.doi,
          source: 'citations' as const,
          inLibrary: true,
        }));

        // Also include unmatched refs as non-library items (first 10)
        const matchedTitles = new Set(matches.map(m => m.title));
        const refItems: Array<{ title?: string; doi?: string; authors?: string; year?: number }> = result.references;
        const unmatched = refItems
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
      cat.error = toErrorMessage(e);
    } finally {
      cat.loading = false;
    }
  },

  /**
   * Fetch cited-by data from Semantic Scholar API.
   * Uses Zotero.HTTP for proxy/key support, correct field name citingPaper.
   */
  async fetchCitedBy(doi: string, categories: RecommendCategory[]): Promise<void> {
    const cat = categories.find(c => c.key === 'cited_by');
    if (!cat) return;

    try {
      const data = await s2Citations(doi);
      if (!data?.data) {
        cat.papers = [];
        cat.loading = false;
        return;
      }

      // S2 /citations returns entries with citingPaper field
      const citingPapers: RecommendedPaper[] = data.data.map((c: any) => {
        const paper = c.citingPaper;
        if (!paper) return null;
        return {
          title: paper.title || 'Untitled',
          authors: paper.authors?.map((a: any) => a.name).join(', '),
          year: paper.year,
          doi: paper.externalIds?.DOI,
          source: 'cited_by' as const,
          inLibrary: false,
          confidence: paper.citationCount ? citationConfidence(paper.citationCount) : undefined,
        };
      }).filter(Boolean) as RecommendedPaper[];

      // Match citing papers against local library (DOI-first)
      const matches = await matchReferencesInLibrary(
        citingPapers.map(p => ({ title: p.title, doi: p.doi })),
      );
      const matchedDOIs = new Set(matches.map(m => m.doi));
      const matchedTitles = new Set(matches.map(m => m.title));

      cat.papers = [
        ...matches.map(m => ({
          itemId: m.itemId,
          title: m.title,
          year: m.year ? parseInt(m.year) : undefined,
          doi: m.doi,
          source: 'cited_by' as const,
          inLibrary: true,
        })),
        ...citingPapers
          .filter(p => {
            // Dedup: skip if DOI or title already matched
            if (p.doi && matchedDOIs.has(p.doi)) return false;
            if (matchedTitles.has(p.title)) return false;
            return true;
          })
          .slice(0, 10),
      ];
    } catch (e: any) {
      cat.error = toErrorMessage(e);
    } finally {
      cat.loading = false;
    }
  },

  invalidateCache(itemId: number): void {
    cache.delete(itemId);
    cacheTimestamps.delete(itemId);
  },

  clearCache(): void {
    cache.clear();
    cacheTimestamps.clear();
  },
};
