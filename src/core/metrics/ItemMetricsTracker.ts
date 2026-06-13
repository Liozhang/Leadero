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
    } catch { /* ignore */ }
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
    } catch { /* itemTree may not be loaded yet */ }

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
    } catch {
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
        } catch { /* skip inaccessible library */ }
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
          await Zotero.DB.queryAsync(
            `INSERT OR REPLACE INTO leadero_item_metrics
             (item_id, jif, jif_quartile, cass_quartile, cass_category, cass_category_en, cass_is_top, is_warning, warning_level, warning_year, citation_count, citation_source, last_updated)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              entry.itemID, entry.jif, entry.jifQuartile,
              entry.cassQuartile, entry.cassCategory, entry.cassCategoryEn,
              entry.cassIsTop ? 1 : 0, entry.isWarning ? 1 : 0,
              entry.warningLevel, entry.warningYear,
              null, null, Date.now(),
            ],
          );
        }
      });
    } catch (e) {
      Zotero.debug("[Leadero] ItemMetricsTracker batchWrite error: " + e);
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
      } catch { /* skip individual failures */ }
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
    } catch { /* CASS/Warning stores may not be available */ }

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
            citationCount: null,
            citationSource: null,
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
      } catch { /* skip individual failures */ }
    }

    await this.batchWrite(entries);
    return { filled: entries.length };
  }

  private triggerTreeRefresh(): void {
    try {
      const win = Zotero.getMainWindow();
      if (win?.ZoteroPane?.itemsView) {
        (win.ZoteroPane.itemsView as any).refresh?.();
      }
    } catch { /* ignore */ }
  }
}

export default new ItemMetricsTracker();