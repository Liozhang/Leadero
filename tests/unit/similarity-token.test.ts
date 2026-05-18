/**
 * Text Similarity + Token Budget Estimator Tests
 *
 * textSimilarity is used for memory deduplication — when the AI agent
 * records facts about a paper, we want to avoid storing duplicates.
 *
 * TokenBudgetEstimator calibrates chars-per-token for context window
 * management — critical for not overflowing the model's context limit.
 * Starts at 2.5 (Chinese-mixed average) per source code comment.
 */

import { expect } from "chai";
import { textSimilarity } from "../../src/core/memory/textSimilarity";

// TokenBudgetEstimator is a singleton; we instantiate a fresh class for testing
import TokenBudgetEstimatorModule from "../../src/core/agent/TokenBudgetEstimator";

// Access the class via module re-instantiation (singleton pattern)
const Estimator = TokenBudgetEstimatorModule.constructor as any;

describe("textSimilarity", () => {
  it("should return 1 for identical strings", () => {
    expect(textSimilarity("The quick brown fox", "The quick brown fox")).to.equal(1);
  });

  it("should return 0 if either string is empty", () => {
    expect(textSimilarity("", "something")).to.equal(0);
    expect(textSimilarity("something", "")).to.equal(0);
    expect(textSimilarity("", "")).to.equal(0);
  });

  // --- Memory dedup: similar facts should score high ---
  it("should score moderate for near-duplicate facts (word reordering)", () => {
    const a = "The paper proposes a novel deep learning method";
    const b = "A novel deep learning method is proposed in this paper";
    // Jaccard bigram similarity — word reordering reduces bigram overlap
    expect(textSimilarity(a, b)).to.be.greaterThan(0.15);
  });

  it("should score high for facts with minor additions", () => {
    const a = "This study focuses on transformer architectures";
    const b = "This study focuses on transformer architectures for NLP tasks";
    expect(textSimilarity(a, b)).to.be.greaterThan(0.4);
  });

  it("should score low for completely unrelated facts", () => {
    const a = "The experiment was conducted in a controlled laboratory";
    const b = "Shakespeare wrote Hamlet in the early seventeenth century";
    expect(textSimilarity(a, b)).to.be.lessThan(0.3);
  });

  // --- Edge cases ---
  it("should handle very short text (falls back to unigrams)", () => {
    // "AI" has length 2 (>1 filter), "ML" has length 2
    // With <3 words, falls back to unigram set
    const sim = textSimilarity("AI ML", "AI ML");
    expect(sim).to.equal(1);
  });

  it("should handle single-word texts", () => {
    expect(textSimilarity("hello", "hello")).to.equal(1);
    expect(textSimilarity("hello", "world")).to.equal(0);
  });

  it("should be case-insensitive (tokenization lowercases)", () => {
    expect(textSimilarity("Deep Learning", "deep learning")).to.equal(1);
  });

  it("should ignore punctuation in comparison", () => {
    const a = "The results show significant improvement";
    const b = "The results show: significant improvement!";
    // Punctuation is stripped by tokenize, so these should be very similar
    expect(textSimilarity(a, b)).to.be.greaterThan(0.8);
  });
});

// ─── TokenBudgetEstimator ────────────────────────────────────────────

describe("TokenBudgetEstimator", () => {
  let estimator: any;

  beforeEach(() => {
    estimator = new Estimator();
  });

  it("should start at 2.5 chars per token (Chinese-mixed default)", () => {
    expect(estimator.getCharsPerToken()).to.approximately(2.5, 0.001);
  });

  it("should estimate tokens from character count", () => {
    // 100 chars / 2.5 = 40 tokens
    expect(estimator.estimate(100)).to.equal(40);
  });

  it("should calibrate and adjust ratio", () => {
    // Simulate: 500 chars actually consumed 200 tokens → 2.5 chars/token
    // This would shift from 2.5 toward 2.5 (no change). Let's use a different ratio.
    // 500 chars, 100 actual tokens → measured ratio = 5.0
    estimator.calibrate(500, 100);
    // EMA: new = 2.5 * 0.7 + 5.0 * 0.3 = 1.75 + 1.5 = 3.25
    expect(estimator.getCharsPerToken()).to.be.approximately(3.25, 0.001);
  });

  it("should clamp measured ratio to [1, 6] range", () => {
    // 100 chars, 1 token → measured = 100, clamped to 6
    estimator.calibrate(100, 1);
    // EMA: 2.5 * 0.7 + 6 * 0.3 = 1.75 + 1.8 = 3.55
    expect(estimator.getCharsPerToken()).to.be.approximately(3.55, 0.001);
  });

  it("should ignore calibrations with zero or negative values", () => {
    estimator.calibrate(0, 100);
    expect(estimator.getCharsPerToken()).to.approximately(2.5, 0.001);
    estimator.calibrate(100, 0);
    expect(estimator.getCharsPerToken()).to.approximately(2.5, 0.001);
    estimator.calibrate(-10, -10);
    expect(estimator.getCharsPerToken()).to.approximately(2.5, 0.001);
  });

  it("should converge with repeated calibrations", () => {
    // Repeatedly calibrate with 4 chars/token
    for (let i = 0; i < 20; i++) {
      estimator.calibrate(400, 100);
    }
    // Should converge close to 4.0
    expect(estimator.getCharsPerToken()).to.be.approximately(4.0, 0.1);
  });

  it("should reset to initial ratio", () => {
    estimator.calibrate(500, 100);
    estimator.reset();
    expect(estimator.getCharsPerToken()).to.approximately(2.5, 0.001);
  });

  // --- Academic use case: mixed Chinese/English paper content ---
  it("should handle realistic Chinese academic text calibration", () => {
    // Chinese text: ~1.5 chars/token, English text: ~4 chars/token
    // Mixed paper abstract might be ~2.0 chars/token
    estimator.calibrate(2000, 1000); // 2.0 measured
    // EMA: 2.5 * 0.7 + 2.0 * 0.3 = 1.75 + 0.6 = 2.35
    expect(estimator.getCharsPerToken()).to.be.approximately(2.35, 0.001);
    expect(estimator.estimate(8000)).to.be.approximately(
      Math.ceil(8000 / 2.35),
      1,
    );
  });
});
