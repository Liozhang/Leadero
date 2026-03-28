/**
 * EmbeddingStore - SQLite-based vector embedding storage
 *
 * Dedicated storage for text embeddings, replacing the AICache-based approach.
 * Stores embeddings as BLOB (Float32Array) for compact storage and fast retrieval.
 *
 * @module core/search/EmbeddingStore
 */

import { log, logError } from '../../utils/logger';

export interface EmbeddingEntry {
  itemId: number;
  itemType: string;
  embedding: number[];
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

class EmbeddingStore {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      await Zotero.DB.executeTransaction(async () => {
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS zotero_claw_embeddings (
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
          ON zotero_claw_embeddings(model)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_embeddings_item
          ON zotero_claw_embeddings(item_id)
        `);
      });

      this.initialized = true;
      log('[EmbeddingStore] Initialized');
    } catch (e) {
      logError('[EmbeddingStore] Failed to initialize:', e);
      throw e;
    }
  }

  /**
   * Convert Float32Array to BLOB (Uint8Array) for SQLite storage
   */
  private float32ToBlob(vector: number[]): Uint8Array {
    const float32 = new Float32Array(vector);
    return new Uint8Array(float32.buffer);
  }

  /**
   * Convert BLOB back to number array
   */
  private blobToFloat32(blob: any): number[] {
    const uint8 = blob instanceof Uint8Array ? blob : new Uint8Array(blob);
    const float32 = new Float32Array(uint8.buffer);
    return Array.from(float32);
  }

  /**
   * Store an embedding for an item
   */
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
        `INSERT INTO zotero_claw_embeddings (item_id, item_type, embedding, model, dimension, search_text, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(item_id, model) DO UPDATE SET
           embedding = excluded.embedding,
           dimension = excluded.dimension,
           search_text = excluded.search_text,
           updated_at = excluded.updated_at`,
        [itemId, itemType, blob, model, embedding.length, searchText || null, now, now],
      );
    } catch (e) {
      logError(`[EmbeddingStore] Failed to store embedding for item ${itemId}:`, e);
    }
  }

  /**
   * Get embedding for a specific item
   */
  async getEmbedding(itemId: number, model: string): Promise<number[] | null> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT embedding FROM zotero_claw_embeddings WHERE item_id = ? AND model = ?`,
        [itemId, model],
      );

      if (rows && rows.length > 0) {
        return this.blobToFloat32(rows[0].embedding);
      }
      return null;
    } catch (e) {
      logError(`[EmbeddingStore] Failed to get embedding for item ${itemId}:`, e);
      return null;
    }
  }

  /**
   * Get embeddings for multiple items in a single query
   */
  async getEmbeddingsForItems(
    itemIds: number[],
    model: string,
  ): Promise<Array<{ itemId: number; embedding: number[]; searchText?: string }>> {
    if (itemIds.length === 0) return [];

    try {
      const placeholders = itemIds.map(() => '?').join(',');
      const rows = await Zotero.DB.queryAsync(
        `SELECT item_id, embedding, search_text FROM zotero_claw_embeddings
         WHERE item_id IN (${placeholders}) AND model = ?`,
        [...itemIds, model],
      );

      return (rows || []).map((row: any) => ({
        itemId: row.item_id,
        embedding: this.blobToFloat32(row.embedding),
        searchText: row.search_text || undefined,
      }));
    } catch (e) {
      logError('[EmbeddingStore] Failed to get batch embeddings:', e);
      return [];
    }
  }

  /**
   * Get all embeddings for a model
   */
  async getAllEmbeddings(
    model: string,
  ): Promise<Array<{ itemId: number; embedding: number[]; searchText?: string }>> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT item_id, embedding, search_text FROM zotero_claw_embeddings WHERE model = ?`,
        [model],
      );

      return (rows || []).map((row: any) => ({
        itemId: row.item_id,
        embedding: this.blobToFloat32(row.embedding),
        searchText: row.search_text || undefined,
      }));
    } catch (e) {
      logError('[EmbeddingStore] Failed to get all embeddings:', e);
      return [];
    }
  }

  /**
   * Delete embedding for a specific item
   */
  async deleteEmbedding(itemId: number, model: string): Promise<void> {
    try {
      await Zotero.DB.queryAsync(
        `DELETE FROM zotero_claw_embeddings WHERE item_id = ? AND model = ?`,
        [itemId, model],
      );
    } catch (e) {
      logError(`[EmbeddingStore] Failed to delete embedding for item ${itemId}:`, e);
    }
  }

  /**
   * Clear all embeddings, optionally filtered by model
   */
  async clearAll(model?: string): Promise<void> {
    try {
      if (model) {
        await Zotero.DB.queryAsync(
          `DELETE FROM zotero_claw_embeddings WHERE model = ?`,
          [model],
        );
      } else {
        await Zotero.DB.queryAsync(`DELETE FROM zotero_claw_embeddings`);
      }
      log(`[EmbeddingStore] Cleared embeddings${model ? ` for model ${model}` : ''}`);
    } catch (e) {
      logError('[EmbeddingStore] Failed to clear embeddings:', e);
    }
  }

  /**
   * Get storage statistics
   */
  async getStats(): Promise<EmbeddingStats> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT model, COUNT(*) as count FROM zotero_claw_embeddings GROUP BY model`,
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
      logError('[EmbeddingStore] Failed to get stats:', e);
      return { total: 0, byModel: {} };
    }
  }

  /**
   * Get count of items without embeddings for a given model
   */
  async getUnembeddedItemCount(model: string): Promise<number> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) as count FROM items
         WHERE itemID NOT IN (
           SELECT item_id FROM zotero_claw_embeddings WHERE model = ?
         )
         AND itemTypeID != 14`, // 14 = attachment, skip
        [model],
      );
      return rows?.[0]?.count || 0;
    } catch (e) {
      logError('[EmbeddingStore] Failed to get unembedded count:', e);
      return 0;
    }
  }

  /**
   * Rebuild index for all items that don't have embeddings yet
   * Call this from hooks or a background task
   */
  async rebuildIndex(
    model: string,
    embedFn: (text: string) => Promise<number[]>,
    createSearchTextFn: (item: any) => string,
    onProgress?: (current: number, total: number) => void,
  ): Promise<{ processed: number; errors: number }> {
    let processed = 0;
    let errors = 0;

    try {
      const items = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
      const total = items.length;

      for (const item of items) {
        if (!item.isRegularItem() && !item.isNote()) continue;

        const existing = await this.getEmbedding(item.id, model);
        if (!existing) {
          try {
            const searchText = createSearchTextFn(item);
            if (!searchText.trim()) continue;

            const embedding = await embedFn(searchText);
            await this.storeEmbedding(
              item.id,
              embedding,
              model,
              searchText,
              item.isNote() ? 'note' : 'item',
            );
          } catch (e) {
            errors++;
            // Log but continue - don't let one failure stop the whole rebuild
            if (errors <= 3) {
              logError(`[EmbeddingStore] Failed to embed item ${item.id}:`, e);
            }
          }
        }

        processed++;
        if (onProgress && processed % 10 === 0) {
          onProgress(processed, total);
        }
      }

      if (onProgress) {
        onProgress(processed, total);
      }

      log(`[EmbeddingStore] Rebuild complete: ${processed} processed, ${errors} errors`);
    } catch (e) {
      logError('[EmbeddingStore] Rebuild failed:', e);
    }

    return { processed, errors };
  }
}

export default new EmbeddingStore();
