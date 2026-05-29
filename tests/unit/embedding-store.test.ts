/**
 * EmbeddingStore tests — SQLite-based vector embedding storage.
 *
 * Uses Zotero.DB mock with a dedicated leadero_embeddings in-memory store.
 * Tests round-trip store/retrieve, batch splitting, and stats.
 */

import { expect } from "chai";
import EmbeddingStoreModule from "../../src/core/search/EmbeddingStore";
import type { EmbeddingStats } from "../../src/core/search/EmbeddingStore";

// ── In-memory embedding data ──

function float32ToBlob(vector: number[]): Uint8Array {
  const float32 = new Float32Array(vector);
  return new Uint8Array(float32.buffer);
}

function blobToFloat32(blob: any): number[] {
  const uint8 = blob instanceof Uint8Array ? blob : new Uint8Array(blob);
  const float32 = new Float32Array(uint8.buffer);
  return Array.from(float32);
}

// ── Tests ──

describe("EmbeddingStore", () => {
  // In-memory store: key = "itemId:model"
  let memStore: Map<string, any>;
  let store: any;
  let originalQueryAsync: any;

  // Save references to the original class methods from the prototype.
  // Other test files (team-collection-indexer.test.ts) monkey-patch the
  // singleton's methods at module-load time, replacing storeEmbedding /
  // getEmbedding / getEmbeddingsForItems with in-memory shims. We must
  // restore the real implementations before each test so that they go
  // through Zotero.DB.queryAsync where our mock can intercept them.
  const proto = Object.getPrototypeOf(EmbeddingStoreModule);
  const realStoreEmbedding = proto.storeEmbedding;
  const realGetEmbedding = proto.getEmbedding;
  const realGetEmbeddingsForItems = proto.getEmbeddingsForItems;

  beforeEach(() => {
    memStore = new Map();
    store = EmbeddingStoreModule;
    (store as any).initialized = false;

    // Restore the real class methods (undo monkey-patching from other test files)
    store.storeEmbedding = realStoreEmbedding;
    store.getEmbedding = realGetEmbedding;
    store.getEmbeddingsForItems = realGetEmbeddingsForItems;

    // Save original queryAsync
    originalQueryAsync = Zotero.DB.queryAsync;

    // Override queryAsync with embedding-aware mock
    Zotero.DB.queryAsync = async (sql: string, params?: any[]): Promise<any[]> => {
      const s = sql.trim();

      // CREATE TABLE / INDEX
      if (s.includes("CREATE TABLE") || s.includes("CREATE INDEX")) {
        return [];
      }

      // INSERT INTO leadero_embeddings ... ON CONFLICT
      if (s.includes("INSERT INTO leadero_embeddings")) {
        const [itemId, itemType, blob, model, dimension, searchText, createdAt, updatedAt] = params || [];
        const key = `${itemId}:${model}`;
        const existing = memStore.get(key);
        memStore.set(key, {
          item_id: itemId,
          item_type: itemType,
          embedding: blob,
          model,
          dimension,
          search_text: searchText,
          created_at: existing?.created_at || createdAt,
          updated_at: updatedAt,
        });
        return [];
      }

      // SELECT embedding ... WHERE item_id = ? AND model = ?
      if (s.includes("SELECT embedding FROM leadero_embeddings") && s.includes("WHERE item_id = ?")) {
        const itemId = params?.[0];
        const model = params?.[1];
        const entry = memStore.get(`${itemId}:${model}`);
        if (entry) return [{ embedding: entry.embedding }];
        return [];
      }

      // SELECT item_id, embedding, search_text ... WHERE item_id IN (...) AND model = ?
      if (s.includes("SELECT item_id, embedding, search_text FROM leadero_embeddings") && s.includes("WHERE item_id IN")) {
        // params = [id1, id2, ..., model]
        const model = params![params!.length - 1];
        const itemIds = params!.slice(0, params!.length - 1);
        const results: any[] = [];
        for (const id of itemIds) {
          const entry = memStore.get(`${id}:${model}`);
          if (entry) {
            results.push({
              item_id: entry.item_id,
              embedding: entry.embedding,
              search_text: entry.search_text,
            });
          }
        }
        return results;
      }

      // SELECT model, COUNT(*) ... GROUP BY model
      if (s.includes("SELECT model, COUNT(*)") && s.includes("FROM leadero_embeddings") && s.includes("GROUP BY model")) {
        const byModel: Record<string, number> = {};
        for (const entry of memStore.values()) {
          byModel[entry.model] = (byModel[entry.model] || 0) + 1;
        }
        return Object.entries(byModel).map(([model, count]) => ({ model, count }));
      }

      // DELETE ... WHERE item_id = ? AND model = ?
      if (s.includes("DELETE FROM leadero_embeddings") && s.includes("WHERE item_id = ?") && s.includes("AND model = ?")) {
        const itemId = params?.[0];
        const model = params?.[1];
        memStore.delete(`${itemId}:${model}`);
        return [];
      }

      // DELETE ... WHERE model = ?
      if (s.includes("DELETE FROM leadero_embeddings") && s.includes("WHERE model = ?")) {
        const model = params?.[0];
        for (const [key, entry] of [...memStore.entries()]) {
          if (entry.model === model) memStore.delete(key);
        }
        return [];
      }

      // DELETE FROM leadero_embeddings (clear all)
      if (s.includes("DELETE FROM leadero_embeddings")) {
        memStore.clear();
        return [];
      }

      // SELECT COUNT(*) ... FROM leadero_embeddings WHERE model = ?
      if (s.includes("SELECT COUNT(*) as count FROM leadero_embeddings") && s.includes("WHERE model = ?")) {
        const model = params?.[0];
        let count = 0;
        for (const entry of memStore.values()) {
          if (entry.model === model) count++;
        }
        return [{ count }];
      }

      // SELECT item_id, embedding, search_text ... WHERE model = ? (getAllEmbeddings)
      if (s.includes("FROM leadero_embeddings WHERE model = ?")) {
        const modelIdx = s.indexOf("WHERE model = ?");
        const model = params?.[0];
        const results: any[] = [];
        for (const entry of memStore.values()) {
          if (entry.model === model) {
            results.push({
              item_id: entry.item_id,
              embedding: entry.embedding,
              search_text: entry.search_text,
            });
          }
        }
        // Handle LIMIT/OFFSET
        const limitMatch = s.match(/LIMIT \?/i);
        const offsetMatch = s.match(/OFFSET \?/i);
        let pIdx = 1; // params[0] is model
        let start = 0;
        if (offsetMatch) {
          start = params![pIdx++];
        }
        if (limitMatch) {
          return results.slice(start, start + params![pIdx]);
        }
        return results;
      }

      // SELECT COUNT(*) ... FROM items (getUnembeddedItemCount)
      if (s.includes("FROM items")) {
        return [{ count: 0 }];
      }

      // Fallback
      return [];
    };
  });

  afterEach(() => {
    // Restore original queryAsync
    Zotero.DB.queryAsync = originalQueryAsync;
  });

  // ── initialize ──

  describe("initialize", () => {
    it("should create the leadero_embeddings table", async () => {
      await store.initialize();
      expect((store as any).initialized).to.be.true;
    });

    it("should not re-initialize if already initialized", async () => {
      await store.initialize();
      await store.initialize();
      expect((store as any).initialized).to.be.true;
    });
  });

  // ── storeEmbedding + getEmbedding round-trip ──

  describe("storeEmbedding + getEmbedding", () => {
    beforeEach(async () => {
      await store.initialize();
    });

    it("should store and retrieve an embedding", async () => {
      const vector = [0.5, 0.6, 0.7, 0.8];
      await store.storeEmbedding(1, vector, "test-model", "search text");

      const result = await store.getEmbedding(1, "test-model");
      expect(result).to.not.be.null;
      expect(result!.length).to.equal(4);
      for (let i = 0; i < 4; i++) {
        expect(result![i]).to.approximately(vector[i], 0.01);
      }
    });

    it("should return null for non-existent embedding", async () => {
      const result = await store.getEmbedding(999, "nonexistent-model");
      expect(result).to.be.null;
    });

    it("should return null for wrong model", async () => {
      await store.storeEmbedding(1, [0.1, 0.2, 0.3], "model-a");
      const result = await store.getEmbedding(1, "model-b");
      expect(result).to.be.null;
    });

    it("should update embedding on conflict (upsert)", async () => {
      const v1 = [0.1, 0.2, 0.3];
      const v2 = [0.9, 0.8, 0.7];
      await store.storeEmbedding(1, v1, "test-model");
      await store.storeEmbedding(1, v2, "test-model");

      const result = await store.getEmbedding(1, "test-model");
      expect(result).to.not.be.null;
      expect(result![0]).to.approximately(0.9, 0.01);
    });
  });

  // ── getEmbeddingsForItems ──

  describe("getEmbeddingsForItems", () => {
    beforeEach(async () => {
      await store.initialize();
    });

    it("should return empty for empty input", async () => {
      const result = await store.getEmbeddingsForItems([], "test-model");
      expect(result).to.deep.equal([]);
    });

    it("should return embeddings for existing items", async () => {
      await store.storeEmbedding(1, [0.1, 0.2], "test-model");
      await store.storeEmbedding(2, [0.3, 0.4], "test-model");
      await store.storeEmbedding(3, [0.5, 0.6], "test-model");

      const result = await store.getEmbeddingsForItems([1, 3], "test-model");
      expect(result).to.have.length(2);
      const ids = result.map((r: any) => r.itemId);
      expect(ids).to.include(1);
      expect(ids).to.include(3);
    });

    it("should skip items without embeddings", async () => {
      await store.storeEmbedding(1, [0.1, 0.2], "test-model");

      const result = await store.getEmbeddingsForItems([1, 2, 3], "test-model");
      expect(result).to.have.length(1);
      expect(result[0].itemId).to.equal(1);
    });

    it("should handle large batch by splitting queries (> 900 items)", async () => {
      // Store 950 items directly into memStore
      for (let i = 1; i <= 950; i++) {
        memStore.set(`${i}:test-model`, {
          item_id: i,
          item_type: "item",
          embedding: float32ToBlob([i * 0.01]),
          model: "test-model",
          dimension: 1,
          search_text: null,
          created_at: Date.now(),
          updated_at: Date.now(),
        });
      }

      const allIds = Array.from({ length: 950 }, (_, i) => i + 1);
      const result = await store.getEmbeddingsForItems(allIds, "test-model");
      expect(result).to.have.length(950);
    });
  });

  // ── deleteEmbedding ──

  describe("deleteEmbedding", () => {
    beforeEach(async () => {
      await store.initialize();
    });

    it("should delete an existing embedding", async () => {
      await store.storeEmbedding(1, [0.1, 0.2], "test-model");
      const before = await store.getEmbedding(1, "test-model");
      expect(before).to.not.be.null;

      await store.deleteEmbedding(1, "test-model");
      const after = await store.getEmbedding(1, "test-model");
      expect(after).to.be.null;
    });

    it("should not throw when deleting non-existent embedding", async () => {
      await store.deleteEmbedding(999, "nonexistent");
      // No assertion — just verifying no throw
    });
  });

  // ── clearAll ──

  describe("clearAll", () => {
    beforeEach(async () => {
      await store.initialize();
    });

    it("should clear all embeddings for a specific model", async () => {
      await store.storeEmbedding(1, [0.1], "model-a");
      await store.storeEmbedding(2, [0.2], "model-a");
      await store.storeEmbedding(3, [0.3], "model-b");

      await store.clearAll("model-a");

      expect(await store.getEmbedding(1, "model-a")).to.be.null;
      expect(await store.getEmbedding(2, "model-a")).to.be.null;
      expect(await store.getEmbedding(3, "model-b")).to.not.be.null;
    });

    it("should clear all embeddings when no model specified", async () => {
      await store.storeEmbedding(1, [0.1], "model-a");
      await store.storeEmbedding(2, [0.2], "model-b");

      await store.clearAll();

      expect(await store.getEmbedding(1, "model-a")).to.be.null;
      expect(await store.getEmbedding(2, "model-b")).to.be.null;
    });
  });

  // ── getStats ──

  describe("getStats", () => {
    beforeEach(async () => {
      await store.initialize();
    });

    it("should return empty stats when no embeddings stored", async () => {
      const stats = await store.getStats();
      expect(stats.total).to.equal(0);
      expect(stats.byModel).to.deep.equal({});
    });

    it("should return correct stats after storing embeddings", async () => {
      await store.storeEmbedding(1, [0.1], "model-a");
      await store.storeEmbedding(2, [0.2], "model-a");
      await store.storeEmbedding(3, [0.3], "model-b");

      const stats = await store.getStats();
      expect(stats.total).to.equal(3);
      expect(stats.byModel["model-a"]).to.equal(2);
      expect(stats.byModel["model-b"]).to.equal(1);
    });
  });

  // ── getEmbeddingCount ──

  describe("getEmbeddingCount", () => {
    beforeEach(async () => {
      await store.initialize();
    });

    it("should return 0 when no embeddings", async () => {
      expect(await store.getEmbeddingCount("test-model")).to.equal(0);
    });

    it("should return count for specific model", async () => {
      await store.storeEmbedding(1, [0.1], "model-a");
      await store.storeEmbedding(2, [0.2], "model-a");
      await store.storeEmbedding(3, [0.3], "model-b");

      expect(await store.getEmbeddingCount("model-a")).to.equal(2);
      expect(await store.getEmbeddingCount("model-b")).to.equal(1);
    });
  });
});
