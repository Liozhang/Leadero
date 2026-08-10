/**
 * itemInfo — pure helper to fetch lightweight metadata for a Zotero item.
 *
 * Extracted from LeaderoAPI.zotero.getItemInfo so the logic is unit-testable
 * without importing the entire LeaderoAPI (which pulls in chatHistoryStore,
 * SoulManager, and other Zotero-bound modules).
 *
 * Used by useSessionManager.handleCopyMessage to resolve [[itemId:N]] markers
 * into readable (Author, Year) citations.
 */

/** Minimal item surface this helper depends on. */
interface ItemLike {
  getDisplayTitle(): string;
  getField(field: string): string;
}

/** Minimal Zotero.Items surface this helper depends on. */
interface ItemsLike {
  getAsync(id: number): Promise<ItemLike | null>;
}

/**
 * Resolve title / firstCreator / date for a single item ID.
 *
 * @param id   Zotero item ID
 * @param items  injectable Zotero.Items surface (for testability)
 * @returns null when the item does not exist
 */
export async function fetchItemInfo(
  id: number,
  items: ItemsLike,
): Promise<{ title: string; firstCreator: string; date: string } | null> {
  const item = await items.getAsync(id);
  if (!item) return null;
  return {
    title: item.getDisplayTitle(),
    firstCreator: item.getField("firstCreator"),
    date: item.getField("date"),
  };
}
