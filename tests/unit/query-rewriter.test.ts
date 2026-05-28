/**
 * QueryRewriter tests — query rewriting for search optimization.
 *
 * Tests isSpecificQuery detection (via rewriteQuery), preference control,
 * and fallback behavior. Uses Zotero.Prefs mock for preference control
 * and direct method replacement for AIProviderRegistry.
 */

import { expect } from "chai";
import { rewriteQuery, clearQueryCache } from "../../src/core/search/QueryRewriter";
import AIProviderRegistry from "../../src/core/ai/AIProviderRegistry";

// Pref key for query rewrite feature
const PREF_KEY = "extensions.zotero.leadero.search.queryRewrite";

describe("QueryRewriter", () => {
  let originalGetProvider: any;

  before(() => {
    originalGetProvider = AIProviderRegistry.getProviderForFeature;
  });

  after(() => {
    AIProviderRegistry.getProviderForFeature = originalGetProvider;
  });

  beforeEach(() => {
    clearQueryCache();
    // Enable query rewrite by default
    Zotero.Prefs.set(PREF_KEY, true);
  });

  afterEach(() => {
    clearQueryCache();
    // Restore provider
    AIProviderRegistry.getProviderForFeature = originalGetProvider;
  });

  // ── Specific query passthrough ──

  describe("specific query passthrough (no rewrite)", () => {
    it("should return DOI unchanged", async () => {
      const doi = "10.1038/s41586-024-12345-6";
      const result = await rewriteQuery(doi);
      expect(result).to.equal(doi);
    });

    it("should return URL unchanged", async () => {
      const url = "https://arxiv.org/abs/2401.12345";
      const result = await rewriteQuery(url);
      expect(result).to.equal(url);
    });

    it("should return quoted exact title unchanged", async () => {
      const quoted = '"Attention Is All You Need"';
      const result = await rewriteQuery(quoted);
      expect(result).to.equal(quoted);
    });

    it("should return very short queries unchanged (<5 chars)", async () => {
      const result = await rewriteQuery("RNA");
      expect(result).to.equal("RNA");
    });
  });

  // ── Disabled preference ──

  describe("disabled preference", () => {
    it("should return original query when feature is disabled", async () => {
      Zotero.Prefs.set(PREF_KEY, false);
      const result = await rewriteQuery("machine learning for protein folding");
      expect(result).to.equal("machine learning for protein folding");
    });

    it("should return original query when preference is undefined", async () => {
      Zotero.Prefs.clear(PREF_KEY);
      // undefined !== false, so query will be rewritten if provider exists
      // But since no provider is configured, it returns original
      AIProviderRegistry.getProviderForFeature = () => null;

      const result = await rewriteQuery("machine learning for protein folding");
      expect(result).to.equal("machine learning for protein folding");
    });
  });

  // ── Fallback behavior ──

  describe("fallback behavior", () => {
    it("should return original query when no provider available", async () => {
      AIProviderRegistry.getProviderForFeature = () => null;

      const result = await rewriteQuery("machine learning for NLP");
      expect(result).to.equal("machine learning for NLP");
    });

    it("should return original query when AI returns empty", async () => {
      AIProviderRegistry.getProviderForFeature = () => ({
        execute: async () => ({ content: "" }),
      });

      const result = await rewriteQuery("machine learning for NLP");
      expect(result).to.equal("machine learning for NLP");
    });

    it("should return original query when AI returns very short response", async () => {
      AIProviderRegistry.getProviderForFeature = () => ({
        execute: async () => ({ content: "a" }),
      });

      const result = await rewriteQuery("machine learning for NLP");
      expect(result).to.equal("machine learning for NLP");
    });

    it("should return original query when AI throws error", async () => {
      AIProviderRegistry.getProviderForFeature = () => ({
        execute: async () => { throw new Error("API error"); },
      });

      const result = await rewriteQuery("machine learning for NLP");
      expect(result).to.equal("machine learning for NLP");
    });

    it("should return rewritten query on successful AI call", async () => {
      AIProviderRegistry.getProviderForFeature = () => ({
        execute: async () => ({ content: "deep learning transformer attention mechanism" }),
      });

      const result = await rewriteQuery("how does self-attention work");
      expect(result).to.equal("deep learning transformer attention mechanism");
    });
  });

  // ── Session caching ──

  describe("session caching", () => {
    it("should cache rewritten queries (provider called only once)", async () => {
      let callCount = 0;
      AIProviderRegistry.getProviderForFeature = () => ({
        execute: async () => {
          callCount++;
          return { content: "cached rewritten query" };
        },
      });

      const q = "how does AlphaFold work";
      const result1 = await rewriteQuery(q);
      const result2 = await rewriteQuery(q);

      expect(callCount).to.equal(1);
      expect(result1).to.equal(result2);
    });

    it("should use cache for case-insensitive queries", async () => {
      let callCount = 0;
      AIProviderRegistry.getProviderForFeature = () => ({
        execute: async () => {
          callCount++;
          return { content: "rewritten" };
        },
      });

      await rewriteQuery("Machine Learning");
      await rewriteQuery("machine learning");

      expect(callCount).to.equal(1);
    });
  });

  // ── clearQueryCache ──

  describe("clearQueryCache", () => {
    it("should clear session cache so provider is called again", async () => {
      let callCount = 0;
      AIProviderRegistry.getProviderForFeature = () => ({
        execute: async () => {
          callCount++;
          return { content: "rewritten query" };
        },
      });

      await rewriteQuery("test query");
      clearQueryCache();
      await rewriteQuery("test query");

      expect(callCount).to.equal(2);
    });
  });
});
