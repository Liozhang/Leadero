/**
 * RepoBackend — GitHub Releases backend.
 *
 * Tracks the set of release tags for a github.com/:owner/:repo URL.
 * Uses If-None-Match ETag to minimize rate-limit consumption (304
 * responses are free per GitHub's rate-limit policy).
 *
 * @module core/tracking/backends/RepoBackend
 */

import type {
  ResourceBackend,
  ZoteroItemRef,
  BackendSnapshot,
  ChangeResult,
} from './ResourceBackend';
import { md5Hash, BackendError } from './ResourceBackend';
import { LEADERO_HTTP_HEADERS } from '../../../utils/httpHeaders';

// itemId → cached { etag, tags } (in-memory only; rebuilt on restart).
// ETag is an opaque HTTP string (not JSON), so we store the tag list
// alongside it to reuse on 304 responses.
const _etagCache = new Map<number, { etag: string; tags: string[] }>();

function parseOwnerRepo(url: string): { owner: string; repo: string } | null {
  const m = url.match(/github\.com\/([^/]+)\/([^/]+)/i);
  if (!m) return null;
  return { owner: m[1], repo: m[2].replace(/\.git$/, '') };
}

export class RepoBackend implements ResourceBackend {
  async fetch(item: ZoteroItemRef): Promise<BackendSnapshot | null> {
    const parts = parseOwnerRepo(item.url);
    if (!parts) return null;

    const apiUrl = `https://api.github.com/repos/${parts.owner}/${parts.repo}/releases?per_page=100`;
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      ...LEADERO_HTTP_HEADERS,
    };
    const cached = _etagCache.get(item.itemId);
    if (cached) headers['If-None-Match'] = cached.etag;

    try {
      const resp = await Zotero.HTTP.request('GET', apiUrl, {
        headers,
        timeout: 30000,
        responseType: 'json',
        // Without successCodes, HTTP.request rejects on ANY non-2xx
        // (http.js:461-477) — including the 304 ETag hit and the 403/404/401
        // paths handled below, making them unreachable. Accept them here so
        // the status-specific handling actually runs.
        successCodes: [200, 304, 403, 404, 401],
      } as any);

      // 304 = no change. Reuse previously observed tags.
      if (resp.status === 304) {
        if (!cached) return null;
        return cached.tags.length
          ? { hash: md5Hash(cached.tags.join('|')), releaseTags: cached.tags.slice() }
          : null;
      }

      if (resp.status === 403) {
        // Rate limited or forbidden.
        const reset = resp.getResponseHeader('X-RateLimit-Reset');
        throw new BackendError(
          `GitHub rate limited (reset at ${reset || '?'})`,
          'repo',
          false,
        );
      }
      if (resp.status === 404 || resp.status === 401) {
        throw new BackendError(
          `GitHub ${resp.status}: repo not accessible`,
          'repo',
          false,
        );
      }
      if (resp.status >= 400) return null;

      const newEtag = resp.getResponseHeader('ETag');
      const releases = (resp.response || []) as Array<{ tag_name?: string }>;
      const tags = releases.map((r) => r.tag_name || '').filter(Boolean);

      if (newEtag) _etagCache.set(item.itemId, { etag: newEtag, tags });

      return {
        hash: md5Hash(tags.join('|')),
        releaseTags: tags,
      };
    } catch (err: any) {
      if (err instanceof BackendError) throw err;
      // Network error — retryable.
      throw new BackendError(err.message || 'Network error', 'repo', true);
    }
  }

  detectChange(old: BackendSnapshot, cur: BackendSnapshot): ChangeResult {
    if (!old.hash || !cur.hash) {
      return { changed: false, changeType: 'release' };
    }
    if (old.hash === cur.hash) {
      return { changed: false, changeType: 'release' };
    }
    const oldTags = new Set(old.releaseTags || []);
    const newTags = (cur.releaseTags || []).filter((t) => !oldTags.has(t));
    return {
      changed: true,
      changeType: 'release',
      releaseTags: newTags,
    };
  }
}
