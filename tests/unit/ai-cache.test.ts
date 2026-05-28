/**
 * AICache tests — AI analysis result caching with TTL and LRU eviction.
 *
 * Tests AICacheManager directly (new instance per test, no initialize/setInterval).
 * Also tests CacheKeys utility and convenience functions.
 */

import { expect } from "chai";
import {
  AICacheManager, CacheKeys, cacheAIAnalysis, getAIAnalysis,
  getOrComputeAIAnalysis, cacheEmbedding, getEmbedding,
  storeEmbedding, getEmbeddingByKey, findNearby,
  cacheSearchResults, getSearchResults, cacheFulltext,
  getFulltext, invalidateItem, getCacheDiagnostics,
} from "../../src/core/cache/AICache";
import cache from "../../src/core/cache/AICache";

describe("AICacheManager", () => {
  let cache: AICacheManager;

  beforeEach(() => {
    cache = new AICacheManager();
    // Do NOT call initialize() — it starts setInterval
  });

  // ── get / set basics ──

  describe("get / set", () => {
    it("should store and retrieve a value", async () => {
      await cache.set("key1", "value1");
      const result = await cache.get("value1"); // wrong key
      expect(result).to.be.null;
      const actual = await cache.get("key1");
      expect(actual).to.equal("value1");
    });

    it("should return null for missing key", async () => {
      expect(await cache.get("nonexistent")).to.be.null;
    });

    it("should overwrite existing key", async () => {
      await cache.set("key1", "value1");
      await cache.set("key1", "value2");
      expect(await cache.get("key1")).to.equal("value2");
    });

    it("should store complex objects", async () => {
      const obj = { summary: "test", keywords: ["a", "b"], confidence: 0.9 };
      await cache.set("analysis:1", obj);
      expect(await cache.get("analysis:1")).to.deep.equal(obj);
    });
  });

  // ── TTL expiration ──

  describe("TTL expiration", () => {
    it("should expire entries after TTL", async () => {
      // Use very short TTL
      await cache.set("short-lived", "data", 1); // 1ms TTL
      // Wait for expiry
      await new Promise(resolve => setTimeout(resolve, 10));
      expect(await cache.get("short-lived")).to.be.null;
    });

    it("should not expire entries before TTL", async () => {
      await cache.set("long-lived", "data", 60000); // 60s TTL
      expect(await cache.get("long-lived")).to.equal("data");
    });

    it("should track eviction stats on TTL expiry", async () => {
      await cache.set("exp", "data", 1);
      await new Promise(resolve => setTimeout(resolve, 10));
      await cache.get("exp"); // triggers eviction
      const stats = cache.getStats();
      expect(stats.evictions).to.be.at.least(1);
    });
  });

  // ── has ──

  describe("has", () => {
    it("should return true for existing key", async () => {
      await cache.set("key1", "value");
      expect(cache.has("key1")).to.be.true;
    });

    it("should return false for missing key", () => {
      expect(cache.has("nonexistent")).to.be.false;
    });

    it("should return false for expired key", async () => {
      await cache.set("exp", "data", 1);
      await new Promise(resolve => setTimeout(resolve, 10));
      expect(cache.has("exp")).to.be.false;
    });
  });

  // ── delete ──

  describe("delete", () => {
    it("should remove an entry", async () => {
      await cache.set("key1", "value");
      expect(cache.delete("key1")).to.be.true;
      expect(await cache.get("key1")).to.be.null;
    });

    it("should return false for missing key", () => {
      expect(cache.delete("nonexistent")).to.be.false;
    });

    it("should update size stats on delete", async () => {
      await cache.set("key1", "value");
      const before = cache.getStats().size;
      cache.delete("key1");
      const after = cache.getStats().size;
      expect(after).to.be.lessThan(before);
    });
  });

  // ── clear ──

  describe("clear", () => {
    it("should remove all entries", async () => {
      await cache.set("key1", "value1");
      await cache.set("key2", "value2");
      cache.clear();
      expect(await cache.get("key1")).to.be.null;
      expect(await cache.get("key2")).to.be.null;
    });

    it("should reset stats", async () => {
      await cache.set("key1", "value");
      cache.clear();
      const stats = cache.getStats();
      expect(stats.size).to.equal(0);
      expect(stats.count).to.equal(0);
    });
  });

  // ── getOrCompute ──

  describe("getOrCompute", () => {
    it("should return cached value when available", async () => {
      await cache.set("key1", "cached");
      const result = await cache.getOrCompute("key1", async () => "computed");
      expect(result).to.equal("cached");
    });

    it("should compute and cache when not available", async () => {
      const result = await cache.getOrCompute("key1", async () => "computed");
      expect(result).to.equal("computed");
      expect(await cache.get("key1")).to.equal("computed");
    });

    it("should propagate compute errors", async () => {
      try {
        await cache.getOrCompute("key1", async () => {
          throw new Error("compute failed");
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.equal("compute failed");
      }
    });
  });

  // ── Stats ──

  describe("stats", () => {
    it("should track hits and misses", async () => {
      await cache.set("key1", "value");
      await cache.get("key1"); // hit
      await cache.get("nonexistent"); // miss
      const stats = cache.getStats();
      expect(stats.hits).to.be.at.least(1);
      expect(stats.misses).to.be.at.least(1);
    });

    it("should calculate hit rate", async () => {
      await cache.set("key1", "value");
      await cache.get("key1"); // hit
      await cache.get("nonexistent"); // miss
      const rate = cache.getHitRate();
      expect(rate).to.be.greaterThan(0);
      expect(rate).to.be.lessThan(1);
    });

    it("should return 0 hit rate with no accesses", () => {
      expect(cache.getHitRate()).to.equal(0);
    });
  });

  // ── cleanExpired ──

  describe("cleanExpired", () => {
    it("should remove expired entries", async () => {
      await cache.set("exp1", "data", 1);
      await cache.set("exp2", "data", 1);
      await cache.set("keep", "data", 60000);
      await new Promise(resolve => setTimeout(resolve, 10));
      const cleaned = cache.cleanExpired();
      expect(cleaned).to.be.at.least(2);
      expect(await cache.get("keep")).to.equal("data");
    });
  });

  // ── LRU eviction via ensureCapacity ──

  describe("LRU eviction", () => {
    it("should evict oldest entries when maxEntries exceeded", async () => {
      // Create cache with small limit
      const smallCache = new AICacheManager();
      // Override config via direct property access
      (smallCache as any).config = {
        maxSize: 1024 * 1024,
        maxEntries: 3,
        defaultTTL: 60000,
      };

      await smallCache.set("a", 1);
      await smallCache.set("b", 2);
      await smallCache.set("c", 3);
      // Adding 4th should trigger eviction of least recently used
      await smallCache.set("d", 4);

      // Cache should have at most 3 entries
      const stats = smallCache.getStats();
      expect(stats.count).to.be.at.most(3);
      expect(stats.evictions).to.be.at.least(1);
    });
  });
});

// ── CacheKeys ──

describe("CacheKeys", () => {
  it("should generate analysis key", () => {
    expect(CacheKeys.analysis(42)).to.equal("ai:analysis:42");
  });

  it("should generate embedding key with model", () => {
    expect(CacheKeys.embedding(42, "text-embedding-3-small"))
      .to.equal("ai:embedding:42:text-embedding-3-small");
  });

  it("should generate search key (base64 encoded)", () => {
    const key = CacheKeys.search("machine learning");
    expect(key).to.include("ai:search:");
    // Should be base64 encoded
    expect(key).to.not.include("machine learning");
  });

  it("should generate fulltext key", () => {
    expect(CacheKeys.fulltext(99)).to.equal("content:fulltext:99");
  });

  it("should handle non-ASCII characters in search key", () => {
    const key = CacheKeys.search("深度学习");
    expect(key).to.include("ai:search:");
    // Should not throw on non-ASCII
    expect(key.length).to.be.greaterThan("ai:search:".length);
  });

  it("should generate summary key", () => {
    expect(CacheKeys.summary(10)).to.equal("ai:summary:10");
  });

  it("should generate keywords key", () => {
    expect(CacheKeys.keywords(5)).to.equal("ai:keywords:5");
  });

  it("should generate related key", () => {
    expect(CacheKeys.related(3)).to.equal("ai:related:3");
  });

  it("should generate mineruMarkdown key", () => {
    expect(CacheKeys.mineruMarkdown(7)).to.equal("content:mineru:7");
  });

  it("should generate nativeMarkdown key", () => {
    expect(CacheKeys.nativeMarkdown(8)).to.equal("content:nativemd:8");
  });

  it("should generate paperStructure key with mode", () => {
    expect(CacheKeys.paperStructure(1, "heading")).to.equal("analysis:structure:1:heading");
    expect(CacheKeys.paperStructure(2, "ai")).to.equal("analysis:structure:2:ai");
  });
});

// ── Convenience functions (use module-level singleton cache) ──

describe("AICache convenience functions", () => {
  beforeEach(() => {
    cache.clear();
  });

  afterEach(() => {
    cache.clear();
  });

  describe("cacheAIAnalysis / getAIAnalysis", () => {
    it("should cache and retrieve AI analysis", async () => {
      const result = { summary: "test", keywords: ["ml"], keyPoints: ["p1"], confidence: 0.9, model: "gpt-4", timestamp: Date.now() };
      await cacheAIAnalysis(42, result);
      const retrieved = await getAIAnalysis(42);
      expect(retrieved).to.deep.equal(result);
    });

    it("should return null for uncached item", async () => {
      expect(await getAIAnalysis(999)).to.be.null;
    });
  });

  describe("getOrComputeAIAnalysis", () => {
    it("should return cached when available", async () => {
      const cached = { summary: "cached", keywords: [], keyPoints: [], confidence: 0.5, model: "m", timestamp: 0 };
      await cacheAIAnalysis(10, cached);
      const result = await getOrComputeAIAnalysis(10, async () => ({
        summary: "computed", keywords: [], keyPoints: [], confidence: 1, model: "m", timestamp: 0,
      }));
      expect(result.summary).to.equal("cached");
    });

    it("should compute when not cached", async () => {
      const result = await getOrComputeAIAnalysis(11, async () => ({
        summary: "new", keywords: ["k"], keyPoints: [], confidence: 0.8, model: "m", timestamp: 1,
      }));
      expect(result.summary).to.equal("new");
      // Verify it was cached
      expect(await getAIAnalysis(11)).to.deep.equal(result);
    });
  });

  describe("cacheEmbedding / getEmbedding", () => {
    it("should cache and retrieve embedding", async () => {
      const vec = [0.1, 0.2, 0.3];
      await cacheEmbedding(1, "text-embedding-3-small", vec);
      const result = await getEmbedding(1, "text-embedding-3-small");
      expect(result).to.not.be.null;
      expect(result!.embedding).to.deep.equal(vec);
      expect(result!.model).to.equal("text-embedding-3-small");
      expect(result!.dimension).to.equal(3);
    });

    it("should return null for uncached embedding", async () => {
      expect(await getEmbedding(999, "model")).to.be.null;
    });
  });

  describe("storeEmbedding / getEmbeddingByKey", () => {
    it("should store and retrieve by numeric key", async () => {
      await storeEmbedding(5, [1, 0, 0], "text-embedding-3-small");
      const result = await getEmbeddingByKey(5, "text-embedding-3-small");
      expect(result).to.not.be.null;
      expect(result!.embedding).to.deep.equal([1, 0, 0]);
    });

    it("should store and retrieve by string key", async () => {
      await storeEmbedding("my-key", [0.5, 0.5], "model-x");
      const result = await getEmbeddingByKey("my-key", "model-x");
      expect(result).to.not.be.null;
      expect(result!.dimension).to.equal(2);
    });

    it("should use default model when not specified", async () => {
      await storeEmbedding(10, [1]);
      const result = await getEmbeddingByKey(10);
      expect(result).to.not.be.null;
    });
  });

  describe("findNearby", () => {
    it("should find similar embeddings above threshold", async () => {
      // Store two embeddings: one similar, one different
      await cacheEmbedding(1, "test-model", [1, 0, 0, 0]);
      await cacheEmbedding(2, "test-model", [0.9, 0.1, 0, 0]); // similar
      await cacheEmbedding(3, "test-model", [0, 0, 0, 1]); // orthogonal

      const results = await findNearby([1, 0, 0, 0], 0.5, 10, "test-model");
      // Should find at least items 1 and 2
      expect(results.length).to.be.at.least(1);
      // Results should be sorted by similarity descending
      if (results.length > 1) {
        expect(results[0].similarity).to.be.at.least(results[1].similarity);
      }
    });

    it("should return empty for no matches", async () => {
      await cacheEmbedding(1, "model-a", [1, 0, 0]);
      // Query with different model
      const results = await findNearby([1, 0, 0], 0.5, 10, "model-b");
      expect(results).to.have.length(0);
    });

    it("should respect limit parameter", async () => {
      for (let i = 0; i < 5; i++) {
        await cacheEmbedding(i, "lim-model", [1, 0, 0, 0]);
      }
      const results = await findNearby([1, 0, 0, 0], 0.9, 2, "lim-model");
      expect(results.length).to.be.at.most(2);
    });

    it("should skip embeddings with different dimension", async () => {
      await cacheEmbedding(1, "dim-model", [1, 0]); // 2-dim
      const results = await findNearby([1, 0, 0], 0.5, 10, "dim-model"); // 3-dim query
      expect(results).to.have.length(0);
    });
  });

  describe("cacheSearchResults / getSearchResults", () => {
    it("should cache and retrieve search results", async () => {
      const results = [{ itemID: 1, score: 0.9, snippet: "test" }];
      await cacheSearchResults("machine learning", results);
      const retrieved = await getSearchResults("machine learning");
      expect(retrieved).to.deep.equal(results);
    });

    it("should return null for uncached query", async () => {
      expect(await getSearchResults("nonexistent query xyz")).to.be.null;
    });
  });

  describe("cacheFulltext / getFulltext", () => {
    it("should cache and retrieve fulltext", async () => {
      await cacheFulltext(42, "Full paper text here");
      expect(await getFulltext(42)).to.equal("Full paper text here");
    });

    it("should return null for uncached item", async () => {
      expect(await getFulltext(999)).to.be.null;
    });
  });

  describe("invalidateItem", () => {
    it("should remove all cache entries for an item", async () => {
      await cacheAIAnalysis(1, { summary: "s", keywords: [], keyPoints: [], confidence: 0.5, model: "m", timestamp: 0 });
      await cacheFulltext(1, "text");
      await cacheEmbedding(1, "model", [0.5]);
      // Add a different item to verify it's not affected
      await cacheAIAnalysis(2, { summary: "s2", keywords: [], keyPoints: [], confidence: 0.5, model: "m", timestamp: 0 });

      await invalidateItem(1);

      expect(await getAIAnalysis(1)).to.be.null;
      expect(await getFulltext(1)).to.be.null;
      expect(await getEmbedding(1, "model")).to.be.null;
      // Item 2 should still be cached
      expect(await getAIAnalysis(2)).to.not.be.null;
    });
  });

  describe("getCacheDiagnostics", () => {
    it("should return diagnostics with stats and formatting", async () => {
      await cacheAIAnalysis(1, { summary: "s", keywords: [], keyPoints: [], confidence: 0.5, model: "m", timestamp: 0 });
      const diag = getCacheDiagnostics();
      expect(diag).to.have.property("stats");
      expect(diag).to.have.property("hitRate");
      expect(diag).to.have.property("entries");
      expect(diag).to.have.property("sizeFormatted");
      expect(diag.entries).to.be.at.least(1);
      expect(diag.sizeFormatted).to.be.a("string");
    });

    it("should format 0 bytes correctly", () => {
      cache.clear();
      const diag = getCacheDiagnostics();
      expect(diag.sizeFormatted).to.equal("0 B");
    });
  });
});
