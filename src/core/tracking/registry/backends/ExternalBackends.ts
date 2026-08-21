/**
 * ExternalBackends — arXiv / SemanticScholar / Patent / RSS tracking backends.
 *
 * Phase 2 (T14) additions to TrackingSourceRegistry. Each implements the
 * UnifiedBackend.check() interface, returning new items since the cursor.
 *
 * - ArxivBackend: reuses searchArxiv (existing), sorts by submission date,
 *   filters client-side by cursor (arXiv has no server-side since filter).
 * - SemanticScholarBackend: reuses searchSemanticScholar; tracks new papers
 *   matching a query (e.g. a topic), not per-author (S2 author search is a
 *   resolver concern, not a tracking backend).
 * - PatentBackend: queries Google Scholar Patents / lens.org by query+date.
 * - RssBackend: parses arbitrary RSS/Atom feeds for new entries since cursor.
 *
 * @module core/tracking/registry/backends/ExternalBackends
 */

import type { UnifiedBackend, CheckResult } from '../TrackingSourceRegistry';
import type { TrackingStrategy, TrackedEntity } from '../../types';

/** Shared: convert a list of {title,doi,year,url,date} into a CheckResult. */
function itemsToResult(
  items: Array<{ title: string; doi?: string; year?: number; url?: string; publicationDate?: string; summary?: string }>,
  entityName: string,
  changeType: 'new_publication' | 'custom' = 'new_publication',
): CheckResult {
  if (items.length === 0) {
    return { changed: false, changeType: 'content', summary: '', newCursor: '' };
  }
  const maxDate = items.map(i => i.publicationDate).filter(Boolean).sort().reverse()[0] ?? '';
  return {
    changed: true,
    changeType,
    summary: `${entityName}: ${items.length} new item${items.length > 1 ? 's' : ''}`,
    detail: {
      paper: {
        title: items[0].title,
        doi: items[0].doi,
        year: items[0].year,
        url: items[0].url,
        publicationDate: items[0].publicationDate,
      },
    } as any,
    newCursor: maxDate,
  };
}

// ── arXiv ──────────────────────────────────────────────────────────

/**
 * arXiv backend. The strategy.identifier is a search query (e.g. "cat:cs.AI
 * AND ti:transformer"). Sorts by submission date descending, filters by cursor.
 *
 * Note: reuses searchArxiv which has a known author-filter bug (au: wrapped in
 * all:). For query-based tracking this doesn't matter; for author-based arXiv
 * feeds, the query should be crafted as au:"Last_First" directly.
 */
export class ArxivBackend implements UnifiedBackend {
  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    try {
      const { searchArxiv } = await import(
        '../../../tool/builtin/handlers/academic-search/sources'
      );
      const result = await searchArxiv({
        query: strategy.identifier,
        maxResults: 25,
        sort: 'submittedDate',
      });
      const articles = result?.articles ?? [];
      // Client-side cursor filter (arXiv dates are "YYYY-MM-DDTHH:MM:SSZ").
      const filtered = oldCursor
        ? articles.filter((a: any) => !a.year || String(a.year) > oldCursor.slice(0, 4))
        : articles;
      const items = filtered.map((a: any) => ({
        title: a.title,
        doi: a.doi,
        year: a.year ? parseInt(String(a.year).slice(0, 4), 10) : undefined,
        url: a.url,
        publicationDate: a.year ? String(a.year).slice(0, 10) : undefined,
      }));
      return itemsToResult(items, entity.name);
    } catch (e) {
      Zotero.debug("[Leadero] ExternalBackends: " + e);
      return null;
    }
  }
}

// ── Semantic Scholar ───────────────────────────────────────────────

/**
 * Semantic Scholar backend. Tracks new papers matching a query (topic-based).
 * strategy.identifier is the search query. Filters by year (cursor precision).
 */
export class SemanticScholarBackend implements UnifiedBackend {
  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    try {
      const { searchSemanticScholar } = await import(
        '../../../tool/builtin/handlers/academic-search/sources'
      );
      const sinceYear = oldCursor ? String(parseInt(oldCursor.slice(0, 4), 10) + 1) : undefined;
      const result = await searchSemanticScholar(strategy.identifier, sinceYear, 25);
      const articles = result?.articles ?? [];
      const items = articles.map((a: any) => ({
        title: a.title,
        doi: a.doi,
        year: a.year ? parseInt(String(a.year), 10) : undefined,
        url: a.url,
        publicationDate: a.year ? `${a.year}-12-31` : undefined,
      }));
      return itemsToResult(items, entity.name);
    } catch (e) {
      Zotero.debug("[Leadero] ExternalBackends: " + e);
      return null;
    }
  }
}

// ── Patent (Google Patents query) ──────────────────────────────────

/**
 * Patent backend (2026-08-17: stub → real). strategy.identifier is a patent
 * search query. Reuses the patent-search tool clients, picking the first
 * configured provider: Lens.org (apis.lens.token) → USPTO ODP
 * (apis.uspto.apiKey). With no key configured it returns null (transient) so
 * the scheduler's failure counter surfaces the misconfiguration instead of
 * silently swallowing it like the old stub did.
 *
 * Cursor = JSON array of the 10 newest patent numbers for the query; a check
 * reports patents whose numbers are absent from the previous window.
 */
const PATENT_WINDOW = 10;
const PATENTS_IN_DETAIL = 5;

export class PatentBackend implements UnifiedBackend {
  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    const query = strategy.identifier?.trim();
    if (!query) return null;

    const { getPrefDynamic } = await import('../../../../utils/prefs');
    const lensToken = getPrefDynamic('apis.lens.token') as string;
    const usptoKey = getPrefDynamic('apis.uspto.apiKey') as string;
    if (!lensToken && !usptoKey) return null;

    const { searchLens } = await import(
      '../../../tool/builtin/handlers/patent-search/sources/lens'
    );
    const { searchUspto } = await import(
      '../../../tool/builtin/handlers/patent-search/sources/uspto'
    );
    const result = lensToken
      ? await searchLens({ query, maxResults: 50 })
      : await searchUspto({ query, maxResults: 50 });
    if (result.error || !result.patents?.length) return null;

    // Newest-first by publicationDate (fallback: filingDate/priorityDate).
    const dated = [...result.patents].sort((a, b) => {
      const da = a.publicationDate ?? a.filingDate ?? a.priorityDate ?? '';
      const db = b.publicationDate ?? b.filingDate ?? b.priorityDate ?? '';
      return da < db ? 1 : da > db ? -1 : 0;
    });
    const window = dated.slice(0, PATENT_WINDOW);
    const cursorJson = JSON.stringify(window.map(p => p.patentNumber).sort());

    if (!oldCursor) {
      return { changed: false, changeType: 'new_publication', summary: '', newCursor: cursorJson };
    }
    let prev: Set<string>;
    try {
      prev = new Set(JSON.parse(oldCursor) as string[]);
    } catch (e) {
      Zotero.debug("[Leadero] ExternalBackends: " + e);
      prev = new Set();
    }
    // Fresh filter must run on the SAME window the cursor was built from
    // (top PATENT_WINDOW). Filtering the full result set compares ranks
    // 11..N against a 10-number cursor, so stable old patents outside the
    // window were re-reported as new on every check.
    const fresh = window.filter(p => !prev.has(p.patentNumber));
    if (!fresh.length) {
      return { changed: false, changeType: 'new_publication', summary: '', newCursor: cursorJson };
    }
    return {
      changed: true,
      changeType: 'new_publication',
      summary: `${entity.name}: ${fresh.length} new patent${fresh.length > 1 ? 's' : ''} — ${fresh
        .slice(0, 3)
        .map(p => p.title.slice(0, 60))
        .join('; ')}`,
      detail: {
        papers: fresh.slice(0, PATENTS_IN_DETAIL).map(p => ({
          title: p.title,
          year: p.year ? Number(p.year) : undefined,
          url: p.url,
        })),
      } as any,
      newCursor: cursorJson,
    };
  }
}

// ── RSS / Atom feed ────────────────────────────────────────────────

/**
 * RSS backend. strategy.identifier is a feed URL. Parses the feed, extracts
 * entries newer than the cursor (publication date), and reports new items.
 *
 * Uses Zotero.HTTP.request (raw XML) + DOMParser, since feeds are XML not JSON
 * and httpJsonGet is JSON-oriented.
 */
export class RssBackend implements UnifiedBackend {
  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    try {
      const response = await Zotero.HTTP.request('GET', strategy.identifier, {
        headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
        timeout: 20000,
        errorDelayMax: 0,
      } as any);
      if (response.status !== 200 || !response.responseText) return null;

      const doc = new DOMParser().parseFromString(response.responseText, 'text/xml');
      const entries = this.parseFeedEntries(doc);

      const filtered = oldCursor
        ? entries.filter(e => !e.publicationDate || e.publicationDate > oldCursor)
        : entries;

      return itemsToResult(
        filtered.map(e => ({
          title: e.title,
          url: e.url,
          publicationDate: e.publicationDate,
          summary: e.summary,
        })),
        entity.name,
        'custom',
      );
    } catch (e) {
      Zotero.debug("[Leadero] ExternalBackends: " + e);
      return null;
    }
  }

  /** Parse both RSS (<item>) and Atom (<entry>) feed formats. */
  private parseFeedEntries(doc: Document): Array<{ title: string; url?: string; publicationDate?: string; summary?: string }> {
    const out: Array<{ title: string; url?: string; publicationDate?: string; summary?: string }> = [];
    // Atom: <entry>
    const atomEntries = doc.getElementsByTagName('entry');
    for (let i = 0; i < atomEntries.length; i++) {
      const entry = atomEntries[i];
      const title = entry.getElementsByTagName('title')[0]?.textContent?.trim() || '';
      const link = entry.getElementsByTagName('link')[0]?.getAttribute('href') || undefined;
      const updated = entry.getElementsByTagName('updated')[0]?.textContent?.trim();
      const summary = entry.getElementsByTagName('summary')[0]?.textContent?.trim() || entry.getElementsByTagName('content')[0]?.textContent?.trim();
      if (title) out.push({ title, url: link || undefined, publicationDate: updated, summary: summary?.slice(0, 300) });
    }
    // RSS: <item>
    const rssItems = doc.getElementsByTagName('item');
    for (let i = 0; i < rssItems.length; i++) {
      const item = rssItems[i];
      const title = item.getElementsByTagName('title')[0]?.textContent?.trim() || '';
      const link = item.getElementsByTagName('link')[0]?.textContent?.trim() || undefined;
      const pubDate = item.getElementsByTagName('pubDate')[0]?.textContent?.trim();
      const description = item.getElementsByTagName('description')[0]?.textContent?.trim();
      if (title) {
        out.push({
          title,
          url: link || undefined,
          publicationDate: pubDate ? new Date(pubDate).toISOString().slice(0, 10) : undefined,
          summary: description?.slice(0, 300),
        });
      }
    }
    return out;
  }
}
