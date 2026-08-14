import { TX_CHUNK } from "./undoShared";

export function buildUndoBatch(): Record<string, (ctx: import("./undoShared").UndoCtx) => import("./undoShared").UndoEntry | null> {
  return {
    // batch-update-item-fields / batch-replace-field / batch-normalize-metadata /
    // batch-format-creators merged into `modify-items` (undoLibrary.ts)

    // attachment rename/relink reverts merged into `manage-attachments` (undoLibrary.ts)
  };
}
