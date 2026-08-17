/**
 * OpenAlexInstitutionResolver — resolves an institution name to an OpenAlex
 * institution id (I…), enabling "new publications from this institution"
 * tracking via the existing OpenAlexInstitutionBackend.
 *
 * Uses the dedicated /institutions?search= endpoint (small select, polite
 * pool). Fills the resolver gap that made organization entities silently
 * untrackable (discovery upserted them, but no resolver produced a strategy).
 *
 * @module core/tracking/registry/resolvers/OpenAlexInstitutionResolver
 */

import { searchOpenAlexInstitutions } from '../../../tool/builtin/handlers/academic-search/sources';
import type {
  SourceResolver,
  ResolvedId,
  ResolveHints,
  TrackerCandidate,
} from './SourceResolver';
import { nameOverlap } from './SourceResolver';

class OpenAlexInstitutionResolver implements SourceResolver {
  readonly source = 'openalex_institution' as const;
  readonly supportedKinds = ['organization'] as const;
  readonly authority = 0.8;

  async resolve(name: string, _hints?: ResolveHints): Promise<ResolvedId | null> {
    const institutions = await this.fetch(name);
    if (!institutions.length) return null;

    let best: { id: string; score: number } | null = null;
    for (const inst of institutions) {
      const score = nameOverlap(name, inst.displayName);
      if (!best || score > best.score) best = { id: inst.id, score };
    }
    if (!best || best.score <= 0) return null;
    return { identifier: best.id, confidence: Math.min(1, best.score) };
  }

  async search(name: string): Promise<TrackerCandidate[]> {
    const institutions = await this.fetch(name);
    return institutions.slice(0, 8).map(inst => ({
      identifier: inst.id,
      name: inst.displayName,
      subtitle: [
        inst.countryCode,
        inst.worksCount != null ? `${inst.worksCount} works` : undefined,
      ].filter(Boolean).join(' · '),
      confidence: Math.min(1, nameOverlap(name, inst.displayName) + 0.15),
      source: 'openalex_institution' as const,
    }));
  }

  /** Top institutions for a name query. Empty on failure (never throws). */
  private async fetch(name: string) {
    if (!name?.trim()) return [];
    const res = await searchOpenAlexInstitutions({ search: name, maxResults: 10 });
    return res.error ? [] : res.institutions.filter(i => i.id && i.displayName);
  }
}

export default new OpenAlexInstitutionResolver();
