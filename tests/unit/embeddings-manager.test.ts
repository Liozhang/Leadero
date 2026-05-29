/**
 * EmbeddingsManager tests — distance calculation, model info, constructor.
 *
 * Tests pure-function methods (euclideanDistance, getModelInfo)
 * and constructor behavior without making real embedding API calls.
 */

import { expect } from "chai";
import { EmbeddingsManager } from "../../src/core/ai/EmbeddingsManager";

// ── Helpers ──

// EmbeddingsManager constructor calls initializeModel() which tries ConfigManager.
// In test env, ConfigManager.getModelForFeature("embedding") returns null → no API key
// → embeddingModel stays undefined. This is fine for pure-function tests.

describe("EmbeddingsManager", () => {
  let manager: EmbeddingsManager;

  beforeEach(() => {
    manager = new EmbeddingsManager();
  });

  // ── euclideanDistance ──

  describe("euclideanDistance", () => {
    it("should return 0 for identical vectors", () => {
      const v = [1.0, 2.0, 3.0, 4.0];
      expect(manager.euclideanDistance(v, v)).to.equal(0);
    });

    it("should return 0 for identical zero vectors", () => {
      const v = [0, 0, 0, 0];
      expect(manager.euclideanDistance(v, v)).to.equal(0);
    });

    it("should compute known distance for simple vectors", () => {
      // [3, 0] vs [0, 4] → sqrt(9 + 16) = 5
      const a = [3, 0];
      const b = [0, 4];
      expect(manager.euclideanDistance(a, b)).to.approximately(5, 0.0001);
    });

    it("should compute distance for unit vectors", () => {
      // [1, 0, 0] vs [0, 1, 0] → sqrt(2)
      const a = [1, 0, 0];
      const b = [0, 1, 0];
      expect(manager.euclideanDistance(a, b)).to.approximately(Math.sqrt(2), 0.0001);
    });

    it("should compute distance for opposite vectors", () => {
      // [1, 1] vs [-1, -1] → sqrt(4 + 4) = 2*sqrt(2)
      const a = [1, 1];
      const b = [-1, -1];
      expect(manager.euclideanDistance(a, b)).to.approximately(2 * Math.sqrt(2), 0.0001);
    });

    it("should handle 1D vectors", () => {
      expect(manager.euclideanDistance([5], [2])).to.equal(3);
    });

    it("should throw for mismatched dimensions", () => {
      expect(() => manager.euclideanDistance([1, 2], [1, 2, 3]))
        .to.throw("Embedding dimensions must match");
    });

    it("should handle large vectors", () => {
      const a = new Array(1536).fill(0).map((_, i) => i * 0.001);
      const b = new Array(1536).fill(0).map((_, i) => (i + 1) * 0.001);
      // Should not throw and should be a positive number
      const dist = manager.euclideanDistance(a, b);
      expect(dist).to.be.a("number");
      expect(dist).to.be.greaterThan(0);
    });

    it("should be symmetric (dist(a,b) === dist(b,a))", () => {
      const a = [1.5, -2.3, 0.7];
      const b = [-0.5, 3.1, 4.2];
      expect(manager.euclideanDistance(a, b)).to.approximately(
        manager.euclideanDistance(b, a), 0.0001
      );
    });
  });

  // ── getModelInfo ──

  describe("getModelInfo", () => {
    it("should return model name and dimension", () => {
      const info = manager.getModelInfo();
      expect(info).to.have.property("name");
      expect(info).to.have.property("dimension");
      expect(info.name).to.equal("text-embedding-3-small");
      expect(info.dimension).to.equal(1536);
    });
  });

  // ── embedText error ──

  describe("embedText", () => {
    it("should throw when model not initialized", async () => {
      // In test env, no API key → embeddingModel is undefined
      try {
        await manager.embedText("test text");
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("Embedding model not initialized");
      }
    });
  });

  // ── embedBatch error ──

  describe("embedBatch", () => {
    it("should throw when model not initialized", async () => {
      try {
        await manager.embedBatch(["text1", "text2"]);
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("Embedding model not initialized");
      }
    });
  });

  // ── clearCache ──

  describe("clearCache", () => {
    it("should not throw when clearing cache", async () => {
      // clearCache calls EmbeddingStore.clearAll which calls Zotero.DB.queryAsync
      // In test env, the mock handles DELETE queries
      await manager.clearCache();
      // No assertion needed — just verifying no throw
    });
  });

  // ── constructor ──

  describe("constructor", () => {
    it("should have undefined embeddingModel when no API key configured", () => {
      const m = new EmbeddingsManager();
      expect((m as any).embeddingModel).to.be.undefined;
    });

    it("should set default model name", () => {
      const m = new EmbeddingsManager();
      expect((m as any).modelName).to.equal("text-embedding-3-small");
    });
  });
});
