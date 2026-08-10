/**
 * CitationBackend — monitors citation count changes for a specific paper.
 *
 * Unlike author backends (which fetch new publications BY an author), this
 * monitors new citations TO a paper — "who cited my work?" It polls S2's
 * /paper/{paperId} endpoint, compares citationCount to the last-known cursor,
 * and reports a "new citations" event when the count increases.
 *
 * The cursor is the citationCount itself (a number stringified). This is
 * coarser than tracking individual citing papers, but S2's /citations endpoint
 * is heavy and rate-limited; citationCount delta is the efficient signal.
 *
 * @module core/tracking/registry/backends/CitationBackend
 */

import type { UnifiedBackend, CheckResult } from '../TrackingSourceRegistry';
import type { TrackingStrategy, TrackedEntity } from '../../types';
import { httpJsonGet } from '../../../tool/builtin/handlers/_shared/http';
import { getPrefDynamic } from '../../../../utils/prefs';

export class CitationBackend implements UnifiedBackend {
  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    try {
      const headers: Record<string, string> = {};
      const ssKey = getPrefDynamic('apis.semanticScholar.apiKey') as string;
      if (ssKey) headers['x-api-key'] = ssKey;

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
        return {
          changed: true,
          changeType: 'custom',
          summary: `${entity.name}: ${delta} new citation${delta > 1 ? 's' : ''} (total: ${citationCount})`,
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
}
