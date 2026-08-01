import { TX_CHUNK } from "./undoShared";

export function buildUndoCollections(): Record<string, (ctx: import("./undoShared").UndoCtx) => import("./undoShared").UndoEntry | null> {
  return {
    "create-collection": (ctx) => {
      const collectionId = ctx.result?.id;
      if (!collectionId) return null;
      return {
        description: `Create collection "${ctx.result?.name || ""}"`,
        revert: async () => {
          const c = await Zotero.Collections.getAsync(collectionId);
          if (c) { c.deleted = true; await c.saveTx(); }
        },
      };
    },

    "delete-collection": (ctx) => {
      const collectionId = ctx.args.collectionId;
      return {
        description: `Delete collection "${ctx.result?.name || ctx.args.collectionId || ""}"`,
        revert: async () => {
          const c = await Zotero.Collections.getAsync(collectionId);
          if (c) { c.deleted = false; await c.saveTx(); }
        },
      };
    },

    "move-items-to-collection": (ctx) => {
      const itemIds = ctx.args.itemIds || [];
      const toCollectionId = ctx.args.toCollectionId;
      const preCollections = ctx.preState || [];
      return {
        description: `Move ${itemIds.length} item(s) to collection`,
        revert: async () => {
          for (let i = 0; i < preCollections.length; i += TX_CHUNK) {
            const batch = preCollections.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              const target = await Zotero.Collections.getAsync(toCollectionId);
              if (target) await target.removeItems(itemIds);
              for (const pre of batch) {
                const item = await Zotero.Items.getAsync(pre.itemId);
                if (!item) continue;
                const currentCols = new Set(item.getCollections());
                const originalCols = new Set(pre.collectionIds);
                for (const colId of currentCols) {
                  if (!originalCols.has(colId)) {
                    const col = await Zotero.Collections.getAsync(colId);
                    if (col) await col.removeItem(item.id);
                  }
                }
                for (const colId of originalCols) {
                  if (!currentCols.has(colId as number)) {
                    const col = await Zotero.Collections.getAsync(colId as number);
                    if (col) await col.addItem(item.id);
                  }
                }
              }
            });
          }
        },
      };
    },

    "add-to-collection": (ctx) => {
      const collectionId = ctx.args.collectionId;
      const preCollections = ctx.preState || [];
      return {
        description: `Add ${(ctx.args.itemIds || []).length} item(s) to collection`,
        revert: async () => {
          const collection = await Zotero.Collections.getAsync(collectionId);
          if (!collection) return;
          for (let i = 0; i < preCollections.length; i += TX_CHUNK) {
            const batch = preCollections.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const pre of batch) {
                if (!pre.collectionIds.includes(collectionId)) {
                  collection.removeItem(pre.itemId);
                }
              }
            });
          }
        },
      };
    },

    "remove-from-collection": (ctx) => {
      const collectionId = ctx.args.collectionId;
      const itemIds = ctx.args.itemIds || [];
      return {
        description: `Remove ${itemIds.length} item(s) from collection`,
        revert: async () => {
          const collection = await Zotero.Collections.getAsync(collectionId);
          if (!collection) return;
          for (let i = 0; i < itemIds.length; i += TX_CHUNK) {
            const batch = itemIds.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const id of batch) collection.addItem(id);
            });
          }
        },
      };
    },

    "set-reading-status": (ctx) => {
      const itemId = ctx.args.itemId;
      const oldEntry = ctx.preState;
      return {
        description: `Update reading status for item ${itemId}`,
        revert: async () => {
          const rpm = (await import("../../../../reading/ReadingProgress")).default;
          await rpm.initialize();
          if (oldEntry === null) {
            await rpm.deleteEntry(itemId);
          } else {
            await Zotero.DB.queryAsync(
              "INSERT OR REPLACE INTO leadero_reading_progress " +
              "(item_id, status, progress, last_page, total_pages, priority, " +
              "started_at, finished_at, updated_at, total_reading_time_ms, " +
              "last_read_at, reading_sessions) " +
              "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
              [
                oldEntry.itemId, oldEntry.status, oldEntry.progress,
                oldEntry.lastPage, oldEntry.totalPages, oldEntry.priority,
                oldEntry.startedAt ?? null, oldEntry.finishedAt ?? null,
                Date.now(), oldEntry.totalReadingTimeMs ?? 0,
                oldEntry.lastReadAt ?? null,
                oldEntry.readingSessions ?? 0,
              ],
            );
          }
        },
      };
    },
  };
}
