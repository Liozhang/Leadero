/**
 * OpenAlexVenueResolver — resolves a journal/conference name to an OpenAlex
 * source id (S…), enabling "new articles in this venue" tracking via
 * OpenAlexVenueBackend (works filtered by primary_location.source.id).
 *
 * Reuses searchOpenAlexSources (the same endpoint the journal dashboard uses,
 * incl. polite-pool mailto). Disambiguation is name-overlap based; an ISSN
 * hint (hints.urls[0], when the caller knows it) wins outright over names.
 *
 * @module core/tracking/registry/resolvers/OpenAlexVenueResolver
 */

import { searchOpenAlexSources } from '../../../tool/builtin/handlers/academic-search/sources';
import type {
  SourceResolver,
  ResolvedId,
  ResolveHints,
  TrackerCandidate,
} from './SourceResolver';
import { nameOverlap } from './SourceResolver';

/** Normalize an ISSN for comparison: strip dash, uppercase (checksum X). */
function normIssn(s: string): string {
  return s.trim().replace('-', '').toUpperCase();
}

class OpenAlexVenueResolver implements SourceResolver {
  readonly source = 'openalex_venue' as const;
  readonly supportedKinds = ['venue'] as const;
  readonly authority = 0.8;

  async resolve(name: string, hints?: ResolveHints): Promise<ResolvedId | null> {
    const journals = await this.fetch(name);
    if (!journals.length) return null;

    // ISSN hint wins outright when supplied (exact registry key).
    const issnHint = hints?.urls?.find(u => /^\d{4}-?\d{3}[\dXx]$/.test(u.trim()));
    if (issnHint) {
      const norm = normIssn(issnHint);
      const byIssn = journals.find(
        j =>
          (j.issn && normIssn(j.issn) === norm) ||
          (j.issnL && normIssn(j.issnL) === norm),
      );
      if (byIssn) return { identifier: byIssn.id, confidence: 0.95 };
    }

    let best: { id: string; score: number } | null = null;
    for (const j of journals) {
      const score = nameOverlap(name, j.displayName);
      if (!best || score > best.score) best = { id: j.id, score };
    }
    if (!best || best.score <= 0) return null;
    return { identifier: best.id, confidence: Math.min(1, best.score) };
  }

  async search(name: string): Promise<TrackerCandidate[]> {
    const journals = await this.fetch(name);
    return journals.slice(0, 8).map(j => ({
      identifier: j.id,
      name: j.displayName,
      subtitle: [
        j.type,
        j.countryCode,
        j.worksCount != null ? `${j.worksCount} works` : undefined,
      ].filter(Boolean).join(' · '),
      confidence: Math.min(1, nameOverlap(name, j.displayName) + 0.15),
      source: 'openalex_venue' as const,
      meta: { issnL: j.issnL },
    }));
  }

  /** Top journals for a name query. Empty on failure (never throws). */
  private async fetch(name: string) {
    if (!name?.trim()) return [];
    const res = await searchOpenAlexSources({ search: name, limit: 10, sortBy: 'relevance' });
    if (res.error || !res.journals?.length) return [];
    // id comes as "https://openalex.org/S123"; strip to the bare source id.
    return res.journals.map(j => ({
      ...j,
      id: String(j.id).replace('https://openalex.org/', ''),
    }));
  }
}

export default new OpenAlexVenueResolver();
