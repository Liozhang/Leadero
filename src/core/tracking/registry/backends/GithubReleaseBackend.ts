/**
 * GithubReleaseBackend — standalone repo-release monitor for FREE repos
 * (no Zotero item binding).
 *
 * The legacy 'github' path (SnapshotBackendAdapter) requires the entity to
 * carry a Zotero item; trackers created from the Add dialog have no item, so
 * the registry routes those here. Polls api.github.com/repos/{owner}/releases
 * and reports releases published after the cursor (ISO timestamp).
 *
 * Rate limits: unauthenticated GitHub allows 60 req/h per IP — far beyond what
 * the scheduler (≤ hourly buckets × few repos) can spend. A token, when
 * configured (apis.github.token), is attached for the 5000 req/h pool.
 *
 * @module core/tracking/registry/backends/GithubReleaseBackend
 */

import type { UnifiedBackend, CheckResult } from '../TrackingSourceRegistry';
import type { TrackingStrategy, TrackedEntity } from '../../types';
import { parseGithubRepo } from '../resolvers/parseGithubRepo';
import { httpJsonGet } from '../../../tool/builtin/handlers/_shared/http';
import { getPrefDynamic } from '../../../../utils/prefs';

interface GhRelease {
  tag_name?: string;
  name?: string;
  published_at?: string; // ISO 8601
  html_url?: string;
}

const RELEASES_IN_DETAIL = 5;

export class GithubReleaseBackend implements UnifiedBackend {
  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    // identifier is "owner/repo"; accept a raw URL too (defensive).
    const ref = parseGithubRepo(strategy.identifier);
    if (!ref) return null;

    try {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
      };
      const token = getPrefDynamic('apis.github.token') as string;
      if (token) headers.Authorization = `Bearer ${token}`;

      const url = `https://api.github.com/repos/${ref.owner}/${ref.repo}/releases?per_page=20`;
      const result = await httpJsonGet(url, headers);
      if (!result.ok) return null; // 403 rate-limit / 404 gone → transient null

      const releases: GhRelease[] = JSON.parse(result.body);
      const dated = releases
        .filter(r => r.tag_name && r.published_at)
        .sort((a, b) => (a.published_at! < b.published_at! ? 1 : -1));
      if (!dated.length) {
        return { changed: false, changeType: 'release', summary: '', newCursor: oldCursor };
      }

      // First check = baseline seed (record cursor, no event).
      if (!oldCursor) {
        return {
          changed: false,
          changeType: 'release',
          summary: '',
          newCursor: dated[0].published_at!,
        };
      }

      const fresh = dated.filter(r => r.published_at! > oldCursor);
      if (!fresh.length) {
        return {
          changed: false,
          changeType: 'release',
          summary: '',
          newCursor: dated[0].published_at!,
        };
      }

      return {
        changed: true,
        changeType: 'release',
        summary: `${entity.name}: new release${fresh.length > 1 ? 's' : ''} ${fresh
          .slice(0, 3)
          .map(r => r.tag_name)
          .join(', ')}`,
        detail: {
          releaseTags: fresh.slice(0, RELEASES_IN_DETAIL).map(r => r.tag_name!),
        } as any,
        newCursor: dated[0].published_at!,
      };
    } catch (e) {
      Zotero.debug("[Leadero] GithubReleaseBackend: " + e);
      return null;
    }
  }
}
