/**
 * DOIIndex — inverted-index fuzzy title matching test (P1 optimization).
 *
 * Validates that findFuzzyByTitle, now backed by an inverted token index
 * (instead of scanning + re-tokenizing every candidate), returns the correct
 * best match per the Overlap Coefficient scoring formula:
 *   score = overlap / max(queryTokens, candidateTokens)
 *
 * Uses the test-only _seedForTest helper to populate the index without Zotero.
 */
import { describe, it, expect } from "vitest";
import doiIndex from "../../../src/core/citation/DOIIndex";

describe("DOIIndex.findFuzzyByTitle (inverted index)", () => {
  it("returns the exact-match candidate (score 1.0) when present", () => {
    doiIndex._seedForTest([
      { title: "Deep Learning for Image Classification", itemId: 1 },
      { title: "A Survey of Reinforcement Learning", itemId: 2 },
    ]);
    const res = doiIndex.findFuzzyByTitle("Deep Learning for Image Classification");
    expect(res).not.toBeNull();
    expect(res!.itemId).toBe(1);
    expect(res!.score).toBeCloseTo(1.0, 5);
  });

  it("returns the best partial-overlap candidate above threshold", () => {
    doiIndex._seedForTest([
      { title: "Attention Is All You Need", itemId: 10 },
      { title: "Attention Mechanisms in Neural Networks", itemId: 20 },
      { title: "Completely Unrelated Topic About Biology", itemId: 30 },
    ]);
    // Query shares "attention" + "need" tokens; candidate 10 should win.
    const res = doiIndex.findFuzzyByTitle("Attention Is All You Need", 0.3);
    expect(res).not.toBeNull();
    expect(res!.itemId).toBe(10);
  });

  it("returns null when no candidate exceeds the threshold", () => {
    doiIndex._seedForTest([
      { title: "Quantum Computing Fundamentals", itemId: 1 },
      { title: "Organic Chemistry Reactions", itemId: 2 },
    ]);
    const res = doiIndex.findFuzzyByTitle("Deep Learning Survey", 0.5);
    expect(res).toBeNull();
  });

  it("returns null for an empty/whitespace query", () => {
    doiIndex._seedForTest([{ title: "Some Title", itemId: 1 }]);
    expect(doiIndex.findFuzzyByTitle("")).toBeNull();
    expect(doiIndex.findFuzzyByTitle("   ")).toBeNull();
  });

  it("only considers candidates sharing ≥1 token (no false matches)", () => {
    doiIndex._seedForTest([
      { title: "Graph Neural Networks A Review", itemId: 100 },
      { title: "Molecular Dynamics Simulation", itemId: 200 },
    ]);
    // Query has zero token overlap with either title under tokenization
    // (words >2 chars); should return null at default threshold.
    const res = doiIndex.findFuzzyByTitle("Astrophysics Telescope Data");
    expect(res).toBeNull();
  });

  it("handles CJK title matching via bigram tokens", () => {
    doiIndex._seedForTest([
      { title: "深度学习在图像识别中的应用", itemId: 1 },
      { title: "强化学习方法综述", itemId: 2 },
    ]);
    // Shares CJK bigrams with candidate 1 (e.g. 深度, 度学, 学习)
    const res = doiIndex.findFuzzyByTitle("深度学习图像识别", 0.2);
    expect(res).not.toBeNull();
    expect(res!.itemId).toBe(1);
  });

  it("picks the higher-scoring of two overlapping candidates", () => {
    doiIndex._seedForTest([
      { title: "Neural Network Optimization Methods", itemId: 1 },
      { title: "Neural Network", itemId: 2 },
    ]);
    // Query "Neural Network Optimization":
    //   candidate 1: overlap=3, denom=max(3,4)=4 → score 0.75
    //   candidate 2: overlap=2, denom=max(3,2)=3 → score 0.667
    // Candidate 1 wins (higher absolute overlap outweighs larger denominator).
    const res = doiIndex.findFuzzyByTitle("Neural Network Optimization", 0.3);
    expect(res).not.toBeNull();
    expect(res!.itemId).toBe(1);
    expect(res!.score).toBeCloseTo(0.75, 2);
  });
});
