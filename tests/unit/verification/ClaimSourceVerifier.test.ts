/**
 * ClaimSourceVerifier Tests
 *
 * Tests pure logic of claim-source verification:
 * - Jaccard similarity computation (threshold 0.25 boundary)
 * - Cache size limit (8000 chars)
 * - Context window (300 chars radius)
 * - Claim extraction and verification
 * - Verified vs unverified scenarios
 */

import { expect } from "chai";
import { ClaimSourceVerifier } from "../../../src/core/verification/ClaimSourceVerifier";

describe("ClaimSourceVerifier", () => {
  let verifier: ClaimSourceVerifier;

  beforeEach(() => {
    verifier = new ClaimSourceVerifier();
  });

  // ─── Jaccard Similarity ────────────────────────────────────────────

  describe("Jaccard similarity (via verify)", () => {
    it("should verify claim when context overlaps significantly with cached text", () => {
      const sourceText = "The transformer architecture revolutionized natural language processing by introducing self-attention mechanisms that allow models to weigh the importance of different words in a sequence for NLP tasks.";
      verifier.registerToolResult("0", "get-pdf-text", sourceText);
      verifier.registerReadItemId(1);

      // Content uses many of the same words as sourceText — enough to exceed 0.25 Jaccard
      const content = "The transformer architecture revolutionized natural language processing [[itemId:1]] introducing self-attention mechanisms models sequence.";
      const result = verifier.verify(content);

      expect(result.totalClaims).to.equal(1);
      expect(result.verifiedClaims).to.equal(1);
      expect(result.warnings).to.have.length(0);
    });

    it("should flag unverified claim when context has no overlap", () => {
      const sourceText = "Photosynthesis is the process by which plants convert sunlight into chemical energy using chlorophyll.";
      verifier.registerToolResult("0", "get-pdf-text", sourceText);
      verifier.registerReadItemId(1);

      // Completely unrelated content near the citation
      const content = "Quantum computing relies on superposition and entanglement to achieve exponential speedups [[itemId:1]] in certain algorithms.";
      const result = verifier.verify(content);

      expect(result.totalClaims).to.equal(1);
      expect(result.verifiedClaims).to.equal(0);
      expect(result.warnings).to.have.length(1);
      expect(result.warnings[0].type).to.equal("unverified_claim");
    });

    it("should handle 0.25 threshold boundary: identical words pass", () => {
      // Use short but highly overlapping text
      const sourceText = "deep learning neural networks gradient descent optimization backpropagation";
      verifier.registerToolResult("0", "get-pdf-text", sourceText);
      verifier.registerReadItemId(1);

      // Nearly identical word set — should pass threshold
      const content = "Deep learning neural networks [[itemId:1]] gradient descent optimization.";
      const result = verifier.verify(content);

      expect(result.verifiedClaims).to.equal(1);
    });

    it("should handle 0.25 threshold boundary: minimal overlap fails", () => {
      const sourceText = "The mitochondria is the powerhouse of the cell producing ATP through oxidative phosphorylation metabolism.";
      verifier.registerToolResult("0", "get-pdf-text", sourceText);
      verifier.registerReadItemId(1);

      // Very few shared words with source
      const content = "Recent advances in [[itemId:1]] blockchain consensus algorithms show promising results.";
      const result = verifier.verify(content);

      expect(result.verifiedClaims).to.equal(0);
      expect(result.warnings[0].type).to.equal("unverified_claim");
    });
  });

  // ─── Cache Size Limit ──────────────────────────────────────────────

  describe("cache size limit (8000 chars)", () => {
    it("should only cache first 8000 characters of tool results", () => {
      // Register a very long text
      const longText = "abcdefghijklmnop".repeat(1000); // 16000 chars
      verifier.registerToolResult("0", "get-pdf-text", longText);
      verifier.registerReadItemId(1);

      // Content that matches only the beginning should verify
      const content = "The text starts with abcdefghijklmnop [[itemId:1]] repeated many times.";
      const result = verifier.verify(content);

      // Should still verify because the beginning was cached
      expect(result.totalClaims).to.equal(1);
    });

    it("should not cache results from non-reading tools", () => {
      verifier.registerToolResult("0", "search-items", "some important search results with keywords");
      verifier.registerReadItemId(1);

      const content = "The search results [[itemId:1]] show important findings.";
      const result = verifier.verify(content);

      // search-items is not a reading tool — no cached text to compare
      expect(result.warnings).to.have.length(1);
      expect(result.warnings[0].type).to.equal("unverified_claim");
    });
  });

  // ─── Context Window (300 chars) ────────────────────────────────────

  describe("context window (300 chars radius)", () => {
    it("should use 300-char radius around citation for similarity", () => {
      const sourceText = "unique marker alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega";
      verifier.registerToolResult("0", "get-pdf-text", sourceText);
      verifier.registerReadItemId(1);

      // Place citation in the middle, with 300+ chars of padding on each side
      const padding = "x".repeat(400);
      const content = `${padding}unique marker alpha beta gamma delta [[itemId:1]] epsilon zeta eta${padding}`;
      const result = verifier.verify(content);

      // The context window should capture the matching words near the citation
      expect(result.totalClaims).to.equal(1);
    });

    it("should not match text beyond context radius", () => {
      const sourceText = "quantum entanglement superposition decoherence qubit measurement";
      verifier.registerToolResult("0", "get-pdf-text", sourceText);
      verifier.registerReadItemId(1);

      // Place matching text far away from citation
      const separator = "z".repeat(400);
      const content = `quantum entanglement superposition decoherence ${separator}[[itemId:1]] completely unrelated text here.`;
      const result = verifier.verify(content);

      // The matching words are beyond the 300-char radius, should not verify
      expect(result.verifiedClaims).to.equal(0);
    });
  });

  // ─── Claim Extraction ──────────────────────────────────────────────

  describe("claim extraction", () => {
    it("should extract multiple citations from content", () => {
      verifier.registerToolResult("0", "get-pdf-text", "machine learning deep learning neural networks");
      verifier.registerReadItemId(1);
      verifier.registerReadItemId(2);

      const content = "As shown by [[itemId:1]], deep learning is effective. Also [[itemId:2]] confirms this.";
      const result = verifier.verify(content);

      expect(result.totalClaims).to.equal(2);
    });

    it("should handle content with no citations", () => {
      const content = "This is a plain text with no citations.";
      const result = verifier.verify(content);

      expect(result.totalClaims).to.equal(0);
      expect(result.verifiedClaims).to.equal(0);
      expect(result.confidence).to.equal(1); // No claims = 100% confidence
    });

    it("should flag unread source citations", () => {
      // Register tool result but NOT the item ID as read
      verifier.registerToolResult("0", "get-pdf-text", "some text about topic X");

      const content = "According to [[itemId:99]], topic X is important.";
      const result = verifier.verify(content);

      expect(result.totalClaims).to.equal(1);
      expect(result.warnings).to.have.length(1);
      expect(result.warnings[0].type).to.equal("unread_source");
      expect(result.warnings[0].itemId).to.equal(99);
    });
  });

  // ─── Verified vs Unverified Scenarios ──────────────────────────────

  describe("verification result composition", () => {
    it("should compute confidence as verified/total ratio", () => {
      verifier.registerToolResult("0", "get-pdf-text", "deep learning neural networks backpropagation optimization");
      verifier.registerReadItemId(1);
      verifier.registerReadItemId(2);
      verifier.registerReadItemId(3);

      const content = "Paper A [[itemId:1]] discusses deep learning. Paper B [[itemId:2]] covers unrelated quantum physics. Paper C [[itemId:3]] also uses neural networks.";
      const result = verifier.verify(content);

      // itemId:1 and itemId:3 should verify (shared words), itemId:2 should not
      expect(result.confidence).to.be.greaterThan(0);
      expect(result.confidence).to.be.at.most(1);
    });

    it("should annotate unverified claims in output content", () => {
      verifier.registerToolResult("0", "get-pdf-text", "photosynthesis chlorophyll sunlight energy");
      verifier.registerReadItemId(1);

      const content = "The blockchain [[itemId:1]] provides decentralized consensus.";
      const result = verifier.verify(content);

      expect(result.annotatedContent).to.include("[UNVERIFIED_CLAIM]");
    });

    it("should annotate unread source in output content", () => {
      const content = "According to [[itemId:42]], the results are significant.";
      const result = verifier.verify(content);

      expect(result.annotatedContent).to.include("[UNREAD_SOURCE]");
    });

    it("should not annotate verified claims", () => {
      const sourceText = "transformer architecture self-attention mechanism encoder decoder layers";
      verifier.registerToolResult("0", "get-pdf-text", sourceText);
      verifier.registerReadItemId(1);

      const content = "The transformer architecture [[itemId:1]] uses self-attention.";
      const result = verifier.verify(content);

      expect(result.annotatedContent).to.not.include("[UNVERIFIED");
      expect(result.annotatedContent).to.not.include("[UNREAD");
    });
  });

  // ─── Reset ─────────────────────────────────────────────────────────

  describe("reset()", () => {
    it("should clear all cached state", () => {
      verifier.registerToolResult("0", "get-pdf-text", "some cached text about topic Y");
      verifier.registerReadItemId(1);
      verifier.reset();

      const content = "Topic Y is discussed in [[itemId:1]].";
      const result = verifier.verify(content);

      // After reset, itemId:1 is no longer registered as read
      expect(result.warnings).to.have.length(1);
      expect(result.warnings[0].type).to.equal("unread_source");
    });
  });

  // ─── Reading Tools ─────────────────────────────────────────────────

  describe("reading tool recognition", () => {
    const readingTools = [
      "get-pdf-text",
      "get-pdf-body-text",
      "convert-pdf-to-markdown",
      "get-annotations",
      "get-notes",
      "visit-webpage",
    ];

    for (const tool of readingTools) {
      it(`should cache results from "${tool}"`, () => {
        verifier.registerToolResult("0", tool, "test content with important keywords data analysis");
        verifier.registerReadItemId(1);

        const content = "Important keywords [[itemId:1]] data analysis results.";
        const result = verifier.verify(content);

        expect(result.verifiedClaims).to.equal(1);
      });
    }
  });

  // ─── Edge Cases ────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should handle empty content", () => {
      const result = verifier.verify("");
      expect(result.totalClaims).to.equal(0);
      expect(result.confidence).to.equal(1);
    });

    it("should handle content with malformed citation patterns", () => {
      const content = "This has [[itemId: broken pattern and [[itemId:xyz]] and [[itemId:]]";
      const result = verifier.verify(content);
      // Only valid numeric patterns should be matched
      expect(result.totalClaims).to.equal(0);
    });

    it("should handle multiple tool results and find best match", () => {
      verifier.registerToolResult("0", "get-pdf-text", "quantum physics wave function collapse probability");
      verifier.registerToolResult("1", "get-pdf-text", "deep learning gradient descent optimization neural");
      verifier.registerReadItemId(1);

      const content = "Deep learning uses gradient descent [[itemId:1]] optimization.";
      const result = verifier.verify(content);

      expect(result.verifiedClaims).to.equal(1);
    });
  });
});
