/**
 * textSimilarity tests — Jaccard bigram similarity for memory deduplication.
 *
 * Tests the pure-function module used to detect duplicate/near-duplicate
 * memory entries and search results.
 */

import { expect } from "chai";
import { textSimilarity } from "../../src/core/memory/textSimilarity";

describe("textSimilarity", () => {
  // ── Exact matches ──

  describe("exact matches", () => {
    it("should return 1 for identical text", () => {
      expect(textSimilarity("machine learning model", "machine learning model")).to.equal(1);
    });

    it("should return 1 for identical single word", () => {
      expect(textSimilarity("hello", "hello")).to.equal(1);
    });
  });

  // ── Complete mismatches ──

  describe("complete mismatches", () => {
    it("should return 0 for completely unrelated text", () => {
      const result = textSimilarity("the quick brown fox", "zebra stripes pattern");
      expect(result).to.equal(0);
    });
  });

  // ── Partial overlap ──

  describe("partial overlap", () => {
    it("should return high similarity for near-duplicate facts", () => {
      const a = "transformer architecture improved NLP performance significantly";
      const b = "transformer architecture improved NLP performance greatly";
      const result = textSimilarity(a, b);
      // 6 shared bigrams out of ~8 total unique → high similarity
      expect(result).to.be.greaterThan(0.6);
    });

    it("should return moderate similarity for partially overlapping content", () => {
      const a = "deep learning for image classification";
      const b = "deep learning for natural language processing";
      const result = textSimilarity(a, b);
      expect(result).to.be.greaterThan(0);
      expect(result).to.be.lessThan(1);
    });

    it("should be symmetric (a,b == b,a)", () => {
      const a = "protein structure prediction";
      const b = "protein structure analysis";
      expect(textSimilarity(a, b)).to.approximately(textSimilarity(b, a), 0.001);
    });
  });

  // ── Case and punctuation handling ──

  describe("normalization", () => {
    it("should be case-insensitive", () => {
      const result = textSimilarity("Machine Learning", "machine learning");
      expect(result).to.equal(1);
    });

    it("should strip punctuation before tokenizing", () => {
      const result = textSimilarity("hello, world!", "hello world");
      expect(result).to.equal(1);
    });

    it("should handle mixed punctuation", () => {
      const result = textSimilarity("it's a test.", "its a test");
      // "it's" → "it s" → bigrams: ["it s", "s a", "a test"]
      // "its a test" → bigrams: ["its a", "a test"]
      expect(result).to.be.greaterThan(0);
    });
  });

  // ── Short text handling (unigram fallback) ──

  describe("short text (unigram fallback)", () => {
    it("should use unigrams for text with fewer than 3 words", () => {
      // "hello world" has 2 words → unigram mode
      const result = textSimilarity("hello world", "world hello");
      // Same unigrams {hello, world} → similarity = 1
      expect(result).to.equal(1);
    });

    it("should handle single word texts", () => {
      expect(textSimilarity("hello", "hello")).to.equal(1);
      expect(textSimilarity("hello", "world")).to.equal(0);
    });
  });

  // ── Edge cases ──

  describe("edge cases", () => {
    it("should return 0 for empty strings", () => {
      expect(textSimilarity("", "")).to.equal(0);
      expect(textSimilarity("hello", "")).to.equal(0);
      expect(textSimilarity("", "hello")).to.equal(0);
    });

    it("should handle single-character words correctly", () => {
      // "a b c" → all words length ≤ 1 → filtered out → empty set
      // But a === b fast path returns 1 for identical strings
      expect(textSimilarity("a b c", "a b c")).to.equal(1); // a === b short-circuit
    });

    it("should handle text with only punctuation", () => {
      // Punctuation stripped, no words left → empty set → 0
      expect(textSimilarity("!!! ???", "...")).to.equal(0);
    });

    it("should handle very long text without performance issues", () => {
      const words = Array(1000).fill("word").map((w, i) => `${w}${i}`);
      const text = words.join(" ");
      const result = textSimilarity(text, text);
      expect(result).to.equal(1);
    });
  });

  // ── Academic use cases ──

  describe("academic use cases", () => {
    it("should detect near-duplicate memory entries", () => {
      const entry1 = "AlphaFold2 achieved breakthrough performance in protein structure prediction";
      const entry2 = "AlphaFold2 achieved breakthrough results in protein structure prediction";
      // 1 word different out of 9 → ~5/9 shared bigrams → ~0.55 similarity
      expect(textSimilarity(entry1, entry2)).to.be.greaterThan(0.5);
    });

    it("should distinguish different research topics", () => {
      const topic1 = "single cell RNA sequencing analysis pipeline";
      const topic2 = "clinical trial design for cancer immunotherapy";
      expect(textSimilarity(topic1, topic2)).to.be.lessThan(0.3);
    });
  });
});
