/**
 * RetractionAdapter - Adapter for Zotero.Retractions module
 *
 * Handles retraction detection by checking items against the
 * Retraction Watch Database. Zotero downloads and caches the
 * retraction list; this adapter provides safe access.
 *
 * @module core/zotero/retractionAdapter
 */

import type { RetractionStatus, RetractionScanResult, RetractedItem } from "../../types/retractions";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyZotero = any;

// Capture global Zotero reference for consistent access
const Zotero = (globalThis as any).Zotero;

class RetractionAdapterClass {
  private initPromise: Promise<void> | null = null;
  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) return;

    this.initPromise = (async () => {
      try {
        // Check if already initialized
        if ((Zotero as AnyZotero).Retractions?.initialized) {
          this.initialized = true;
          return;
        }

        // Call Zotero's init - this downloads the retraction list
        await (Zotero as AnyZotero).Retractions.init();

        this.initialized = true;

        // Notify that retractions data is ready
        Zotero.Notifier.trigger("retractions:updated");
      } catch (err: any) {
        // Don't throw - allow plugin to continue without retraction data
        Zotero.debug(`RetractionAdapter: init failed: ${err.message}`);
        this.initialized = false;
      }
    })();

    await this.initPromise;
  }

  /**
   * Ensure adapter is ready. Does not block if init is still pending;
   * allows isRetracted() to be called even if download hasn't completed.
   */
  private async ensureReady(): Promise<void> {
    if (!this.initialized && !this.initPromise) {
      // Start initialization but don't await it - we can proceed without retraction data
      this.initPromise = this.init().catch(() => {});
    }
  }

  /**
   * Check if an item is retracted.
   *
   * Matching order (Zotero's internal priority):
   * 1. DOI (exact match)
   * 2. PMID (PubMed ID)
   * 3. URL (exact match)
   * 4. Title fuzzy match (less reliable)
   *
   * @param item - Zotero.Item or item ID
   * @returns RetractionStatus with isRetracted flag
   */
  async checkItem(item: Zotero.Item | number): Promise<RetractionStatus> {
    await this.ensureReady();

    // If not initialized yet, conservatively return false
    if (!this.initialized) {
      return { isRetracted: false, reason: null, source: null };
    }

    try {
      const itemObj = typeof item === "number" ? await (Zotero as AnyZotero).Items.get(item) : item;
      if (!itemObj) {
        return { isRetracted: false, reason: null, source: null, error: "Item not found" };
      }

      const isRetracted = (Zotero as AnyZotero).Retractions.isRetracted(itemObj);

      if (!isRetracted) {
        return { isRetracted: false };
      }

      // Get details about the retraction
      const reason = (Zotero as AnyZotero).Retractions.getRetractionReason?.(itemObj) || "Unknown reason";
      const source = (Zotero as AnyZotero).Retractions.getRetractionSource?.(itemObj) || "Retraction Watch Database";

      return { isRetracted: true, reason, source };
    } catch (err: any) {
      Zotero.debug(`RetractionAdapter.checkItem error: ${err.message}`);
      return { isRetracted: false, error: err.message };
    }
  }

  /**
   * Batch check multiple items for retraction status.
   * This is more efficient than individual checks when many items.
   *
   * @param itemIDs - Array of item IDs
   * @returns Map of itemID -> RetractionStatus
   */
  async checkItemsBatch(itemIDs: number[]): Promise<Map<number, RetractionStatus>> {
    await this.ensureReady();

    const results = new Map<number, RetractionStatus>();

    if (!this.initialized) {
      // Not ready - return all as not retracted
      Zotero.debug('[Leadero] Retraction check unavailable — returning default status');
      for (const id of itemIDs) {
        results.set(id, { isRetracted: false, error: 'not initialized' });
      }
      return results;
    }

    // Process in parallel but with limited concurrency to avoid blocking
    const batchSize = 50;
    for (let i = 0; i < itemIDs.length; i += batchSize) {
      const batch = itemIDs.slice(i, i + batchSize);
      const batchPromises = batch.map(async (id: number) => {
        const status = await this.checkItem(id);
        return { id, status };
      });

      const batchResults = await Promise.all(batchPromises);
      for (const { id, status } of batchResults) {
        results.set(id, status);
      }

      // Yield to event loop every batch
      if (i + batchSize < itemIDs.length) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }

    return results;
  }

  /**
   * Scan an entire library for retracted items.
   *
   * @param libraryID - Library ID (0 = personal)
   * @param progressCallback - Optional callback(current, total, message)
   * @returns RetractionScanResult with list of retracted items
   */
  async scanLibrary(
    libraryID = 0,
    progressCallback?: (current: number, total: number, message: string) => void
  ): Promise<RetractionScanResult> {
    await this.ensureReady();

    // Get all non-attachment, non-note items (attachments don't have DOIs)
    const s = new Zotero.Search();
    s.addCondition("itemType", "isNot", "attachment");
    s.addCondition("itemType", "isNot", "note");
    s.addCondition("itemType", "isNot", "annotation");
    const ids = await s.search();
    const items = ids.map((id: number) => Zotero.Items.get(id)).filter(Boolean) as Zotero.Item[];

    const retracted: RetractedItem[] = [];
    const total = items.length;

    // Process in batches to avoid blocking UI
    const batchSize = 100;
    for (let i = 0; i < total; i += batchSize) {
      const batch = items.slice(i, i + batchSize);

      const results = await this.checkItemsBatch(batch.map((item: Zotero.Item) => item.id));

      for (const item of batch) {
        const status = results.get(item.id);
        if (status?.isRetracted) {
          retracted.push({
            id: item.id,
            key: item.key,
            title: item.title || "",
            doi: item.DOI || null,
            pmid: item.PMID || null,
            reason: status.reason || "Unknown",
            source: status.source || "Retraction Watch",
          });
        }
      }

      // Report progress
      if (progressCallback) {
        const processed = Math.min(i + batchSize, total);
        progressCallback(processed, total, `Scanning... ${processed}/${total}`);
      }

      // Yield to event loop
      if (i + batchSize < total) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }

    return {
      total,
      retracted: retracted.length,
      items: retracted,
    };
  }

  /**
   * Check if the retractions database is currently initialized.
   *
   * @returns true if retraction data is available
   */
  isReady(): boolean {
    return this.initialized;
  }

  /**
   * Get retraction details for a specific item by its DOI/PMID.
   * This is a low-level API that queries the retraction database directly.
   *
   * @param identifier - DOI or PMID string
   * @returns RetractionStatus or null if not found
   */
  async lookupByIdentifier(identifier: string): Promise<RetractionStatus | null> {
    await this.ensureReady();

    if (!this.initialized) {
      return null;
    }

    try {
      // Zotero.Retractions has internal lookup methods
      // This is a simplified wrapper; exact API depends on Zotero version
      const retractions = (Zotero as AnyZotero).Retractions;
      const isRetracted = retractions.isRetractedByIdentifier?.(identifier) ||
        retractions.checkRetraction?.(identifier) ||
        false;

      if (!isRetracted) {
        return null;
      }

      // We can't get full reason from identifier alone
      return { isRetracted: true, reason: "Retracted (source: Retraction Watch)", source: "Retraction Watch Database" };
    } catch (err: any) {
      Zotero.debug(`RetractionAdapter.lookupByIdentifier error: ${err.message}`);
      return null;
    }
  }
}

const RetractionAdapter = new RetractionAdapterClass();
export default RetractionAdapter;
