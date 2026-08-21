/**
 * CitationBackend — monitors citation count changes for a specific paper.
 *
 * Unlike author backends (which fetch new publications BY an author), this
 * monitors new citations TO a paper — "who cited my work?" It polls S2's
 * /paper/{paperId} endpoint, compares citationCount to the last-known cursor,
 * and reports a "new citations" event when the count increases.
 *
 * The cursor is the citationCount itself (a number stringified). On a positive
 * delta we additionally fetch the N most recent citing papers (one extra call,
 * only on change) so the event can carry WHO cited the work, not just a count.
 *
 * @module core/tracking/registry/backends/CitationBackend
 */

import type { UnifiedBackend, CheckResult } from '../TrackingSourceRegistry';
import type { TrackingStrategy, TrackedEntity } from '../../types';
import { httpJsonGet } from '../../../tool/builtin/handlers/_shared/http';
import { getPrefDynamic } from '../../../../utils/prefs';

/** Citing papers fetched on delta (bounded: one extra call, small payload). */
const CITING_PAPERS_LIMIT = 10;
/** Papers carried into the event detail (render bound, not fetch bound). */
const CITING_PAPERS_IN_DETAIL = 5;

export class CitationBackend implements UnifiedBackend {
  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    try {
      const headers = this.authHeaders();
      const url = `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(strategy.identifier)}?fields=title,citationCount,year,url`;
      const result = await httpJsonGet(url, headers);
      if (!result.ok) {
        // Distinguish rate-limit from other failures so the UI can surface it.
        if (result.status === 429) {
          return {
            changed: false,
            changeType: 'rate_limited',
            summary: `${entity.name}: Semantic Scholar rate-limited; will retry next cycle`,
            newCursor: oldCursor,
          };
        }
        return null;
      }

      const paper = JSON.parse(result.body);
      const citationCount: number = paper.citationCount ?? 0;
      const newCursor = String(citationCount);

      // oldCursor is the previous citationCount (empty = first check = baseline).
      if (!oldCursor) {
        return { changed: false, changeType: 'content', summary: '', newCursor };
      }

      const oldCount = parseInt(oldCursor, 10);
      const delta = citationCount - (isNaN(oldCount) ? 0 : oldCount);

      if (delta > 0) {
        const papers = await this.fetchRecentCitingPapers(strategy.identifier, headers);
        return {
          changed: true,
          changeType: 'new_citations',
          summary: `${entity.name}: ${delta} new citation${delta > 1 ? 's' : ''} (total: ${citationCount})`,
          detail: papers.length
            ? ({ papers: papers.slice(0, CITING_PAPERS_IN_DETAIL) } as any)
            : undefined,
          newCursor,
        };
      }

      return { changed: false, changeType: 'content', summary: '', newCursor };
    } catch (e: any) {
      // Distinguish rate-limit in catch block as well (e.g. fetch throws on 429
      // with some HTTP clients).
      const status = e?.status || e?.response?.status;
      if (status === 429) {
        return {
          changed: false,
          changeType: 'rate_limited',
          summary: `${entity.name}: Semantic Scholar rate-limited; will retry next cycle`,
          newCursor: oldCursor,
        };
      }
      return null;
    }
  }

  private authHeaders(): Record<string, string> {
    const ssKey = getPrefDynamic('apis.semanticScholar.apiKey') as string;
    return ssKey ? { 'x-api-key': ssKey } : {};
  }

  /**
   * Best-effort fetch of recent citing papers for the event detail.
   * Failures degrade to a count-only event — never block the cursor update.
   */
  private async fetchRecentCitingPapers(
    paperId: string,
    headers: Record<string, string>,
  ): Promise<{ title: string; year?: number; url?: string }[]> {
    try {
      const url = `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(paperId)}/citations?limit=${CITING_PAPERS_LIMIT}&fields=title,year,url`;
      const result = await httpJsonGet(url, headers);
      if (!result.ok) return [];
      const data = JSON.parse(result.body);
      const rows: any[] = data?.data ?? [];
      return rows
        .map((r) => r?.citingPaper)
        .filter((p) => p?.title)
        .map((p) => ({ title: p.title as string, year: p.year, url: p.url }));
    } catch (e) {
      Zotero.debug("[Leadero] CitationBackend: " + e);
      return [];
    }
  }
}
