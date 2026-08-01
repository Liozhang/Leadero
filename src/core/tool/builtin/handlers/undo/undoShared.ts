/** Shared types and helpers for undo modules. */

/** Max items per Zotero.DB.executeTransaction to avoid transaction timeouts. */
export const TX_CHUNK = 50;

export type UndoEntry = { description: string; revert: () => Promise<void> };

export type UndoCtx = {
  toolName: string;
  args: any;
  result: any;
  preState: any;
};

export type UndoBuilder = (ctx: UndoCtx) => UndoEntry | null;
