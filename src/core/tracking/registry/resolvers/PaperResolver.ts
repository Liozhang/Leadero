/**
 * PaperResolver — resolves a paper title (or DOI) to a Semantic Scholar
 * paperId, enabling citation monitoring (E3): once we have a paperId,
 * CitationBackend can poll S2 for citation-count changes over time.
 *
 * Input may be:
 *   - a bare DOI (10.xxxx/…) → resolved via S2's /paper/DOI:{doi} endpoint
 *     with confidence 1.0 (registry key, no disambiguation needed)
 *   - a title → S2 paper search, scored by title similarity
 *
 * Unlike author resolvers (name → authorId → their publications), this resolves
 * a specific work (title → paperId → who cited it).
 *
 * @module core/tracking/registry/resolvers/PaperResolver
 */

import { httpJsonGet } from '../../../tool/builtin/handlers/_shared/http';
import { getPrefDynamic } from '../../../../utils/prefs';
import type {
  SourceResolver,
  ResolvedId,
  ResolveHints,
  TrackerCandidate,
} from './SourceResolver';
import { titleSimilarity } from './SourceResolver';

/** S2 paper search result (only the fields we need). */
interface S2Paper {
  paperId: string;
  title: string;
  year?: number;
  citationCount?: number;
}

/** Loose but practical DOI detector: bare or doi.org-URL-wrapped 10. prefix. */
export function looksLikeDoi(input: string): boolean {
  const s = input.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
  return /^10\.\d{4,9}\//i.test(s);
}

class PaperResolver implements SourceResolver {
  readonly source = 'semantic_scholar' as const;
  readonly supportedKinds = ['work'] as const;
  readonly authority = 0.85;

  async resolve(name: string, _hints?: ResolveHints): Promise<ResolvedId | null> {
    if (!name?.trim()) return null;

    const doi = looksLikeDoi(name) ? normalizeDoi(name) : null;
    if (doi) {
      const paper = await this.fetchByDoi(doi);
      if (paper) return { identifier: paper.paperId, confidence: 1 };
      return null;
    }

    const papers = await this.fetchByTitle(name);
    if (!papers.length) return null;

    let best: { paper: S2Paper; score: number } | null = null;
    for (const paper of papers.slice(0, 5)) {
      const score = titleSimilarity(name, paper.title);
      if (!best || score > best.score) best = { paper, score };
    }
    if (!best) return null;

    return {
      identifier: best.paper.paperId,
      confidence: best.score,
    };
  }

  async search(name: string): Promise<TrackerCandidate[]> {
    if (!name?.trim()) return [];

    const doi = looksLikeDoi(name) ? normalizeDoi(name) : null;
    if (doi) {
      const paper = await this.fetchByDoi(doi);
      return paper
        ? [{ identifier: paper.paperId, name: paper.title, subtitle: `DOI: ${doi}`, confidence: 1, source: 'semantic_scholar_citations' as const, meta: { doi } }]
        : [];
    }

    const papers = await this.fetchByTitle(name);
    return papers.slice(0, 8).map(p => ({
      identifier: p.paperId,
      name: p.title,
      subtitle: [p.year ? String(p.year) : undefined, p.citationCount != null ? `${p.citationCount} citations` : undefined]
        .filter(Boolean).join(' · '),
      confidence: titleSimilarity(name, p.title),
      source: 'semantic_scholar_citations' as const,
    }));
  }

  private authHeaders(): Record<string, string> {
    const ssKey = getPrefDynamic('apis.semanticScholar.apiKey') as string;
    return ssKey ? { 'x-api-key': ssKey } : {};
  }

  private async fetchByTitle(title: string): Promise<S2Paper[]> {
    try {
      const params = [
        `query=${encodeURIComponent(title)}`,
        'limit=5',
        'fields=paperId,title,year,citationCount',
      ];
      const url = `https://api.semanticscholar.org/graph/v1/paper/search?${params.join('&')}`;
      const result = await httpJsonGet(url, this.authHeaders());
      if (!result.ok) return [];
      const data = JSON.parse(result.body);
      return (data?.data ?? []).filter((p: any) => p?.paperId && p?.title);
    } catch (e) {
      Zotero.debug("[Leadero] PaperResolver: " + e);
      return [];
    }
  }

  private async fetchByDoi(doi: string): Promise<S2Paper | null> {
    try {
      const url = `https://api.semanticscholar.org/graph/v1/paper/DOI:${encodeURIComponent(doi)}?fields=paperId,title,year,citationCount`;
      const result = await httpJsonGet(url, this.authHeaders());
      if (!result.ok) return null;
      const paper = JSON.parse(result.body);
      return paper?.paperId ? paper : null;
    } catch (e) {
      Zotero.debug("[Leadero] PaperResolver: " + e);
      return null;
    }
  }
}

/** Strip doi.org prefix / whitespace; lowercase the DOI. */
function normalizeDoi(input: string): string {
  return input
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .toLowerCase();
}

export default new PaperResolver();
