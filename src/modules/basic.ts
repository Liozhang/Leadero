import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";

import AutoAnalyzer from "../core/AutoAnalyzer";
import AutoActions from "../core/AutoActions";

export function registerPrefs() {
  Zotero.PreferencePanes.register({
    pluginID: addon.data.config.addonID,
    src: rootURI + "content/preferences.xhtml",
    label: getString("prefs-title"),
    image: `chrome://${addon.data.config.addonRef}/content/icons/icon.svg`,
  });
}

let _notifierID: string;

export function registerNotifier() {
  const callback: { notify: (event: string, type: string, ids: (string | number)[], extraData: { [key: string]: any }) => Promise<void> } = {
    notify: async (
      event: string,
      type: string,
      ids: (string | number)[],
      extraData: { [key: string]: any },
    ) => {
      try {
      if (!addon?.data.alive) {
        Zotero.Notifier.unregisterObserver(_notifierID);
        return;
      }

      // Log important events for debugging
      if (event === "add" || event === "modify") {
      }

      if (type === "item-tag" && event === "add") {
        const itemIDs = ids as number[];
        AutoAnalyzer.onTagChanged(itemIDs);
      }

      if (type === "item" && event === "add") {
        const itemIDs = ids as number[];
        const nonAnnotationItems: number[] = [];
        for (const id of itemIDs) {
          const item = await Zotero.Items.getAsync(id);
          if (!item) continue;
          if (item.isAnnotation()) {
            const parentID = item.parentID;
            if (parentID) {
              AutoAnalyzer.onAnnotationAdded(parentID);
              AutoActions.onAnnotationAdded(parentID);
            }
          } else {
            nonAnnotationItems.push(id);
          }
        }
        if (nonAnnotationItems.length > 0) {
          AutoAnalyzer.onItemAdded(nonAnnotationItems);
          AutoActions.onItemAdded(nonAnnotationItems);

          // Check pending references for DOI matches (debounced)
          const { onItemsAdded } = await import("../core/citation/PendingRefMatcher");
          onItemsAdded(nonAnnotationItems);
        }
      }

      // ─── Item delete cleanup (fire-and-forget) ─────────
      if (type === "item" && event === "delete") {
        const itemIDs = ids
          .map((id) => (typeof id === "number" ? id : parseInt(id as string, 10)))
          .filter((id) => !isNaN(id));
        if (itemIDs.length > 0) {
          (async () => {
            try {
              const { default: embeddingStore } = await import("../core/search/EmbeddingStore");
              const { default: readingProgress } = await import("../core/reading/ReadingProgress");
              const { default: tokenUsageStore } = await import("../core/ai/TokenUsageStore");
              const { default: readingTimeStore } = await import("../core/reading/ReadingTimeStore");
              const { default: brainStore } = await import("../core/brain/AcademicBrainStore");
              const { default: noteLinker } = await import("../core/notes/NoteLinker");
              const { default: pendingRefStore } = await import("../core/citation/PendingRefStore");

              await Promise.allSettled([
                ...itemIDs.map((id) => embeddingStore.deleteEmbeddingsByItemId(id).catch(() => {})),
                ...itemIDs.map((id) => readingProgress.deleteEntry(id).catch(() => {})),
                tokenUsageStore.deleteByItemIds(itemIDs),
                readingTimeStore.deleteByItemIds(itemIDs),
                brainStore.cleanupForItems(itemIDs),
                ...itemIDs.map((id) => noteLinker.deleteLinksForItem(id).catch(() => {})),
                ...itemIDs.map((id) => pendingRefStore.deleteBySourceItemId(id).catch(() => {})),
              ]);
            } catch (e) {
              Zotero.debug(`[Leadero] Item cleanup failed: ${e}`);
            }
          })();
        }
      }

      // ─── Note version cleanup on item delete (fire-and-forget) ─────────
      if (type === "item" && event === "delete") {
        const itemIDs = ids
          .map((id) => (typeof id === "number" ? id : parseInt(id as string, 10)))
          .filter((id) => !isNaN(id));
        if (itemIDs.length > 0) {
          (async () => {
            try {
              const { default: noteVersionStore } = await import("../core/notes/NoteVersionStore");
              for (const id of itemIDs) {
                try {
                  const item = await Zotero.Items.getAsync(id);
                  if (item) {
                    if (item.isRegularItem()) {
                      for (const noteId of item.getNotes()) {
                        await noteVersionStore.deleteVersionsForNote(noteId);
                      }
                    }
                    if (item.isNote()) {
                      await noteVersionStore.deleteVersionsForNote(id);
                    }
                  }
                } catch { /* item may be unloaded on delete */ }
              }
            } catch (e) {
              Zotero.debug(`[Leadero] NoteVersion cleanup failed: ${e}`);
            }
          })();
        }
      }

      // ─── Collection delete cleanup (fire-and-forget) ─────────
      if (type === "collection" && event === "delete") {
        const collectionIDs = ids
          .map((id) => (typeof id === "number" ? id : parseInt(id as string, 10)))
          .filter((id) => !isNaN(id));
        if (collectionIDs.length > 0) {
          (async () => {
            try {
              const { default: tokenUsageStore } = await import("../core/ai/TokenUsageStore");
              const { default: readingTimeStore } = await import("../core/reading/ReadingTimeStore");
              await Promise.allSettled([
                tokenUsageStore.deleteByCollectionIds(collectionIDs),
                readingTimeStore.deleteByCollectionIds(collectionIDs),
              ]);
            } catch (e) {
              Zotero.debug(`[Leadero] Collection cleanup failed: ${e}`);
            }
          })();
        }
      }

      // PDF chunk index maintenance (fire-and-forget, never blocks notifier)
      if (type === 'item') {
        if (event === 'add') {
          for (const id of ids) {
            const numId = Number(id);
            if (!numId) continue;
            const item = Zotero.Items.get(numId);
            // Trigger indexing when a PDF attachment lands; delay so the
            // file has time to settle before text extraction
            if (item && item.isPDFAttachment() && item.parentID) {
              const parentId = item.parentID;
              setTimeout(() => {
                (async () => {
                  try {
                    const { default: PdfChunkIndexer } = await import('../core/search/PdfChunkIndexer');
                    await PdfChunkIndexer.buildIndexForItem(parentId);
                  } catch (e) {
                    Zotero.debug(`[Leadero] incremental chunk index failed: ${e}`);
                  }
                })();
              }, 5000);
            }
          }
        } else if (event === 'delete') {
          // Per-id cleanup: chunks.item_id stores the PARENT itemID, so
          // deleteChunks(numId) only matches when Zotero passes the parent
          // (e.g. parent item deletion). Attachment-only deletes are a no-op
          // here and rely on the orphan sweep below.
          for (const id of ids) {
            const numId = Number(id);
            if (!numId) continue;
            (async () => {
              try {
                const { default: PdfChunkStore } = await import('../core/search/PdfChunkStore');
                await PdfChunkStore.deleteChunks(numId);
              } catch (e) {
                Zotero.debug(`[Leadero] chunk cleanup failed: ${e}`);
              }
            })();
          }
          // Orphan sweep: covers attachment-only delete notifications (where
          // parentID is still alive but the PDF was replaced/removed) and any
          // out-of-band item removals. One sweep per delete batch is cheap.
          (async () => {
            try {
              const { default: PdfChunkStore } = await import('../core/search/PdfChunkStore');
              const removed = await PdfChunkStore.deleteOrphans();
              if (removed > 0) {
                Zotero.debug(`[Leadero] chunk orphan sweep removed ${removed} rows`);
              }
            } catch (e) {
              Zotero.debug(`[Leadero] chunk orphan sweep failed: ${e}`);
            }
          })();
        }
      }

      addon.hooks.onNotify(event, type, ids, extraData);
      } catch (e) {
        Zotero.debug(`[Leadero] Notifier callback error: ${e}`);
      }
    },
  };

  // Extended event types for comprehensive monitoring
  _notifierID = Zotero.Notifier.registerObserver(callback, [
    "tab",           // Tab events
    "item",          // Item events (add, modify, delete, move)
    "file",          // File events
    "collection",    // Collection events
    "search",        // Saved search events
    "share",         // Share events
    "trash",         // Trash events
    "collection-item", // Items in collections
    "item-tag",      // Tag assignments
    "relation",      // Item relations
  ] as any);

  Zotero.Plugins.addObserver({
    shutdown: ({ id }) => {
      if (id === addon.data.config.addonID) {
        Zotero.Notifier.unregisterObserver(_notifierID);
        AutoAnalyzer.cancelAll();
        AutoActions.cancelAll();
      }
    },
  });

  // Register sync observer for auto backup
  registerSyncObserver();
}

export function unregisterNotifierObserver() {
  if (_notifierID) {
    Zotero.Notifier.unregisterObserver(_notifierID);
    _notifierID = "";
  }
  unregisterSyncObserver();
}

// ─── Sync Observer (separate from main notifier) ─────────────────────

let _syncObserverID: string | null = null;

function registerSyncObserver() {
  if (_syncObserverID) return;
  _syncObserverID = Zotero.Notifier.registerObserver(
    {
      notify: async (event: string, type: string) => {
        if (type === "sync" && event === "finish") {
          if (Zotero.Prefs.get("sync.storage.protocol") !== "webdav") return;
          if (!getPref("backup.autoOnSync")) return;
          try {
            const { default: manager } = await import("../core/sync/WebDAVBackupManager");
            await manager.autoBackup();
          } catch (e) {
            Zotero.debug(`[Leadero] Auto backup failed: ${e}`);
          }
        }
      },
    } as any,
    ["sync"] as any,
  );
}

function unregisterSyncObserver() {
  if (_syncObserverID) {
    Zotero.Notifier.unregisterObserver(_syncObserverID);
    _syncObserverID = null;
  }
}
