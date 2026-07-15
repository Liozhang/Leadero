/**
 * EmbeddingStore - SQLite-based vector embedding storage
 *
 * Dedicated storage for text embeddings, replacing the AICache-based approach.
 * Stores embeddings as BLOB (Float32Array) for compact storage and fast retrieval.
 *
 * @module core/search/EmbeddingStore
 */

export interface EmbeddingEntry {
  itemId: number;
  itemType: string;
  embedding: Float32Array;
  model: string;
  dimension: number;
  searchText?: string;
  createdAt: number;
  updatedAt: number;
}

export interface EmbeddingStats {
  total: number;
  byModel: Record<string, number>;
}

import { SAFE_BATCH_SIZE } from "../../utils/constants";

class EmbeddingStore {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      await Zotero.DB.executeTransaction(async () => {
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_embeddings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id INTEGER NOT NULL,
            item_type TEXT NOT NULL DEFAULT 'item',
            embedding BLOB NOT NULL,
            model TEXT NOT NULL,
            dimension INTEGER NOT NULL,
            search_text TEXT,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            UNIQUE(item_id, model)
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_embeddings_model
          ON leadero_embeddings(model)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_embeddings_item
          ON leadero_embeddings(item_id)
        `);
      });

      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] EmbeddingStore initialize error: " + e);
      throw e;
    }
  }

  private float32ToBlob(vector: number[]): Uint8Array {
    const float32 = new Float32Array(vector);
    return new Uint8Array(float32.buffer);
  }

  private blobToFloat32(blob: any): Float32Array {
    const uint8 = blob instanceof Uint8Array ? blob : new Uint8Array(blob);
    return new Float32Array(uint8.buffer);
  }

  async storeEmbedding(
    itemId: number,
    embedding: number[],
    model: string,
    searchText?: string,
    itemType: string = 'item',
  ): Promise<void> {
    const now = Date.now();
    const blob = this.float32ToBlob(embedding);

    try {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_embeddings (item_id, item_type, embedding, model, dimension, search_text, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(item_id, model) DO UPDATE SET
           embedding = excluded.embedding,
           dimension = excluded.dimension,
           search_text = excluded.search_text,
           updated_at = excluded.updated_at`,
        [itemId, itemType, blob, model, embedding.length, searchText ?? null, now, now],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] EmbeddingStore.storeEmbedding failed for item ${itemId}: ${e}`);
      throw e;
    }
  }

  async getEmbedding(itemId: number, model: string): Promise<Float32Array | null> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT embedding FROM leadero_embeddings WHERE item_id = ? AND model = ?`,
        [itemId, model],
      );

      if (rows && rows.length > 0) {
        return this.blobToFloat32(rows[0].embedding);
      }
      return null;
    } catch (e) {
      Zotero.debug(`[Leadero] EmbeddingStore.getEmbedding failed for item ${itemId}: ${e}`);
      throw e;
    }
  }

  /**
   * Fetch a cached note embedding (item_type='note'). Returns null on miss so
   * callers can fall back to live inference and persist the result.
   */
  async getNoteEmbedding(noteId: number, model: string): Promise<Float32Array | null> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT embedding FROM leadero_embeddings WHERE item_id = ? AND item_type = 'note' AND model = ?`,
        [noteId, model],
      );
      if (rows && rows.length > 0) {
        return this.blobToFloat32(rows[0].embedding);
      }
      return null;
    } catch (e) {
      Zotero.debug(`[Leadero] EmbeddingStore.getNoteEmbedding failed for note ${noteId}: ${e}`);
      return null;
    }
  }

  /**
   * Persist a note embedding. Uses the same leadero_embeddings table with
   * item_type='note' so it coexists with item embeddings under UNIQUE(item_id, model).
   */
  async storeNoteEmbedding(
    noteId: number,
    embedding: number[] | Float32Array,
    model: string,
    searchText: string,
  ): Promise<void> {
    const now = Date.now();
    const blob = this.float32ToBlob(Array.from(embedding));
    const dim = embedding.length;
    try {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_embeddings (item_id, item_type, embedding, model, dimension, search_text, created_at, updated_at)
         VALUES (?, 'note', ?, ?, ?, ?, ?, ?)
         ON CONFLICT(item_id, model) DO UPDATE SET
           embedding = excluded.embedding,
           dimension = excluded.dimension,
           search_text = excluded.search_text,
           updated_at = excluded.updated_at`,
        [noteId, blob, model, dim, searchText.slice(0, 500), now, now],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] EmbeddingStore.storeNoteEmbedding failed for note ${noteId}: ${e}`);
    }
  }

  /**
   * Invalidate a cached note embedding (e.g. when the note is edited).
   * The next findSimilarNotes call will re-embed and re-cache.
   */
  async invalidateNoteEmbedding(noteId: number, model?: string): Promise<void> {
    try {
      if (model) {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_embeddings WHERE item_id = ? AND item_type = 'note' AND model = ?`,
          [noteId, model],
        );
      } else {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_embeddings WHERE item_id = ? AND item_type = 'note'`,
          [noteId],
        );
      }
    } catch (e) {
      Zotero.debug(`[Leadero] EmbeddingStore.invalidateNoteEmbedding failed for note ${noteId}: ${e}`);
    }
  }

  async getEmbeddingsForItems(
    itemIds: number[],
    model: string,
  ): Promise<Array<{ itemId: number; embedding: Float32Array; searchText?: string }>> {
    if (itemIds.length === 0) return [];

    try {
      const BATCH_SIZE = SAFE_BATCH_SIZE;
      const allRows: any[] = [];

      for (let i = 0; i < itemIds.length; i += BATCH_SIZE) {
        const batch = itemIds.slice(i, i + BATCH_SIZE);
        const placeholders = batch.map(() => '?').join(',');
        const rows = await Zotero.DB.queryAsync(
          `SELECT item_id, embedding, search_text FROM leadero_embeddings
           WHERE item_id IN (${placeholders}) AND model = ?`,
          [...batch, model],
        );
        if (rows) allRows.push(...rows);
      }

      return allRows.map((row: any) => ({
        itemId: row.item_id,
        embedding: this.blobToFloat32(row.embedding),
        searchText: row.search_text ?? undefined,
      }));
    } catch (e) {
      Zotero.debug(`[Leadero] EmbeddingStore.getEmbeddingsForItems failed: ${e}`);
      throw e;
    }
  }

  async getAllEmbeddings(
    model: string,
    options?: { limit?: number; offset?: number },
  ): Promise<Array<{ itemId: number; embedding: Float32Array; searchText?: string }>> {
    try {
      const limit = options?.limit;
      const offset = options?.offset ?? 0;

      let sql = `SELECT item_id, embedding, search_text FROM leadero_embeddings WHERE model = ?`;
      const params: any[] = [model];

      if (limit != null) {
        sql += ` LIMIT ? OFFSET ?`;
        params.push(limit, offset);
      }

      const rows = await Zotero.DB.queryAsync(sql, params);

      return (rows || []).map((row: any) => ({
        itemId: row.item_id,
        embedding: this.blobToFloat32(row.embedding),
        searchText: row.search_text ?? undefined,
      }));
    } catch (e) {
      Zotero.debug(`[Leadero] EmbeddingStore.getAllEmbeddings failed: ${e}`);
      throw e;
    }
  }

  /**
   * Count total embeddings for a given model.
   */
  async getEmbeddingCount(model: string): Promise<number> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) as count FROM leadero_embeddings WHERE model = ?`,
        [model],
      );
      return rows?.[0]?.count ?? 0;
    } catch (e) {
      Zotero.debug(`[Leadero] EmbeddingStore.getEmbeddingCount failed: ${e}`);
      throw e;
    }
  }

  async deleteEmbedding(itemId: number, model: string): Promise<void> {
    try {
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_embeddings WHERE item_id = ? AND model = ?`,
        [itemId, model],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] EmbeddingStore.deleteEmbedding failed for item ${itemId}: ${e}`);
      throw e;
    }
  }

  async deleteEmbeddingsByItemId(itemId: number): Promise<void> {
    try {
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_embeddings WHERE item_id = ?`,
        [itemId],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] EmbeddingStore.deleteEmbeddingsByItemId failed for item ${itemId}: ${e}`);
    }
  }

  async clearAll(model?: string): Promise<void> {
    try {
      if (model) {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_embeddings WHERE model = ?`,
          [model],
        );
      } else {
        await Zotero.DB.queryAsync(`DELETE FROM leadero_embeddings`);
      }
    } catch (e) {
      Zotero.debug(`[Leadero] EmbeddingStore.clearAll failed: ${e}`);
      throw e;
    }
  }

  async getStats(): Promise<EmbeddingStats> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT model, COUNT(*) as count FROM leadero_embeddings GROUP BY model`,
        [],
      );

      const byModel: Record<string, number> = {};
      let total = 0;
      for (const row of rows || []) {
        byModel[row.model] = row.count;
        total += row.count;
      }

      return { total, byModel };
    } catch (e) {
      Zotero.debug(`[Leadero] EmbeddingStore.getStats failed: ${e}`);
      return { total: 0, byModel: {} };
    }
  }

  async getUnembeddedItemCount(model: string): Promise<number> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) as count FROM items
         WHERE itemID NOT IN (
           SELECT item_id FROM leadero_embeddings WHERE model = ?
         )
         AND itemTypeID != 14`, // 14 = attachment, skip
        [model],
      );
      return rows?.[0]?.count ?? 0;
    } catch (e) {
      Zotero.debug(`[Leadero] EmbeddingStore.getUnembeddedItemCount failed: ${e}`);
      throw e;
    }
  }

  /**
   * Get all item IDs that already have embeddings for a given model.
   * Used by rebuildIndex to skip already-processed items.
   */
  async getEmbeddedItemIDs(model: string): Promise<Set<number>> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT item_id FROM leadero_embeddings WHERE model = ?`,
        [model],
      );
      const ids = new Set<number>();
      for (const row of rows || []) {
        ids.add(row.item_id);
      }
      return ids;
    } catch (e) {
      Zotero.debug(`[Leadero] EmbeddingStore.getEmbeddedItemIDs failed: ${e}`);
      throw e;
    }
  }

  /**
   * Rebuild index for all items that don't have embeddings yet.
   * Only processes items not already present in the embedding store.
   *
   * Embeddings are computed in batches and written once per batch inside a
   * single transaction (instead of one transaction per item). ONNX inference
   * (`embedFn`) remains serial, but this collapses N transaction commits into
   * ⌈N/BATCH⌉, eliminating most of the per-item fsync overhead.
   */
  async rebuildIndex(
    model: string,
    embedFn: (text: string) => Promise<number[]>,
    createSearchTextFn: (item: any) => string,
    onProgress?: (current: number, total: number) => void,
  ): Promise<{ processed: number; errors: number }> {
    let processed = 0;
    let errors = 0;

    // Items waiting to be embedded, accumulated until a batch is full.
    const WRITE_BATCH = 25;
    const pending: Array<{
      itemId: number;
      itemType: string;
      searchText: string;
      embedding: number[];
    }> = [];

    /** Flush a pending batch in a single transaction. */
    const flushBatch = async () => {
      if (pending.length === 0) return;
      const batch = pending.splice(0, pending.length);
      try {
        await Zotero.DB.executeTransaction(async () => {
          // One bulk re-check: drop any items embedded since we started this batch.
          const ids = batch.map((b) => b.itemId);
          const alreadyEmbedded = new Set<number>();
          for (let i = 0; i < ids.length; i += SAFE_BATCH_SIZE) {
            const chunk = ids.slice(i, i + SAFE_BATCH_SIZE);
            const ph = chunk.map(() => '?').join(',');
            const rows = await Zotero.DB.queryAsync(
              `SELECT item_id FROM leadero_embeddings WHERE model = ? AND item_id IN (${ph})`,
              [model, ...chunk],
            );
            for (const r of rows || []) alreadyEmbedded.add(r.item_id);
          }
          for (const b of batch) {
            if (alreadyEmbedded.has(b.itemId)) continue;
            await this.storeEmbedding(b.itemId, b.embedding, model, b.searchText, b.itemType);
          }
        });
      } catch (e) {
        // Batch write failed — count as errors but don't abort the whole rebuild.
        errors += batch.length;
        Zotero.debug(`[Leadero] EmbeddingStore.rebuildIndex batch write error: ${e}`);
      }
    };

    try {
      const embeddedIDs = await this.getEmbeddedItemIDs(model);
      const items = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);

      const toProcess = items.filter(
        (item: any) =>
          (item.isRegularItem() || item.isNote()) &&
          !embeddedIDs.has(item.id),
      );

      const total = toProcess.length;

      for (const item of toProcess) {
        try {
          const searchText = createSearchTextFn(item);
          if (!searchText.trim()) continue;

          const embedding = await embedFn(searchText);
          pending.push({
            itemId: item.id,
            itemType: item.isNote() ? 'note' : 'item',
            searchText,
            embedding,
          });

          if (pending.length >= WRITE_BATCH) {
            await flushBatch();
          }
        } catch (e) {
          errors++;
          if (errors <= 3) {
            Zotero.debug(`[Leadero] EmbeddingStore.rebuildIndex item error #${errors}: ${e}`);
          }
        }

        processed++;
        if (onProgress && processed % 10 === 0) {
          onProgress(processed, total);
        }
      }

      // Flush any remaining items in the final partial batch.
      await flushBatch();

      if (onProgress) {
        onProgress(processed, total);
      }

    } catch (e) {
      Zotero.debug("[Leadero] EmbeddingStore rebuildIndex error: " + e);
    }

    return { processed, errors };
  }
}

export default new EmbeddingStore();
