/**
 * ItemMetricsTracker — Listens to Zotero item events and pre-fetches JCR metrics.
 *
 * When items are added, looks up JCR impact factor and quartile via JCRStore
 * and caches results in leadero_item_metrics + memory cache.
 * Column rendering reads from memory cache synchronously.
 *
 * Also performs a one-time backfill for existing items on first startup.
 *
 * @module core/metrics/ItemMetricsTracker
 */

import itemMetricsStore, { rowToMetrics } from "../data/ItemMetricsStore";
import type { ItemMetrics } from "../data/ItemMetricsStore";

/** Max items to backfill per startup (avoid freezing on first run) */
const BACKFILL_BATCH_SIZE = 500;
/** Debounce window: wait this many ms after last item add before processing batch */
const DEBOUNCE_MS = 2000;

/** Item types eligible for JCR lookup */
const ELIGIBLE_TYPES = new Set([
  "journalArticle",
  "conferencePaper",
  "preprint",
  "magazineArticle",
  "newspaperArticle",
  "blogPost",
  "report",
  "bookSection",
]);

/** Citation refresh interval by JCR quartile (ms). Higher quartiles refresh more often. */
const REFRESH_INTERVALS: Record<string, number> = {
  Q1: 30 * 86400000,
  Q2: 60 * 86400000,
  Q3: 90 * 86400000,
  Q4: 180 * 86400000,
};
/** Default refresh interval for items without JCR quartile */
const DEFAULT_REFRESH = 90 * 86400000;
/** Shortest refresh interval (Q1=30d), used as SQL pre-filter to reduce
 * rows returned before TS-layer TTL check. */
const MIN_REFRESH_INTERVAL = 30 * 86400000;

/** In-memory cache for synchronous column dataProvider reads */
const memoryCache = new Map<number, ItemMetrics>();

class ItemMetricsTracker {
  private observerID: string | null = null;
  private pendingItems = new Set<number>();
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private backfilled = false;
  private _flushInProgress = false;

  // ─── Public: read from memory cache ──────────────────────────

  getCached(itemID: number): ItemMetrics | undefined {
    return memoryCache.get(itemID);
  }

  /**
   * Pre-load memory cache from DB on startup.
   */
  async preloadCache(): Promise<void> {
    // Load most recently updated entries (limit to avoid memory bloat)
    try {
      const { queryPlain } = await import("../data/queryPlain");
      const rows = await queryPlain(
        `SELECT * FROM leadero_item_metrics ORDER BY last_updated DESC LIMIT 10000`
      );
      for (const row of rows) {
        const m = rowToMetrics(row);
        memoryCache.set(m.itemId, m);
      }
    } catch (e) {       Zotero.debug("[Leadero] src\core\metrics\ItemMetricsTracker: " + e);  /* ignore */ }
  }

  // ─── Lifecycle ───────────────────────────────────────────────

  async initialize(): Promise<void> {
    if (this.observerID) return;

    // Preload cache from DB
    await this.preloadCache();

    // Register cache provider for synchronous column reads
    try {
      const { setMetricsCacheProvider } = await import("../../modules/itemTree");
      setMetricsCacheProvider({ get: (id) => memoryCache.get(id) });
    } catch (e) {       Zotero.debug("[Leadero] src\core\metrics\ItemMetricsTracker: " + e);  /* itemTree may not be loaded yet */ }

    // Register Zotero Notifier for item add/delete events
    try {
      this.observerID = (Zotero as any).Notifier.registerObserver(
        {
          notify: async (
            event: string,
            type: string,
            ids: (string | number)[],
          ) => {
            if (type !== "item") return;

            if (event === "add") {
              this.onItemsAdded(ids as number[]);
            } else if (event === "delete" || event === "trash") {
              this.onItemsDeleted(ids as number[]);
            }
          },
        },
        ["item"],
      );
    } catch (e) {
      Zotero.debug("[Leadero] ItemMetricsTracker observer registration failed: " + e);
      return;
    }

    // Run backfill for existing items (fire-and-forget)
    this.runBackfill();
  }

  destroy(): void {
    if (this.observerID) {
      (Zotero as any).Notifier.unregisterObserver(this.observerID);
      this.observerID = null;
    }
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.pendingItems.clear();
    memoryCache.clear();
  }

  // ─── Event handlers ──────────────────────────────────────────

  private onItemsAdded(ids: number[]): void {
    for (const id of ids) {
      this.pendingItems.add(id);
    }
    this.scheduleFlush();
  }

  private onItemsDeleted(ids: number[]): void {
    for (const id of ids) {
      memoryCache.delete(id);
      itemMetricsStore.delete(id).catch(() => {});
    }
  }

  // ─── Debounced flush ─────────────────────────────────────────

  private scheduleFlush(): void {
    // If a flush is already in progress, don't schedule a new timer.
    // The in-progress flush will re-check pendingItems on completion.
    if (this._flushInProgress) return;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.flushPending();
    }, DEBOUNCE_MS);
  }

  private async flushPending(): Promise<void> {
    if (this._flushInProgress) return;
    if (this.pendingItems.size === 0) return;

    this._flushInProgress = true;
    try {
      // Drain pending items into a local snapshot
      const idsToProcess = [...this.pendingItems];
      this.pendingItems.clear();

      await this.lookupAndCacheItems(idsToProcess);
      this.triggerTreeRefresh();

      // If new items accumulated during flush, drain them too
      if (this.pendingItems.size > 0) {
        const remaining = [...this.pendingItems];
        this.pendingItems.clear();
        await this.lookupAndCacheItems(remaining);
        this.triggerTreeRefresh();
      }
    } finally {
      this._flushInProgress = false;
      // Re-check: items may have arrived after our last drain but before flag reset
      if (this.pendingItems.size > 0) {
        this.scheduleFlush();
      }
    }
  }

  // ─── Backfill ────────────────────────────────────────────────

  /**
   * Find items that have JCR data but are missing CASS/warning fields (v2 migration).
   * cass_quartile = 0 is used as a sentinel for "queried, not found in CASS",
   * so we only return items where cass_quartile IS NULL (never queried).
   */
  private async findStale(): Promise<number[]> {
    try {
      const { queryPlain } = await import("../data/queryPlain");
      const rows = await queryPlain(
        `SELECT item_id FROM leadero_item_metrics
         WHERE cass_quartile IS NULL AND jif IS NOT NULL`
      );
      return rows?.map(r => r.item_id) ?? [];
    } catch (e) {
      Zotero.debug("[Leadero] src\core\metrics\ItemMetricsTracker: " + e);
      return [];
    }
  }

  /**
   * Find items whose citation count needs refresh based on quartile-based TTL.
   * Skips items that are citation_tracking_stopped or have no DOI.
   *
   * Note: Zotero `items` table has no DOI column (DOI lives in
   * itemData/itemDataValues/fields three-table JOIN). We fetch item_id only
   * and resolve DOI via Zotero.Items.get(id).getField("DOI") for consistency
   * with Phase 4.
   */
  private async findStaleCitations(): Promise<Array<{ itemId: number; doi: string }>> {
    try {
      const { queryPlain } = await import("../data/queryPlain");
      // Pre-filter by shortest TTL (Q1=30d) to reduce rows; TS layer then
      // applies precise per-quartile TTL. Items updated within 30d are
      // guaranteed not stale regardless of quartile.
      const rows = await queryPlain(
        `SELECT item_id FROM leadero_item_metrics
         WHERE citation_tracking_stopped = 0
           AND last_updated < ?`,
        [Date.now() - MIN_REFRESH_INTERVAL]
      );
      const now = Date.now();
      const result: Array<{ itemId: number; doi: string }> = [];
      for (const row of rows ?? []) {
        const m = memoryCache.get(row.item_id);
        if (!m) continue;
        const ttl = m.jifQuartile
          ? (REFRESH_INTERVALS[m.jifQuartile] ?? DEFAULT_REFRESH)
          : DEFAULT_REFRESH;
        if (now - m.lastUpdated > ttl) {
          const item = Zotero.Items.get(row.item_id);
          if (!item) continue;
          const doi = (item.getField("DOI") || "").trim();
          if (!doi) continue;
          result.push({ itemId: row.item_id, doi });
        }
      }
      return result;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\metrics\ItemMetricsTracker: " + e);
      return [];
    }
  }

  private async runBackfill(): Promise<void> {
    if (this.backfilled) return;
    this.backfilled = true;

    try {
      // Collect item IDs across all libraries using lightweight ID-only query
      const allIDs: number[] = [];
      const libraries = Zotero.Libraries.getAll();
      for (const lib of libraries) {
        try {
          // asIDs=true avoids loading full Zotero.Item objects into memory
          const ids = await Zotero.Items.getAll(lib.libraryID, false, false, true);
          allIDs.push(...(ids as number[]));
        } catch (e) {           Zotero.debug("[Leadero] src\core\metrics\ItemMetricsTracker: " + e);  /* skip inaccessible library */ }
      }

      if (allIDs.length === 0) return;

      // Find uncached items (never had any metrics)
      const uncached = await itemMetricsStore.findUncached(allIDs);
      if (uncached.length === 0) return;

      // Also find stale items (have JCR but missing CASS/warning — v2 migration)
      const stale = await this.findStale();

      // Merge, prioritize uncached, limit batch size
      const batchSet = new Set<number>();
      for (const id of uncached) {
        if (batchSet.size >= BACKFILL_BATCH_SIZE) break;
        batchSet.add(id);
      }
      for (const id of stale) {
        if (batchSet.size >= BACKFILL_BATCH_SIZE) break;
        batchSet.add(id);
      }

      // Also find items whose citation count needs refresh (quartile-based TTL)
      const staleCitations = await this.findStaleCitations();
      for (const { itemId } of staleCitations) {
        if (batchSet.size >= BACKFILL_BATCH_SIZE) break;
        batchSet.add(itemId);
      }

      if (batchSet.size === 0) return;

      const batch = [...batchSet];
      Zotero.debug(`[Leadero] ItemMetricsTracker backfill: ${batch.length} items`);

      const { filled } = await this.lookupAndCacheItems(batch);
      if (filled > 0) {
        Zotero.debug(`[Leadero] ItemMetricsTracker backfill completed: ${filled} items`);
      }
    } catch (e) {
      Zotero.debug("[Leadero] ItemMetricsTracker backfill error: " + e);
    }
  }

  // ─── Helpers ─────────────────────────────────────────────────

  private async batchWrite(entries: Array<{
    itemID: number;
    jif: number | null;
    jifQuartile: string | null;
    cassQuartile: number | null;
    cassCategory: string | null;
    cassCategoryEn: string | null;
    cassIsTop: boolean;
    isWarning: boolean;
    warningLevel: string | null;
    warningYear: number | null;
  }>): Promise<void> {
    if (entries.length === 0) return;
    try {
      await Zotero.DB.executeTransaction(async () => {
        for (const entry of entries) {
          // Preserve citation fields from memoryCache (set by Phase 4 or preloadCache).
          // Without this, INSERT OR REPLACE would reset them to NULL on every JCR refresh.
          const cached = memoryCache.get(entry.itemID);
          await Zotero.DB.queryAsync(
            `INSERT OR REPLACE INTO leadero_item_metrics
             (item_id, jif, jif_quartile, cass_quartile, cass_category, cass_category_en, cass_is_top, is_warning, warning_level, warning_year,
              citation_count, citation_source, citation_prev_count, citation_stagnant_since, citation_tracking_stopped, last_updated)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              entry.itemID, entry.jif, entry.jifQuartile,
              entry.cassQuartile, entry.cassCategory, entry.cassCategoryEn,
              entry.cassIsTop ? 1 : 0, entry.isWarning ? 1 : 0,
              entry.warningLevel, entry.warningYear,
              cached?.citationCount ?? null,
              cached?.citationSource ?? null,
              cached?.citationPrevCount ?? null,
              cached?.citationStagnantSince ?? null,
              cached?.citationTrackingStopped ? 1 : 0,
              Date.now(),
            ],
          );
        }
      });
    } catch (e) {
      Zotero.debug("[Leadero] ItemMetricsTracker batchWrite error: " + e);
    }
  }

  /**
   * Decide new citation tracking state based on whether count grew.
   * - First query (prev==null): record only, no stop decision.
   * - Grew: reset stagnant state.
   * - Didn't grow: mark stagnant; stop if already stagnant (2 consecutive) or >180 days.
   */
  private applyCitationUpdate(itemId: number, newCount: number, source: string): {
    count: number; source: string;
    prevCount: number | null;
    stagnantSince: number | null;
    stopped: boolean;
  } {
    const cached = memoryCache.get(itemId);
    const prev = cached?.citationPrevCount ?? null;
    const stagnantSince = cached?.citationStagnantSince ?? null;
    const now = Date.now();

    if (prev == null) {
      // First query: record only, no judgment
      return { count: newCount, source, prevCount: newCount, stagnantSince: null, stopped: false };
    }

    if (newCount > prev) {
      // Grew: reset stagnant state
      return { count: newCount, source, prevCount: newCount, stagnantSince: null, stopped: false };
    }

    // Didn't grow (includes newCount < prev — data source correction/retraction)
    if (stagnantSince == null) {
      // First time stagnant
      return { count: newCount, source, prevCount: newCount, stagnantSince: now, stopped: false };
    }

    // Already stagnant before + still stagnant → stop tracking
    // (satisfies "2 consecutive refresh cycles with no growth")
    return {
      count: newCount, source, prevCount: newCount,
      stagnantSince, stopped: true,
    };
  }

  /**
   * Update citation-related fields via UPDATE (not INSERT OR REPLACE).
   * Called after Phase 4 network queries. Syncs memoryCache.
   */
  private async updateCitationFields(entries: Array<{
    itemId: number;
    count: number;
    source: string;
    prevCount: number | null;
    stagnantSince: number | null;
    stopped: boolean;
  }>): Promise<void> {
    if (entries.length === 0) return;
    try {
      await Zotero.DB.executeTransaction(async () => {
        for (const e of entries) {
          await Zotero.DB.queryAsync(
            `UPDATE leadero_item_metrics
             SET citation_count = ?, citation_source = ?,
                 citation_prev_count = ?, citation_stagnant_since = ?,
                 citation_tracking_stopped = ?, last_updated = ?
             WHERE item_id = ?`,
            [
              e.count, e.source, e.prevCount, e.stagnantSince,
              e.stopped ? 1 : 0, Date.now(), e.itemId,
            ],
          );
          // Sync memoryCache
          const m = memoryCache.get(e.itemId);
          if (m) {
            m.citationCount = e.count;
            m.citationSource = e.source;
            m.citationPrevCount = e.prevCount;
            m.citationStagnantSince = e.stagnantSince;
            m.citationTrackingStopped = e.stopped;
            m.lastUpdated = Date.now();
          }
        }
      });
      this.triggerTreeRefresh();
    } catch (e) {
      Zotero.debug("[Leadero] ItemMetricsTracker updateCitationFields error: " + e);
    }
  }

  private async lookupAndCacheItems(ids: number[]): Promise<{ filled: number }> {
    const entries: Array<{
      itemID: number;
      jif: number | null;
      jifQuartile: string | null;
      cassQuartile: number | null;
      cassCategory: string | null;
      cassCategoryEn: string | null;
      cassIsTop: boolean;
      isWarning: boolean;
      warningLevel: string | null;
      warningYear: number | null;
    }> = [];

    // Phase 1: Collect ISSN and journal names for batch lookup
    const itemInfoMap = new Map<number, { issn: string; journalName: string }>();
    const journalNames: string[] = [];

    for (const id of ids) {
      try {
        const item = Zotero.Items.get(id);
        if (!item) continue;
        if (!ELIGIBLE_TYPES.has(item.itemType)) continue;

        const issn = (item.getField("ISSN") || "") as string;
        const journalName = (item.getField("publicationTitle") || "") as string;
        if (!issn && !journalName) continue;

        itemInfoMap.set(id, { issn, journalName });
        if (journalName) journalNames.push(journalName);
      } catch (e) {         Zotero.debug("[Leadero] src\core\metrics\ItemMetricsTracker: " + e);  /* skip individual failures */ }
    }

    if (itemInfoMap.size === 0) return { filled: 0 };

    // Phase 2: Batch prefetch CASS quartiles and warning status
    let cassMap: Map<string, any> | null = null;
    let warningMap: Map<string, any> | null = null;
    try {
      const cassStore = (await import("../data/CASSStore")).default;
      const warningStore = (await import("../data/WarningListStore")).default;
      cassMap = await cassStore.batchLookupQuartiles(journalNames);
      warningMap = await warningStore.batchLookupWarnings(journalNames);
    } catch (e) {       Zotero.debug("[Leadero] src\core\metrics\ItemMetricsTracker: " + e);  /* CASS/Warning stores may not be available */ }

    // Phase 3: Lookup JCR (per-item, short-circuit ISSN→eISSN→name) and assemble
    const jcrStore = (await import("../data/JCRStore")).default;

    for (const [id, { issn, journalName }] of itemInfoMap) {
      try {
        const record = await jcrStore.lookup({ issn, journalName });
        const jcrJif = record?.jif ?? null;
        const jcrQ = record?.jif_quartile ?? null;

        const upperName = journalName.toUpperCase();
        const cass = cassMap?.get(upperName);
        const warning = warningMap?.get(upperName);

        // Only cache if we found at least one data source
        if (jcrJif != null || cass || warning) {
          // Preserve existing citation fields from memoryCache (preloadCache or prior Phase 4)
          const existing = memoryCache.get(id);
          const metrics: ItemMetrics = {
            itemId: id,
            jif: jcrJif,
            jifQuartile: jcrQ,
            cassQuartile: cass?.quartile ?? null,
            cassCategory: cass?.category ?? null,
            cassCategoryEn: cass?.categoryEn ?? null,
            cassIsTop: cass?.isTop ?? false,
            isWarning: !!warning,
            warningLevel: warning?.warning_level ?? null,
            warningYear: warning?.warning_year ?? null,
            citationCount: existing?.citationCount ?? null,
            citationSource: existing?.citationSource ?? null,
            citationPrevCount: existing?.citationPrevCount ?? null,
            citationStagnantSince: existing?.citationStagnantSince ?? null,
            citationTrackingStopped: existing?.citationTrackingStopped ?? false,
            lastUpdated: Date.now(),
          };
          memoryCache.set(id, metrics);
          entries.push({
            itemID: id,
            jif: metrics.jif,
            jifQuartile: metrics.jifQuartile,
            cassQuartile: metrics.cassQuartile,
            cassCategory: metrics.cassCategory,
            cassCategoryEn: metrics.cassCategoryEn,
            cassIsTop: metrics.cassIsTop,
            isWarning: metrics.isWarning,
            warningLevel: metrics.warningLevel,
            warningYear: metrics.warningYear,
          });
        }

        // If we have JCR data but no CASS result, persist cass_quartile = 0
        // as a sentinel to distinguish "queried, not found" from "never queried".
        // This prevents findStale from re-processing on every startup.
        if (jcrJif != null && cass === undefined && entries.every(e => e.itemID !== id)) {
          entries.push({
            itemID: id,
            jif: jcrJif,
            jifQuartile: jcrQ,
            cassQuartile: 0,
            cassCategory: null,
            cassCategoryEn: null,
            cassIsTop: false,
            isWarning: !!warning,
            warningLevel: warning?.warning_level ?? null,
            warningYear: warning?.warning_year ?? null,
          });
        }
      } catch (e) {         Zotero.debug("[Leadero] src\core\metrics\ItemMetricsTracker: " + e);  /* skip individual failures */ }
    }

    await this.batchWrite(entries);

    // ─── Phase 4: Citation count refresh (network IO, throttled) ───────
    // Must run AFTER batchWrite so UPDATE finds the row.
    // batchWrite creates the row via INSERT OR REPLACE; Phase 4 then UPDATEs citation fields.
    try {
      const { fetchCitationCount } = await import("../citation/CitationCountFetcher");
      const citationEntries: Array<{
        itemId: number; count: number; source: string;
        prevCount: number | null; stagnantSince: number | null; stopped: boolean;
      }> = [];

      for (const id of ids) {
        const cached = memoryCache.get(id);
        if (cached?.citationTrackingStopped) continue; // Already stopped

        const item = Zotero.Items.get(id);
        if (!item) continue;
        const itemDoi = (item.getField("DOI") || "").trim();
        if (!itemDoi) continue;

        // TTL check (use == null to allow legitimate count=0)
        const ttl = cached?.jifQuartile
          ? (REFRESH_INTERVALS[cached.jifQuartile] ?? DEFAULT_REFRESH)
          : DEFAULT_REFRESH;
        const isStale = cached?.citationCount == null ||
          (Date.now() - (cached.lastUpdated ?? 0) > ttl);
        if (!isStale) continue;

        try {
          const result = await fetchCitationCount(itemDoi);
          if (!result) continue; // API failed, skip (will retry next startup)

          const update = this.applyCitationUpdate(id, result.count, result.source);
          citationEntries.push({ itemId: id, ...update });
        } catch (e) {           Zotero.debug("[Leadero] src\core\metrics\ItemMetricsTracker: " + e);  /* skip individual failures */ }
      }

      if (citationEntries.length > 0) {
        await this.updateCitationFields(citationEntries);
        Zotero.debug(`[Leadero] ItemMetricsTracker: refreshed ${citationEntries.length} citation counts`);
      }
    } catch (e) {
      Zotero.debug("[Leadero] ItemMetricsTracker Phase 4 error: " + e);
    }

    return { filled: entries.length };
  }

  /**
   * Reset citation tracking state for specified items.
   * Allows re-tracking after auto-stop (false positive or manual retry).
   * Clears citation_tracking_stopped, citation_stagnant_since, citation_prev_count.
   */
  async resetCitationTracking(itemIds: number[]): Promise<number> {
    if (itemIds.length === 0) return 0;
    let reset = 0;
    try {
      await Zotero.DB.executeTransaction(async () => {
        for (const id of itemIds) {
          await Zotero.DB.queryAsync(
            `UPDATE leadero_item_metrics
             SET citation_tracking_stopped = 0,
                 citation_stagnant_since = NULL,
                 citation_prev_count = NULL
             WHERE item_id = ?`,
            [id]
          );
          const m = memoryCache.get(id);
          if (m) {
            m.citationTrackingStopped = false;
            m.citationStagnantSince = null;
            m.citationPrevCount = null;
          }
          reset++;
        }
      });
      this.triggerTreeRefresh();
    } catch (e) {
      Zotero.debug("[Leadero] resetCitationTracking error: " + e);
    }
    return reset;
  }

  private triggerTreeRefresh(): void {
    try {
      const win = Zotero.getMainWindow();
      if (win?.ZoteroPane?.itemsView) {
        (win.ZoteroPane.itemsView as any).refresh?.();
      }
    } catch (e) {       Zotero.debug("[Leadero] src\core\metrics\ItemMetricsTracker: " + e);  /* ignore */ }
  }
}

export default new ItemMetricsTracker();