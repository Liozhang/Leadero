import { TX_CHUNK } from "./undoShared";

export function buildUndoItems(): Record<string, (ctx: import("./undoShared").UndoCtx) => import("./undoShared").UndoEntry | null> {
  return {
    "modify-tags": (ctx) => {
      const states = ctx.preState || [];
      return {
        description: `Update tags on ${(ctx.args.itemIds || []).length} item(s)`,
        revert: async () => {
          for (let i = 0; i < states.length; i += TX_CHUNK) {
            const batch = states.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const state of batch) {
                const item = await Zotero.Items.getAsync(state.id);
                if (!item) continue;
                const currentTags = item.getTags();
                for (const t of currentTags) item.removeTag(t.tag);
                for (const tag of state.tags) item.addTag(tag);
                await item.save();
              }
            });
          }
        },
      };
    },

    "update-item-field": (ctx) => {
      const states = ctx.preState || [];
      const field = ctx.args.field || "";
      return {
        description: `Update ${field} on ${(ctx.args.itemIds || (ctx.args.itemId ? [ctx.args.itemId] : [])).length} item(s)`,
        revert: async () => {
          for (let i = 0; i < states.length; i += TX_CHUNK) {
            const batch = states.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const state of batch) {
                const item = await Zotero.Items.getAsync(state.id);
                if (!item) continue;
                item.setField(field, state.value);
                await item.save();
              }
            });
          }
        },
      };
    },

    "delete-item": (ctx) => {
      const deletedIds = (ctx.result?.results || [])
        .filter((r: any) => r.success)
        .map((r: any) => r.itemId);
      return {
        description: `Delete ${deletedIds.length} item(s)`,
        revert: async () => {
          for (let i = 0; i < deletedIds.length; i += TX_CHUNK) {
            const batch = deletedIds.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const id of batch) {
                const item = await Zotero.Items.getAsync(id);
                if (item) { item.deleted = false; await item.save(); }
              }
            });
          }
        },
      };
    },

    "import-article": (ctx) => {
      const importedIds = (ctx.result?.results || [])
        .filter((r: any) => r.success)
        .map((r: any) => r.itemId);
      return {
        description: `Import ${importedIds.length} article(s)`,
        revert: async () => {
          for (let i = 0; i < importedIds.length; i += TX_CHUNK) {
            const batch = importedIds.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const id of batch) {
                const item = await Zotero.Items.getAsync(id);
                if (item) { item.deleted = true; await item.save(); }
              }
            });
          }
        },
      };
    },

    "merge-tags": (ctx) => {
      const tagStates = ctx.preState || [];
      const targetTag = ctx.args.targetTag || "";
      return {
        description: `Merge ${tagStates.length} tag(s) into "${targetTag}"`,
        revert: async () => {
          const pairs: Array<{ tag: string; itemId: number }> = [];
          for (const ts of tagStates) {
            for (const itemId of ts.itemIds) {
              pairs.push({ tag: ts.sourceTag, itemId });
            }
          }
          for (let i = 0; i < pairs.length; i += TX_CHUNK) {
            const batch = pairs.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const { tag, itemId } of batch) {
                const item = await Zotero.Items.getAsync(itemId);
                if (item) { item.addTag(tag); await item.save(); }
              }
            });
          }
        },
      };
    },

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
