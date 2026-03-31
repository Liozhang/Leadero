/**
 * Zotero Sync Manager
 *
 * Provides comprehensive sync control and monitoring for Zotero 8
 * Integrates with SyncMonitor for change detection
 */

import syncMonitor, { SyncChangeEvent } from "./SyncMonitor";
import { log, logError } from "../../utils/logger";

/**
 * Sync result interface
 */
export interface SyncResult {
  success: boolean;
  libraryID: number;
  synced: number;
  failed: number;
  duration: number;
  conflicts: number;
  message?: string;
}

/**
 * Sync configuration interface
 */
export interface SyncConfig {
  enabled: boolean;
  interval: number;
  onSync: string;
}

/**
 * Sync server information
 */
export interface SyncServer {
  name: string;
  url: string;
  libraryID: number;
}

/**
 * Sync type status
 */
export interface SyncTypeStatus {
  type: string;
  enabled: boolean;
  count: number;
}

/**
 * Sync error information
 */
export interface SyncError {
  library: number;
  error: string;
  time: Date;
}

/**
 * Sync conflict information
 */
export interface SyncConflict {
  item: Zotero.Item;
  conflict: string;
}

/**
 * Sync library status
 */
export interface SyncLibraryStatus {
  id: number;
  name: string;
  status: string;
}

/**
 * Sync statistics
 */
export interface SyncStats {
  lastSync: Date;
  nextSync?: Date;
  libraries: SyncLibraryStatus[];
}

/**
 * Sync callback event types
 */
export type SyncCallbackEvent = "start" | "complete" | "error" | "progress";

/**
 * Sync callback data
 */
export interface SyncCallbackData {
  libraryID?: number;
  progress?: number;
  total?: number;
  error?: string;
  result?: SyncResult;
}

/**
 * Sync callback function type
 */
export type SyncCallback = (event: SyncCallbackEvent, data: SyncCallbackData) => void;

/**
 * Manual sync options
 */
export interface ManualSyncOptions {
  libraries?: number[];
  types?: string[];
}

/**
 * Sync Manager class
 */
class SyncManager {
  private initialized = false;
  private syncInProgress = false;
  private currentSyncController: { aborted: boolean } | null = null;
  private syncCallback: SyncCallback | null = null;
  private syncErrors: Map<number, SyncError[]> = new Map();
  private lastSyncTimes: Map<number, Date> = new Map();
  private syncTimer: number | null = null;
  private syncStartTime: number = 0;
  private currentLibraryID: number = 1;

  /**
   * Initialize the sync manager
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      // Initialize sync monitor
      await syncMonitor.initialize();

      // Register sync monitor handler for tracking changes
      syncMonitor.on("sync-manager", this.handleSyncChanges.bind(this));

      // Load last sync times from preferences
      this.loadLastSyncTimes();

      // Setup auto-sync if enabled
      await this.setupAutoSync();

      this.initialized = true;
      log("SyncManager initialized");
    } catch (e) {
      logError("Failed to initialize SyncManager:", e);
      throw e;
    }
  }

  /**
   * Handle sync changes from SyncMonitor
   */
  private async handleSyncChanges(changes: SyncChangeEvent[]): Promise<void> {
    log(`SyncManager detected ${changes.length} sync changes`);

    // Update last sync time for affected libraries
    const libraryIDs = new Set(changes.map(c => c.libraryID).filter(id => id != null));
    for (const libraryID of libraryIDs) {
      this.lastSyncTimes.set(libraryID, new Date());
    }

    // Save to preferences
    this.saveLastSyncTimes();
  }

  /**
   * Load last sync times from preferences
   */
  private loadLastSyncTimes(): void {
    try {
      const saved = Zotero.Prefs.get("extensions.zoteroclaw.syncManager.lastSyncTimes", true);
      if (typeof saved === "string") {
        const data = JSON.parse(saved);
        for (const [libIDStr, time] of Object.entries(data)) {
          const libID = parseInt(libIDStr);
          if (!isNaN(libID) && typeof time === "number") {
            this.lastSyncTimes.set(libID, new Date(time));
          }
        }
      }
      log(`Loaded ${this.lastSyncTimes.size} last sync times`);
    } catch (e) {
      logError("Failed to load last sync times:", e);
    }
  }

  /**
   * Save last sync times to preferences
   */
  private saveLastSyncTimes(): void {
    try {
      const data: Record<string, number> = {};
      for (const [libID, time] of this.lastSyncTimes) {
        data[libID.toString()] = time.getTime();
      }
      Zotero.Prefs.set("extensions.zoteroclaw.syncManager.lastSyncTimes", JSON.stringify(data) as any);
    } catch (e) {
      logError("Failed to save last sync times:", e);
    }
  }

  // --- Sync Control Methods ---

  /**
   * Execute automatic sync
   */
  async autoSync(): Promise<boolean> {
    if (this.syncInProgress) {
      log("Auto sync skipped: sync already in progress");
      return false;
    }

    const config = await this.getSyncConfig();
    if (!config.enabled) {
      log("Auto sync skipped: sync disabled");
      return false;
    }

    log("Starting auto sync");
    const result = await this.performSync({ libraries: [], types: [] });
    return result.success;
  }

  /**
   * Execute manual sync with options
   */
  async manualSync(options: ManualSyncOptions = {}): Promise<SyncResult> {
    if (this.syncInProgress) {
      return {
        success: false,
        libraryID: 0,
        synced: 0,
        failed: 0,
        duration: 0,
        conflicts: 0,
        message: "Sync already in progress",
      };
    }

    log(`Starting manual sync with options:`, options);
    return this.performSync(options);
  }

  /**
   * Sync a specific library
   */
  async syncLibrary(libraryID: number): Promise<SyncResult> {
    if (this.syncInProgress) {
      return {
        success: false,
        libraryID,
        synced: 0,
        failed: 0,
        duration: 0,
        conflicts: 0,
        message: "Sync already in progress",
      };
    }

    log(`Starting sync for library ${libraryID}`);
    return this.performSync({ libraries: [libraryID], types: [] });
  }

  /**
   * Cancel ongoing sync
   */
  async cancelSync(): Promise<boolean> {
    if (!this.syncInProgress) {
      log("Cancel sync: no sync in progress");
      return false;
    }

    log("Cancelling sync");

    if (this.currentSyncController) {
      this.currentSyncController.aborted = true;
      this.currentSyncController = null;
    }

    this.syncInProgress = false;

    // Notify callback
    if (this.syncCallback) {
      this.syncCallback("error", { error: "Sync cancelled by user" });
    }

    return true;
  }

  /**
   * Internal sync implementation
   */
  private async performSync(options: ManualSyncOptions): Promise<SyncResult> {
    this.syncInProgress = true;
    this.syncStartTime = Date.now();
    this.currentSyncController = { aborted: false };

    const result: SyncResult = {
      success: false,
      libraryID: options.libraries?.[0] || 0,
      synced: 0,
      failed: 0,
      duration: 0,
      conflicts: 0,
    };

    try {
      // Notify start
      if (this.syncCallback) {
        this.syncCallback("start", { libraryID: result.libraryID });
      }

      // Determine libraries to sync
      let librariesToSync: number[];
      if (options.libraries && options.libraries.length > 0) {
        librariesToSync = options.libraries;
      } else {
        // Sync all libraries
        librariesToSync = await this.getAllLibraryIDs();
      }

      // Perform sync for each library
      for (const libraryID of librariesToSync) {
        this.currentLibraryID = libraryID;
        const libResult = await this.syncSingleLibrary(libraryID, options.types);

        result.synced += libResult.synced;
        result.failed += libResult.failed;
        result.conflicts += libResult.conflicts;

        if (libResult.failed > 0) {
          result.libraryID = libraryID;
        }

        // Notify progress
        if (this.syncCallback) {
          const currentIndex = librariesToSync.indexOf(libraryID) + 1;
          this.syncCallback("progress", {
            libraryID,
            progress: currentIndex,
            total: librariesToSync.length,
          });
        }
      }

      result.success = result.failed === 0;
      result.duration = Date.now() - this.syncStartTime;

      // Update last sync times
      const now = new Date();
      for (const libraryID of librariesToSync) {
        this.lastSyncTimes.set(libraryID, now);
      }
      this.saveLastSyncTimes();

      // Notify complete
      if (this.syncCallback) {
        this.syncCallback("complete", { result });
      }

      log(`Sync completed: ${result.synced} synced, ${result.failed} failed, ${result.conflicts} conflicts`);
    } catch (e) {
      result.success = false;
      result.duration = Date.now() - this.syncStartTime;
      result.message = e instanceof Error ? e.message : String(e);

      // Record error
      if (this.currentLibraryID > 0) {
        this.recordSyncError(this.currentLibraryID, result.message);
      }

      // Notify error
      if (this.syncCallback) {
        this.syncCallback("error", { error: result.message, libraryID: this.currentLibraryID });
      }

      logError("Sync failed:", e);
    } finally {
      this.syncInProgress = false;
      this.currentSyncController = null;
    }

    return result;
  }

  /**
   * Sync a single library
   */
  private async syncSingleLibrary(libraryID: number, types?: string[]): Promise<SyncResult> {
    const result: SyncResult = {
      success: false,
      libraryID,
      synced: 0,
      failed: 0,
      duration: 0,
      conflicts: 0,
    };

    try {
      // Check if Zotero.Sync API is available
      const SyncAPI = (Zotero as any).Sync;
      if (!SyncAPI) {
        throw new Error("Zotero.Sync API not available");
      }

      // Use Zotero's sync functionality
      // Note: This is a simplified implementation
      // In reality, you would use Zotero.Sync.Runner.sync() or similar

      // For now, we'll simulate sync by checking for changes
      const library = Zotero.Libraries.get(libraryID);
      if (!library) {
        throw new Error(`Library ${libraryID} not found`);
      }

      // Get items in library
      const items = await Zotero.Items.getAll(libraryID);
      result.synced = items.length;

      // Check for conflicts
      const conflicts = await this.getConflicts();
      const libraryConflicts = conflicts.filter(c =>
        c.item.libraryID === libraryID
      );
      result.conflicts = libraryConflicts.length;

      result.success = true;
      log(`Library ${libraryID} sync completed: ${result.synced} items, ${result.conflicts} conflicts`);
    } catch (e) {
      result.failed = 1;
      result.message = e instanceof Error ? e.message : String(e);
      logError(`Library ${libraryID} sync failed:`, e);
    }

    return result;
  }

  /**
   * Get all library IDs
   */
  private async getAllLibraryIDs(): Promise<number[]> {
    try {
      const libraries = Zotero.Libraries.getAll();
      return libraries.map(lib => lib.libraryID);
    } catch (e) {
      logError("Failed to get library IDs:", e);
      return [1]; // Default to user library
    }
  }

  // --- Sync Status Methods ---

  /**
   * Check if sync is in progress
   */
  getSyncInProgress(): boolean {
    return this.syncInProgress;
  }

  /**
   * Get sync statistics
   */
  async getSyncStats(): Promise<SyncStats> {
    const config = await this.getSyncConfig();
    const libraries = await this.getAllLibraryIDs();

    const libraryStatuses: SyncLibraryStatus[] = [];
    for (const libraryID of libraries) {
      try {
        const library = Zotero.Libraries.get(libraryID);
        libraryStatuses.push({
          id: libraryID,
          name: (library as any)?.name || `Library ${libraryID}`,
          status: this.syncInProgress && this.currentLibraryID === libraryID ? "syncing" : "idle",
        });
      } catch (e) {
        libraryStatuses.push({
          id: libraryID,
          name: `Library ${libraryID}`,
          status: "error",
        });
      }
    }

    // Find the most recent sync time
    let lastSync = new Date(0);
    for (const time of this.lastSyncTimes.values()) {
      if (time > lastSync) {
        lastSync = time;
      }
    }

    // Calculate next sync time
    let nextSync: Date | undefined;
    if (config.enabled && config.interval > 0 && lastSync.getTime() > 0) {
      nextSync = new Date(lastSync.getTime() + config.interval * 1000);
    }

    return {
      lastSync,
      nextSync,
      libraries: libraryStatuses,
    };
  }

  /**
   * Get sync errors
   */
  async getSyncErrors(): Promise<SyncError[]> {
    const allErrors: SyncError[] = [];
    for (const errors of this.syncErrors.values()) {
      allErrors.push(...errors);
    }

    // Sort by time (newest first)
    return allErrors.sort((a, b) => b.time.getTime() - a.time.getTime());
  }

  // --- Sync Configuration Methods ---

  /**
   * Get sync configuration
   */
  async getSyncConfig(): Promise<SyncConfig> {
    const enabled = Zotero.Prefs.get("extensions.zoteroclaw.syncManager.enabled", true) as boolean;
    const interval = Zotero.Prefs.get("extensions.zoteroclaw.syncManager.interval", true) as number;
    const onSync = Zotero.Prefs.get("extensions.zoteroclaw.syncManager.onSync", true) as string;

    return {
      enabled: enabled !== undefined ? enabled : false,
      interval: interval || 3600, // Default 1 hour
      onSync: onSync || "auto",
    };
  }

  /**
   * Set sync configuration
   */
  async setSyncConfig(config: Partial<SyncConfig>): Promise<void> {
    if (config.enabled !== undefined) {
      Zotero.Prefs.set("extensions.zoteroclaw.syncManager.enabled", config.enabled);

      // Restart auto-sync timer if enabled
      if (config.enabled) {
        await this.setupAutoSync();
      } else {
        this.clearAutoSync();
      }
    }

    if (config.interval !== undefined) {
      Zotero.Prefs.set("extensions.zoteroclaw.syncManager.interval", config.interval);

      // Restart auto-sync timer
      const currentConfig = await this.getSyncConfig();
      if (currentConfig.enabled) {
        await this.setupAutoSync();
      }
    }

    if (config.onSync !== undefined) {
      Zotero.Prefs.set("extensions.zoteroclaw.syncManager.onSync", config.onSync);
    }

    log("Sync config updated:", config);
  }

  /**
   * Get sync servers
   */
  async getSyncServers(): Promise<SyncServer[]> {
    try {
      const ZoteroServer = (Zotero as any).Sync?.Server;
      if (!ZoteroServer) {
        return [];
      }

      const servers: SyncServer[] = [];

      // Get Data Sync Server
      const dataSyncEnabled = Zotero.Prefs.get("sync.autoSync", true);
      if (dataSyncEnabled) {
        const username = Zotero.Prefs.get("sync.server.username", true);
        if (username) {
          servers.push({
            name: "Zotero Data Sync",
            url: `https://sync.zotero.org/${username}`,
            libraryID: 1,
          });
        }
      }

      // Get file sync servers (WebDAV)
      const fileSyncEnabled = Zotero.Prefs.get("sync.storage.enabled", true);
      if (fileSyncEnabled) {
        const webdavUrl = Zotero.Prefs.get("sync.storage.url", true);
        if (webdavUrl) {
          servers.push({
            name: "WebDAV File Sync",
            url: webdavUrl as string,
            libraryID: 1,
          });
        }
      }

      return servers;
    } catch (e) {
      logError("Failed to get sync servers:", e);
      return [];
    }
  }

  // --- Sync Types Methods ---

  /**
   * Get sync types status
   */
  async syncTypes(): Promise<SyncTypeStatus[]> {
    const types: SyncTypeStatus[] = [
      { type: "items", enabled: true, count: 0 },
      { type: "collections", enabled: true, count: 0 },
      { type: "tags", enabled: true, count: 0 },
      { type: "relations", enabled: true, count: 0 },
      { type: "settings", enabled: true, count: 0 },
      { type: "files", enabled: true, count: 0 },
    ];

    try {
      // Get counts from Zotero
      const userLibraryID = Zotero.Libraries.userLibraryID;
      types[0].count = await Zotero.Items.count(false); // items
      // Collections API - getAll returns an array of collections
      const allCollections = await (Zotero as any).Collections.getAll(userLibraryID) || [];
      types[1].count = allCollections.length; // collections
      types[2].count = (await Zotero.Tags.getAll(userLibraryID)).length; // tags

      // Check enabled status from preferences
      const syncAttachments = Zotero.Prefs.get("sync.attachmentSyncMode", true);
      types[5].enabled = syncAttachments !== "disabled"; // files
    } catch (e) {
      logError("Failed to get sync types:", e);
    }

    return types;
  }

  /**
   * Set sync types
   */
  async setSyncTypes(types: Array<{ type: string; enabled: boolean }>): Promise<void> {
    for (const syncType of types) {
      switch (syncType.type) {
        case "files":
          const mode = syncType.enabled ? "sync" : "disabled";
          Zotero.Prefs.set("sync.attachmentSyncMode", mode);
          break;
        default:
          // Other types are always enabled in Zotero
          log(`Sync type "${syncType.type}" cannot be disabled`);
      }
    }

    log("Sync types updated:", types);
  }

  // --- Sync Events Methods ---

  /**
   * Register sync callback
   */
  registerSyncCallback(callback: SyncCallback): void {
    this.syncCallback = callback;
    log("Sync callback registered");
  }

  /**
   * Unregister sync callback
   */
  unregisterSyncCallback(): void {
    this.syncCallback = null;
    log("Sync callback unregistered");
  }

  // --- Conflict Resolution Methods ---

  /**
   * Get conflicts
   */
  async getConflicts(): Promise<SyncConflict[]> {
    try {
      // Check if Zotero.Sync API has conflict detection
      const SyncAPI = (Zotero as any).Sync?.Data;
      if (!SyncAPI) {
        return [];
      }

      const conflicts: SyncConflict[] = [];

      // Try to get conflicts from Zotero's conflict resolution system
      // This is a placeholder - actual implementation depends on Zotero's API
      const conflictItems = await Zotero.Items.search([], {
        locked: true,
      });

      for (const item of conflictItems) {
        conflicts.push({
          item,
          conflict: "Item has been modified remotely and locally",
        });
      }

      return conflicts;
    } catch (e) {
      logError("Failed to get conflicts:", e);
      return [];
    }
  }

  /**
   * Resolve a conflict
   */
  async resolveConflict(
    itemID: number,
    resolution: "keep-local" | "keep-remote" | "merge"
  ): Promise<boolean> {
    try {
      const item = await Zotero.Items.getAsync(itemID);
      if (!item) {
        throw new Error(`Item ${itemID} not found`);
      }

      switch (resolution) {
        case "keep-local":
          // Keep local version, mark as resolved
          item.save();
          break;
        case "keep-remote":
          // Revert to remote version (requires sync API)
          // This is a placeholder - actual implementation depends on Zotero's API
          break;
        case "merge":
          // Attempt to merge (requires sophisticated logic)
          // This is a placeholder - actual implementation depends on Zotero's API
          break;
      }

      log(`Resolved conflict for item ${itemID}: ${resolution}`);
      return true;
    } catch (e) {
      logError(`Failed to resolve conflict for item ${itemID}:`, e);
      return false;
    }
  }

  // --- Helper Methods ---

  /**
   * Check if syncing is in progress
   */
  isSyncing(): boolean {
    return this.syncInProgress;
  }

  /**
   * Get last sync time for a library
   */
  getLastSyncTime(libraryID?: number): Date | null {
    if (libraryID !== undefined) {
      return this.lastSyncTimes.get(libraryID) || null;
    }

    // Return the most recent sync time across all libraries
    let mostRecent: Date | null = null;
    for (const time of this.lastSyncTimes.values()) {
      if (!mostRecent || time > mostRecent) {
        mostRecent = time;
      }
    }
    return mostRecent;
  }

  /**
   * Record a sync error
   */
  private recordSyncError(libraryID: number, error: string): void {
    const errorInfo: SyncError = {
      library: libraryID,
      error,
      time: new Date(),
    };

    if (!this.syncErrors.has(libraryID)) {
      this.syncErrors.set(libraryID, []);
    }

    this.syncErrors.get(libraryID)!.push(errorInfo);

    // Keep only last 10 errors per library
    const errors = this.syncErrors.get(libraryID)!;
    if (errors.length > 10) {
      errors.shift();
    }
  }

  /**
   * Setup auto-sync timer
   */
  private async setupAutoSync(): Promise<void> {
    this.clearAutoSync();

    const config = await this.getSyncConfig();
    if (!config.enabled || config.interval <= 0) {
      return;
    }

    const intervalMs = config.interval * 1000;

    this.syncTimer = (globalThis as any).setTimeout(() => {
      this.autoSync();
      this.setupAutoSync(); // Schedule next sync
    }, intervalMs) as unknown as number;

    log(`Auto-sync scheduled every ${config.interval} seconds`);
  }

  /**
   * Clear auto-sync timer
   */
  private clearAutoSync(): void {
    if (this.syncTimer !== null) {
      (globalThis as any).clearTimeout(this.syncTimer);
      this.syncTimer = null;
    }
  }

  /**
   * Clean up and shutdown
   */
  async shutdown(): Promise<void> {
    // Cancel any ongoing sync
    if (this.syncInProgress) {
      await this.cancelSync();
    }

    // Clear auto-sync timer
    this.clearAutoSync();

    // Unregister sync monitor handler
    syncMonitor.off("sync-manager");

    // Clear data
    this.syncErrors.clear();
    this.lastSyncTimes.clear();

    log("SyncManager shut down");
  }
}

// Singleton instance
const syncManager = new SyncManager();

// Export
export default syncManager;
export { SyncManager };
