/**
 * MemoryPrefetcher Tests
 *
 * Tests for the memory prefetcher that injects recent session summaries
 * into system prompts, adjusts summary count by context window size,
 * and formats recent sessions + experience blocks.
 */

import { expect } from "chai";
import sinon from "sinon";

// Import the module — it exports a singleton, but we need the class for fresh instances
import memoryPrefetcherModule from "../../src/core/agent/MemoryPrefetcher";
import MemoryManager from "../../src/core/memory/MemoryManager";

// Create a fresh MemoryPrefetcher instance for each test
const MemoryPrefetcher = memoryPrefetcherModule.constructor as any;

describe("MemoryPrefetcher", () => {
  let prefetcher: any;
  let getRecentSummariesStub: sinon.SinonStub;

  beforeEach(() => {
    prefetcher = new MemoryPrefetcher();
  });

  afterEach(() => {
    sinon.restore();
  });

  // ─── getSummaryLimit ────────────────────────────────────────────

  describe("getSummaryLimit (via prefetchSummaries)", () => {
    beforeEach(() => {
      getRecentSummariesStub = sinon.stub(MemoryManager, "getRecentSummaries").resolves([]);
    });

    it("should return 2 summaries for undefined contextWindow", async () => {
      await prefetcher.prefetchSummaries(undefined);
      expect(getRecentSummariesStub.calledOnceWith(2)).to.be.true;
    });

    it("should return 2 summaries for small contextWindow (< 32000)", async () => {
      await prefetcher.prefetchSummaries(8000);
      expect(getRecentSummariesStub.calledOnceWith(2)).to.be.true;
    });

    it("should return 4 summaries for medium contextWindow (>= 32000)", async () => {
      await prefetcher.prefetchSummaries(32000);
      expect(getRecentSummariesStub.calledOnceWith(4)).to.be.true;
    });

    it("should return 6 summaries for large contextWindow (>= 128000)", async () => {
      await prefetcher.prefetchSummaries(128000);
      expect(getRecentSummariesStub.calledOnceWith(6)).to.be.true;

      getRecentSummariesStub.resetHistory();
      await prefetcher.prefetchSummaries(200000);
      expect(getRecentSummariesStub.calledOnceWith(6)).to.be.true;
    });
  });

  // ─── prefetchSummaries ──────────────────────────────────────────

  describe("prefetchSummaries", () => {
    it("should return empty blocks when no summaries exist", async () => {
      sinon.stub(MemoryManager, "getRecentSummaries").resolves([]);

      const result = await prefetcher.prefetchSummaries();

      expect(result.entries).to.deep.equal([]);
      expect(result.recentSessionsBlock).to.equal("");
      expect(result.experienceBlock).to.equal("");
    });

    it("should parse valid summary entries", async () => {
      const summaries = [
        {
          id: "s1",
          content: JSON.stringify({
            summary: "Discussed transformer architectures",
            topics: ["attention", "transformers"],
          }),
        },
      ];
      sinon.stub(MemoryManager, "getRecentSummaries").resolves(summaries);

      const result = await prefetcher.prefetchSummaries();

      expect(result.entries).to.have.length(1);
      expect(result.entries[0].data.summary).to.equal("Discussed transformer architectures");
      expect(result.entries[0].data.topics).to.deep.equal(["attention", "transformers"]);
    });

    it("should skip entries without summary field", async () => {
      const summaries = [
        {
          id: "s1",
          content: JSON.stringify({ topics: ["test"] }), // no summary
        },
      ];
      sinon.stub(MemoryManager, "getRecentSummaries").resolves(summaries);

      const result = await prefetcher.prefetchSummaries();
      expect(result.entries).to.have.length(0);
    });

    it("should skip malformed JSON entries", async () => {
      const summaries = [
        { id: "s1", content: "not-valid-json" },
        { id: "s2", content: JSON.stringify({ summary: "valid entry" }) },
      ];
      sinon.stub(MemoryManager, "getRecentSummaries").resolves(summaries);

      const result = await prefetcher.prefetchSummaries();
      expect(result.entries).to.have.length(1);
      expect(result.entries[0].data.summary).to.equal("valid entry");
    });
  });

  // ─── formatRecentSessions ───────────────────────────────────────

  describe("formatRecentSessions (via prefetchSummaries)", () => {
    it("should include topics in the output", async () => {
      const summaries = [
        {
          id: "s1",
          content: JSON.stringify({
            summary: "Read about BERT models",
            topics: ["bert", "nlp"],
          }),
        },
      ];
      sinon.stub(MemoryManager, "getRecentSummaries").resolves(summaries);

      const result = await prefetcher.prefetchSummaries();

      expect(result.recentSessionsBlock).to.include("bert, nlp");
      expect(result.recentSessionsBlock).to.include("Read about BERT models");
      expect(result.recentSessionsBlock).to.include("<recent-sessions>");
    });

    it("should include pending tasks from structured data", async () => {
      const summaries = [
        {
          id: "s1",
          content: JSON.stringify({
            summary: "Working on literature review",
            topics: [],
            structured: {
              pendingTasks: ["Complete section 2", "Add references"],
            },
          }),
        },
      ];
      sinon.stub(MemoryManager, "getRecentSummaries").resolves(summaries);

      const result = await prefetcher.prefetchSummaries();

      expect(result.recentSessionsBlock).to.include("Pending:");
      expect(result.recentSessionsBlock).to.include("Complete section 2");
      expect(result.recentSessionsBlock).to.include("Add references");
    });

    it("should not include topics line when topics is empty", async () => {
      const summaries = [
        {
          id: "s1",
          content: JSON.stringify({
            summary: "A simple session",
            topics: [],
          }),
        },
      ];
      sinon.stub(MemoryManager, "getRecentSummaries").resolves(summaries);

      const result = await prefetcher.prefetchSummaries();
      expect(result.recentSessionsBlock).to.not.include("(topics:");
    });
  });

  // ─── formatExperience ───────────────────────────────────────────

  describe("formatExperience (via prefetchSummaries)", () => {
    it("should include tool usage from structured data", async () => {
      const summaries = [
        {
          id: "s1",
          content: JSON.stringify({
            summary: "Session with tools",
            topics: [],
            structured: {
              toolsUsed: ["searchLibrary", "readPDF", "searchLibrary"],
            },
          }),
        },
      ];
      sinon.stub(MemoryManager, "getRecentSummaries").resolves(summaries);

      const result = await prefetcher.prefetchSummaries();

      expect(result.experienceBlock).to.include("searchLibrary (2x)");
      expect(result.experienceBlock).to.include("readPDF (1x)");
      expect(result.experienceBlock).to.include("<recent-experience>");
    });

    it("should include errors from structured data (max 3)", async () => {
      const summaries = [
        {
          id: "s1",
          content: JSON.stringify({
            summary: "Error session",
            topics: [],
            structured: {
              errors: ["PDF parse error", "API timeout", "Rate limited", "Extra error"],
            },
          }),
        },
      ];
      sinon.stub(MemoryManager, "getRecentSummaries").resolves(summaries);

      const result = await prefetcher.prefetchSummaries();

      expect(result.experienceBlock).to.include("PDF parse error");
      expect(result.experienceBlock).to.include("API timeout");
      expect(result.experienceBlock).to.include("Rate limited");
      // 4th error should be cut off
      expect(result.experienceBlock).to.not.include("Extra error");
    });

    it("should return empty string when no tools or errors", async () => {
      const summaries = [
        {
          id: "s1",
          content: JSON.stringify({
            summary: "Plain session",
            topics: [],
          }),
        },
      ];
      sinon.stub(MemoryManager, "getRecentSummaries").resolves(summaries);

      const result = await prefetcher.prefetchSummaries();
      expect(result.experienceBlock).to.equal("");
    });
  });

  // ─── Cache behavior ─────────────────────────────────────────────

  describe("cache behavior", () => {
    it("should reuse cached entries on second call to fetchRecentSessionsBlock", async () => {
      const summaries = [
        {
          id: "s1",
          content: JSON.stringify({
            summary: "Cached session",
            topics: ["cache"],
          }),
        },
      ];
      const stub = sinon.stub(MemoryManager, "getRecentSummaries").resolves(summaries);

      // First call fetches from DB
      const block1 = await prefetcher.fetchRecentSessionsBlock();
      expect(stub.callCount).to.equal(1);
      expect(block1).to.include("Cached session");

      // Second call should use cache
      const block2 = await prefetcher.fetchRecentSessionsBlock();
      expect(stub.callCount).to.equal(1); // No additional call
      expect(block2).to.equal(block1);
    });

    it("should clear cache when clearCache is called", async () => {
      const summaries = [
        {
          id: "s1",
          content: JSON.stringify({ summary: "Session A", topics: [] }),
        },
      ];
      const stub = sinon.stub(MemoryManager, "getRecentSummaries").resolves(summaries);

      await prefetcher.fetchRecentSessionsBlock();
      expect(stub.callCount).to.equal(1);

      prefetcher.clearCache();

      // Should fetch again after cache cleared
      const newSummaries = [
        {
          id: "s2",
          content: JSON.stringify({ summary: "Session B", topics: [] }),
        },
      ];
      stub.resolves(newSummaries);

      await prefetcher.fetchRecentSessionsBlock();
      expect(stub.callCount).to.equal(2);
    });

    it("should share cache between fetchRecentSessionsBlock and fetchExperienceBlock", async () => {
      const summaries = [
        {
          id: "s1",
          content: JSON.stringify({
            summary: "Tool session",
            topics: [],
            structured: { toolsUsed: ["search"], errors: ["err"] },
          }),
        },
      ];
      const stub = sinon.stub(MemoryManager, "getRecentSummaries").resolves(summaries);

      await prefetcher.fetchRecentSessionsBlock();
      await prefetcher.fetchExperienceBlock();

      // Both should share the same DB query
      expect(stub.callCount).to.equal(1);
    });
  });
});
