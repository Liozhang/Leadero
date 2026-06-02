/**
 * DiscoveryEngine tests — Pure-logic tests for deduplication, query Jaccard dedup,
 * domain filtering, blacklist/whitelist management, and parseJSON.
 *
 * Does NOT test AI-powered methods (extractConceptsWithAI, discoverRelated, etc.)
 * or methods requiring Zotero.Search.
 */

import { expect } from "chai";
import { DiscoveryEngine, deduplicateQueriesJaccard, filterByTitleKeywords } from "../../src/core/search/DiscoveryEngine";

// ── Access private methods via prototype ──
const deduplicate = (engine: DiscoveryEngine, articles: any[]) =>
  (engine as any).deduplicate.call(engine, articles);

const filterByDomain = (engine: DiscoveryEngine, papers: any[]) =>
  (engine as any).filterByDomain.call(engine, papers);

const parseJSON = (engine: DiscoveryEngine, content: string) =>
  (engine as any).parseJSON.call(engine, content);

// Helper to clear discovery prefs between tests
function clearDiscoveryPrefs() {
  Zotero.Prefs.clear("extensions.zotero.leadero.discovery.blacklist", true);
  Zotero.Prefs.clear("extensions.zotero.leadero.discovery.whitelist", true);
}

describe("DiscoveryEngine", () => {
  let engine: DiscoveryEngine;

  beforeEach(() => {
    clearDiscoveryPrefs();
    // Create engine with null provider (no AI)
    engine = new DiscoveryEngine(null as any);
  });

  // ── isAvailable ──

  describe("isAvailable", () => {
    it("should return false when no provider is configured", () => {
      expect(engine.isAvailable()).to.equal(false);
    });
  });

  // ── deduplicate ──

  describe("deduplicate", () => {
    it("should deduplicate by DOI (case-insensitive)", () => {
      const articles = [
        { title: "Paper A", doi: "10.1234/test.001", abstract: "Abstract A" },
        { title: "Paper A Duplicate", doi: "10.1234/TEST.001", abstract: "", pdfUrl: "http://test.com/a.pdf" },
      ];

      const result = deduplicate(engine, articles);
      expect(result).to.have.length(1);
      expect(result[0].doi).to.equal("10.1234/test.001");
      // Merged info from duplicate
      expect(result[0].abstract).to.equal("Abstract A");
      expect(result[0].pdfUrl).to.equal("http://test.com/a.pdf");
    });

    it("should deduplicate by title similarity (normalized)", () => {
      const articles = [
        { title: "Deep Learning for Protein Structure Prediction!", doi: "", abstract: "A" },
        { title: "Deep Learning for Protein Structure Prediction", doi: "", abstract: "B" },
      ];

      const result = deduplicate(engine, articles);
      expect(result).to.have.length(1);
    });

    it("should skip articles with very short normalized titles (< 10 chars)", () => {
      const articles = [
        { title: "Short", doi: "", abstract: "" },
        { title: "Short", doi: "", abstract: "" },
      ];

      const result = deduplicate(engine, articles);
      // Both have titleKey < 10 chars so both are skipped by dedup
      expect(result).to.have.length(0);
    });

    it("should preserve articles with unique DOIs", () => {
      const articles = [
        { title: "Paper A", doi: "10.1/a", abstract: "" },
        { title: "Paper B", doi: "10.1/b", abstract: "" },
      ];

      const result = deduplicate(engine, articles);
      expect(result).to.have.length(2);
    });

    it("should handle articles without DOI or title", () => {
      const articles = [
        { doi: "", title: "", abstract: "Something" },
      ];

      const result = deduplicate(engine, articles);
      // No DOI, empty title → titleKey is empty (< 10 chars) → skipped
      expect(result).to.have.length(0);
    });

    it("should merge info from duplicates", () => {
      const articles = [
        { title: "Machine Learning Survey", doi: "", abstract: "", pdfUrl: "", citationCount: 0, containerTitle: "" },
        { title: "Machine Learning Survey", doi: "", abstract: "ML survey abstract", pdfUrl: "http://a.com", citationCount: 50, containerTitle: "Nature" },
      ];

      const result = deduplicate(engine, articles);
      expect(result).to.have.length(1);
      // The first entry should be enriched with info from the second
      expect(result[0].abstract).to.equal("ML survey abstract");
      expect(result[0].pdfUrl).to.equal("http://a.com");
      expect(result[0].citationCount).to.equal(50);
      expect(result[0].containerTitle).to.equal("Nature");
    });
  });

  // ── deduplicateQueriesJaccard ──

  describe("deduplicateQueriesJaccard", () => {
    it("should deduplicate near-identical queries", () => {
      const queries = [
        "machine learning for image classification",
        "machine learning for image classification methods",
        "deep learning for natural language processing",
      ];

      const result = deduplicateQueriesJaccard(queries);
      // First two are very similar (high Jaccard) → should be deduped
      expect(result.length).to.be.lessThan(queries.length);
      expect(result.length).to.be.at.least(1);
    });

    it("should preserve clearly different queries", () => {
      const queries = [
        "protein structure prediction",
        "autonomous driving systems",
        "climate change modeling",
      ];

      const result = deduplicateQueriesJaccard(queries);
      expect(result).to.have.length(3);
    });

    it("should handle single query", () => {
      const result = deduplicateQueriesJaccard(["single query"]);
      expect(result).to.deep.equal(["single query"]);
    });

    it("should handle empty array", () => {
      const result = deduplicateQueriesJaccard([]);
      expect(result).to.deep.equal([]);
    });

    it("should deduplicate exact case-insensitive duplicates", () => {
      const queries = [
        "Deep Learning Survey",
        "deep learning survey",
        "DEEP LEARNING SURVEY",
      ];

      const result = deduplicateQueriesJaccard(queries);
      expect(result).to.have.length(1);
    });

    it("should handle Chinese text deduplication", () => {
      const queries = [
        "深度学习在蛋白质结构预测中的应用",
        "深度学习在蛋白质结构预测",
        "自然语言处理技术综述",
      ];

      const result = deduplicateQueriesJaccard(queries);
      // First two share many Chinese bigrams → deduped
      expect(result.length).to.be.lessThan(3);
      expect(result.length).to.be.at.least(1);
    });
  });

  // ── filterByDomain ──

  describe("filterByDomain", () => {
    it("should filter papers with blacklisted domain in URL", () => {
      // Set blacklist with a domain
      engine.addToBlacklist("domains", "academia.edu");

      const papers = [
        { title: "Good Paper", url: "https://arxiv.org/paper1" },
        { title: "Bad Paper", url: "https://academia.edu/paper2" },
      ];

      const result = filterByDomain(engine, papers);
      expect(result).to.have.length(1);
      expect(result[0].title).to.equal("Good Paper");
    });

    it("should filter papers with blacklisted journal", () => {
      engine.addToBlacklist("journals", "predatory journal");

      const papers = [
        { title: "Good Paper", containerTitle: "Nature", url: "" },
        { title: "Bad Paper", containerTitle: "International Predatory Journal of Science", url: "" },
      ];

      const result = filterByDomain(engine, papers);
      expect(result).to.have.length(1);
      expect(result[0].title).to.equal("Good Paper");
    });

    it("should pass papers with whitelisted domain", () => {
      engine.addToWhitelist("domains", "arxiv.org");

      const papers = [
        { title: "ArXiv Paper", url: "https://arxiv.org/paper1" },
      ];

      const result = filterByDomain(engine, papers);
      expect(result).to.have.length(1);
    });

    it("should pass all papers when no filter configured", () => {
      const papers = [
        { title: "Paper 1", url: "https://example.com/a" },
        { title: "Paper 2", url: "https://other.com/b" },
      ];

      const result = filterByDomain(engine, papers);
      expect(result).to.have.length(2);
    });

    it("should check pdfUrl and oaUrl for domain match", () => {
      engine.addToBlacklist("domains", "researchgate.net");

      const papers = [
        { title: "Paper A", url: "", pdfUrl: "https://researchgate.net/file.pdf" },
        { title: "Paper B", url: "", oaUrl: "https://researchgate.net/oa" },
        { title: "Paper C", url: "https://arxiv.org/clean" },
      ];

      const result = filterByDomain(engine, papers);
      expect(result).to.have.length(1);
      expect(result[0].title).to.equal("Paper C");
    });
  });

  // ── Blacklist management ──

  describe("getBlacklist / addToBlacklist / removeFromBlacklist", () => {
    it("should include default domains in blacklist", () => {
      const blacklist = engine.getBlacklist();
      expect(blacklist.domains).to.include("academia.edu");
      expect(blacklist.domains).to.include("researchgate.net");
      expect(blacklist.domains).to.include("medium.com");
    });

    it("should add domain to blacklist", () => {
      engine.addToBlacklist("domains", "example.com");
      const blacklist = engine.getBlacklist();
      expect(blacklist.domains).to.include("example.com");
    });

    it("should normalize domain to lowercase", () => {
      engine.addToBlacklist("domains", "EXAMPLE.COM");
      const blacklist = engine.getBlacklist();
      expect(blacklist.domains).to.include("example.com");
    });

    it("should not add duplicate domains", () => {
      engine.addToBlacklist("domains", "test.com");
      engine.addToBlacklist("domains", "test.com");
      const blacklist = engine.getBlacklist();
      const count = blacklist.domains.filter(d => d === "test.com").length;
      expect(count).to.equal(1);
    });

    it("should not add empty values", () => {
      engine.addToBlacklist("domains", "");
      engine.addToBlacklist("domains", "  ");
      const blacklist = engine.getBlacklist();
      expect(blacklist.domains).to.not.include("");
    });

    it("should remove domain from blacklist", () => {
      engine.addToBlacklist("domains", "remove-me.com");
      engine.removeFromBlacklist("domains", "remove-me.com");
      const blacklist = engine.getBlacklist();
      expect(blacklist.domains).to.not.include("remove-me.com");
    });

    it("should add journal to blacklist", () => {
      engine.addToBlacklist("journals", "Test Journal");
      const blacklist = engine.getBlacklist();
      expect(blacklist.journals).to.include("test journal");
    });
  });

  // ── Whitelist management ──

  describe("getWhitelist / addToWhitelist / removeFromWhitelist", () => {
    it("should have domains and journals arrays in whitelist", () => {
      const whitelist = engine.getWhitelist();
      expect(whitelist).to.have.property("domains");
      expect(whitelist).to.have.property("journals");
      expect(Array.isArray(whitelist.domains)).to.equal(true);
      expect(Array.isArray(whitelist.journals)).to.equal(true);
    });

    it("should add and retrieve whitelisted domain", () => {
      engine.addToWhitelist("domains", "arxiv.org");
      const whitelist = engine.getWhitelist();
      expect(whitelist.domains).to.include("arxiv.org");
    });

    it("should remove whitelisted domain", () => {
      engine.addToWhitelist("domains", "temp.com");
      engine.removeFromWhitelist("domains", "temp.com");
      const whitelist = engine.getWhitelist();
      expect(whitelist.domains).to.not.include("temp.com");
    });
  });

  // ── getFilterConfig ──

  describe("getFilterConfig", () => {
    it("should return combined blacklist and whitelist config", () => {
      engine.addToBlacklist("domains", "bad.com");
      engine.addToWhitelist("domains", "good.com");

      const config = engine.getFilterConfig();
      expect(config.blacklist.domains).to.include("bad.com");
      expect(config.whitelist.domains).to.include("good.com");
    });

    it("should return valid config with defaults", () => {
      const config = engine.getFilterConfig();
      expect(config.blacklist).to.have.property("domains");
      expect(config.blacklist).to.have.property("journals");
      expect(config.whitelist).to.have.property("domains");
      expect(config.whitelist).to.have.property("journals");
    });
  });

  // ── parseJSON ──

  describe("parseJSON", () => {
    it("should parse valid JSON object", () => {
      const result = parseJSON(engine, '{"key": "value"}');
      expect(result).to.deep.equal({ key: "value" });
    });

    it("should parse valid JSON array", () => {
      const result = parseJSON(engine, '[1, 2, 3]');
      expect(result).to.deep.equal([1, 2, 3]);
    });

    it("should extract JSON from markdown code blocks", () => {
      const content = "```json\n{\"key\": \"value\"}\n```";
      const result = parseJSON(engine, content);
      expect(result).to.deep.equal({ key: "value" });
    });

    it("should extract JSON from code blocks without language tag", () => {
      const content = "```\n{\"key\": \"value\"}\n```";
      const result = parseJSON(engine, content);
      expect(result).to.deep.equal({ key: "value" });
    });

    it("should find JSON embedded in text", () => {
      const content = 'Here is the result: {"concepts": ["AI"]} and more text';
      const result = parseJSON(engine, content);
      expect(result).to.deep.equal({ concepts: ["AI"] });
    });

    it("should return null for empty content", () => {
      expect(parseJSON(engine, "")).to.be.null;
      expect(parseJSON(engine, null as any)).to.be.null;
    });

    it("should return null for non-JSON text", () => {
      expect(parseJSON(engine, "This is just plain text")).to.be.null;
    });

    it("should handle nested JSON in code blocks", () => {
      const content = "```json\n{\"data\": {\"nested\": true}}\n```";
      const result = parseJSON(engine, content);
      expect(result).to.deep.equal({ data: { nested: true } });
    });
  });

  // ── filterByTitleKeywords ──

  describe("filterByTitleKeywords", () => {
    it("should sort papers with keyword matches first", () => {
      const papers = [
        { title: "A Survey of Climate Models" },
        { title: "Machine Learning for Protein Folding" },
        { title: "Deep Learning Image Recognition" },
      ];

      const result = filterByTitleKeywords(papers, "machine learning");
      // "Machine Learning for Protein Folding" should be first
      expect(result[0].title).to.equal("Machine Learning for Protein Folding");
      // All papers should still be present (soft sort, no discard)
      expect(result).to.have.length(3);
    });

    it("should not discard any papers", () => {
      const papers = [
        { title: "Paper A" },
        { title: "Paper B" },
      ];

      const result = filterByTitleKeywords(papers, "nonexistent");
      expect(result).to.have.length(2);
    });

    it("should handle empty query", () => {
      const papers = [{ title: "Paper" }];
      const result = filterByTitleKeywords(papers, "");
      expect(result).to.have.length(1);
    });

    it("should handle Chinese keywords", () => {
      const papers = [
        { title: "深度学习综述" },
        { title: "自然语言处理进展" },
        { title: "计算机视觉深度学习应用" },
      ];

      const result = filterByTitleKeywords(papers, "深度学习");
      // Papers with matching title keywords should come first
      expect(result[0].title).to.include("深度学习");
      expect(result).to.have.length(3);
    });
  });
});
