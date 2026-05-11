/**
 * Current Context Resolver
 *
 * Resolves the "current item" context from the user's active environment.
 * Used by sendMessage (prompt injection) and SkillManager (parameter auto-fill).
 *
 * Priority: reader tab → library selection → none
 * Pure synchronous — all Zotero APIs used are sync.
 */

export interface ResolvedContext {
  primaryItemId?: number;
  selectedItemIds: number[];
  source: "reader" | "selection" | "none";
}

/**
 * Resolve the current item context from the active Zotero environment.
 * Checks (in order):
 *   1. PDF reader tab — if a PDF is open in the active tab
 *   2. Library selection — if items are selected in the library pane
 *   3. Returns empty context (session-level itemId is handled separately by sendMessage)
 */
export function resolve(): ResolvedContext {
  // Priority 1: Active PDF reader tab
  try {
    const Reader = (Zotero as any).Reader;
    const tabID = (Zotero as any).Tabs?.selectedID;
    if (Reader && tabID && typeof Reader.getByTabID === "function") {
      const reader = Reader.getByTabID(tabID);
      if (reader?.itemID) {
        return {
          primaryItemId: reader.itemID,
          selectedItemIds: [reader.itemID],
          source: "reader",
        };
      }
    }
  } catch {
    // Reader API may be unavailable
  }

  // Priority 2: Library selection
  try {
    const pane = Zotero.getActiveZoteroPane?.();
    if (pane && typeof pane.getSelectedItems === "function") {
      const selected = pane.getSelectedItems();
      if (selected && selected.length > 0) {
        const ids = selected.map((item: any) => item.id).filter((id: any) => typeof id === "number");
        if (ids.length > 0) {
          return {
            primaryItemId: ids[0],
            selectedItemIds: ids,
            source: "selection",
          };
        }
      }
    }
  } catch {
    // Pane may not be available (e.g., reader-only mode)
  }

  return { selectedItemIds: [], source: "none" };
}
