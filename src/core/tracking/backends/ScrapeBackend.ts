/**
 * ScrapeBackend — fallback backend.
 *
 * Fetches page text (static HTTP first, HiddenBrowser for SPAs),
 * hashes with md5. Lowest precision (susceptible to ad/timestamp noise)
 * but works on any URL.
 *
 * @module core/tracking/backends/ScrapeBackend
 */

import type {
  ResourceBackend,
  ZoteroItemRef,
  BackendSnapshot,
  ChangeResult,
} from './ResourceBackend';
import { md5Hash } from './ResourceBackend';
import { fetchFullTextWithMetadata } from '../../search/scoring/web-content-fetcher';
import { fetchWithBrowser } from '../../search/FetchWithBrowser';

const MAX_CONTENT = 20_000;

export class ScrapeBackend implements ResourceBackend {
  async fetch(item: ZoteroItemRef): Promise<BackendSnapshot | null> {
    const staticResult = await fetchFullTextWithMetadata(item.url);
    if (staticResult && staticResult.text) {
      const slice = staticResult.text.slice(0, MAX_CONTENT);
      return { hash: md5Hash(slice), content: slice };
    }
    try {
      const browserResult = await fetchWithBrowser(item.url, MAX_CONTENT);
      if (browserResult && browserResult.text) {
        const slice = browserResult.text.slice(0, MAX_CONTENT);
        return { hash: md5Hash(slice), content: slice };
      }
    } catch (e) {
      Zotero.debug("[Leadero] ScrapeBackend: " + e);
      // fall through
    }
    return null;
  }

  detectChange(old: BackendSnapshot, cur: BackendSnapshot): ChangeResult {
    if (!old.hash || !cur.hash) {
      return { changed: false, changeType: 'content' };
    }
    return {
      changed: old.hash !== cur.hash,
      changeType: 'content',
    };
  }
}
