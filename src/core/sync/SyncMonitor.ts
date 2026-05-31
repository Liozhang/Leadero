/**
 * Zotero 8 Sync Data Monitor Integration
 *
 * Monitor Zotero sync events and trigger AI updates after sync completes
 */

export type SyncChangeType =
  | "item"
  | "collection"
  | "search"
  | "tag"
  | "relation"
  | "setting";

export interface SyncChangeEvent {
  type: SyncChangeType;
  itemID?: number;
  collectionID?: number;
  libraryID?: number;
  timestamp: number;
}

export type SyncEventHandler = (changes: SyncChangeEvent[]) => void | Promise<void>;

interface SyncMonitorConfig {
  enabled: boolean;
  analyzeAfterSync: boolean;
  delayAfterSync: number; // milliseconds to wait after sync
  batchChanges: boolean;
  batchTimeout: number; // milliseconds to collect changes
}

class SyncMonitor {
  private handlers: Map<string, SyncEventHandler> = new Map();
  private pendingChanges: SyncChangeEvent[] = [];
  private batchTimer: number | null = null;
  private notifierID: string | null = null;
  private isSyncing = false;
  private config: SyncMonitorConfig = {
    enabled: true,
    analyzeAfterSync: true,
    delayAfterSync: 5000,
    batchChanges: true,
    batchTimeout: 3000,
  };
  private observerRegistered = false;

  async initialize(): Promise<void> {
    this.loadConfig();

    if (!this.config.enabled) {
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
      this.registerNotifierObserver();
    }
  }

  private loadConfig(): void {
    this.config.enabled = Zotero.Prefs.get(
      "extensions.leadero.syncMonitor.enabled",
      true
    ) as boolean;
    this.config.analyzeAfterSync = Zotero.Prefs.get(
      "extensions.leadero.syncMonitor.analyzeAfterSync",
      true
    ) as boolean;
    const delay = Zotero.Prefs.get("extensions.leadero.syncMonitor.delay");
    this.config.delayAfterSync = (typeof delay === "number" ? delay : 5000) as number;
  }

  private async registerZotero8Observer(SyncAPI: any): Promise<void> {
    try {
      await SyncAPI.addMonitor("leadero", {
        onChanges: async (changes: any[]) => {
          await this.handleSyncChanges(changes);
        },
      });

      this.observerRegistered = true;
    } catch (e) {
      this.registerNotifierObserver();
    }
  }

  private registerNotifierObserver(): void {
    try {
      // Register for various Zotero events that indicate sync activity
      this.notifierID = Zotero.Notifier.registerObserver(
        {
          notify: async (
            event: string,
            type: string,
            ids: (string | number)[],
            extraData: { [key: string]: any }
          ) => {
            try {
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
            } catch (e) {
              Zotero.debug(`[Leadero] SyncMonitor notifier error: ${e}`);
            }
          },
        },
        ["item", "collection", "tag", "relation"],
        "leadero-sync-monitor"
      );

      this.observerRegistered = true;
    } catch (e) {
      Zotero.debug("[Leadero] SyncMonitor notifier registration failed: " + e);
    }
  }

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

  private async handleChangeBatch(changes: SyncChangeEvent[]): Promise<void> {
    if (changes.length === 0) return;

    if (this.config.batchChanges) {
      // Collect changes and process in batch
      this.pendingChanges.push(...changes);

      if (this.batchTimer !== null) {
        (globalThis as any).clearTimeout(this.batchTimer);
      }

      this.batchTimer = (globalThis as any).setTimeout(() => {
        this.processBatchedChanges();
      }, this.config.batchTimeout) as unknown as number;
    } else {
      await this.notifyHandlers(changes);
    }
  }

  private async processBatchedChanges(): Promise<void> {
    if (this.pendingChanges.length === 0) return;

    const changes = [...this.pendingChanges];
    this.pendingChanges = [];

    await this.notifyHandlers(changes);

    // Trigger AI analysis if enabled
    if (this.config.analyzeAfterSync) {
      await this.triggerPostSyncAnalysis(changes);
    }
  }

  private async notifyHandlers(changes: SyncChangeEvent[]): Promise<void> {
    for (const [name, handler] of this.handlers) {
      try {
        await handler(changes);
      } catch (e) {
        Zotero.debug("[Leadero] SyncMonitor handler notification error: " + e);
      }
    }
  }

  private async triggerPostSyncAnalysis(changes: SyncChangeEvent[]): Promise<void> {
    const itemChanges = changes.filter((c) => c.type === "item" && c.itemID);

    if (itemChanges.length === 0) return;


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
          Zotero.debug("[Leadero] SyncMonitor post-sync analysis item error: " + e);
        }
      }

    } catch (e) {
      Zotero.debug("[Leadero] SyncMonitor post-sync analysis error: " + e);
    }
  }

  on(name: string, handler: SyncEventHandler): void {
    this.handlers.set(name, handler);
  }

  off(name: string): void {
    this.handlers.delete(name);
  }

  async triggerSync(items: SyncChangeEvent[]): Promise<void> {
    await this.handleSyncChanges(items);
  }

  updateConfig(updates: Partial<SyncMonitorConfig>): void {
    this.config = { ...this.config, ...updates };

    if (updates.enabled !== undefined) {
      Zotero.Prefs.set("extensions.leadero.syncMonitor.enabled", updates.enabled);
    }
    if (updates.analyzeAfterSync !== undefined) {
      Zotero.Prefs.set(
        "extensions.leadero.syncMonitor.analyzeAfterSync",
        updates.analyzeAfterSync
      );
    }
    if (updates.delayAfterSync !== undefined) {
      Zotero.Prefs.set("extensions.leadero.syncMonitor.delay", updates.delayAfterSync as any);
    }

  }

  getConfig(): SyncMonitorConfig {
    return { ...this.config };
  }

  setEnabled(enabled: boolean): void {
    this.updateConfig({ enabled });
  }

  async shutdown(): Promise<void> {
    if (this.notifierID) {
      try { Zotero.Notifier.unregisterObserver(this.notifierID); } catch (e) { Zotero.debug("[Leadero] SyncMonitor shutdown error: " + e); }
      this.notifierID = null;
    }

    if (this.batchTimer !== null) {
      (globalThis as any).clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }

    this.handlers.clear();

  }
}

const syncMonitor = new SyncMonitor();

export default syncMonitor;
export { SyncMonitor };
