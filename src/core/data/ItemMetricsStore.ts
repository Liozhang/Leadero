/**
 * ItemMetricsStore — Query API for cached bibliometric item metrics.
 *
 * Provides get/set/batchGet for leadero_item_metrics table.
 * Used by ItemMetricsTracker (write) and item tree columns (read).
 *
 * @module core/data/ItemMetricsStore
 */

import { queryPlain } from "./queryPlain";

export interface ItemMetrics {
  itemId: number;
  jif: number | null;
  jifQuartile: string | null;
  cassQuartile: number | null;
  cassCategory: string | null;
  cassCategoryEn: string | null;
  cassIsTop: boolean;
  isWarning: boolean;
  warningLevel: string | null;
  warningYear: number | null;
  citationCount: number | null;
  citationSource: string | null;
  citationPrevCount: number | null;
  citationStagnantSince: number | null;
  citationTrackingStopped: boolean;
  lastUpdated: number;
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
  return chunks;
}

class ItemMetricsStore {
  /**
   * Get cached metrics for a single item.
   */
  async get(itemId: number): Promise<ItemMetrics | null> {
    try {
      const rows = await queryPlain(
        `SELECT * FROM leadero_item_metrics WHERE item_id = ?`,
        [itemId],
      );
      if (!rows?.[0]) return null;
      return rowToMetrics(rows[0]);
    } catch (e) {
      Zotero.debug("[Leadero] ItemMetricsStore: " + e);
      return null;
    }
  }

  /**
   * Batch get metrics for multiple items. Used by column dataProvider fallback.
   */
  async batchGet(itemIds: number[]): Promise<Map<number, ItemMetrics>> {
    const result = new Map<number, ItemMetrics>();
    if (itemIds.length === 0) return result;

    try {
      for (const batch of chunkArray(itemIds, 900)) {
        const placeholders = batch.map(() => '?').join(',');
        const rows = await queryPlain(
          `SELECT * FROM leadero_item_metrics WHERE item_id IN (${placeholders})`,
          batch,
        );
        for (const row of rows) {
          const m = rowToMetrics(row);
          result.set(m.itemId, m);
        }
      }
    } catch (e) {       Zotero.debug("[Leadero] ItemMetricsStore: " + e);  /* return partial map */ }

    return result;
  }

  /**
   * Upsert metrics for an item. Uses INSERT OR REPLACE.
   */
  async set(
    itemId: number,
    data: {
      jif?: number | null;
      jifQuartile?: string | null;
      cassQuartile?: number | null;
      cassCategory?: string | null;
      cassCategoryEn?: string | null;
      cassIsTop?: boolean;
      isWarning?: boolean;
      warningLevel?: string | null;
      warningYear?: number | null;
      citationCount?: number | null;
      citationSource?: string | null;
    }
  ): Promise<void> {
    try {
      await Zotero.DB.executeTransaction(async () => {
        await Zotero.DB.queryAsync(
          `INSERT OR REPLACE INTO leadero_item_metrics
           (item_id, jif, jif_quartile, cass_quartile, cass_category, cass_category_en, cass_is_top, is_warning, warning_level, warning_year, citation_count, citation_source, last_updated)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            itemId,
            data.jif ?? null,
            data.jifQuartile ?? null,
            data.cassQuartile ?? null,
            data.cassCategory ?? null,
            data.cassCategoryEn ?? null,
            data.cassIsTop ? 1 : 0,
            data.isWarning ? 1 : 0,
            data.warningLevel ?? null,
            data.warningYear ?? null,
            data.citationCount ?? null,
            data.citationSource ?? null,
            Date.now(),
          ],
        );
      });
    } catch (e) {
      Zotero.debug("[Leadero] ItemMetricsStore.set error: " + e);
    }
  }

  /**
   * Delete metrics for an item (called when item is deleted from library).
   */
  async delete(itemId: number): Promise<void> {
    try {
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_item_metrics WHERE item_id = ?`,
        [itemId],
      );
    } catch (e) {       Zotero.debug("[Leadero] ItemMetricsStore: " + e);  /* ignore */ }
  }

  /**
   * Get item IDs that don't have cached metrics yet.
   * Used for backfill on startup.
   */
  async findUncached(itemIds: number[]): Promise<number[]> {
    if (itemIds.length === 0) return [];

    try {
      const cachedSet = new Set<number>();
      for (const batch of chunkArray(itemIds, 900)) {
        const placeholders = batch.map(() => '?').join(',');
        const cached = await queryPlain(
          `SELECT item_id FROM leadero_item_metrics WHERE item_id IN (${placeholders})`,
          batch,
        );
        for (const r of cached) cachedSet.add(r.item_id);
      }
      return itemIds.filter(id => !cachedSet.has(id));
    } catch (e) {
      Zotero.debug("[Leadero] ItemMetricsStore: " + e);
      return itemIds;
    }
  }
}

export function rowToMetrics(row: any): ItemMetrics {
  return {
    itemId: row.item_id,
    jif: row.jif,
    jifQuartile: row.jif_quartile,
    cassQuartile: row.cass_quartile ?? null,
    cassCategory: row.cass_category ?? null,
    cassCategoryEn: row.cass_category_en ?? null,
    cassIsTop: row.cass_is_top === 1,
    isWarning: row.is_warning === 1,
    warningLevel: row.warning_level ?? null,
    warningYear: row.warning_year ?? null,
    citationCount: row.citation_count,
    citationSource: row.citation_source,
    citationPrevCount: row.citation_prev_count ?? null,
    citationStagnantSince: row.citation_stagnant_since ?? null,
    citationTrackingStopped: row.citation_tracking_stopped === 1,
    lastUpdated: row.last_updated,
  };
}

export default new ItemMetricsStore();