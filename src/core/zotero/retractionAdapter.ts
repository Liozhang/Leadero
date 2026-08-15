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

 
type AnyZotero = any;

// Capture global Zotero reference for consistent access
const Zotero = (globalThis as any).Zotero;

class RetractionAdapterClass {
  private initPromise: Promise<void> | null = null;
  private initialized = false;
  private initError: string | null = null;

  async init(): Promise<void> {
    if (this.initialized) return;

    this.initPromise = (async () => {
      try {
        const retractions = (Zotero as AnyZotero).Retractions;
        if (!retractions) {
          throw new Error("Zotero.Retractions module not available");
        }

        // Zotero awaits Retractions.init() during its own startup
        // (zotero.js); the readiness flag is the private _initialized.
        // If the retractions.enabled pref is off, init() returns early
        // without setting it — surface that instead of silently
        // reporting every item as "not retracted".
        if (!retractions._initialized) {
          await retractions.init();
        }

        if (!retractions._initialized) {
          throw new Error(
            "Retraction Watch is disabled in Zotero settings (retractions.enabled)",
          );
        }

        this.initialized = true;
      } catch (err: any) {
        // Don't throw - allow plugin to continue without retraction data,
        // but record the reason so checks can report it.
        Zotero.debug(`RetractionAdapter: init failed: ${err.message}`);
        this.initError = err.message;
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
   * Delegates to Zotero.Retractions.isRetracted(item) (retractions.js:118),
   * which checks the item's ID against Zotero's cached Retraction Watch
   * mapping. Zotero itself performs the DOI/PMID matching during its own
   * item-change notifications — there is no on-demand identifier matching
   * in this call.
   *
   * @param item - Zotero.Item or item ID
   * @returns RetractionStatus with isRetracted flag
   */
  async checkItem(item: Zotero.Item | number): Promise<RetractionStatus> {
    await this.ensureReady();

    // If not initialized, report why instead of silently claiming
    // "not retracted" — an item may well be retracted, we just can't check.
    if (!this.initialized) {
      return {
        isRetracted: false,
        reason: null,
        source: null,
        error: this.initError || "Retraction data not initialized",
      };
    }

    try {
      const itemObj = typeof item === "number"
        ? await (Zotero as AnyZotero).Items.getAsync(item)
        : item;
      if (!itemObj) {
        return { isRetracted: false, reason: null, source: null, error: "Item not found" };
      }

      const isRetracted = (Zotero as AnyZotero).Retractions.isRetracted(itemObj);

      if (!isRetracted) {
        return { isRetracted: false };
      }

      // Zotero exposes no per-item reason/source API on Zotero.Retractions
      // (only isRetracted / shouldShowCitationWarning / hideRetraction /
      // getRetractionsFromJSON — retractions.js:118-160). Report the source
      // database truthfully and leave the reason to the caller's fallback.
      return {
        isRetracted: true,
        reason: null,
        source: "Retraction Watch Database",
      };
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
      // Not ready - return all unchecked with the init error, so callers
      // can distinguish "checked, not retracted" from "couldn't check".
      Zotero.debug('[Leadero] Retraction check unavailable — returning default status');
      for (const id of itemIDs) {
        results.set(id, {
          isRetracted: false,
          error: this.initError || 'not initialized',
        });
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
   * @param _libraryID - (unused) Library ID (0 = personal)
   * @param progressCallback - Optional callback(current, total, message)
   * @returns RetractionScanResult with list of retracted items
   */
  async scanLibrary(
    _libraryID = 0,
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
   *
   * Uses Zotero's public getRetractionsFromJSON (retractions.js:162), which
   * accepts CSL-like JSON ({DOI} or PMID in `extra`) and returns the indexes
   * of retracted entries. It may contact the Retraction Watch server when the
   * identifier's prefix is in the cached prefix list.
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
      const retractions = (Zotero as AnyZotero).Retractions;
      // A DOI-looking identifier goes in json.DOI; anything else is tried as
      // a PMID via the `extra` field, exactly how Zotero itself extracts it.
      const json = /^\d{10}\.\d{4,9}\//.test(identifier) || /^10\./.test(identifier)
        ? { DOI: identifier }
        : { extra: `PMID: ${identifier}` };
      const matches = await retractions.getRetractionsFromJSON([json]);

      if (!matches || matches.length === 0) {
        return null;
      }

      // Zotero exposes no reason field for identifier-only lookups
      return {
        isRetracted: true,
        reason: null,
        source: "Retraction Watch Database",
      };
    } catch (err: any) {
      Zotero.debug(`RetractionAdapter.lookupByIdentifier error: ${err.message}`);
      return null;
    }
  }
}

const RetractionAdapter = new RetractionAdapterClass();
export default RetractionAdapter;
