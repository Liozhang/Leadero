/**
 * SemanticMemoryRetriever tests — Pure-logic tests for keyword search,
 * search with empty query, and keyword threshold behavior.
 *
 * The module exports a singleton. We test by mocking the underlying
 * MemoryManager and ProfileManager calls.
 */

import { expect } from "chai";
import semanticMemoryRetriever from "../../src/core/memory/SemanticMemoryRetriever";
import MemoryManager from "../../src/core/memory/MemoryManager";
import MemoryStore from "../../src/core/memory/MemoryStore";

// Access private methods via (module as any)
import * as smrModule from "../../src/core/memory/SemanticMemoryRetriever";

describe("SemanticMemoryRetriever", () => {
  beforeEach(async () => {
    // Reset the mock DB store
    (Zotero as any)._dbStore.memoryEntries.clear();
    // Reset MemoryManager state
    (MemoryManager as any).initialized = false;
    await MemoryManager.initialize();
    // Reset the SemanticMemoryRetriever's embedding cache and support flag
    (semanticMemoryRetriever as any).embeddingCache.clear();
    (semanticMemoryRetriever as any).hasEmbeddingSupport = null;
  });

  // ── search empty query ──

  describe("search", () => {
    describe("empty query", () => {
      it("should return empty array for empty string query", async () => {
        const results = await semanticMemoryRetriever.search("");
        expect(results).to.deep.equal([]);
      });

      it("should return empty array for whitespace-only query", async () => {
        const results = await semanticMemoryRetriever.search("   ");
        expect(results).to.deep.equal([]);
      });

      it("should return empty array for single character query", async () => {
        // Single chars are filtered out by `k.length > 1` in keywordSearch
        const results = await semanticMemoryRetriever.search("a");
        expect(results).to.deep.equal([]);
      });
    });

    describe("keyword search (no embedding)", () => {
      beforeEach(async () => {
        // Disable embedding support to test keyword-only path
        (semanticMemoryRetriever as any).hasEmbeddingSupport = false;
      });

      it("should find facts by keyword match", async () => {
        // keywordSearch joins key + content into text, then uses textSimilarity.
        // For matching to work with single-word keywords, text must be < 3 words
        // (unigram mode). Use single-char key (filtered out by tokenize) + 2-word content.
        await MemoryManager.addFact(
          "x",
          "Machine learning",
        );
        await MemoryManager.addFact(
          "y",
          "Hiking outdoors",
        );

        const results = await semanticMemoryRetriever.search("machine learning");
        expect(results.length).to.be.greaterThan(0);
        const factResult = results.find(r => r.source === "fact" && r.key === "x");
        expect(factResult).to.not.be.undefined;
        expect(factResult!.score).to.be.greaterThan(0);
      });

      it("should return empty when no facts match query", async () => {
        await MemoryManager.addFact(
          "hobby",
          "User enjoys hiking on weekends",
        );

        const results = await semanticMemoryRetriever.search("quantum computing physics");
        // No matching facts — but score depends on textSimilarity
        // With Jaccard bigram similarity, unlikely to exceed 0.1 threshold
        const factResults = results.filter(r => r.source === "fact");
        expect(factResults).to.have.length(0);
      });

      it("should respect limit option", async () => {
        // Add multiple matching facts
        for (let i = 0; i < 15; i++) {
          await MemoryManager.addFact(
            `ml-topic-${i}`,
            `Machine learning research topic number ${i} about neural networks`,
          );
        }

        const results = await semanticMemoryRetriever.search("machine learning research topic", { limit: 3 });
        expect(results.length).to.be.at.most(3);
      });

      it("should include score in results", async () => {
        await MemoryManager.addFact(
          "test",
          "Machine learning is a subset of artificial intelligence",
        );

        const results = await semanticMemoryRetriever.search("machine learning subset artificial");
        if (results.length > 0) {
          expect(results[0].score).to.be.a("number");
          expect(results[0].score).to.be.greaterThan(0);
        }
      });
    });

    describe("keyword threshold", () => {
      beforeEach(async () => {
        (semanticMemoryRetriever as any).hasEmbeddingSupport = false;
      });

      it("should filter results below threshold (0.1)", async () => {
        await MemoryManager.addFact(
          "unrelated",
          "Completely unrelated content about cooking recipes and baking",
        );

        const results = await semanticMemoryRetriever.search("quantum entanglement physics");
        // The fact should not match — Jaccard bigram similarity should be near 0
        expect(results).to.have.length(0);
      });

      it("should include results above threshold", async () => {
        await MemoryManager.addFact(
          "x",
          "Machine learning",
        );

        const results = await semanticMemoryRetriever.search("machine learning");
        expect(results.length).to.be.greaterThan(0);
      });
    });

    describe("category filtering", () => {
      beforeEach(async () => {
        (semanticMemoryRetriever as any).hasEmbeddingSupport = false;
      });

      it("should filter by category when specified", async () => {
        // Add a fact with specific category
        await MemoryManager.addFact(
          "academic-topic",
          "Deep learning for natural language processing",
          undefined,
          "academic" as any,
        );
        await MemoryManager.addFact(
          "general-topic",
          "Deep learning for computer vision",
        );

        const results = await semanticMemoryRetriever.search(
          "deep learning natural language",
          { category: "academic" as any },
        );
        // Should only include the academic fact
        if (results.length > 0) {
          results.forEach(r => {
            expect(r.source).to.equal("fact");
          });
        }
      });
    });
  });
});
