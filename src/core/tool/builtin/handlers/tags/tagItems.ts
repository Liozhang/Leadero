/**
 * Resolve items by tag NAME.
 *
 * Why this exists: `Zotero.Items.getByTag(name)` was used before, but that
 * method does not exist in Zotero (never has). The real primitives are
 * `Zotero.Tags.getID(name)` → tagID|false (tags.js:86) and
 * `Zotero.Tags.getTagItems(libraryID, tagID)` → Promise<itemIDs[]>
 * (tags.js:213). Tags are per-library, so a name can map to different tagIDs
 * in the user library and each group library — collect across ALL libraries
 * to avoid silently missing items (the same hazard as Zotero.Tags.rename,
 * which operates on a single library).
 */

/** Get the IDs of all items (all libraries) carrying the given tag name. */
export async function getItemIdsByTagName(tagName: string): Promise<number[]> {
  // Bare ambient `Zotero` (not `(globalThis as any).Zotero`) — matches every
  // other handler in this tree and resolves correctly under vitest's module
  // runner, where the SSR-wrapped globalThis differs from the test context.
  const Z: any = Zotero;
  const tagID = Z.Tags.getID(tagName);
  if (!tagID) return [];

  const ids: number[] = [];
  for (const lib of Z.Libraries.getAll()) {
    const libIds = await Z.Tags.getTagItems(lib.libraryID, tagID);
    if (Array.isArray(libIds)) ids.push(...libIds);
  }
  return ids;
}
