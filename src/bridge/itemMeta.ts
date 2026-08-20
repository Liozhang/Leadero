/**
 * itemMeta — pure helper to fetch paper-list metadata for Zotero items.
 *
 * Backs the hub stats "By Paper" reading breakdown (usage.getItemMeta RPC).
 * Extracted per-item resolution into an injectable helper so it is
 * unit-testable without Zotero (same pattern as itemInfo.ts).
 *
 * Year extraction reuses core/zotero/dates.extractYear; creator summary uses
 * Zotero's pre-formatted firstCreator field ("Smith et al.").
 */

import { extractYear } from "../core/zotero/dates";

/** Paper-list metadata for one item (empty strings when the field is absent). */
export interface ItemMeta {
  title: string;
  firstCreator: string;
  year: string;
  publicationTitle: string;
}

/** Minimal item surface this helper depends on. */
interface ItemLike {
  getDisplayTitle(): string;
  getField(field: string): string;
}

/** Minimal Zotero.Items surface this helper depends on. */
interface ItemsLike {
  getAsync(id: number): Promise<ItemLike | null>;
}

/** Resolve paper-list metadata for a single item; null when it does not exist. */
export async function fetchItemMeta(
  id: number,
  items: ItemsLike,
): Promise<ItemMeta | null> {
  const item = await items.getAsync(id);
  if (!item) return null;
  return {
    title: item.getDisplayTitle(),
    firstCreator: item.getField("firstCreator"),
    year: extractYear(item.getField("date")) ?? "",
    publicationTitle: item.getField("publicationTitle"),
  };
}

/**
 * Batch-resolve metadata for many items. Missing items are simply absent
 * from the result (callers fall back to `#id` labels, same as getItemNames).
 * Per-item failures are contained: one bad id never fails the batch.
 */
export async function fetchItemMetas(
  ids: number[],
  items: ItemsLike,
): Promise<Record<number, ItemMeta>> {
  const out: Record<number, ItemMeta> = {};
  for (const id of ids) {
    try {
      const meta = await fetchItemMeta(id, items);
      if (meta) out[id] = meta;
    } catch {
      // Zotero integration: deleted/corrupt item — skip, keep resolving the rest
    }
  }
  return out;
}
