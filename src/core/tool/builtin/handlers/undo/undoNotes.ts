export function buildUndoNotes(): Record<string, (ctx: import("./undoShared").UndoCtx) => import("./undoShared").UndoEntry | null> {
  return {
    "replace-note-content": (ctx) => {
      const originalContent = ctx.preState;
      if (originalContent === null) return null;
      return {
        description: "Update note",
        revert: async () => {
          const n = await Zotero.Items.getAsync(ctx.args.noteId);
          if (n) { n.setNote(originalContent); await n.saveTx(); }
        },
      };
    },
    "append-to-note": (ctx) => buildNoteRevert(ctx, "Append to note"),
    "replace-in-note": (ctx) => buildNoteRevert(ctx, "Replace in note"),
    "insert-at-heading": (ctx) => buildNoteRevert(ctx, "Insert at heading"),
    "add-citation-to-note": (ctx) => buildNoteRevert(ctx, "Append to note"),

    "delete-note": (ctx) => {
      const noteId = ctx.args.noteId;
      return {
        description: "Delete note",
        revert: async () => {
          const note = await Zotero.Items.getAsync(noteId);
          if (note) { note.deleted = false; await note.saveTx(); }
        },
      };
    },

    "create-note": (ctx) => buildDeleteCreatedItem(ctx, "Create note"),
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

function buildNoteRevert(ctx: import("./undoShared").UndoCtx, label: string): import("./undoShared").UndoEntry | null {
  const originalContent = ctx.preState || "";
  return {
    description: label,
    revert: async () => {
      const n = await Zotero.Items.getAsync(ctx.args.noteId);
      if (n) { n.setNote(originalContent); await n.saveTx(); }
    },
  };
}

function buildDeleteCreatedItem(ctx: import("./undoShared").UndoCtx, label: string): import("./undoShared").UndoEntry | null {
  const noteId = ctx.result?.id;
  if (!noteId) return null;
  return {
    description: label,
    revert: async () => {
      const item = await Zotero.Items.getAsync(noteId);
      if (item) { item.deleted = true; await item.saveTx(); }
    },
  };
}
