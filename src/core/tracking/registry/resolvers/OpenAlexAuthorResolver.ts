/**
 * OpenAlexAuthorResolver — resolves a person name to an OpenAlex author id.
 *
 * Queries `https://api.openalex.org/authors?search=<name>` (a NEW endpoint not
 * used elsewhere in the repo — the existing searchOpenAlexByAuthor requires a
 * known id). One call yields both the OpenAlex id AND the author's ORCID (when
 * present), so a single resolve() can feed two tracking sources.
 *
 * Disambiguation scoring combines:
 *   - OpenAlex's own relevance_score (retrieval ranking quality)
 *   - Name match (exact > alias > substring), normalized
 *   - Affiliation hint overlap (if the caller supplied one)
 *   - works_count prior (prolific, well-indexed authors are more likely the
 *     intended target — a heuristic, not ground truth)
 *
 * Below AUTO_TRACK_THRESHOLD the caller should prompt the user rather than
 * auto-tracking, because same-name scholars are common in OpenAlex.
 *
 * @module core/tracking/registry/resolvers/OpenAlexAuthorResolver
 */

import { httpJsonGet } from '../../../tool/builtin/handlers/_shared/http';
import { getPrefDynamic } from '../../../../utils/prefs';
import type { SourceResolver, ResolvedId, ResolveHints } from './SourceResolver';
import { AUTO_TRACK_THRESHOLD } from './SourceResolver';

const OPENALEX_AUTHORS_ENDPOINT = 'https://api.openalex.org/authors';

/** Fields requested in select= — everything needed for scoring + ORCID pickup. */
const SELECT_FIELDS = [
  'id',
  'display_name',
  'display_name_alternatives',
  'orcid',
  'works_count',
  'cited_by_count',
  'summary_stats',
  'last_known_institutions',
].join(',');

interface OpenAlexAuthor {
  id: string;                       // "https://openalex.org/A9214..."
  display_name: string;
  display_name_alternatives?: string[];
  orcid?: string;                   // "https://orcid.org/0000-..."
  works_count?: number;
  cited_by_count?: number;
  relevance_score?: number;
  last_known_institutions?: Array<{ display_name: string; id: string }>;
}

function normalizeName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
}

/** Token-overlap ratio between query name and candidate (Jaccard-ish). */
function nameOverlap(query: string, candidate: string): number {
  const q = new Set(normalizeName(query).split(' ').filter(w => w.length > 1));
  const c = new Set(normalizeName(candidate).split(' ').filter(w => w.length > 1));
  if (q.size === 0 || c.size === 0) return 0;
  let common = 0;
  for (const w of q) if (c.has(w)) common++;
  return common / Math.max(q.size, c.size);
}

class OpenAlexAuthorResolver implements SourceResolver {
  readonly source = 'openalex_author' as const;
  readonly supportedKinds = ['person'] as const;
  readonly authority = 0.9;

  async resolve(name: string, hints?: ResolveHints): Promise<ResolvedId | null> {
    if (!name?.trim()) return null;

    const url = this.buildUrl(name);
    let data: any;
    try {
      const result = await httpJsonGet(url);
      if (!result.ok) return null;
      data = JSON.parse(result.body);
    } catch {
      return null;
    }

    const results: OpenAlexAuthor[] = data?.results ?? [];
    if (results.length === 0) return null;

    // Score each candidate and pick the best.
    let best: { author: OpenAlexAuthor; score: number } | null = null;
    for (const author of results.slice(0, 10)) {
      const score = this.scoreCandidate(name, author, hints);
      if (!best || score > best.score) best = { author, score };
    }
    if (!best) return null;

    const identifier = best.author.id.replace('https://openalex.org/', '');
    const resolved: ResolvedId = {
      identifier,
      confidence: Math.min(1, best.score),
    };

    // Pick up ORCID as a secondary identifier (feeds the 'orcid' source too).
    if (best.author.orcid) {
      const orcid = best.author.orcid.replace('https://orcid.org/', '');
      resolved.secondary = [{ source: 'orcid', identifier: orcid }];
    }

    return resolved;
  }

  private buildUrl(name: string): string {
    const params: string[] = [
      `search=${encodeURIComponent(name)}`,
      `select=${SELECT_FIELDS}`,
      'per_page=25',
      'sort=relevance_score:desc',
    ];
    // Polite pool (the "apiKey" pref is actually a mailto address — see sources.ts:998).
    const openalexKey = getPrefDynamic('apis.openalex.apiKey') as string;
    if (openalexKey) params.push(`mailto=${encodeURIComponent(openalexKey)}`);
    return `${OPENALEX_AUTHORS_ENDPOINT}?${params.join('&')}`;
  }

  /**
   * Score a candidate author (0-1). Combines name overlap, alias match,
   * affiliation hint, and a mild works_count prior.
   */
  private scoreCandidate(
    query: string,
    author: OpenAlexAuthor,
    hints?: ResolveHints,
  ): number {
    let score = 0;

    // Name match (0-0.5): primary signal.
    const primaryOverlap = nameOverlap(query, author.display_name);
    score += primaryOverlap * 0.5;

    // Alias match: boost if any alternative name matches better.
    const aliases = author.display_name_alternatives ?? [];
    if (aliases.length > 0) {
      const bestAlias = Math.max(...aliases.map(a => nameOverlap(query, a)));
      score += Math.max(0, bestAlias - primaryOverlap) * 0.3;
    }

    // Affiliation hint (0-0.15): if caller supplied an institution, reward overlap.
    if (hints?.affiliation && author.last_known_institutions?.length) {
      const affNorm = normalizeName(hints.affiliation);
      const instMatch = author.last_known_institutions.some(inst =>
        normalizeName(inst.display_name).includes(affNorm) ||
        affNorm.includes(normalizeName(inst.display_name)),
      );
      if (instMatch) score += 0.15;
    }

    // Works-count prior (0-0.1): mild preference for prolific, well-indexed authors.
    // Log-scale so a 10x works advantage is ~0.05, not dominant.
    const wc = author.works_count ?? 0;
    if (wc > 0) score += Math.min(0.1, Math.log10(wc + 1) / 60);

    // OpenAlex relevance_score is already baked into result ordering; we rely on
    // it implicitly via slice(0,10) but do not double-count it here.

    return score;
  }
}

export default new OpenAlexAuthorResolver();
