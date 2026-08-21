/**
 * Research focus extractor — pure-code quantification over collection
 * sizes, tag frequencies and leadero_item_metrics.
 *
 * JCR quartile mix carries a coverage gate: below MIN_QUARTILE_SAMPLE the
 * mix is null rather than a misleading taste signal (JIF data comes from a
 * manual JCR import and may cover a small share of the library).
 */

import type { ResearchFocusFeatures } from "../../../../types/memory";

const MIN_QUARTILE_SAMPLE = 10;
const TOP_COLLECTIONS = 5;
const TOP_TAGS = 10;

export interface ResearchFocusInput {
  itemsTotal: number;
  collectionSizes: Array<{ name: string; items: number }>;
  tagFrequencies: Array<{ name: string; count: number }>;
  metricsRows: number;
  /** jif_quartile value (case-insensitive "Q1".."Q4") → item count. */
  quartileCounts: Record<string, number>;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeResearchFocus(input: ResearchFocusInput): ResearchFocusFeatures {
  const topCollections = [...input.collectionSizes]
    .sort((a, b) => b.items - a.items || a.name.localeCompare(b.name))
    .slice(0, TOP_COLLECTIONS);
  const topTags = [...input.tagFrequencies]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, TOP_TAGS);

  const quartiles = { q1: 0, q2: 0, q3: 0, q4: 0 };
  let quartileSample = 0;
  for (const [rawKey, count] of Object.entries(input.quartileCounts)) {
    const key = rawKey.trim().toLowerCase();
    if (key === "q1") quartiles.q1 += count;
    else if (key === "q2") quartiles.q2 += count;
    else if (key === "q3") quartiles.q3 += count;
    else if (key === "q4") quartiles.q4 += count;
    else continue;
    quartileSample += count;
  }

  const quartileMix = quartileSample >= MIN_QUARTILE_SAMPLE
    ? {
        q1: round2(quartiles.q1 / quartileSample),
        q2: round2(quartiles.q2 / quartileSample),
        q3: round2(quartiles.q3 / quartileSample),
        q4: round2(quartiles.q4 / quartileSample),
      }
    : null;

  return {
    sampleSize: input.itemsTotal,
    topCollections,
    topTags,
    metricsCoverage: input.itemsTotal > 0
      ? round2(input.metricsRows / input.itemsTotal)
      : 0,
    quartileMix,
  };
}

const NOT_DELETED_ITEM = `NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)`;

/** SQL adapter — reads only the user library (libraryID 1). */
export async function collectResearchFocusInput(): Promise<ResearchFocusInput> {
  const input: ResearchFocusInput = {
    itemsTotal: 0,
    collectionSizes: [],
    tagFrequencies: [],
    metricsRows: 0,
    quartileCounts: {},
  };
  const libId = (Zotero as any).Libraries?.userLibraryID ?? 1;

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS total FROM items i
       WHERE i.libraryID = ? AND i.itemTypeID NOT IN (1, 14) AND ${NOT_DELETED_ITEM}`,
      [libId],
    )) as unknown as Array<Record<string, unknown>>;
    input.itemsTotal = Number(rows[0]?.total) || 0;
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\researchFocus: " + e);
    // Library unreadable.
  }

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT c.collectionName AS name, COUNT(*) AS items
       FROM collections c
       JOIN collectionItems ci ON ci.collectionID = c.collectionID
       JOIN items i ON i.itemID = ci.itemID
       WHERE c.libraryID = ? AND i.itemTypeID NOT IN (1, 14) AND ${NOT_DELETED_ITEM}
         AND NOT EXISTS (SELECT 1 FROM deletedCollections dc WHERE dc.collectionID = c.collectionID)
       GROUP BY c.collectionID
       ORDER BY items DESC LIMIT 20`,
      [libId],
    )) as unknown as Array<Record<string, unknown>>;
    for (const r of rows) {
      input.collectionSizes.push({ name: String(r.name), items: Number(r.items) || 0 });
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\researchFocus: " + e);
    // No collections.
  }

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT t.name AS name, COUNT(it.itemID) AS count
       FROM tags t
       JOIN itemTags it ON it.tagID = t.tagID
       JOIN items i ON i.itemID = it.itemID
       WHERE i.libraryID = ? AND i.itemTypeID NOT IN (1, 14) AND ${NOT_DELETED_ITEM}
       GROUP BY t.name
       ORDER BY count DESC LIMIT 200`,
      [libId],
    )) as unknown as Array<Record<string, unknown>>;
    for (const r of rows) {
      input.tagFrequencies.push({ name: String(r.name), count: Number(r.count) || 0 });
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\researchFocus: " + e);
    // No tags.
  }

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN jif_quartile IS NOT NULL AND jif_quartile != '' THEN 1 ELSE 0 END) AS withQuartile
       FROM leadero_item_metrics`,
    )) as unknown as Array<Record<string, unknown>>;
    const r = (rows as unknown[])[0] as Record<string, unknown> | undefined;
    input.metricsRows = Number(r?.total) || 0;
    if (r && Number(r.withQuartile) > 0) {
      const qRows = (await Zotero.DB.queryAsync(
        `SELECT jif_quartile AS q, COUNT(*) AS n
         FROM leadero_item_metrics
         WHERE jif_quartile IS NOT NULL AND jif_quartile != ''
         GROUP BY jif_quartile`,
      )) as unknown as Array<Record<string, unknown>>;
      for (const qr of qRows) {
        input.quartileCounts[String(qr.q)] = Number(qr.n) || 0;
      }
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\researchFocus: " + e);
    // Metrics table absent (JCR never imported).
  }

  return input;
}
