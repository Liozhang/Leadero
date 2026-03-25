/**
 * Zotero 8 Sync Data Monitor Integration
 *
 * Monitor Zotero sync events and trigger AI updates after sync completes
 */

import { log } from "../../utils/logger";

/**
 * Sync change event types
 */
export type SyncChangeType =
  | "item"
  | "collection"
  | "search"
  | "tag"
  | "relation"
  | "setting";

/**
 * Sync change event
 */
export interface SyncChangeEvent {
  type: SyncChangeType;
  itemID?: number;
  collectionID?: number;
  libraryID?: number;
  timestamp: number;
}

/**
 * Sync event handler
 */
export type SyncEventHandler = (changes: SyncChangeEvent[]) => void | Promise<void>;

/**
 * Sync monitor configuration
 */
interface SyncMonitorConfig {
  enabled: boolean;
  analyzeAfterSync: boolean;
  delayAfterSync: number; // milliseconds to wait after sync
  batchChanges: boolean;
  batchTimeout: number; // milliseconds to collect changes
}

/**
 * Sync Monitor class
 */
class SyncMonitor {
  private handlers: Map<string, SyncEventHandler> = new Map();
  private pendingChanges: SyncChangeEvent[] = [];
  private batchTimer: number | null = null;
  private isSyncing = false;
  private config: SyncMonitorConfig = {
    enabled: true,
    analyzeAfterSync: true,
    delayAfterSync: 5000,
    batchChanges: true,
    batchTimeout: 3000,
  };
  private observerRegistered = false;

  /**
   * Initialize the sync monitor
   */
  async initialize(): Promise<void> {
    // Load config from preferences
    this.loadConfig();

    if (!this.config.enabled) {
      log("Sync monitor disabled in preferences");
      return;
    }

    try {
      // Try to use Zotero 8's Sync Data Observer API
      const SyncAPI = (Zotero as any).Sync?.Data?.localChangesObserver;
      if (SyncAPI && SyncAPI.addMonitor) {
        await this.registerZotero8Observer(SyncAPI);
        return;
      }

      // Fallback: use Notifier to detect sync-related changes
      this.registerNotifierObserver();
    } catch (e) {
      log("Failed to initialize sync monitor:", e);
      // Register fallback anyway
      this.registerNotifierObserver();
    }
  }

  /**
   * Load configuration from preferences
   */
  private loadConfig(): void {
    this.config.enabled = Zotero.Prefs.get(
      "extensions.zoteroclaw.syncMonitor.enabled",
      true
    ) as boolean;
    this.config.analyzeAfterSync = Zotero.Prefs.get(
      "extensions.zoteroclaw.syncMonitor.analyzeAfterSync",
      true
    ) as boolean;
    const delay = Zotero.Prefs.get("extensions.zoteroclaw.syncMonitor.delay");
    this.config.delayAfterSync = (typeof delay === "number" ? delay : 5000) as number;
  }

  /**
   * Register observer using Zotero 8's Sync API
   */
  private async registerZotero8Observer(SyncAPI: any): Promise<void> {
    try {
      await SyncAPI.addMonitor("zoteroclaw", {
        onChanges: async (changes: any[]) => {
          log(`Sync observer detected ${changes.length} changes`);
          await this.handleSyncChanges(changes);
        },
      });

      this.observerRegistered = true;
      log("Registered Zotero 8 sync observer");
    } catch (e) {
      log("Failed to register Zotero 8 observer, falling back", e);
      this.registerNotifierObserver();
    }
  }

  /**
   * Register fallback observer using Notifier
   */
  private registerNotifierObserver(): void {
    try {
      // Register for various Zotero events that indicate sync activity
      const notifierID = Zotero.Notifier.registerObserver(
        {
          notify: async (
            event: string,
            type: string,
            ids: (string | number)[],
            extraData: { [key: string]: any }
          ) => {
            // Only process if we're not already syncing
            if (this.isSyncing) return;

            // Check if this might be a sync-related change
            // Synced items often have specific metadata
            const changes: SyncChangeEvent[] = [];

            for (const id of ids) {
              const numID = typeof id === "number" ? id : parseInt(id);

              changes.push({
                type: type as SyncChangeType,
                itemID: type === "item" ? numID : undefined,
                collectionID: type === "collection" ? numID : undefined,
                timestamp: Date.now(),
              });
            }

            if (changes.length > 0) {
              await this.handleChangeBatch(changes);
            }
          },
        },
        ["item", "collection", "tag", "relation"],
        "zoteroclaw-sync-monitor"
      );

      this.observerRegistered = true;
      log("Registered fallback sync notifier observer");
    } catch (e) {
      log("Failed to register notifier observer:", e);
    }
  }

  /**
   * Handle sync changes from Zotero 8 observer
   */
  private async handleSyncChanges(changes: any[]): Promise<void> {
    const syncChanges: SyncChangeEvent[] = [];

    for (const change of changes) {
      syncChanges.push({
        type: change.type as SyncChangeType,
        itemID: change.item?.id,
        collectionID: change.collection?.id,
        libraryID: change.library?.id,
        timestamp: Date.now(),
      });
    }

    await this.handleChangeBatch(syncChanges);
  }

  /**
   * Handle a batch of changes
   */
  private async handleChangeBatch(changes: SyncChangeEvent[]): Promise<void> {
    if (changes.length === 0) return;

    if (this.config.batchChanges) {
      // Collect changes and process in batch
      this.pendingChanges.push(...changes);

      // Reset timer
      if (this.batchTimer !== null) {
        (globalThis as any).clearTimeout(this.batchTimer);
      }

      this.batchTimer = (globalThis as any).setTimeout(() => {
        this.processBatchedChanges();
      }, this.config.batchTimeout) as unknown as number;
    } else {
      // Process immediately
      await this.notifyHandlers(changes);
    }
  }

  /**
   * Process batched changes
   */
  private async processBatchedChanges(): Promise<void> {
    if (this.pendingChanges.length === 0) return;

    const changes = [...this.pendingChanges];
    this.pendingChanges = [];

    log(`Processing ${changes.length} batched sync changes`);
    await this.notifyHandlers(changes);

    // Trigger AI analysis if enabled
    if (this.config.analyzeAfterSync) {
      await this.triggerPostSyncAnalysis(changes);
    }
  }

  /**
   * Notify all registered handlers
   */
  private async notifyHandlers(changes: SyncChangeEvent[]): Promise<void> {
    for (const [name, handler] of this.handlers) {
      try {
        await handler(changes);
      } catch (e) {
        log(`Error in sync handler "${name}":`, e);
      }
    }
  }

  /**
   * Trigger AI analysis after sync
   */
  private async triggerPostSyncAnalysis(changes: SyncChangeEvent[]): Promise<void> {
    // Filter for item changes
    const itemChanges = changes.filter((c) => c.type === "item" && c.itemID);

    if (itemChanges.length === 0) return;

    log(`Triggering AI analysis for ${itemChanges.length} synced items`);

    // Wait for configured delay
    if (this.config.delayAfterSync > 0) {
      await new Promise((resolve) =>
        (globalThis as any).setTimeout(resolve, this.config.delayAfterSync)
      );
    }

    try {
      const AutoAnalyzer = (await import("../AutoAnalyzer")).default;
      const itemIDs = itemChanges.map((c) => c.itemID!).filter((id) => id != null);

      // Analyze each item using the trigger method
      for (const itemID of itemIDs) {
        try {
          // Use onItemAdded as a fallback for analysis
          await AutoAnalyzer.onItemAdded([itemID]);
        } catch (e) {
          log(`Failed to analyze item ${itemID} after sync:`, e);
        }
      }

      log(`Completed post-sync analysis for ${itemIDs.length} items`);
    } catch (e) {
      log("Failed to trigger post-sync analysis:", e);
    }
  }

  /**
   * Register a sync event handler
   */
  on(name: string, handler: SyncEventHandler): void {
    this.handlers.set(name, handler);
    log(`Registered sync handler: ${name}`);
  }

  /**
   * Unregister a sync event handler
   */
  off(name: string): void {
    this.handlers.delete(name);
    log(`Unregistered sync handler: ${name}`);
  }

  /**
   * Manually trigger sync processing (for testing)
   */
  async triggerSync(items: SyncChangeEvent[]): Promise<void> {
    await this.handleSyncChanges(items);
  }

  /**
   * Update configuration
   */
  updateConfig(updates: Partial<SyncMonitorConfig>): void {
    this.config = { ...this.config, ...updates };

    // Save to preferences
    if (updates.enabled !== undefined) {
      Zotero.Prefs.set("extensions.zoteroclaw.syncMonitor.enabled", updates.enabled);
    }
    if (updates.analyzeAfterSync !== undefined) {
      Zotero.Prefs.set(
        "extensions.zoteroclaw.syncMonitor.analyzeAfterSync",
        updates.analyzeAfterSync
      );
    }
    if (updates.delayAfterSync !== undefined) {
      Zotero.Prefs.set("extensions.zoteroclaw.syncMonitor.delay", updates.delayAfterSync as any);
    }

    log("Sync monitor config updated:", this.config);
  }

  /**
   * Get current configuration
   */
  getConfig(): SyncMonitorConfig {
    return { ...this.config };
  }

  /**
   * Enable/disable the monitor
   */
  setEnabled(enabled: boolean): void {
    this.updateConfig({ enabled });
  }

  /**
   * Clean up
   */
  async shutdown(): Promise<void> {
    // Clear pending timer
    if (this.batchTimer !== null) {
      (globalThis as any).clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }

    // Clear handlers
    this.handlers.clear();

    log("Sync monitor shut down");
  }
}

// Singleton instance
const syncMonitor = new SyncMonitor();

// Export
export default syncMonitor;
export { SyncMonitor };
