/**
 * Current Context Resolver
 *
 * Resolves the "current item" context from the user's active environment.
 * Used by sendMessage (prompt injection) and ToolManager (parameter auto-fill).
 *
 * Priority: reader tab → library selection → none
 * Collection info is always resolved as a supplementary field.
 * Pure synchronous — all Zotero APIs used are sync.
 */

export interface CollectionContext {
  id: number;
  name: string;
  itemCount: number;
}

export interface ResolvedContext {
  primaryItemId?: number;
  selectedItemIds: number[];
  collection?: CollectionContext;
  source: "reader" | "selection" | "none";
}

function tryGetCollection(): CollectionContext | undefined {
  try {
    const pane = Zotero.getActiveZoteroPane?.();
    if (pane && typeof pane.getSelectedCollection === "function") {
      const col = pane.getSelectedCollection();
      if (col) {
        return {
          id: col.id,
          name: col.name,
          itemCount: col.getChildItems?.()?.length ?? 0,
        };
      }
    }
  } catch (e) {
    Zotero.debug("[Leadero] CurrentContextResolver: " + e);
    // Collection info is supplementary
  }
  return undefined;
}

/**
 * Resolve the current item context from the active Zotero environment.
 * Checks (in order):
 *   1. PDF reader tab — if a PDF is open in the active tab
 *   2. Library selection — if items are selected in the library pane
 *   3. Returns empty context (session-level itemId is handled separately by sendMessage)
 * Collection info is always attached when available.
 */
export function resolve(): ResolvedContext {
  let result: ResolvedContext = { selectedItemIds: [], source: "none" };

  // Priority 1: Active PDF reader tab
  try {
    const Reader = (Zotero as any).Reader;
    const tabID = (Zotero as any).Tabs?.selectedID;
    if (Reader && tabID && typeof Reader.getByTabID === "function") {
      const reader = Reader.getByTabID(tabID);
      if (reader?.itemID) {
        result = {
          primaryItemId: reader.itemID,
          selectedItemIds: [reader.itemID],
          source: "reader",
        };
      }
    }
  } catch (e) {
    Zotero.debug("[Leadero] CurrentContextResolver: " + e);
    // Reader API may be unavailable
  }

  // Priority 2: Library selection
  if (result.source === "none") {
    try {
      const pane = Zotero.getActiveZoteroPane?.();
      if (pane && typeof pane.getSelectedItems === "function") {
        const selected = pane.getSelectedItems();
        if (selected && selected.length > 0) {
          const ids = selected.map((item: any) => item.id).filter((id: any) => typeof id === "number");
          if (ids.length > 0) {
            result = {
              primaryItemId: ids[0],
              selectedItemIds: ids,
              source: "selection",
            };
          }
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] CurrentContextResolver: " + e);
      // Pane may not be available (e.g., reader-only mode)
    }
  }

  // Always enrich with collection info when available
  result.collection = tryGetCollection();

  return result;
}
