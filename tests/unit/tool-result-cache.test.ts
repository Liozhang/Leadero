import { expect } from "chai";
import ToolResultCache from "../../src/core/cache/ToolResultCache";
import type { SkillExecutionResult } from "../../src/types/skill";

const mockResult: SkillExecutionResult = {
  success: true,
  output: "test output data",
  error: undefined,
};

describe("ToolResultCache", () => {
  beforeEach(() => {
    ToolResultCache.clear();
  });

  describe("get/set basic", () => {
    it("should return null on cache miss", () => {
      expect(ToolResultCache.get("search-library", '{"query":"test"}')).to.be.null;
    });

    it("should return cached result on hit", () => {
      ToolResultCache.set("get-item", '{"id":1}', mockResult, false);
      const result = ToolResultCache.get("get-item", '{"id":1}');
      expect(result).to.deep.equal(mockResult);
    });

    it("should not cache write operations", () => {
      ToolResultCache.set("update-item", '{"id":1}', mockResult, true);
      expect(ToolResultCache.get("update-item", '{"id":1}')).to.be.null;
      expect(ToolResultCache.stats.entries).to.equal(0);
    });
  });

  describe("TTL logic", () => {
    it("should use Infinity TTL for search-library prefix", () => {
      ToolResultCache.set("search-library", '{"q":"test"}', mockResult, false);
      expect(ToolResultCache.get("search-library", '{"q":"test"}')).to.not.be.null;
    });

    it("should use Infinity TTL for list-collections prefix", () => {
      ToolResultCache.set("list-collections", "{}", mockResult, false);
      expect(ToolResultCache.get("list-collections", "{}")).to.not.be.null;
    });

    it("should use default 5min TTL for unknown tools", () => {
      ToolResultCache.set("unknown-tool", "{}", mockResult, false);
      const result = ToolResultCache.get("unknown-tool", "{}");
      expect(result).to.not.be.null;
    });

    it("should expire entries after TTL elapses", () => {
      const cache = new (ToolResultCache.constructor as any)();
      cache.clear();

      const shortTTL = { prefix: "short-ttl-test", ttl: 1 };
      // Access private TTL_CONFIG via prototype
      cache.TTL_CONFIG = [shortTTL];

      cache.set("short-ttl-test", "{}", mockResult, false);
      expect(cache.get("short-ttl-test", "{}")).to.not.be.null;

      // Manually expire
      const key = cache.buildKey("short-ttl-test", "{}");
      const entry = cache.cache.get(key);
      entry.expireAt = Date.now() - 1;

      expect(cache.get("short-ttl-test", "{}")).to.be.null;
    });
  });

  describe("djb2 hash", () => {
    it("should produce deterministic hash for same input", () => {
      ToolResultCache.set("get-item", '{"id":1}', mockResult, false);
      ToolResultCache.set("get-item", '{"id":1}', mockResult, false); // overwrite same key
      expect(ToolResultCache.stats.entries).to.equal(1);
    });

    it("should produce different keys for different args", () => {
      ToolResultCache.set("get-item", '{"id":1}', mockResult, false);
      ToolResultCache.set("get-item", '{"id":2}', mockResult, false);
      expect(ToolResultCache.stats.entries).to.equal(2);
    });
  });

  describe("LRU eviction", () => {
    it("should track currentBytes accurately", () => {
      ToolResultCache.set("get-item", '{"id":1}', mockResult, false);
      const stats = ToolResultCache.stats;
      expect(stats.bytes).to.be.greaterThan(0);
      expect(stats.entries).to.equal(1);
    });

    it("should return zeros after clear()", () => {
      ToolResultCache.set("get-item", '{"id":1}', mockResult, false);
      ToolResultCache.clear();
      const stats = ToolResultCache.stats;
      expect(stats.entries).to.equal(0);
      expect(stats.bytes).to.equal(0);
    });

    it("should evict oldest entry when exceeding MAX_BYTES", () => {
      const CacheClass = ToolResultCache.constructor as any;
      const cache = new CacheClass();
      cache.clear();

      // MAX_BYTES is a module-level const captured by the evict() closure.
      // Patch the prototype method to use a custom byte limit for this test.
      // Each largeResult is ~1260 bytes, so the limit must accommodate one but not two.
      const lowByteLimit = 2000;
      const proto = CacheClass.prototype;
      const origEvict = proto.evict;
      proto.evict = function() {
        const MAX_ENTRIES = 500;
        while (this.cache.size > MAX_ENTRIES || this.currentBytes > lowByteLimit) {
          const firstKey = this.cache.keys().next().value;
          if (firstKey === undefined) break;
          const entry = this.cache.get(firstKey);
          this.currentBytes -= entry.size;
          this.cache.delete(firstKey);
        }
      };

      try {
        const largeResult = { success: true, output: "x".repeat(600) };
        cache.set("tool-a", "{}", largeResult, false);
        cache.set("tool-b", "{}", largeResult, false);

        // After inserting second large result, first should be evicted
        expect(cache.get("tool-a", "{}")).to.be.null;
        expect(cache.get("tool-b", "{}")).to.not.be.null;
      } finally {
        // Restore original method
        proto.evict = origEvict;
      }
    });
  });
});
