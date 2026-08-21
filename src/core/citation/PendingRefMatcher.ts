/**
 * PendingRefMatcher — Debounced matcher for new library items against pending references.
 *
 * When a new item is added to the Zotero library, this module checks whether
 * its DOI matches any pending references. Matched entries get dc:relation
 * (Zotero native Related) links and are removed from the pending store.
 *
 * Performance:
 * - DOI exact match only (B-tree indexed), no title fuzzy match
 * - Debounced 500ms to batch bulk imports (e.g., BibTeX)
 * - Fire-and-forget: errors don't block the notifier callback
 *
 * @module core/citation/PendingRefMatcher
 */

import pendingRefStore from "./PendingRefStore";

// ── Debounce state ─────────────────────────────────────────────

let _timer: ReturnType<typeof setTimeout> | null = null;
let _pendingItemIds: number[] = [];

/**
 * Called from Zotero.Notifier item-add callback.
 * Collects item IDs and processes them after 500ms of silence.
 */
export function onItemsAdded(itemIds: number[]): void {
  _pendingItemIds.push(...itemIds);
  if (_timer) clearTimeout(_timer);
  _timer = setTimeout(() => {
    const batch = _pendingItemIds;
    _pendingItemIds = [];
    _timer = null;
    processBatch(batch);
  }, 500);
}

/**
 * Process a batch of newly added items against pending references.
 */
async function processBatch(itemIds: number[]): Promise<void> {
  if (itemIds.length === 0) return;

  try {
    // Collect DOIs from new regular items
    const doiToItemId = new Map<string, number>();
    for (const id of itemIds) {
      const item = await Zotero.Items.getAsync(id);
      if (!item || !item.isRegularItem?.()) continue;
      const doi = (item.getField("DOI") || "").trim().toLowerCase();
      if (doi) {
        doiToItemId.set(doi, id);
      }
    }

    if (doiToItemId.size === 0) return;

    // Batch query pending refs by DOI
    const dois = [...doiToItemId.keys()];
    const matches = await pendingRefStore.matchByDOIs(dois);
    if (matches.size === 0) return;

    // Process matches: create dc:relation + delete pending entries
    const idsToDelete: number[] = [];

    for (const [doi, pendingRows] of matches) {
      const newItemId = doiToItemId.get(doi);
      if (!newItemId) continue;

      const newItem = Zotero.Items.get(newItemId);
      if (!newItem) continue;

      for (const row of pendingRows) {
        const sourceItem = Zotero.Items.get(row.source_item_id);
        if (!sourceItem) continue;

        // Skip if already related
        const relatedKeys = sourceItem.relatedItems || [];
        if (relatedKeys.includes(newItem.key)) continue;

        // Create dc:relation (Zotero native Related)
        try {
          await Zotero.DB.executeTransaction(async () => {
            sourceItem.addRelatedItem(newItem);
            await sourceItem.save();
          });
        } catch (e) {
          Zotero.debug(`[Leadero] PendingRefMatcher: failed to relate ${row.source_item_id} → ${newItemId}: ${e}`);
          continue;
        }

        // Also create leadero:cites / leadero:cited-by relations
        try {
          const { default: relationManager } = await import("../relations/RelationManager");
          const { RelationType } = await import("../relations/RelationManager");
          await relationManager.addRelation(
            row.source_item_id, newItemId, RelationType.LEADERO_CITES,
            { confidence: 1.0, source: "ai", reason: "Pending ref auto-matched by DOI" },
          );
          await relationManager.addRelation(
            newItemId, row.source_item_id, RelationType.LEADERO_CITED_BY,
            { confidence: 1.0, source: "ai", reason: "Pending ref auto-matched by DOI (reverse)" },
          );
        } catch (e) {
          Zotero.debug(`[Leadero] PendingRefMatcher: failed to add leadero relations: ${e}`);
        }

        idsToDelete.push(row.id);
      }
    }

    // Delete matched pending entries
    if (idsToDelete.length > 0) {
      await pendingRefStore.deleteMatched(idsToDelete);
    }
  } catch (e) {
    Zotero.debug(`[Leadero] PendingRefMatcher.processBatch error: ${e}`);
  }
}

/**
 * Manual trigger: scan pending refs by title fuzzy match for a specific item.
 * Call from resolve/relink actions, NOT from event callbacks.
 */
export async function matchByTitleForItem(itemId: number): Promise<number> {
  const item = Zotero.Items.get(itemId);
  if (!item) return 0;

  const title = (item.getField("title") || "").trim();
  if (!title) return 0;

  const matches = await pendingRefStore.matchByTitle(title, 0.6);
  if (matches.length === 0) return 0;

  const idsToDelete: number[] = [];
  for (const row of matches) {
    const sourceItem = Zotero.Items.get(row.source_item_id);
    if (!sourceItem) continue;

    const relatedKeys = sourceItem.relatedItems || [];
    if (relatedKeys.includes(item.key)) continue;

    try {
      await Zotero.DB.executeTransaction(async () => {
        sourceItem.addRelatedItem(item);
        await sourceItem.save();
      });
      idsToDelete.push(row.id);
    } catch (e) {       Zotero.debug("[Leadero] PendingRefMatcher: " + e);  /* skip */ }
  }

  if (idsToDelete.length > 0) {
    await pendingRefStore.deleteMatched(idsToDelete);
  }
  return idsToDelete.length;
}
