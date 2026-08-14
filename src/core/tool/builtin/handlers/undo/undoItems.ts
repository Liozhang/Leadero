import { TX_CHUNK } from "./undoShared";

export function buildUndoItems(): Record<string, (ctx: import("./undoShared").UndoCtx) => import("./undoShared").UndoEntry | null> {
  return {
    // modify-tags merged into `modify-items` (undoLibrary.ts)

    // update-item-field merged into `modify-items` (undoLibrary.ts)

    // delete-item merged into `trash` (undoLibrary.ts)

    // import-article merged into `create-item` (undoLibrary.ts)

    // merge-tags merged into `manage-tags` (undoLibrary.ts)
    "link-citations": (ctx) => {
      const states = ctx.preState || [];
      return {
        description: `Link citations (${ctx.result?.linked ?? 0} relations)`,
        revert: async () => {
          for (let i = 0; i < states.length; i += TX_CHUNK) {
            const batch = states.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const entry of batch) {
                const item = Zotero.Items.get(entry.id);
                if (!item) continue;
                const currentKeys = new Set(item.relatedItems || []);
                const originalKeys = new Set(entry.relatedKeys);
                for (const key of currentKeys) {
                  if (!originalKeys.has(key)) {
                    const target = await Zotero.Items.getByLibraryAndKeyAsync(item.libraryID, key);
                    if (target) item.removeRelatedItem(target);
                  }
                }
                await item.save();
              }
            });
          }
        },
      };
    },

    "import-missing-references": (ctx) => {
      const pre = ctx.preState;
      if (!pre) return null;
      const newCreatedIds = (ctx.result?.results || [])
        .filter((r: any) => r.success && r.matchMethod && r.matchMethod !== "existing")
        .map((r: any) => r.itemId);
      return {
        description: `Import ${newCreatedIds.length} reference(s)`,
        revert: async () => {
          for (let i = 0; i < newCreatedIds.length; i += TX_CHUNK) {
            const batch = newCreatedIds.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const id of batch) {
                const item = await Zotero.Items.getAsync(id);
                if (item) { item.deleted = true; await item.save(); }
              }
            });
          }
          await Zotero.DB.executeTransaction(async () => {
            const sourceItem = Zotero.Items.get(pre.id);
            if (sourceItem) {
              const currentKeys = new Set(sourceItem.relatedItems || []);
              const originalKeys = new Set(pre.relatedKeys);
              for (const key of currentKeys) {
                if (!originalKeys.has(key)) {
                  const target = await Zotero.Items.getByLibraryAndKeyAsync(sourceItem.libraryID, key);
                  if (target) sourceItem.removeRelatedItem(target);
                }
              }
              await sourceItem.save();
            }
          });
        },
      };
    },
  };
}
