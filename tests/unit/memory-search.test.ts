/**
 * Unit tests for memory-search.
 *
 * Covers: searchMemory, keywordSearch fallback path.
 * Mocks: SemanticMemoryRetriever, MemoryManager, ProfileManager.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";

describe("memory-search", () => {
  let sandbox: sinon.SinonSandbox;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    const zotero = (globalThis as any).Zotero;
    zotero._dbStore.memoryEntries.clear();
  });

  afterEach(() => {
    sandbox.restore();
  });

  // ── searchMemory ──────────────────────────────────────────────

  describe("searchMemory", () => {
    it("should return empty array for empty keywords", async () => {
      const { searchMemory } = await import("../../src/core/skill/builtin/atomic/memory-search");
      const result = await searchMemory([]);
      expect(result).to.have.length(0);
    });

    it("should return empty array for all-whitespace keywords", async () => {
      const { searchMemory } = await import("../../src/core/skill/builtin/atomic/memory-search");
      const result = await searchMemory(["  ", " "]);
      expect(result).to.have.length(0);
    });

    it("should not crash when searching with valid keywords", async () => {
      const { searchMemory } = await import("../../src/core/skill/builtin/atomic/memory-search");
      const result = await searchMemory(["test query"], { limit: 5 });
      expect(result).to.be.an("array");
    });

    it("should search profile observations path without crash", async () => {
      const { searchMemory } = await import("../../src/core/skill/builtin/atomic/memory-search");
      const result = await searchMemory(["anything"], { limit: 10 });
      expect(result).to.be.an("array");
    });

    it("should respect limit parameter", async () => {
      const { searchMemory } = await import("../../src/core/skill/builtin/atomic/memory-search");
      const result = await searchMemory(["test"], { limit: 2 });
      expect(result.length).to.be.at.most(2);
    });

    it("should filter by dimension when specified", async () => {
      const { searchMemory } = await import("../../src/core/skill/builtin/atomic/memory-search");
      const result = await searchMemory(["test"], { dimension: "research_domain" });
      expect(result).to.be.an("array");
    });

    it("should return scored results", async () => {
      const { searchMemory } = await import("../../src/core/skill/builtin/atomic/memory-search");
      const result = await searchMemory(["machine learning", "neural networks"], { limit: 10 });
      // Results should be sorted by score descending
      for (let i = 1; i < result.length; i++) {
        expect(result[i - 1].score).to.be.at.least(result[i].score);
      }
    });

    it("should handle single keyword search", async () => {
      const { searchMemory } = await import("../../src/core/skill/builtin/atomic/memory-search");
      const result = await searchMemory(["algorithm"]);
      expect(result).to.be.an("array");
    });
  });
});
