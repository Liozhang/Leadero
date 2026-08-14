export function buildUndoNotes(): Record<string, (ctx: import("./undoShared").UndoCtx) => import("./undoShared").UndoEntry | null> {
  return {
    // delete-note merged into `trash`; replace/append/replaceIn/insertAtHeading/
    // cite/create arms merged into `write-note` (all in undoLibrary.ts)

    "store-html": (ctx) => {
      const noteId = ctx.result?.id;
      if (!noteId) return null;
      const mode = ctx.result?.mode || "note";
      return {
        description: mode === "snapshot" ? `Store HTML snapshot "${ctx.result?.title || ""}"` : "Create note",
        revert: async () => {
          const item = await Zotero.Items.getAsync(noteId);
          if (item) { item.deleted = true; await item.saveTx(); }
        },
      };
    },
  };
}

