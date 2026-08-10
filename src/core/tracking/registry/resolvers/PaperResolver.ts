/**
 * PaperResolver — resolves a paper title to a Semantic Scholar paperId.
 *
 * Enables citation monitoring (E3): once we have a paperId, CitationBackend
 * can poll S2's /paper/{id}/citations for new citations over time.
 *
 * Unlike author resolvers (name → authorId → their publications), this resolves
 * a specific work (title → paperId → who cited it). The confidence score is
 * based on title similarity, since S2 search may return near-matches.
 *
 * @module core/tracking/registry/resolvers/PaperResolver
 */

import { httpJsonGet } from '../../../tool/builtin/handlers/_shared/http';
import { getPrefDynamic } from '../../../../utils/prefs';
import type { SourceResolver, ResolvedId, ResolveHints } from './SourceResolver';

/** S2 paper search result (only the fields we need). */
interface S2Paper {
  paperId: string;
  title: string;
  year?: number;
  citationCount?: number;
}

class PaperResolver implements SourceResolver {
  readonly source = 'semantic_scholar' as const;
  readonly supportedKinds = ['work'] as const;
  readonly authority = 0.85;

  async resolve(name: string, _hints?: ResolveHints): Promise<ResolvedId | null> {
    if (!name?.trim()) return null;

    const url = this.buildUrl(name);
    let data: any;
    try {
      const headers: Record<string, string> = {};
      const ssKey = getPrefDynamic('apis.semanticScholar.apiKey') as string;
      if (ssKey) headers['x-api-key'] = ssKey;
      const result = await httpJsonGet(url, headers);
      if (!result.ok) return null;
      data = JSON.parse(result.body);
    } catch {
      return null;
    }

    const papers: S2Paper[] = data?.data ?? [];
    if (papers.length === 0) return null;

    // Score by title similarity (exact > substring > fuzzy).
    let best: { paper: S2Paper; score: number } | null = null;
    for (const paper of papers.slice(0, 5)) {
      const score = this.titleSimilarity(name, paper.title);
      if (!best || score > best.score) best = { paper, score };
    }
    if (!best) return null;

    return {
      identifier: best.paper.paperId,
      confidence: best.score,
    };
  }

  private buildUrl(title: string): string {
    const params = [
      `query=${encodeURIComponent(title)}`,
      'limit=5',
      'fields=paperId,title,year,citationCount',
    ];
    return `https://api.semanticscholar.org/graph/v1/paper/search?${params.join('&')}`;
  }

  /** Title similarity: exact match = 1.0, case-insensitive exact = 0.95,
   *  token overlap otherwise. Below 0.5 = likely wrong paper. */
  private titleSimilarity(query: string, candidate: string): number {
    const q = query.toLowerCase().trim();
    const c = candidate.toLowerCase().trim();
    if (q === c) return 1.0;
    if (q.includes(c) || c.includes(q)) return 0.85;
    // Token-overlap (Jaccard-ish).
    const qTokens = new Set(q.split(/\s+/).filter(w => w.length > 2));
    const cTokens = new Set(c.split(/\s+/).filter(w => w.length > 2));
    if (qTokens.size === 0 || cTokens.size === 0) return 0;
    let common = 0;
    for (const t of qTokens) if (cTokens.has(t)) common++;
    return (common / Math.max(qTokens.size, cTokens.size)) * 0.8;
  }
}

export default new PaperResolver();
