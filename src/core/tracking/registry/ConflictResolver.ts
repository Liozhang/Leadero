/**
 * ConflictResolver — merge multi-source incremental results.
 *
 * When an entity has multiple strategies (e.g. ORCID + OpenAlex for the same
 * researcher), each backend may report new publications. The same paper often
 * appears in both sources — we must dedup so the user sees ONE event, not two.
 *
 * Dedup key: normalized DOI (preferred), else normalized title. Papers without
 * either are kept as-is (rare; usually enrichment failures).
 *
 * For snapshot-mode sources (url/github), conflicts are resolved by authority:
 * if a high-authority source reports no change but a low-authority one does,
 * the event is flagged importance='low' for review.
 *
 * @module core/tracking/registry/ConflictResolver
 */

import type { CheckResult } from './TrackingSourceRegistry';

export interface MultiSourceResult {
  /** Deduplicated, merged events to record. */
  events: Array<CheckResult & { strategyIdx: number; source: string }>;
  /** The newest cursor across all sources (for the strategy that advanced). */
  maxCursor: string;
  /** Whether any source reported a change. */
  anyChanged: boolean;
}

/** Normalize a DOI for dedup: lowercase, strip prefix, strip whitespace. */
function normalizeDoi(doi: string | undefined): string | null {
  if (!doi) return null;
  return doi.toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, '').trim();
}

/** Normalize a title for dedup fallback: lowercase, strip non-alphanumeric. */
function normalizeTitle(title: string | undefined): string | null {
  if (!title || title.length < 10) return null;
  return title.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Merge results from multiple incremental (publication) sources into a deduped
 * set of events. Each result may carry one representative paper in detail.paper.
 */
export function mergeIncrementalResults(
  results: Array<{ result: CheckResult; strategyIdx: number; source: string }>,
): MultiSourceResult {
  const seen = new Map<string, { result: CheckResult; strategyIdx: number; source: string }>();
  const sourcesReporting: string[] = [];
  let maxCursor = '';

  for (const entry of results) {
    const { result } = entry;
    if (!result.changed) continue;
    sourcesReporting.push(entry.source);
    if (result.newCursor > maxCursor) maxCursor = result.newCursor;

    const paper = (result.detail as any)?.paper;
    const key = normalizeDoi(paper?.doi) ?? normalizeTitle(paper?.title) ?? null;

    if (key) {
      if (seen.has(key)) {
        // Already seen from another source — merge source attribution.
        const existing = seen.get(key)!;
        (existing.result.detail as any).sources = dedupeSources(
          [...((existing.result.detail as any).sources ?? [existing.source]), entry.source],
        );
        continue;
      }
      seen.set(key, {
        result: { ...result, detail: { ...(result.detail as any), sources: [entry.source] } },
        strategyIdx: entry.strategyIdx,
        source: entry.source,
      });
    } else {
      // No dedup key — keep as a standalone event.
      const fallbackKey = `noidx_${seen.size}`;
      seen.set(fallbackKey, { result, strategyIdx: entry.strategyIdx, source: entry.source });
    }
  }

  const events = Array.from(seen.values()).map(e => ({
    ...e.result,
    strategyIdx: e.strategyIdx,
    source: e.source,
  }));

  return {
    events,
    maxCursor,
    anyChanged: events.length > 0,
  };
}

function dedupeSources(sources: string[]): string[] {
  return Array.from(new Set(sources));
}

/**
 * For snapshot-mode (content/metadata/release): pick the highest-authority
 * result. If sources disagree (some changed, some not), flag importance 'low'.
 */
export function pickAuthoritativeSnapshot(
  results: Array<{ result: CheckResult; strategyIdx: number; source: string; authority: number }>,
): MultiSourceResult {
  const changed = results.filter(r => r.result.changed);
  const unchanged = results.filter(r => !r.result.changed);

  let maxCursor = '';
  for (const r of results) {
    if (r.result.newCursor > maxCursor) maxCursor = r.result.newCursor;
  }

  if (changed.length === 0) {
    return { events: [], maxCursor, anyChanged: false };
  }

  // Sort changed by authority descending; pick the highest.
  changed.sort((a, b) => b.authority - a.authority);
  const best = changed[0];

  // Conflict: some sources saw change, others didn't → lower importance.
  const conflict = unchanged.length > 0;
  const event = {
    ...best.result,
    strategyIdx: best.strategyIdx,
    source: best.source,
    detail: { ...(best.result.detail as any), conflict },
  };

  return { events: [event], maxCursor, anyChanged: true };
}
