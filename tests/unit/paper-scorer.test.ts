/**
 * Paper Scorer tests — heuristic search result scoring and score fusion.
 *
 * Tests the pure-function portions: heuristicScoreSearchResult and fuseScores.
 * Does NOT test heuristicScorePaper or aiScorePaper (require Zotero API).
 */

import { expect } from "chai";
import {
  heuristicScoreSearchResult,
  DOMAIN_AUTHORITY,
} from "../../src/core/search/scoring/search-result-scorer";
import type { SearchResultMeta } from "../../src/core/search/scoring/search-result-scorer";
import { fuseScores } from "../../src/core/search/scoring/score-fusion";

// ── Test fixture factory ──

function makeSearchResult(overrides: Partial<SearchResultMeta> = {}): SearchResultMeta {
  return {
    title: "Deep Learning for Protein Structure Prediction",
    abstract: "We present a novel approach using deep neural networks to predict protein 3D structures from amino acid sequences. Our method achieves state-of-the-art accuracy on standard benchmarks.",
    citationCount: 150,
    year: 2024,
    source: "Nature",
    url: "https://nature.com/articles/example",
    containerTitle: "Nature",
    ...overrides,
  };
}

describe("heuristicScoreSearchResult", () => {
  // ── Content Length dimension (0-30) ──

  describe("content length dimension", () => {
    it("should score 0 for very short full text (<500 words)", () => {
      const paper = makeSearchResult();
      const shortText = "word ".repeat(100); // 100 words
      const result = heuristicScoreSearchResult(paper, shortText);
      const lengthFactor = result.factors.find(f => f.name === "Content Length")!;
      expect(lengthFactor.score).to.equal(0);
    });

    it("should score 30 for optimal length full text (2000-5000 words)", () => {
      const paper = makeSearchResult();
      const optimalText = "word ".repeat(3000);
      const result = heuristicScoreSearchResult(paper, optimalText);
      const lengthFactor = result.factors.find(f => f.name === "Content Length")!;
      expect(lengthFactor.score).to.equal(30);
    });

    it("should score exactly at 2000 word boundary", () => {
      const paper = makeSearchResult();
      const text2000 = "word ".repeat(2000);
      const result = heuristicScoreSearchResult(paper, text2000);
      const lengthFactor = result.factors.find(f => f.name === "Content Length")!;
      expect(lengthFactor.score).to.equal(30);
    });

    it("should score exactly at 5000 word boundary", () => {
      const paper = makeSearchResult();
      const text5000 = "word ".repeat(5000);
      const result = heuristicScoreSearchResult(paper, text5000);
      const lengthFactor = result.factors.find(f => f.name === "Content Length")!;
      expect(lengthFactor.score).to.equal(30);
    });

    it("should score lower for excessive length (>50000 words)", () => {
      const paper = makeSearchResult();
      const hugeText = "word ".repeat(60000);
      const result = heuristicScoreSearchResult(paper, hugeText);
      const lengthFactor = result.factors.find(f => f.name === "Content Length")!;
      expect(lengthFactor.score).to.equal(10);
    });

    it("should use abstract-only path when no full text", () => {
      const paper = makeSearchResult({ abstract: "Short abstract." });
      const result = heuristicScoreSearchResult(paper);
      const lengthFactor = result.factors.find(f => f.name === "Abstract Detail")!;
      expect(lengthFactor.score).to.equal(5); // <50 chars
      expect(result.fullTextAvailable).to.be.false;
    });

    it("should fallback to abstract when fullText length <= 100", () => {
      const paper = makeSearchResult();
      const tooShort = "a".repeat(50); // < 100 chars
      const result = heuristicScoreSearchResult(paper, tooShort);
      expect(result.fullTextAvailable).to.be.false;
    });
  });

  // ── Title Quality dimension (0-20) ──

  describe("title quality dimension", () => {
    it("should score 20 for optimal title length (10-200 chars)", () => {
      const paper = makeSearchResult({ title: "A Novel Approach to Machine Learning" });
      const result = heuristicScoreSearchResult(paper);
      const titleFactor = result.factors.find(f => f.name === "Title Quality")!;
      expect(titleFactor.score).to.equal(20);
    });

    it("should score 0 for empty title", () => {
      const paper = makeSearchResult({ title: "" });
      const result = heuristicScoreSearchResult(paper);
      const titleFactor = result.factors.find(f => f.name === "Title Quality")!;
      expect(titleFactor.score).to.equal(0);
    });

    it("should score 10 for borderline short title (5-9 chars)", () => {
      const paper = makeSearchResult({ title: "Title" }); // 5 chars
      const result = heuristicScoreSearchResult(paper);
      const titleFactor = result.factors.find(f => f.name === "Title Quality")!;
      expect(titleFactor.score).to.equal(10);
    });

    it("should score 10 for very long title (>200 but <=300)", () => {
      const paper = makeSearchResult({ title: "A".repeat(250) });
      const result = heuristicScoreSearchResult(paper);
      const titleFactor = result.factors.find(f => f.name === "Title Quality")!;
      expect(titleFactor.score).to.equal(10);
    });
  });

  // ── Keyword Match dimension (0-25) ──

  describe("keyword matching dimension", () => {
    it("should score higher for paper matching dynamic keywords", () => {
      const keywords = ["foundation model", "protein structure", "deep learning"];
      const relevant = makeSearchResult({
        title: "Foundation model for protein structure prediction using deep learning",
        abstract: "We propose a foundation model approach for protein structure prediction. Our deep learning method achieves state-of-the-art results on benchmark datasets.",
      });
      const irrelevant = makeSearchResult({
        title: "Tourism revenue analysis in coastal cities",
        abstract: "This study examines tourism patterns and economic impact in Mediterranean coastal destinations during summer seasons.",
      });

      const scoreRelevant = heuristicScoreSearchResult(relevant, undefined, keywords);
      const scoreIrrelevant = heuristicScoreSearchResult(irrelevant, undefined, keywords);

      const kwRelevant = scoreRelevant.factors.find(f => f.name === "Keyword Match")!;
      const kwIrrelevant = scoreIrrelevant.factors.find(f => f.name === "Keyword Match")!;
      expect(kwRelevant.score).to.be.greaterThan(kwIrrelevant.score);
    });

    it("should give higher weight to title keywords than content keywords", () => {
      const keywords = ["machine learning", "transformer", "neural network"];
      const paper = makeSearchResult({
        title: "Machine learning transformer neural network approach",
        abstract: "Generic abstract without specific keywords here.",
      });
      const result = heuristicScoreSearchResult(paper, undefined, keywords);
      const kwFactor = result.factors.find(f => f.name === "Keyword Match")!;
      expect(kwFactor.note).to.include("title");
    });

    it("should skip keyword dimension when no keywords provided", () => {
      const paper = makeSearchResult();
      const result = heuristicScoreSearchResult(paper);
      const kwFactor = result.factors.find(f => f.name === "Keyword Match");
      expect(kwFactor).to.be.undefined;
    });

    it("should redistribute weights when no keywords provided", () => {
      const paper = makeSearchResult();
      const result = heuristicScoreSearchResult(paper);
      const lengthFactor = result.factors.find(f => f.name === "Abstract Detail" || f.name === "Content Length")!;
      const titleFactor = result.factors.find(f => f.name === "Title Quality")!;
      expect(lengthFactor.weight).to.equal(0.40);
      expect(titleFactor.weight).to.equal(0.25);
    });
  });

  // ── Source Authority dimension (0-15) ──

  describe("source authority dimension", () => {
    it("should score Nature (nature.com) with authority 10", () => {
      const paper = makeSearchResult({ url: "https://nature.com/articles/test" });
      const result = heuristicScoreSearchResult(paper);
      const authFactor = result.factors.find(f => f.name === "Source Authority")!;
      expect(authFactor.score).to.equal(10);
    });

    it("should score arxiv.org with authority 5", () => {
      const paper = makeSearchResult({ url: "https://arxiv.org/abs/2401.12345" });
      const result = heuristicScoreSearchResult(paper);
      const authFactor = result.factors.find(f => f.name === "Source Authority")!;
      expect(authFactor.score).to.equal(5);
    });

    it("should score unknown domain with default 3", () => {
      const paper = makeSearchResult({ url: "https://unknown-random-blog.example.com/post" });
      const result = heuristicScoreSearchResult(paper);
      const authFactor = result.factors.find(f => f.name === "Source Authority")!;
      expect(authFactor.score).to.equal(3);
    });

    it("should match DOMAIN_AUTHORITY by suffix (scam-nature.com matches nature.com)", () => {
      // Known behavior: domain.includes(site) means "scam-nature.com" matches "nature.com"
      const paper = makeSearchResult({ url: "https://scam-nature.com/fake" });
      const result = heuristicScoreSearchResult(paper);
      const authFactor = result.factors.find(f => f.name === "Source Authority")!;
      // This is a known suffix-matching behavior — scored as nature.com
      expect(authFactor.score).to.equal(10);
    });

    it("should handle missing URL", () => {
      const paper = makeSearchResult({ url: undefined });
      const result = heuristicScoreSearchResult(paper);
      const authFactor = result.factors.find(f => f.name === "Source Authority")!;
      expect(authFactor.score).to.equal(3); // default
    });
  });

  // ── Content Features dimension (0-10) ──

  describe("content features dimension (full text)", () => {
    it("should detect code blocks in full text", () => {
      const paper = makeSearchResult();
      const textWithCode = "Here is an example:\n```python\nimport torch\n```\nAnd more text to reach 500 words. " + "word ".repeat(500);
      const result = heuristicScoreSearchResult(paper, textWithCode);
      const featFactor = result.factors.find(f => f.name === "Content Features")!;
      expect(featFactor.note).to.include("code");
    });

    it("should detect references in full text", () => {
      const paper = makeSearchResult();
      const textWithRefs = "As shown in [1], the results are significant. See Smith et al. for details. doi:10.1234/test " + "word ".repeat(500);
      const result = heuristicScoreSearchResult(paper, textWithRefs);
      const featFactor = result.factors.find(f => f.name === "Content Features")!;
      expect(featFactor.note).to.include("refs");
    });

    it("should detect figures and tables", () => {
      const paper = makeSearchResult();
      const textWithFigs = "As shown in Figure 1 and Table 2, results are conclusive. " + "word ".repeat(500);
      const result = heuristicScoreSearchResult(paper, textWithFigs);
      const featFactor = result.factors.find(f => f.name === "Content Features")!;
      expect(featFactor.note).to.include("figs");
    });

    it("should detect statistics (p-values, sample sizes)", () => {
      const paper = makeSearchResult();
      const textWithStats = "Results were significant (p < 0.01, n = 100, CI = 0.95). " + "word ".repeat(500);
      const result = heuristicScoreSearchResult(paper, textWithStats);
      const featFactor = result.factors.find(f => f.name === "Content Features")!;
      expect(featFactor.note).to.include("stats");
    });
  });

  describe("content features dimension (abstract-only, uses citations)", () => {
    it("should use citation count as proxy when no full text", () => {
      const paper = makeSearchResult({ citationCount: 100 });
      const result = heuristicScoreSearchResult(paper);
      const featFactor = result.factors.find(f => f.name === "Citation Count")!;
      expect(featFactor.score).to.be.greaterThan(0);
    });

    it("should score 0 citations with feature score 0", () => {
      const paper = makeSearchResult({ citationCount: 0 });
      const result = heuristicScoreSearchResult(paper);
      const featFactor = result.factors.find(f => f.name === "Citation Count")!;
      expect(featFactor.score).to.equal(0);
    });
  });

  // ── Overall score ──

  describe("overall score", () => {
    it("should produce a score between 0 and 100", () => {
      const paper = makeSearchResult();
      const result = heuristicScoreSearchResult(paper);
      expect(result.score).to.be.at.least(0);
      expect(result.score).to.be.at.most(100);
    });

    it("should be weighted sum of all factors", () => {
      const paper = makeSearchResult();
      const result = heuristicScoreSearchResult(paper);
      const weightedSum = Math.round(
        result.factors.reduce((sum, f) => sum + f.contribution, 0)
      );
      expect(result.score).to.equal(weightedSum);
    });
  });
});

// ── fuseScores ──

describe("fuseScores", () => {
  it("should blend AI and heuristic scores with default weight (0.7)", () => {
    const result = fuseScores(80, 60);
    expect(result).to.equal(Math.round(80 * 0.7 + 60 * 0.3)); // 56 + 18 = 74
  });

  it("should return heuristicScore * 0.6 capped at 50 when AI score is 0", () => {
    const result = fuseScores(0, 80);
    expect(result).to.equal(Math.round(Math.min(80 * 0.6, 50))); // min(48, 50) = 48
  });

  it("should cap at 50 when AI fails and heuristic is high", () => {
    const result = fuseScores(0, 100);
    expect(result).to.equal(50);
  });

  it("should respect custom AI weight", () => {
    const result = fuseScores(80, 60, 0.5);
    expect(result).to.equal(Math.round(80 * 0.5 + 60 * 0.5)); // 70
  });

  it("should return pure heuristic when aiWeight = 0", () => {
    const result = fuseScores(80, 60, 0);
    expect(result).to.equal(60);
  });

  it("should return pure AI when aiWeight = 1", () => {
    const result = fuseScores(80, 60, 1);
    expect(result).to.equal(80);
  });

  it("should handle both scores being 0", () => {
    expect(fuseScores(0, 0)).to.equal(0);
  });
});
