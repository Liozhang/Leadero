/**
 * BrainQueryStore - Query and batch operations for Academic Brain
 *
 * Manages processing logs, collection statistics, batch queries,
 * and cleanup operations for the Academic Brain knowledge base.
 */

import { SAFE_BATCH_SIZE as BATCH_SIZE } from "../../utils/constants";

export class BrainQueryStore {
  // ─── Processing Log ──────────────────────────────────────────────

  async logProcessing(
    itemId: number | null,
    sourceType: string,
    conceptsExtracted: number,
    relationsExtracted: number,
    tokensUsed: number,
    status: "success" | "partial" | "failed" = "success",
    errorMessage?: string,
  ): Promise<void> {
    try {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_knowledge_processing_log (item_id, source_type, concepts_extracted, relations_extracted, tokens_used, status, error_message, processed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(item_id, source_type) DO UPDATE SET
           concepts_extracted = excluded.concepts_extracted,
           relations_extracted = excluded.relations_extracted,
           tokens_used = excluded.tokens_used,
           status = excluded.status,
           error_message = excluded.error_message,
           processed_at = excluded.processed_at`,
        [
          itemId,
          sourceType,
          conceptsExtracted,
          relationsExtracted,
          tokensUsed,
          status,
          errorMessage ?? null,
          Date.now(),
        ],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] AcademicBrainStore.logProcessing failed: ${e}`);
    }
  }

  async isProcessed(itemId: number, sourceType: string): Promise<boolean> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT id FROM leadero_knowledge_processing_log WHERE item_id = ? AND source_type = ? AND status = 'success'`,
        [itemId, sourceType],
      );
      return (rows?.length ?? 0) > 0;
    } catch (_e) {
      return false;
    }
  }

  // ─── Batch Queries ───────────────────────────────────────────────

  /**
   * Get all successfully processed item IDs (no filter).
   */
  async getAllProcessedItemIds(): Promise<number[]> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT DISTINCT item_id FROM leadero_knowledge_processing_log WHERE status = 'success' ORDER BY item_id`,
      );
      return (rows || []).map((r: any) => r.item_id as number);
    } catch (e) {
      Zotero.debug("[Leadero] BrainQueryStore.getAllProcessedItemIds failed: " + e);
      // Zotero integration: best-effort read from processing_log; empty on DB failure
      return [];
    }
  }

  async getProcessedItemIds(
    itemIds: number[],
    sourceType?: string,
  ): Promise<Set<number>> {
    const result = new Set<number>();
    if (itemIds.length === 0) return result;

    try {
      for (let i = 0; i < itemIds.length; i += BATCH_SIZE) {
        const batch = itemIds.slice(i, i + BATCH_SIZE);
        const placeholders = batch.map(() => "?").join(",");
        const params: (number | string)[] = [...batch];
        const sourceFilter = sourceType ? " AND source_type = ?" : "";
        if (sourceType) params.push(sourceType);
        const rows = await Zotero.DB.queryAsync(
          `SELECT DISTINCT item_id FROM leadero_knowledge_processing_log WHERE status = 'success' AND item_id IN (${placeholders})${sourceFilter}`,
          params,
        );
        for (const row of rows || []) {
          result.add(row.item_id as number);
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] BrainQueryStore.getProcessedItemIds failed: " + e);
      // Zotero integration: best-effort read from processing_log; partial results on DB failure
    }

    return result;
  }

  /**
   * Get extraction stats for a specific collection.
   */
  async getCollectionStats(
    collectionId: number,
  ): Promise<{ total: number; processed: number; unprocessed: number }> {
    try {
      const collection = await Zotero.Collections.getAsync(collectionId);
      if (!collection) return { total: 0, processed: 0, unprocessed: 0 };

      const childItems = collection.getChildItems();
      // Only count regular items (papers), skip attachments/annotations/notes
      const paperIds = childItems
        .filter(
          (item: any) =>
            !item.isAttachment() && !item.isAnnotation() && !item.isNote(),
        )
        .map((item: any) => item.id);

      const processedIds = await this.getProcessedItemIds(paperIds);

      return {
        total: paperIds.length,
        processed: processedIds.size,
        unprocessed: paperIds.length - processedIds.size,
      };
    } catch (e) {
      Zotero.debug("[Leadero] BrainQueryStore.getCollectionStats failed: " + e);
      return { total: 0, processed: 0, unprocessed: 0 };
    }
  }

  /**
   * Batch version: get stats for multiple collections in one pass.
   * Collects all paper IDs, runs a single getProcessedItemIds call, then distributes results.
   */
  async getBatchCollectionStats(
    collections: Array<{
      id: number;
      name: string;
      itemCount: number;
      parentId: number | null;
    }>,
  ): Promise<
    Map<number, { total: number; processed: number; unprocessed: number }>
  > {
    const result = new Map<
      number,
      { total: number; processed: number; unprocessed: number }
    >();
    if (collections.length === 0) return result;

    try {
      // Collect paper IDs per collection
      const collPaperIds = new Map<number, number[]>();
      const allPaperIds: number[] = [];

      for (const c of collections) {
        const zoteroCol = await Zotero.Collections.getAsync(c.id);
        if (!zoteroCol) {
          collPaperIds.set(c.id, []);
          continue;
        }
        const childItems = zoteroCol.getChildItems();
        const paperIds = childItems
          .filter(
            (item: any) =>
              !item.isAttachment() && !item.isAnnotation() && !item.isNote(),
          )
          .map((item: any) => item.id);
        collPaperIds.set(c.id, paperIds);
        allPaperIds.push(...paperIds);
      }

      // Single batch query for all paper IDs
      const processedIds = await this.getProcessedItemIds(allPaperIds);

      // Distribute results
      for (const [colId, paperIds] of collPaperIds) {
        const total = paperIds.length;
        let processed = 0;
        for (const pid of paperIds) {
          if (processedIds.has(pid)) processed++;
        }
        result.set(colId, { total, processed, unprocessed: total - processed });
      }
    } catch (e) {
      Zotero.debug("[Leadero] BrainQueryStore.getBatchCollectionStats failed: " + e);
      // Zotero integration: best-effort batch stats; zeroed on DB/collection failure
      for (const c of collections) {
        result.set(c.id, { total: 0, processed: 0, unprocessed: 0 });
      }
    }

    return result;
  }

  /**
   * Get all collection item IDs for a given collection, filtering to papers only.
   */
  async getCollectionPaperIds(collectionId: number): Promise<number[]> {
    try {
      const collection = await Zotero.Collections.getAsync(collectionId);
      if (!collection) return [];
      return collection
        .getChildItems()
        .filter(
          (item: any) =>
            !item.isAttachment() && !item.isAnnotation() && !item.isNote(),
        )
        .map((item: any) => item.id);
    } catch (e) {
      Zotero.debug("[Leadero] BrainQueryStore.getCollectionPaperIds failed: " + e);
      // Zotero integration: collection enumeration failure returns empty
      return [];
    }
  }

  async getAllLibraryPaperIds(): Promise<number[]> {
    try {
      // Use lightweight SQL query first — avoids loading all item objects into memory.
      // Zotero 7 itemTypes: 14=attachment, 1=note, 42=annotation
      const EXCLUDED_ITEM_TYPE_IDS = [14, 1, 42];
      const rows = await Zotero.DB.queryAsync(
        `SELECT itemID FROM items WHERE libraryID = ? AND itemTypeID NOT IN (${EXCLUDED_ITEM_TYPE_IDS.join(",")})`,
        [Zotero.Libraries.userLibraryID],
      );
      if (rows && rows.length > 0) {
        return rows.map((r: any) => r.itemID);
      }
      // Fallback: use Zotero API filtering (full load, but handles edge cases)
      const items = await Zotero.Items.getAll(
        Zotero.Libraries.userLibraryID,
      ).catch((): null => null);
      if (items) {
        return items
          .filter(
            (item: any) =>
              !item.isAttachment() && !item.isAnnotation() && !item.isNote(),
          )
          .map((item: any) => item.id);
      }
      return [];
    } catch (e) {
      Zotero.debug("[Leadero] BrainQueryStore.getAllLibraryPaperIds failed: " + e);
      // Zotero integration: full-library enumeration failure returns empty
      return [];
    }
  }

  // ─── Cleanup ──────────────────────────────────────────────────────

  /**
   * Remove processing_log entries where status='success' but concepts_extracted=0.
   * These are stale records from previous empty extractions that would block re-extraction.
   */
  async cleanupEmptyProcessingLogs(itemIds: number[]): Promise<void> {
    if (itemIds.length === 0) return;
    try {
      for (let i = 0; i < itemIds.length; i += BATCH_SIZE) {
        const batch = itemIds.slice(i, i + BATCH_SIZE);
        const placeholders = batch.map(() => "?").join(",");
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_knowledge_processing_log WHERE status = 'success' AND concepts_extracted = 0 AND item_id IN (${placeholders})`,
          batch,
        );
      }
    } catch (e) {
      Zotero.debug("[Leadero] BrainQueryStore.cleanupEmptyProcessingLogs failed: " + e);
      /* best effort */
    }
  }

  /**
   * Clean up data associated with the given item IDs:
   * 1. Delete processing_log entries for these items
   * 2. Remove these item IDs from knowledge.source_item_ids JSON arrays
   *    (concepts are shared across items — only remove the link, not the concept)
   */
  async cleanupForItems(itemIds: number[]): Promise<void> {
    if (itemIds.length === 0) return;
    try {
      // 1. Delete processing_log entries
      for (let i = 0; i < itemIds.length; i += BATCH_SIZE) {
        const batch = itemIds.slice(i, i + BATCH_SIZE);
        const placeholders = batch.map(() => "?").join(",");
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_knowledge_processing_log WHERE item_id IN (${placeholders})`,
          batch,
        );
      }

      // 2. Remove item IDs from source_item_ids JSON arrays
      // Fetch all rows that have any source_item_ids and filter in application layer
      // (avoids LIKE '%id%' false positives)
      const allRows: any[] = await Zotero.DB.queryAsync(
        `SELECT id, source_item_ids FROM leadero_academic_knowledge WHERE source_item_ids IS NOT NULL`,
      );
      if (allRows && allRows.length > 0) {
        const idSet = new Set(itemIds);
        const updates: Array<{ id: number; newValue: string | null }> = [];
        for (const row of allRows) {
          try {
            let ids: number[] = row.source_item_ids
              ? JSON.parse(row.source_item_ids)
              : [];
            const before = ids.length;
            ids = ids.filter((id: number) => !idSet.has(id));
            if (ids.length !== before) {
              updates.push({
                id: row.id,
                newValue: ids.length > 0 ? JSON.stringify(ids) : null,
              });
            }
          } catch (e) {
            Zotero.debug("[Leadero] BrainQueryStore.cleanupForItems: source_item_ids JSON parse failed (id=" + row.id + "): " + e);
            /* corrupted JSON — skip */
          }
        }

        if (updates.length > 0) {
          await Zotero.DB.executeTransaction(async () => {
            for (const u of updates) {
              await Zotero.DB.queryAsync(
                `UPDATE leadero_academic_knowledge SET source_item_ids = ? WHERE id = ?`,
                [u.newValue, u.id],
              );
            }
          });
        }
      }
    } catch (e) {
      Zotero.debug(`[Leadero] AcademicBrainStore.cleanupForItems failed: ${e}`);
    }
  }
}
