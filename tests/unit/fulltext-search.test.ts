/**
 * FulltextSearch tests — Pure-logic tests for extractKeyTerms and calculateRelevance.
 *
 * Both methods are private but can be accessed via (module as any).
 */

import { expect } from "chai";
import fulltextSearch from "../../src/core/search/FulltextSearch";

// Access private methods
const extractKeyTerms = (fulltextSearch as any).extractKeyTerms.bind(fulltextSearch);
const calculateRelevance = (fulltextSearch as any).calculateRelevance.bind(fulltextSearch);

describe("FulltextSearch", () => {
  // ── extractKeyTerms ──

  describe("extractKeyTerms", () => {
    it("should extract terms sorted by frequency", () => {
      const text = "neural network training neural network model neural network architecture";
      const terms = extractKeyTerms(text);

      expect(terms).to.include("neural");
      expect(terms).to.include("network");
      // "neural" and "network" appear 3 times each — should be first
      expect(terms.indexOf("neural")).to.be.lessThan(terms.indexOf("training"));
    });

    it("should filter out short words (length <= 4)", () => {
      const text = "the cat sat on a mat with some very big words";
      const terms = extractKeyTerms(text);

      // All returned terms should be longer than 4 characters
      for (const term of terms) {
        expect(term.length).to.be.greaterThan(4);
      }
    });

    it("should handle text with only short words", () => {
      const text = "the cat sat on a mat";
      const terms = extractKeyTerms(text);
      expect(terms).to.have.length(0);
    });

    it("should return at most 20 terms", () => {
      // Generate text with many unique long words
      const words = Array.from({ length: 50 }, (_, i) => `uniqueword${i.toString().padStart(3, "0")}`);
      const text = words.join(" ");
      const terms = extractKeyTerms(text);
      expect(terms.length).to.be.at.most(20);
    });

    it("should strip punctuation before processing", () => {
      const text = "learning! learning, learning. processing? processing!";
      const terms = extractKeyTerms(text);
      expect(terms).to.include("learning");
      expect(terms).to.include("processing");
    });

    it("should be case-insensitive", () => {
      const text = "Machine machine MACHINE learning Learning";
      const terms = extractKeyTerms(text);
      // "machine" should appear once (merged by lowercasing) with freq 3
      expect(terms).to.include("machine");
      expect(terms).to.include("learning");
    });

    it("should handle empty text", () => {
      const terms = extractKeyTerms("");
      expect(terms).to.have.length(0);
    });
  });

  // ── calculateRelevance ──

  describe("calculateRelevance", () => {
    describe("exact match", () => {
      it("should give highest score for exact match in snippet", () => {
        const score = calculateRelevance(
          "The machine learning model achieved state-of-the-art results",
          "machine learning",
        );
        // Exact match gives 10 + word matches give 2*2 + length bonus
        expect(score).to.be.at.least(14); // 10 (exact) + 2*2 (words) + length bonus
      });

      it("should give base score even without exact match", () => {
        const score = calculateRelevance(
          "The deep learning approach improved accuracy significantly",
          "machine learning",
        );
        // Only "learning" word matches → 10 (no exact) + 2 (one word) + length bonus
        expect(score).to.be.greaterThan(0);
        expect(score).to.be.lessThan(14); // less than exact match
      });
    });

    describe("partial match", () => {
      it("should score partial word matches", () => {
        const score1 = calculateRelevance(
          "research on neural networks and deep learning",
          "deep learning",
        );
        const score2 = calculateRelevance(
          "unrelated content about cooking recipes",
          "deep learning",
        );
        expect(score1).to.be.greaterThan(score2);
      });

      it("should give 0 for no word matches and no exact match in very long snippet", () => {
        // Long snippet: length bonus becomes negative
        // But exact match bonus is 0 and word match bonus is 0
        const longSnippet = "x ".repeat(200);
        const score = calculateRelevance(longSnippet, "deep learning");
        // score = 0 (no exact) + 0 (no word match) + max(0, 5 - snippet.length/100)
        // snippet.length = ~400 → 5 - 4 = 1
        expect(score).to.be.greaterThan(0); // length bonus
      });
    });

    describe("snippet length bonus", () => {
      it("should give higher score for shorter snippets", () => {
        const shortSnippet = "machine learning in this context";
        const longSnippet = "machine learning in this context " + "extra padding text. ".repeat(20);

        const shortScore = calculateRelevance(shortSnippet, "machine learning");
        const longScore = calculateRelevance(longSnippet, "machine learning");

        // Same exact match + same word matches, but shorter gets higher length bonus
        expect(shortScore).to.be.greaterThan(longScore);
      });
    });
  });
});
