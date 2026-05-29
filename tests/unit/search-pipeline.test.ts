/**
 * SearchPipeline tests — config normalization, URL normalization,
 * JSON parsing, and merge/deduplicate logic.
 *
 * Focuses on pure-function behavior accessible via (instance as any).
 * Does not test run() (requires extensive mock of search providers).
 */

import { expect } from "chai";
import SearchPipeline from "../../src/core/search/SearchPipeline";
import type { SearchPipelineConfig, FusionPaper } from "../../src/core/search/SearchPipeline";

// ── Helpers ──

function makeConfig(overrides: Partial<SearchPipelineConfig> = {}): SearchPipelineConfig {
  return {
    query: "test query",
    maxRounds: 3,
    maxResultsPerRound: 20,
    maxTotalResults: 50,
    scoreThreshold: 50,
    aiWeight: 0.7,
    ...overrides,
  };
}

function makeFusionPaper(overrides: Partial<FusionPaper> = {}): FusionPaper {
  return {
    title: "Test Paper",
    authors: "Author One",
    year: 2024,
    doi: "10.1234/test",
    abstract: "Test abstract",
    citationCount: 10,
    source: "openalex",
    url: "https://example.com/paper1",
    heuristicScore: 60,
    aiScore: 70,
    fusedScore: 67,
    round: 1,
    searchSources: ["openalex"],
    fullTextAvailable: false,
    paperType: "original",
    isRoundup: false,
    isBreakthrough: false,
    frontierScore: 50,
    primaryDomain: "CS",
    tags: ["test"],
    relevanceReason: "test",
    keyContribution: "test",
    queryOrigin: "test query",
    ...overrides,
  };
}

// ── Tests ──

describe("SearchPipeline", () => {
  describe("constructor config normalization", () => {
    it("should apply defaults for missing config values", () => {
      const config = makeConfig({ maxRounds: undefined as any });
      const pipeline = new SearchPipeline(config);
      const inner = (pipeline as any).config;

      expect(inner.maxResultsPerRound).to.equal(20);
      expect(inner.maxTotalResults).to.equal(50);
      expect(inner.scoreThreshold).to.equal(50);
      expect(inner.aiWeight).to.equal(0.7);
      expect(inner.sources).to.deep.equal([
        "openalex", "semantic-scholar", "crossref", "arxiv", "europe-pmc", "pubmed",
      ]);
    });

    it("should clamp maxRounds > 5 to 5", () => {
      const config = makeConfig({ maxRounds: 10 });
      const pipeline = new SearchPipeline(config);
      expect((pipeline as any).config.maxRounds).to.equal(5);
    });

    it("should keep maxRounds at 5 when exactly 5", () => {
      const config = makeConfig({ maxRounds: 5 });
      const pipeline = new SearchPipeline(config);
      expect((pipeline as any).config.maxRounds).to.equal(5);
    });

    it("should allow maxRounds less than 5", () => {
      const config = makeConfig({ maxRounds: 2 });
      const pipeline = new SearchPipeline(config);
      expect((pipeline as any).config.maxRounds).to.equal(2);
    });

    it("should default maxRounds to 3 when undefined or 0", () => {
      const pipeline1 = new SearchPipeline(makeConfig({ maxRounds: undefined as any }));
      expect((pipeline1 as any).config.maxRounds).to.equal(3);

      const pipeline2 = new SearchPipeline(makeConfig({ maxRounds: 0 }));
      expect((pipeline2 as any).config.maxRounds).to.equal(3);
    });

    it("should use custom sources when provided", () => {
      const config = makeConfig({ sources: ["arxiv", "semantic-scholar"] });
      const pipeline = new SearchPipeline(config);
      expect((pipeline as any).config.sources).to.deep.equal(["arxiv", "semantic-scholar"]);
    });

    it("should use default sources when empty array provided", () => {
      const config = makeConfig({ sources: [] });
      const pipeline = new SearchPipeline(config);
      expect((pipeline as any).config.sources).to.deep.equal([
        "openalex", "semantic-scholar", "crossref", "arxiv", "europe-pmc", "pubmed",
      ]);
    });

    it("should use custom scoreThreshold", () => {
      const config = makeConfig({ scoreThreshold: 70 });
      const pipeline = new SearchPipeline(config);
      expect((pipeline as any).config.scoreThreshold).to.equal(70);
    });

    it("should use custom aiWeight", () => {
      const config = makeConfig({ aiWeight: 0.5 });
      const pipeline = new SearchPipeline(config);
      expect((pipeline as any).config.aiWeight).to.equal(0.5);
    });

    it("should preserve abortSignal", () => {
      const controller = new AbortController();
      const config = makeConfig({ abortSignal: controller.signal });
      const pipeline = new SearchPipeline(config);
      expect((pipeline as any).config.abortSignal).to.equal(controller.signal);
    });

    it("should preserve query", () => {
      const config = makeConfig({ query: "machine learning" });
      const pipeline = new SearchPipeline(config);
      expect((pipeline as any).config.query).to.equal("machine learning");
    });

    it("should default includeWebSearch to false", () => {
      const config = makeConfig({});
      const pipeline = new SearchPipeline(config);
      expect((pipeline as any).config.includeWebSearch).to.be.false;
    });

    it("should set includeWebSearch to true when specified", () => {
      const config = makeConfig({ includeWebSearch: true });
      const pipeline = new SearchPipeline(config);
      expect((pipeline as any).config.includeWebSearch).to.be.true;
    });
  });

  describe("normalizeUrl", () => {
    let pipeline: SearchPipeline;

    beforeEach(() => {
      pipeline = new SearchPipeline(makeConfig());
    });

    it("should normalize URL by removing www and trailing slashes", () => {
      const result = (pipeline as any).normalizeUrl("https://www.example.com/path/");
      expect(result).to.equal("https://example.com/path");
    });

    it("should lowercase the URL", () => {
      const result = (pipeline as any).normalizeUrl("https://Example.COM/Path");
      expect(result).to.equal("https://example.com/path");
    });

    it("should handle URL without trailing slash", () => {
      const result = (pipeline as any).normalizeUrl("https://example.com/path");
      expect(result).to.equal("https://example.com/path");
    });

    it("should handle URL with multiple trailing slashes", () => {
      const result = (pipeline as any).normalizeUrl("https://example.com/path///");
      expect(result).to.equal("https://example.com/path");
    });

    it("should handle invalid URL gracefully", () => {
      const result = (pipeline as any).normalizeUrl("not-a-url");
      expect(result).to.equal("not-a-url");
    });

    it("should handle empty string", () => {
      const result = (pipeline as any).normalizeUrl("");
      expect(result).to.equal("");
    });

    it("should preserve protocol", () => {
      const result = (pipeline as any).normalizeUrl("http://example.com/path");
      expect(result).to.contain("http://");
    });

    it("should normalize www subdomain", () => {
      const result = (pipeline as any).normalizeUrl("https://www.nature.com/articles/s41586-024-07386");
      expect(result).to.equal("https://nature.com/articles/s41586-024-07386");
    });
  });

  describe("parseJSON", () => {
    let pipeline: SearchPipeline;

    beforeEach(() => {
      pipeline = new SearchPipeline(makeConfig());
    });

    it("should parse valid JSON string", () => {
      const result = (pipeline as any).parseJSON('{"key": "value"}');
      expect(result).to.deep.equal({ key: "value" });
    });

    it("should parse valid JSON array", () => {
      const result = (pipeline as any).parseJSON("[1, 2, 3]");
      expect(result).to.deep.equal([1, 2, 3]);
    });

    it("should parse JSON inside code fences", () => {
      const input = '```json\n{"key": "value"}\n```';
      const result = (pipeline as any).parseJSON(input);
      expect(result).to.deep.equal({ key: "value" });
    });

    it("should parse JSON inside code fences without language hint", () => {
      const input = '```\n{"key": "value"}\n```';
      const result = (pipeline as any).parseJSON(input);
      expect(result).to.deep.equal({ key: "value" });
    });

    it("should return null for empty string", () => {
      expect((pipeline as any).parseJSON("")).to.be.null;
    });

    it("should return null for null input", () => {
      expect((pipeline as any).parseJSON(null)).to.be.null;
    });

    it("should return null for undefined input", () => {
      expect((pipeline as any).parseJSON(undefined)).to.be.null;
    });

    it("should extract JSON object from mixed text", () => {
      const input = 'Here is the result: {"evaluations": []} end';
      const result = (pipeline as any).parseJSON(input);
      expect(result).to.deep.equal({ evaluations: [] });
    });

    it("should return null for text without JSON", () => {
      const input = "This is just plain text with no JSON at all.";
      expect((pipeline as any).parseJSON(input)).to.be.null;
    });
  });

  describe("mergeAndDeduplicate", () => {
    let pipeline: SearchPipeline;

    beforeEach(() => {
      pipeline = new SearchPipeline(makeConfig());
    });

    it("should return academic papers when no web papers", () => {
      const academics = [makeFusionPaper({ title: "Paper A" })];
      const result = (pipeline as any).mergeAndDeduplicate(academics, []);
      expect(result).to.have.length(1);
      expect(result[0].title).to.equal("Paper A");
    });

    it("should add web papers to academic papers", () => {
      const academics = [makeFusionPaper({ title: "Paper A" })];
      const webPapers = [{
        title: "Web Paper B",
        url: "https://example.com/web-b",
        snippet: "A snippet from the web",
        source: "web",
        queryOrigin: "test query",
      }];

      const result = (pipeline as any).mergeAndDeduplicate(academics, webPapers);
      expect(result).to.have.length(2);
    });

    it("should deduplicate by URL", () => {
      const academics = [makeFusionPaper({ url: "https://example.com/same" })];
      const webPapers = [{
        title: "Duplicate Web Paper",
        url: "https://example.com/same",
        snippet: "",
        source: "web",
        queryOrigin: "test",
      }];

      const result = (pipeline as any).mergeAndDeduplicate(academics, webPapers);
      expect(result).to.have.length(1);
    });

    it("should deduplicate by Jaccard title similarity > 0.8", () => {
      const academics = [makeFusionPaper({
        title: "Deep Learning for Protein Structure Prediction Using Neural Networks",
        url: "https://academic.com/paper1",
      })];
      const webPapers = [{
        title: "Deep Learning for Protein Structure Prediction Using Neural Networks",
        url: "https://web.com/different-url",
        snippet: "",
        source: "web",
        queryOrigin: "test",
      }];

      const result = (pipeline as any).mergeAndDeduplicate(academics, webPapers);
      // Same title → Jaccard = 1.0 → deduped
      expect(result).to.have.length(1);
    });

    it("should keep web papers with different titles", () => {
      const academics = [makeFusionPaper({
        title: "Completely Different Academic Paper Title",
        url: "https://academic.com/paper1",
      })];
      const webPapers = [{
        title: "Web Paper About Something Entirely Different",
        url: "https://web.com/paper2",
        snippet: "Some content here",
        source: "web",
        queryOrigin: "test",
      }];

      const result = (pipeline as any).mergeAndDeduplicate(academics, webPapers);
      expect(result).to.have.length(2);
    });

    it("should assign heuristic and fused scores to web papers", () => {
      const webPapers = [{
        title: "A reasonably long web paper title about deep learning research",
        url: "https://example.com/web-paper",
        snippet: "This is a longer snippet that provides context about the paper and its contributions to the field of artificial intelligence.",
        source: "web",
        queryOrigin: "test",
      }];

      const result = (pipeline as any).mergeAndDeduplicate([], webPapers);
      expect(result).to.have.length(1);
      expect(result[0].heuristicScore).to.be.greaterThan(0);
      expect(result[0].fusedScore).to.be.greaterThan(0);
      expect(result[0].paperType).to.equal("web");
      expect(result[0].fullTextAvailable).to.be.false;
    });

    it("should cap heuristic score at 60 for web papers", () => {
      const webPapers = [{
        title: "Title of a good length paper title about deep learning",
        url: "https://nature.com/articles/test",
        snippet: "x".repeat(300), // Long snippet
        source: "web",
        queryOrigin: "test",
      }];

      const result = (pipeline as any).mergeAndDeduplicate([], webPapers);
      expect(result[0].heuristicScore).to.be.at.most(60);
    });

    it("should return only academic papers when web papers is empty array", () => {
      const academics = [
        makeFusionPaper({ title: "A" }),
        makeFusionPaper({ title: "B" }),
      ];
      const result = (pipeline as any).mergeAndDeduplicate(academics, []);
      expect(result).to.have.length(2);
    });
  });

  describe("checkAbort", () => {
    it("should throw when abort signal is aborted", () => {
      const controller = new AbortController();
      controller.abort();
      const pipeline = new SearchPipeline(makeConfig({ abortSignal: controller.signal }));

      expect(() => (pipeline as any).checkAbort()).to.throw("cancelled");
    });

    it("should not throw when abort signal is not aborted", () => {
      const controller = new AbortController();
      const pipeline = new SearchPipeline(makeConfig({ abortSignal: controller.signal }));

      expect(() => (pipeline as any).checkAbort()).to.not.throw();
    });

    it("should not throw when no abort signal", () => {
      const pipeline = new SearchPipeline(makeConfig());
      expect(() => (pipeline as any).checkAbort()).to.not.throw();
    });
  });
});
