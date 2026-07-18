/**
 * JournalSearchService — aggregates local journal DBs + OpenAlex for the
 * Hub "Journal" search tab.
 *
 * Three modes (mirroring the UI segmented control):
 *   - 'metric'   : full quality card for one journal (name or ISSN). Local
 *                  JCR/CASS/Warning/Bealls first; falls back to OpenAlex
 *                  /sources when nothing local matches.
 *   - 'discover' : keyword search over OpenAlex /sources, enriched with any
 *                  local quality signals (JCR/CASS/Warning/Bealls) that match
 *                  by ISSN/name.
 *   - 'library'  : in-Zotero-library journal statistics — counts papers per
 *                  publicationTitle, enriches top-N with local metrics.
 *
 * Reads-only against the four local tables; does not mutate them. Does not
 * depend on the agent-tool layer (analyzeLibraryJournals is unexported, so the
 * library scan is reimplemented inline to avoid coupling).
 *
 * @module core/search/JournalSearchService
 */

import JCRStore from '../data/JCRStore';
import CASSStore from '../data/CASSStore';
import WarningListStore from '../data/WarningListStore';
import BeallsListStore from '../data/BeallsListStore';
import { normalizeJournalName } from '../data/utils/normalize';
import { searchOpenAlexSources, type OpenAlexJournal } from '../tool/builtin/handlers/academic-search/sources';
import type {
  JournalListItem,
  JournalMetric,
  JournalSearchPayload,
  JournalSearchResult,
  JournalSortBy,
} from '../../types/journalSearch';

/** ISSN pattern: 8 digits with optional dash and X check digit. */
const ISSN_RE = /^\d{4}-?\d{3}[\dXx]$/;

function isISSN(s: string): boolean {
  return ISSN_RE.test(s.trim());
}

class JournalSearchService {
  /**
   * Dispatch a journal search request to the right mode handler.
   */
  async search(payload: JournalSearchPayload): Promise<JournalSearchResult> {
    switch (payload.mode) {
      case 'metric':
        return this.searchMetric(payload);
      case 'discover':
        return this.searchDiscover(payload);
      case 'library':
        return this.searchLibrary(payload);
      default:
        return { mode: payload.mode, metric: null, list: [] };
    }
  }

  // ─── mode 'metric' ────────────────────────────────────────────────

  private async searchMetric(payload: JournalSearchPayload): Promise<JournalSearchResult> {
    const raw = (payload.query ?? '').trim();
    if (!raw) return { mode: 'metric', metric: null };

    const metric = await this.aggregateJournalMetric(raw);
    return { mode: 'metric', metric };
  }

  /**
   * Build a full JournalMetric for a name or ISSN. Probes all four local
   * tables in parallel; if any hits, returns a local-sourced metric. If all
   * miss, falls back to OpenAlex /sources by ISSN (preferred) or name search.
   */
  private async aggregateJournalMetric(query: string): Promise<JournalMetric | null> {
    const input = query.trim();
    const inputIsISSN = isISSN(input);

    // First pass: JCR/CASS by ISSN-or-name, plus Warning/Bealls by name.
    // (Warning table has no ISSN column; Bealls matches by title — so when the
    //  user typed an ISSN, we can't probe them until JCR/CASS gives us a name.)
    let [jcr, cass] = await Promise.all([
      JCRStore.lookup({
        issn: inputIsISSN ? input : undefined,
        eissn: inputIsISSN ? input : undefined,
        journalName: inputIsISSN ? undefined : input,
      }),
      CASSStore.lookup({
        issn: inputIsISSN ? input : undefined,
        eissn: inputIsISSN ? input : undefined,
        journalName: inputIsISSN ? undefined : input,
      }),
    ]);

    // Resolve the journal name to use for Warning/Bealls: the typed name, or
    // (for ISSN input) the name from the matched JCR/CASS record.
    const nameForRiskLookup = inputIsISSN
      ? (jcr?.journal_name || cass?.journal_name || null)
      : input;

    let warning: Awaited<ReturnType<typeof WarningListStore.lookup>>[number] | null = null;
    let bealls: Awaited<ReturnType<typeof BeallsListStore.checkItem>> | null = null;
    if (nameForRiskLookup) {
      [warning, bealls] = await Promise.all([
        WarningListStore.lookup(nameForRiskLookup).then(r => r[0] ?? null),
        BeallsListStore.checkItem(nameForRiskLookup).then(r => (r.isPredatory ? r : null)),
      ]);
    }

    const hasLocalHit = !!(jcr || cass || warning || bealls);

    // ISSN for OpenAlex fallback: prefer the local record's issn/eissn so we
    // resolve the exact source even when the user typed a name.
    const issnForLookup = inputIsISSN
      ? input
      : (jcr?.issn || jcr?.eissn || cass?.issn || cass?.eissn || undefined);

    // Compose the metric from whichever sources hit. When nothing local hit,
    // fall back to OpenAlex /sources.
    if (hasLocalHit) {
      return this.composeLocalMetric({ query: input, jcr, cass, warning, bealls, issnForLookup });
    }

    // Local miss → OpenAlex fallback.
    const openalex = await searchOpenAlexSources({
      issn: issnForLookup,
      search: issnForLookup ? undefined : input,
      limit: 1,
      sortBy: 'relevance',
    });
    if (openalex.error || openalex.journals.length === 0) return null;
    const src = openalex.journals[0];

    // A pure-OpenAlex metric has no JCR/CASS/Warning data unless we re-probe
    // local by the ISSN OpenAlex returned (handles the case where the user's
    // name spelling differed from the local table's but the ISSN is shared).
    const oaIssn = src.issn || src.issnL;
    let oaJcr = null, oaCass = null, oaWarn: any = null;
    if (oaIssn) {
      [oaJcr, oaCass] = await Promise.all([
        JCRStore.lookup({ issn: oaIssn, eissn: oaIssn }),
        CASSStore.lookup({ issn: oaIssn, eissn: oaIssn }),
      ]);
      oaWarn = null; // warning table has no ISSN — can't re-probe without a name match
    }
    // Re-probe warning/bealls by OpenAlex display name.
    const oaWarnRec = await WarningListStore.lookup(src.displayName).then(r => r[0] ?? null);
    const oaBealls = await BeallsListStore.checkItem(src.displayName).then(r => (r.isPredatory ? r : null));

    const metric: JournalMetric = {
      source: 'openalex',
      name: src.displayName,
      issn: oaIssn,
      publisher: oaJcr?.publisher ?? undefined,
      jif: oaJcr?.jif ?? undefined,
      fiveYearJif: oaJcr?.five_year_jif ?? undefined,
      jci: oaJcr?.jci ?? undefined,
      jifQuartile: oaJcr?.jif_quartile ?? undefined,
      jifRank: oaJcr?.jif_rank ?? undefined,
      totalCites: oaJcr?.total_cites ?? undefined,
      totalArticles: oaJcr?.total_articles ?? undefined,
      cassQuartile: oaCass?.major_quartile,
      cassCategory: oaCass?.major_category,
      cassCategoryEn: oaCass?.major_category_en ?? undefined,
      cassIsTop: oaCass?.is_top,
      cassMinorCategories: oaCass?.minor_categories?.map(m => ({
        name: m.n, nameCn: m.nc, quartile: m.q,
      })),
      warningLevel: oaWarn?.warning_level ?? oaWarnRec?.warning_level ?? undefined,
      warningReason: oaWarn?.warning_reason ?? oaWarnRec?.warning_reason_en ?? oaWarnRec?.warning_reason ?? undefined,
      isPredatory: oaBealls?.isPredatory || undefined,
      predatoryCategory: oaBealls?.journals[0]?.category,
      openalexWorksCount: src.worksCount,
      openalexH5Index: src.h5Index,
      homepageUrl: src.homepageUrl,
    };
    return metric;
  }

  /** Compose a local-sourced JournalMetric from whichever tables hit. */
  private composeLocalMetric(args: {
    query: string;
    jcr: Awaited<ReturnType<typeof JCRStore.lookup>>;
    cass: Awaited<ReturnType<typeof CASSStore.lookup>>;
    warning: { warning_level?: string | null; warning_reason?: string | null; warning_reason_en?: string | null } | null;
    bealls: Awaited<ReturnType<typeof BeallsListStore.checkItem>> | null;
    issnForLookup?: string;
  }): JournalMetric {
    const { jcr, cass, warning, bealls, issnForLookup } = args;
    return {
      source: 'local',
      name: jcr?.journal_name || cass?.journal_name || args.query,
      issn: jcr?.issn || cass?.issn || issnForLookup || undefined,
      eissn: jcr?.eissn || cass?.eissn || undefined,
      publisher: jcr?.publisher ?? undefined,
      jif: jcr?.jif ?? undefined,
      fiveYearJif: jcr?.five_year_jif ?? undefined,
      jci: jcr?.jci ?? undefined,
      jifQuartile: jcr?.jif_quartile ?? undefined,
      jifRank: jcr?.jif_rank ?? undefined,
      totalCites: jcr?.total_cites ?? undefined,
      totalArticles: jcr?.total_articles ?? undefined,
      cassQuartile: cass?.major_quartile,
      cassCategory: cass?.major_category,
      cassCategoryEn: cass?.major_category_en ?? undefined,
      cassIsTop: cass?.is_top,
      cassMinorCategories: cass?.minor_categories?.map(m => ({
        name: m.n, nameCn: m.nc, quartile: m.q,
      })),
      warningLevel: warning?.warning_level ?? undefined,
      warningReason: warning?.warning_reason_en ?? warning?.warning_reason ?? undefined,
      isPredatory: bealls?.isPredatory || undefined,
      predatoryCategory: bealls?.journals[0]?.category,
    };
  }

  // ─── mode 'discover' ──────────────────────────────────────────────

  private async searchDiscover(payload: JournalSearchPayload): Promise<JournalSearchResult> {
    const keyword = (payload.query ?? '').trim();
    if (!keyword) return { mode: 'discover', list: [], total: 0 };

    const limit = Math.min(Math.max(payload.limit ?? 25, 1), 25);
    const oaSortMap: Record<JournalSortBy, 'relevance' | 'works' | 'h5'> = {
      relevance: 'relevance',
      jif: 'works',     // OpenAlex has no JIF; 'works' as a sensible default for IF sort
      works: 'works',
      h5: 'h5',
      library: 'works',
    };

    const oa = await searchOpenAlexSources({
      search: keyword,
      limit,
      sortBy: oaSortMap[payload.sortBy ?? 'relevance'],
    });
    if (oa.error) return { mode: 'discover', list: [], total: 0 };

    const items: JournalListItem[] = oa.journals.map(j => ({
      source: 'openalex' as const,
      name: j.displayName,
      issn: j.issn || j.issnL,
      worksCount: j.worksCount,
      h5Index: j.h5Index,
    }));

    await this.batchEnrichLocalMetrics(items);

    // Client-side re-sort if the user asked for JIF (OpenAlex can't sort by it).
    if ((payload.sortBy ?? 'relevance') === 'jif') {
      items.sort((a, b) => (b.jif ?? -1) - (a.jif ?? -1));
    }

    return { mode: 'discover', list: items, total: oa.total };
  }

  // ─── mode 'library' ───────────────────────────────────────────────

  private async searchLibrary(payload: JournalSearchPayload): Promise<JournalSearchResult> {
    const limit = Math.min(Math.max(payload.limit ?? 50, 1), 200);

    const counts = await this.computeLibraryJournalCounts();
    const top = counts.slice(0, limit);

    const items: JournalListItem[] = top.map(([name, count]) => ({
      source: 'local' as const,
      name,
      libraryCount: count,
    }));

    await this.batchEnrichLocalMetrics(items);

    // Re-sort if requested.
    const sortBy = payload.sortBy ?? 'library';
    if (sortBy === 'jif') {
      items.sort((a, b) => (b.jif ?? -1) - (a.jif ?? -1));
    }
    // 'library' sort is already the default order from computeLibraryJournalCounts.
    // 'works'/'h5'/'relevance' don't apply to library mode meaningfully — keep as-is.

    return { mode: 'library', list: items, total: counts.length };
  }

  /**
   * Count journalArticle items per normalized publicationTitle.
   * Reimplements the small scan loop locally (analyzeLibraryJournals in
   * analysis/metadata.ts is unexported and capped at top-10).
   */
  private async computeLibraryJournalCounts(): Promise<Array<[string, number]>> {
    try {
      const s = new (Zotero as any).Search();
      s.addCondition('itemType', 'is', 'journalArticle');
      const ids: number[] = await s.search();
      if (!ids || ids.length === 0) return [];

      const counts = new Map<string, number>();
      const items = await (Zotero as any).Items.getAsync(ids);
      for (const item of items) {
        if (!item) continue;
        const title = item.getField('publicationTitle');
        if (!title) continue;
        const key = normalizeJournalName(title);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }

      // Preserve the first-seen original-casing name for display.
      const firstSeen = new Map<string, string>();
      for (const item of items) {
        if (!item) continue;
        const title = item.getField('publicationTitle');
        if (!title) continue;
        const key = normalizeJournalName(title);
        if (!firstSeen.has(key)) firstSeen.set(key, title);
      }

      return Array.from(counts.entries())
        .map(([key, count]) => [firstSeen.get(key) ?? key, count] as [string, number])
        .sort((a, b) => b[1] - a[1]);
    } catch {
      return [];
    }
  }

  // ─── shared enrichment ────────────────────────────────────────────

  /**
   * Mutate a list of journal items in place, attaching any local quality
   * signals (JCR/CASS/Warning/Bealls) matched by ISSN or name.
   *
   * Uses batch lookups for JCR/CASS/Warning; Bealls has no batch API so it
   * falls back to per-item checkItem (its in-memory index makes this cheap).
   */
  private async batchEnrichLocalMetrics(items: JournalListItem[]): Promise<void> {
    if (items.length === 0) return;

    const issns = items.map(i => i.issn).filter((x): x is string => !!x);
    const names = items.map(i => i.name).filter(Boolean);

    const [jcrMap, cassMap, warnMap] = await Promise.all([
      issns.length ? JCRStore.batchLookupByIssn(issns) : Promise.resolve(new Map()),
      issns.length ? CASSStore.batchLookupByIssn(issns) : Promise.resolve(new Map()),
      names.length ? WarningListStore.batchLookupWarnings(names) : Promise.resolve(new Map()),
    ]);

    // Bealls: per-item (no batch API). Run after the batch lookups to overlap
    // the awaits with the name->warning map build.
    const beallsPromises = items.map(async i => {
      if (!i.name) return undefined;
      const r = await BeallsListStore.checkItem(i.name);
      return r.isPredatory ? r : undefined;
    });
    const beallsResults = await Promise.all(beallsPromises);

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const issn = item.issn;
      const jcr = issn ? jcrMap.get(issn) : undefined;
      const cass = issn ? cassMap.get(issn) : undefined;
      const warn = item.name ? warnMap.get(normalizeJournalName(item.name)) : undefined;
      const bealls = beallsResults[i];

      if (jcr) {
        item.jif = jcr.jif ?? undefined;
        item.jifQuartile = jcr.jif_quartile ?? undefined;
      }
      if (cass) {
        item.cassQuartile = cass.major_quartile;
        item.cassIsTop = cass.is_top;
      }
      if (warn) {
        item.warningLevel = warn.warning_level ?? undefined;
      }
      if (bealls) {
        item.isPredatory = true;
      }
    }
  }
}

/** Singleton instance used by HubWindowBridge. */
export default new JournalSearchService();
