export function buildUndoCollections(): Record<string, (ctx: import("./undoShared").UndoCtx) => import("./undoShared").UndoEntry | null> {
  return {
    // create-collection / delete-collection merged into `manage-collections` /
    // `trash`; move/add/remove-from-collection + set-reading-status merged into
    // `modify-items` (all in undoLibrary.ts)
  };
}
