import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";

import AutoAnalyzer from "../core/AutoAnalyzer";
import AutoActions from "../core/AutoActions";
import type { EmbeddingProgressHandle } from "../core/progress/ProgressWindowManager";

export function registerPrefs() {
  Zotero.PreferencePanes.register({
    id: 'leadero-prefs',
    pluginID: addon.data.config.addonID,
    src: rootURI + "content/preferences.xhtml",
    scripts: [rootURI + "content/prefs-l10n.js"],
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

      // Log important events for debugging (add/modify handled by ItemTracker)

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
              const { default: domainEntityStore } = await import("../core/discovery/DomainEntityStore");
              const { removeItemFromContext } = await import("../core/memory/chat/SessionRepo");

              await Promise.allSettled([
                ...itemIDs.map((id) => embeddingStore.deleteEmbeddingsByItemId(id).catch(() => {})),
                ...itemIDs.map((id) => readingProgress.deleteEntry(id).catch(() => {})),
                tokenUsageStore.clearItemIds(itemIDs),
                readingTimeStore.clearItemIds(itemIDs),
                brainStore.cleanupForItems(itemIDs),
                ...itemIDs.map((id) => noteLinker.deleteLinksForItem(id).catch(() => {})),
                ...itemIDs.map((id) => pendingRefStore.deleteBySourceItemId(id).catch(() => {})),
                domainEntityStore.removeItemReferences(itemIDs),
                domainEntityStore.clearParentItemIds(itemIDs),
                removeItemFromContext(itemIDs),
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
              // ─── Orphan sweep: covers timing-race failures from per-note loop ───
              // Zotero deletes child notes BEFORE firing parent's delete notification,
              // so getNotes() returns empty and per-note cleanup silently skips.
              try {
                const removed = await noteVersionStore.deleteOrphans();
                if (removed > 0) {
                  Zotero.debug(`[Leadero] note version orphan sweep removed ${removed} rows`);
                }
              } catch (e) {
                Zotero.debug(`[Leadero] note version orphan sweep failed: ${e}`);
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
              const { removeCollectionFromContext } = await import("../core/memory/chat/SessionRepo");
              await Promise.allSettled([
                tokenUsageStore.clearCollectionIds(collectionIDs),
                readingTimeStore.clearCollectionIds(collectionIDs),
                removeCollectionFromContext(collectionIDs),
              ]);
            } catch (e) {
              Zotero.debug(`[Leadero] Collection cleanup failed: ${e}`);
            }
          })();
        }
      }

      // PDF chunk index maintenance (fire-and-forget, never blocks notifier)
      if (type === 'item') {
        if (event === 'modify') {
          // Invalidate cached note embeddings for edited notes so the next
          // findSimilarNotes re-embeds the current content. (Previously notes
          // had no persistent embedding at all; now that they do, we must
          // invalidate on edit to avoid stale similarity results.)
          void (async () => {
            try {
              const { default: EmbeddingStore } = await import('../core/search/EmbeddingStore');
              for (const id of ids) {
                const numId = Number(id);
                if (!numId) continue;
                const item = Zotero.Items.get(numId);
                if (item && item.isNote()) {
                  await EmbeddingStore.invalidateNoteEmbedding(numId);
                }
              }
            } catch (e) {
              Zotero.debug(`[Leadero] note embedding invalidate failed: ${e}`);
            }
          })();
        }
        if (event === 'add') {
          // Collect all PDF attachments from this notification batch and
          // index them in one sequential job:
          //   - one shared progress window instead of N (Deep Research can
          //     add a dozen PDFs at once → previously a dozen "Preparing
          //     embeddings..." popups)
          //   - sequential SQLite writes avoid PdfChunkStore write-lock
          //     contention (matches the delete-path style below)
          const pending: Array<{ parentId: number; title: string }> = [];
          for (const id of ids) {
            const numId = Number(id);
            if (!numId) continue;
            const item = Zotero.Items.get(numId);
            if (item && item.isPDFAttachment() && item.parentID) {
              const parentItem = Zotero.Items.get(item.parentID);
              const title = parentItem ? (parentItem.getField("title") || "Untitled") : "Unknown";
              pending.push({ parentId: item.parentID, title });
            }
          }
          if (pending.length > 0) {
            // Delay so the files have time to settle before text extraction
            setTimeout(() => {
              (async () => {
                let handle: EmbeddingProgressHandle | null = null;
                try {
                  const { default: progressWindowManager } = await import('../core/progress/ProgressWindowManager');
                  const { default: PdfChunkIndexer } = await import('../core/search/PdfChunkIndexer');
                  handle = progressWindowManager.showEmbeddingProgress({ title: "Leadero" });
                  const total = pending.length;
                  let current = 0;
                  for (const { parentId, title } of pending) {
                    if (handle?.isCancelled()) { handle.close(); return; }
                    handle?.updateProgress(current, total, title);
                    try {
                      await PdfChunkIndexer.buildIndexForItem(parentId);
                    } catch (e) {
                      Zotero.debug(`[Leadero] chunk index failed for ${parentId}: ${e}`);
                    }
                    current++;
                  }
                  if (handle && !handle.isCancelled()) {
                    handle.updateProgress(current, total);
                    handle.done();
                  }
                } catch (e) {
                  Zotero.debug(`[Leadero] batch chunk index failed: ${e}`);
                  handle?.close();
                }
              })();
            }, 5000);
          }
        } else if (event === 'delete') {
          // Process deletions sequentially in one async chain — avoids
          // concurrent index mutations and SQLite write-lock contention.
          // The previous fire-and-forget IIFE-per-id pattern spawned N
          // concurrent DELETEs + an orphan sweep, all racing on
          // PdfChunkStore.index and the single SQLite writer.
          void (async () => {
            try {
              const { default: PdfChunkStore } = await import('../core/search/PdfChunkStore');
              const { default: EmbeddingStore } = await import('../core/search/EmbeddingStore');
              for (const id of ids) {
                const numId = Number(id);
                if (!numId) continue;
                // chunks.item_id stores PARENT itemID — deleteChunks(numId)
                // is a no-op for attachment-only delete notifications
                // (covered by the orphan sweep below).
                try {
                  await PdfChunkStore.deleteChunks(numId);
                } catch (e) {
                  Zotero.debug(`[Leadero] chunk cleanup failed for ${numId}: ${e}`);
                }
                // Clean up any cached note embedding for the deleted item.
                try {
                  await EmbeddingStore.invalidateNoteEmbedding(numId);
                } catch {
                  // best-effort; invalidate already logs internally
                }
              }
              // Orphan sweep: covers attachment-only delete notifications
              // (parentID still alive, PDF replaced) and out-of-band item
              // removals. Runs after the per-id loop so the in-memory index
              // is consistent before sweeping.
              const removed = await PdfChunkStore.deleteOrphans();
              if (removed > 0) {
                Zotero.debug(`[Leadero] chunk orphan sweep removed ${removed} rows`);
              }
            } catch (e) {
              Zotero.debug(`[Leadero] chunk delete handler error: ${e}`);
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
