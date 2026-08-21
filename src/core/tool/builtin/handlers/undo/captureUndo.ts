/**
 * Undo support — revert-action builder.
 *
 * Called by ToolManager AFTER a write-tool executes, with `(toolName, args,
 * result, preState)`. Returns either:
 *   - null           → operation is not reversible (or nothing to undo)
 *   - { description, revert } → ToolManager pushes this onto the undo stack
 *
 * `revert` MUST be idempotent and defensive: best-effort restores that swallow
 * per-item errors so a single failure does not abort the whole revert.
 *
 * Arms are split into domain modules below and merged into a single lookup.
 */

import { buildUndoItems } from "./undoItems";
import { buildUndoNotes } from "./undoNotes";
import { buildUndoCollections } from "./undoCollections";
import { buildUndoAnnotations } from "./undoAnnotations";
import { buildUndoBatch } from "./undoBatch";
import { buildUndoScheduling } from "./undoScheduling";
import { buildUndoMemory } from "./undoMemory";
import { buildUndoMisc } from "./undoMisc";
import { buildUndoLibrary } from "./undoLibrary";
import type { UndoBuilder } from "./undoShared";

const UNDO_BUILDERS: Record<string, UndoBuilder> = {
  ...buildUndoItems(),
  ...buildUndoNotes(),
  ...buildUndoCollections(),
  ...buildUndoAnnotations(),
  ...buildUndoBatch(),
  ...buildUndoScheduling(),
  ...buildUndoMemory(),
  ...buildUndoMisc(),
  ...buildUndoLibrary(),
};

export async function captureUndo(
  toolName: string,
  args: any,
  result: any,
  preState: any,
): Promise<{ description: string; revert: () => Promise<void> } | null> {
  try {
    const builder = UNDO_BUILDERS[toolName];
    if (!builder) return null;
    return builder({ toolName, args, result, preState });
  } catch (e) {
    Zotero.debug("[Leadero] " + e);
    return null;
  }
}
