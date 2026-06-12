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
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.flushPending();
    }, DEBOUNCE_MS);
  }

  private async flushPending(): Promise<void> {
    if (this.pendingItems.size === 0) return;

    const idsToProcess = [...this.pendingItems];
    this.pendingItems.clear();

    await this.lookupAndCacheItems(idsToProcess);
    this.triggerTreeRefresh();
  }

  // ─── Backfill ────────────────────────────────────────────────

  private async runBackfill(): Promise<void> {
    if (this.backfilled) return;
    this.backfilled = true;

    try {
      // Collect all eligible items across all libraries
      const eligibleIDs: number[] = [];
      const libraries = Zotero.Libraries.getAll();
      for (const lib of libraries) {
        try {
          const items = await Zotero.Items.getAll(lib.libraryID);
          for (const item of items) {
            if (ELIGIBLE_TYPES.has(item.itemType)) {
              const issn = (item.getField("ISSN") || "") as string;
              const journalName = (item.getField("publicationTitle") || "") as string;
              if (issn || journalName) {
                eligibleIDs.push(item.id);
              }
            }
          }
        } catch { /* skip inaccessible library */ }
      }

      if (eligibleIDs.length === 0) return;

      // Find uncached items
      const uncached = await itemMetricsStore.findUncached(eligibleIDs);
      if (uncached.length === 0) return;

      // Limit batch size
      const batch = uncached.slice(0, BACKFILL_BATCH_SIZE);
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

  private async batchWrite(entries: Array<{ itemID: number; jif: number | null; jifQuartile: string | null }>): Promise<void> {
    if (entries.length === 0) return;
    try {
      await Zotero.DB.executeTransaction(async () => {
        for (const entry of entries) {
          await Zotero.DB.queryAsync(
            `INSERT OR REPLACE INTO leadero_item_metrics
             (item_id, jif, jif_quartile, citation_count, citation_source, last_updated)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [entry.itemID, entry.jif, entry.jifQuartile, null, null, Date.now()],
          );
        }
      });
    } catch (e) {
      Zotero.debug("[Leadero] ItemMetricsTracker batchWrite error: " + e);
    }
  }

  private async lookupAndCacheItems(ids: number[]): Promise<{ filled: number }> {
    const entries: Array<{ itemID: number; jif: number | null; jifQuartile: string | null }> = [];
    const jcrStore = (await import("../data/JCRStore")).default;

    for (const id of ids) {
      try {
        const item = Zotero.Items.get(id);
        if (!item) continue;
        if (!ELIGIBLE_TYPES.has(item.itemType)) continue;

        const issn = (item.getField("ISSN") || "") as string;
        const journalName = (item.getField("publicationTitle") || "") as string;
        if (!issn && !journalName) continue;

        const record = await jcrStore.lookup({ issn, journalName });
        if (record) {
          const metrics: ItemMetrics = {
            itemId: id,
            jif: record.jif ?? null,
            jifQuartile: record.jif_quartile ?? null,
            citationCount: null,
            citationSource: null,
            lastUpdated: Date.now(),
          };
          memoryCache.set(id, metrics);
          entries.push({ itemID: id, jif: metrics.jif, jifQuartile: metrics.jifQuartile });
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