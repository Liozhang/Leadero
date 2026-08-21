/**
 * AcademicIncrementalBackends — OpenAlex/ORCID backends for the unified scheduler.
 *
 * Wraps the existing OpenAlexAuthorClient + ORCIDClient (from core/entityTracking/)
 * behind the UnifiedBackend.check() interface. These are incremental-mode
 * sources: they fetch papers newer than the cursor (lastSeenDate) and report
 * each new publication as a change.
 *
 * Phase 1 of T6: the fetch logic is reused as-is; only the adapter shape is new.
 * Phase 2 (T12-T14) adds resolvers + new sources (arxiv, semantic_scholar, ...).
 *
 * @module core/tracking/registry/backends/AcademicIncrementalBackends
 */

import type { UnifiedBackend, CheckResult } from '../TrackingSourceRegistry';
import type { TrackingStrategy, TrackedEntity } from '../../types';
import { OpenAlexAuthorClient } from '../../../entityTracking/OpenAlexAuthorClient';
import { ORCIDClient } from '../../../entityTracking/ORCIDClient';

/**
 * Shared helper: convert a list of new papers into a CheckResult.
 * The cursor is the max publicationDate among them (ISO "YYYY-MM-DD"), so the
 * next check only sees papers published after that date. The event carries the
 * full (bounded) paper list — the UI renders a list, not just the first hit.
 */
const PAPERS_IN_DETAIL = 5;

function papersToResult(
  papers: Array<{ title: string; doi?: string; year?: number; journalName?: string; publicationDate?: string; url?: string; citationCount?: number }>,
  entityName: string,
): CheckResult {
  if (papers.length === 0) {
    return { changed: false, changeType: 'content', summary: '', newCursor: '' };
  }
  const maxDate = papers
    .map(p => p.publicationDate)
    .filter(Boolean)
    .sort()
    .reverse()[0] ?? '';
  const visible = papers.slice(0, PAPERS_IN_DETAIL);
  return {
    changed: true,
    changeType: 'new_publication',
    summary: `${entityName}: ${papers.length} new publication${papers.length > 1 ? 's' : ''}`,
    detail: {
      papers: visible.map(p => ({
        title: p.title,
        doi: p.doi,
        year: p.year,
        journalName: p.journalName,
        url: p.url,
        publicationDate: p.publicationDate,
      })),
    } as any,
    newCursor: maxDate,
  };
}

/** OpenAlex author-works backend (incremental). */
export class OpenAlexAuthorBackend implements UnifiedBackend {
  private client = new OpenAlexAuthorClient();

  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    // oldCursor is an ISO date "YYYY-MM-DD"; empty = first check (fetch recent).
    const since = oldCursor ? new Date(oldCursor) : undefined;
    try {
      const papers = await this.client.fetchWorksByAuthor(strategy.identifier, since);
      return papersToResult(papers, entity.name);
    } catch (e) {
      Zotero.debug("[Leadero] AcademicIncrementalBackends: " + e);
      return null;
    }
  }
}

/** OpenAlex institution-works backend (incremental). */
export class OpenAlexInstitutionBackend implements UnifiedBackend {
  private client = new OpenAlexAuthorClient();

  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    const since = oldCursor ? new Date(oldCursor) : undefined;
    try {
      const papers = await this.client.fetchWorksByInstitution(strategy.identifier, since);
      return papersToResult(papers, entity.name);
    } catch (e) {
      Zotero.debug("[Leadero] AcademicIncrementalBackends: " + e);
      return null;
    }
  }
}

/** OpenAlex venue-works backend (incremental): new articles of a journal/proceedings. */
export class OpenAlexVenueBackend implements UnifiedBackend {
  private client = new OpenAlexAuthorClient();

  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    const since = oldCursor ? new Date(oldCursor) : undefined;
    try {
      const papers = await this.client.fetchWorksBySource(strategy.identifier, since);
      return papersToResult(papers, entity.name);
    } catch (e) {
      Zotero.debug("[Leadero] AcademicIncrementalBackends: " + e);
      return null;
    }
  }
}

/** ORCID works backend (incremental). Falls back to OpenAlex if configured. */
export class OrcidBackend implements UnifiedBackend {
  private openAlexClient = new OpenAlexAuthorClient();

  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    try {
      const works = await ORCIDClient.fetchWorks(strategy.identifier);
      if (works.length === 0 && entity.metadata?.tracking?.openalexId) {
        // ORCID returned nothing — fall back to OpenAlex if an ID is known.
        const since = oldCursor ? new Date(oldCursor) : undefined;
        const papers = await this.openAlexClient.fetchWorksByAuthor(
          entity.metadata.tracking.openalexId, since,
        );
        return papersToResult(papers, entity.name);
      }
      // Filter ORCID works by cursor (client-side, since ORCIDClient._since is NYI).
      const sinceDate = oldCursor || null;
      const filtered = sinceDate
        ? works.filter(w => !w.publicationDate || w.publicationDate > sinceDate)
        : works;
      // Enrich with OpenAlex metadata where possible (best-effort).
      const enriched = [];
      for (const w of filtered.slice(0, 5)) {
        let paper: any = {
          title: w.title, doi: w.doi, publicationDate: w.publicationDate,
          year: w.publicationDate ? parseInt(w.publicationDate.slice(0, 4), 10) : undefined,
        };
        if (w.doi) {
          try {
            const meta = await this.openAlexClient.enrichByDoi(w.doi);
            if (meta) paper = { ...paper, ...meta };
          } catch (e) {             Zotero.debug("[Leadero] AcademicIncrementalBackends: " + e);  /* keep basic info */ }
        }
        enriched.push(paper);
      }
      return papersToResult(enriched, entity.name);
    } catch (e) {
      Zotero.debug("[Leadero] AcademicIncrementalBackends: " + e);
      return null;
    }
  }
}
