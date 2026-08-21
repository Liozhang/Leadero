export function buildUndoAnnotations(): Record<string, (ctx: import("./undoShared").UndoCtx) => import("./undoShared").UndoEntry | null> {
  return {
    "mark-pdf-text": (ctx) => {
      const createdAnnId = ctx.result?.annotationId;
      if (!createdAnnId) return null;
      return {
        description: `Mark text in PDF attachment ${ctx.args.attachmentId}`,
        revert: async () => {
          const ann = await Zotero.Items.getAsync(createdAnnId);
          if (ann) await ann.eraseTx();
        },
      };
    },

    "update-annotation": (ctx) => {
      const preAnn = ctx.preState;
      if (!preAnn) return null;
      return {
        description: `Update annotation ${ctx.args.annotationId}`,
        revert: async () => {
          const ann = await Zotero.Items.getAsync(ctx.args.annotationId);
          if (!ann) return;
          if (preAnn.color !== undefined) ann.annotationColor = preAnn.color;
          if (preAnn.comment !== undefined) ann.annotationComment = preAnn.comment;
          if (preAnn.text !== undefined) ann.annotationText = preAnn.text;
          await ann.saveTx();
        },
      };
    },

    "delete-annotation": (ctx) => {
      const deletedAnns = ctx.preState || [];
      return {
        description: `Delete ${deletedAnns.length} annotation(s)`,
        revert: async () => {
          for (const state of deletedAnns) {
            try {
              // delete-annotation trashes (does not erase), so restoring is
              // just un-trashing the original item.
              const ann = await Zotero.Items.getAsync(state.id);
              if (ann && ann.deleted) {
                ann.deleted = false;
                await ann.saveTx();
                continue;
              }
              // Fallback for legacy erases: rebuild from the JSON snapshot.
              const att = await Zotero.Items.getAsync(state.parentID);
              if (att && state.data && (Zotero as any).Annotations?.saveFromJSON) {
                await (Zotero as any).Annotations.saveFromJSON(att, state.data);
              }
            } catch (e) {               Zotero.debug("[Leadero] " + e);  /* best-effort restore */ }
          }
        },
      };
    },

    "batch-annotate-comments": (ctx) => {
      const commentStates = ctx.preState || [];
      return {
        description: `Batch annotate ${commentStates.length} comment(s)`,
        revert: async () => {
          for (const s of commentStates) {
            try {
              const ann = await Zotero.Items.getAsync(s.id);
              if (ann) { ann.annotationComment = s.comment; await ann.saveTx(); }
            } catch (e) {               Zotero.debug("[Leadero] " + e);  /* best-effort */ }
          }
        },
      };
    },

    "auto-annotate-sections": (ctx) => {
      const newIds = (ctx.result?.annotations || [])
        .map((a: any) => a.itemId).filter(Boolean);
      if (!newIds.length) return null;
      return {
        description: `Auto-annotate ${newIds.length} section(s)`,
        revert: async () => {
          for (const id of newIds) {
            try { const a = await Zotero.Items.getAsync(id); if (a) await a.eraseTx(); } catch (e) {               Zotero.debug("[Leadero] " + e);  /* best-effort */ }
          }
        },
      };
    },
  };
}
