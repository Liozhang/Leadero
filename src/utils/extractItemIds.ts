/**
 * Extract all Zotero itemIds from [[itemId:N]] citation patterns.
 * Shared utility — replaces duplicated regex+loop across codebase.
 *
 * Returns deduped ids in first-seen order. Empty/whitespace input → [].
 */
const ITEM_ID_PATTERN = /\[\[itemId:(\d+)\]\]/g;

export function extractItemIds(content: string): number[] {
  if (!content) return [];
  const ids: number[] = [];
  let match: RegExpExecArray | null;
  ITEM_ID_PATTERN.lastIndex = 0;
  while ((match = ITEM_ID_PATTERN.exec(content)) !== null) {
    const id = parseInt(match[1], 10);
    if (id > 0 && !ids.includes(id)) ids.push(id);
  }
  return ids;
}
