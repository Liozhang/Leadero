import { TX_CHUNK } from "./undoShared";

export function buildUndoBatch(): Record<string, (ctx: import("./undoShared").UndoCtx) => import("./undoShared").UndoEntry | null> {
  return {
    "batch-update-item-fields": (ctx) => {
      const states = ctx.preState || [];
      return {
        description: `Batch update fields on ${states.length} item(s)`,
        revert: async () => {
          for (let i = 0; i < states.length; i += TX_CHUNK) {
            const batch = states.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const s of batch) {
                const item = await Zotero.Items.getAsync(s.itemId);
                if (item) { item.setField(s.field, s.oldValue); await item.save(); }
              }
            });
          }
        },
      };
    },

    "batch-replace-field": (ctx) => {
      const field = ctx.args.field || "";
      const states = ctx.preState || [];
      return {
        description: `Batch replace ${field} on ${states.length} item(s)`,
        revert: async () => {
          for (let i = 0; i < states.length; i += TX_CHUNK) {
            const batch = states.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const s of batch) {
                const item = await Zotero.Items.getAsync(s.itemId);
                if (item) { item.setField(field, s.oldValue); await item.save(); }
              }
            });
          }
        },
      };
    },

    "batch-normalize-metadata": (ctx) => {
      const states = ctx.preState || [];
      return {
        description: `Batch normalize metadata on ${states.length} item(s)`,
        revert: async () => {
          for (let i = 0; i < states.length; i += TX_CHUNK) {
            const batch = states.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const s of batch) {
                const item = await Zotero.Items.getAsync(s.itemId);
                if (!item) continue;
                for (const [f, v] of Object.entries(s.fields)) item.setField(f, v);
                await item.save();
              }
            });
          }
        },
      };
    },

    "batch-format-creators": (ctx) => {
      const states = ctx.preState || [];
      return {
        description: `Batch format creators on ${states.length} item(s)`,
        revert: async () => {
          for (let i = 0; i < states.length; i += TX_CHUNK) {
            const batch = states.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const s of batch) {
                const item = await Zotero.Items.getAsync(s.itemId);
                if (item) { item.setCreators(s.creators); await item.save(); }
              }
            });
          }
        },
      };
    },

    "batch-rename-attachments": (ctx) => {
      const states = ctx.preState || [];
      return {
        description: `Batch rename ${states.length} attachment(s)`,
        revert: async () => {
          for (const s of states) {
            try {
              const att = Zotero.Items.get(s.attId);
              if (att && s.oldName) {
                await (att as any).renameAttachmentFile(s.oldName, { overwrite: false, unique: true, updateTitle: true, out: {} });
              }
            } catch { /* best-effort */ }
          }
        },
      };
    },

    "batch-move-attachments": (ctx) => {
      if (ctx.args.mode !== "relink" || !ctx.preState) return null;
      const relinkStates = ctx.preState;
      return {
        description: `Relink ${relinkStates.length} attachment(s)`,
        revert: async () => {
          for (const s of relinkStates) {
            try {
              const att = Zotero.Items.get(s.attId);
              if (att) { att.attachmentPath = s.oldPath; await att.saveTx(); }
            } catch { /* best-effort */ }
          }
        },
      };
    },
  };
}
