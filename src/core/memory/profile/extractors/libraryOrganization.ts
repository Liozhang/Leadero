/**
 * Library organization extractor — pure-code quantification over the
 * Zotero user library: items, collections tree, tag frequencies, item
 * type distribution, relation edges.
 *
 * All queries are aggregate SQL; no per-item Zotero API iteration.
 */

import type { LibraryOrganizationFeatures } from "../../../../types/memory";

export interface LibraryOrganizationInput {
  itemsTotal: number;
  itemsInCollections: number;
  collections: Array<{ id: number; parentId: number | null }>;
  tagFrequencies: Array<{ name: string; count: number }>;
  itemTypeCounts: Array<{ type: string; count: number }>;
  relationEdges: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Shannon entropy (natural log) over tag frequencies. */
export function computeTagEntropy(counts: number[]): number {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total <= 0 || counts.length <= 1) return 0;
  let h = 0;
  for (const c of counts) {
    if (c <= 0) continue;
    const p = c / total;
    h -= p * Math.log(p);
  }
  return round2(h);
}

/** Deepest collection nesting level; a root collection has depth 1. */
export function computeMaxCollectionDepth(
  collections: Array<{ id: number; parentId: number | null }>,
): number {
  if (collections.length === 0) return 0;
  const childrenOf = new Map<number | null, number[]>();
  for (const c of collections) {
    const list = childrenOf.get(c.parentId) ?? [];
    list.push(c.id);
    childrenOf.set(c.parentId, list);
  }
  let maxDepth = 0;
  const stack: Array<{ id: number; depth: number }> =
    (childrenOf.get(null) ?? []).map(id => ({ id, depth: 1 }));
  const visited = new Set<number>();
  while (stack.length > 0) {
    const { id, depth } = stack.pop()!;
    if (visited.has(id)) continue; // cycle guard
    visited.add(id);
    maxDepth = Math.max(maxDepth, depth);
    for (const child of childrenOf.get(id) ?? []) {
      stack.push({ id: child, depth: depth + 1 });
    }
  }
  return maxDepth;
}

export function computeLibraryOrganization(
  input: LibraryOrganizationInput,
): LibraryOrganizationFeatures {
  const topTypes = [...input.itemTypeCounts]
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type))
    .slice(0, 5);

  return {
    sampleSize: input.itemsTotal,
    collectionCount: input.collections.length,
    maxCollectionDepth: computeMaxCollectionDepth(input.collections),
    collectionCoverage: input.itemsTotal > 0
      ? round2(input.itemsInCollections / input.itemsTotal)
      : 0,
    tagEntropy: computeTagEntropy(input.tagFrequencies.map(t => t.count)),
    distinctTags: input.tagFrequencies.length,
    itemTypeTop: topTypes,
    relationEdges: input.relationEdges,
  };
}

const NOT_DELETED_ITEM = `NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)`;

/** SQL adapter — reads only the user library (libraryID 1). */
export async function collectLibraryOrganizationInput(): Promise<LibraryOrganizationInput> {
  const input: LibraryOrganizationInput = {
    itemsTotal: 0,
    itemsInCollections: 0,
    collections: [],
    tagFrequencies: [],
    itemTypeCounts: [],
    relationEdges: 0,
  };
  const libId = (Zotero as any).Libraries?.userLibraryID ?? 1;

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT
         SUM(CASE WHEN EXISTS (SELECT 1 FROM collectionItems ci WHERE ci.itemID = i.itemID) THEN 1 ELSE 0 END) AS inCollections,
         COUNT(*) AS total
       FROM items i
       WHERE i.libraryID = ? AND i.itemTypeID NOT IN (1, 14) AND ${NOT_DELETED_ITEM}`,
      [libId],
    )) as unknown as Array<Record<string, unknown>>;
    const r = rows[0];
    if (r) {
      input.itemsTotal = Number(r.total) || 0;
      input.itemsInCollections = Number(r.inCollections) || 0;
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\libraryOrganization: " + e);
    // Library tables unreadable — features stay zeroed.
  }

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT c.collectionID AS id, c.parentCollectionID AS parentId
       FROM collections c
       WHERE c.libraryID = ? AND NOT EXISTS (SELECT 1 FROM deletedCollections dc WHERE dc.collectionID = c.collectionID)`,
      [libId],
    )) as unknown as Array<Record<string, unknown>>;
    for (const r of rows) {
      input.collections.push({
        id: Number(r.id),
        parentId: r.parentId == null ? null : Number(r.parentId),
      });
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\libraryOrganization: " + e);
    // No collections.
  }

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT t.name AS name, COUNT(it.itemID) AS count
       FROM tags t
       JOIN itemTags it ON it.tagID = t.tagID
       JOIN items i ON i.itemID = it.itemID
       WHERE i.libraryID = ? AND i.itemTypeID NOT IN (1, 14) AND ${NOT_DELETED_ITEM}
       GROUP BY t.name`,
      [libId],
    )) as unknown as Array<Record<string, unknown>>;
    for (const r of rows) {
      input.tagFrequencies.push({ name: String(r.name), count: Number(r.count) || 0 });
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\libraryOrganization: " + e);
    // No tags.
  }

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT it.typeName AS type, COUNT(*) AS count
       FROM items i
       JOIN itemTypes it ON it.itemTypeID = i.itemTypeID
       WHERE i.libraryID = ? AND i.itemTypeID NOT IN (1, 14) AND ${NOT_DELETED_ITEM}
       GROUP BY it.typeName`,
      [libId],
    )) as unknown as Array<Record<string, unknown>>;
    for (const r of rows) {
      input.itemTypeCounts.push({ type: String(r.type), count: Number(r.count) || 0 });
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\libraryOrganization: " + e);
    // Item types unreadable.
  }

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS n
       FROM itemRelations ir
       JOIN items i ON i.itemID = ir.itemID
       WHERE i.libraryID = ? AND ${NOT_DELETED_ITEM}`,
      [libId],
    )) as unknown as Array<Record<string, unknown>>;
    input.relationEdges = Number(rows[0]?.n) || 0;
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\libraryOrganization: " + e);
    // No relations.
  }

  return input;
}
