import { expect } from "chai";
import { fuseScores } from "../../src/core/search/scoring/score-fusion";
import {
  heuristicScoreSearchResult,
  DOMAIN_AUTHORITY,
} from "../../src/core/search/scoring/search-result-scorer";

// ─── fuseScores ───────────────────────────────────────────────────

describe("fuseScores", () => {
  it("should combine AI and heuristic scores with default weight", () => {
    // aiScore * 0.8 + heuristicScore * 0.2
    const result = fuseScores(100, 50);
    expect(result).to.equal(Math.round(100 * 0.8 + 50 * 0.2)); // 90
  });

  it("should fallback to heuristic * 0.6 capped at 50 when AI score is 0", () => {
    expect(fuseScores(0, 100)).to.equal(Math.min(60, 50)); // 50
    expect(fuseScores(0, 50)).to.equal(Math.round(50 * 0.6)); // 30
  });

  it("should use custom aiWeight", () => {
    // aiScore * 0.5 + heuristicScore * 0.5
    const result = fuseScores(80, 60, 0.5);
    expect(result).to.equal(Math.round(80 * 0.5 + 60 * 0.5)); // 70
  });

  it("should return 0 when both scores are 0", () => {
    // aiScore === 0 path: Math.round(Math.min(0 * 0.6, 50)) = 0
    expect(fuseScores(0, 0)).to.equal(0);
  });

  it("should handle negative heuristic scores", () => {
    // aiScore !== 0 path
    expect(fuseScores(50, -10)).to.equal(Math.round(50 * 0.8 + (-10) * 0.2)); // 38
  });

  it("should round to integer", () => {
    const result = fuseScores(33, 33);
    expect(Number.isInteger(result)).to.be.true;
  });
});

// ─── DOMAIN_AUTHORITY ──────────────────────────────────────────────

describe("DOMAIN_AUTHORITY", () => {
  it("should have high scores for top journals", () => {
    expect(DOMAIN_AUTHORITY["nature.com"]).to.equal(10);
    expect(DOMAIN_AUTHORITY["science.org"]).to.equal(10);
  });

  it("should have moderate scores for preprints", () => {
    expect(DOMAIN_AUTHORITY["arxiv.org"]).to.equal(5);
    expect(DOMAIN_AUTHORITY["biorxiv.org"]).to.equal(6);
  });

  it("should have low scores for general sites", () => {
    expect(DOMAIN_AUTHORITY["medium.com"]).to.equal(3);
    expect(DOMAIN_AUTHORITY["github.com"]).to.equal(4);
  });
});

// ─── heuristicScoreSearchResult ────────────────────────────────────

describe("heuristicScoreSearchResult", () => {
  const basePaper = {
    title: "A Study on Machine Learning for NLP",
    abstract: "This paper presents a novel approach to natural language processing using transformers.",
    citationCount: 100,
    year: "2024",
    source: "Nature",
    url: "https://www.nature.com/articles/example",
  };

  it("should return score between 0 and 100", () => {
    const result = heuristicScoreSearchResult(basePaper);
    expect(result.score).to.be.at.least(0);
    expect(result.score).to.be.at.most(100);
  });

  it("should detect full text when content is long enough", () => {
    const fullText = "A".repeat(200);
    const result = heuristicScoreSearchResult(basePaper, fullText);
    expect(result.fullTextAvailable).to.be.true;
  });

  it("should not detect full text when content is short", () => {
    const result = heuristicScoreSearchResult(basePaper, "short");
    expect(result.fullTextAvailable).to.be.false;
  });

  it("should score known domains higher", () => {
    const naturePaper = { ...basePaper, url: "https://www.nature.com/articles/test" };
    const mediumPaper = { ...basePaper, url: "https://medium.com/test-article" };
    const natureResult = heuristicScoreSearchResult(naturePaper);
    const mediumResult = heuristicScoreSearchResult(mediumPaper);
    expect(natureResult.score).to.be.greaterThan(mediumResult.score);
  });

  it("should detect keyword matches in title and content", () => {
    const paper = { ...basePaper };
    const fullText = "This paper discusses machine learning approaches extensively. It also covers transformer architectures.";
    const result = heuristicScoreSearchResult(paper, fullText, ["machine learning", "transformers"]);
    const keywordFactor = result.factors.find(f => f.name === "Keyword Match");
    expect(keywordFactor).to.exist;
    expect(keywordFactor!.score).to.be.greaterThan(0);
    // title has "Machine Learning", content has "machine learning" + "transformers"
    expect(keywordFactor!.score).to.be.at.least(5); // title match(2) + content match(3)
  });

  it("should use 4 dimensions when no keywords provided", () => {
    const result = heuristicScoreSearchResult(basePaper);
    const keywordDim = result.factors.find(f => f.name === "Keyword Match");
    expect(keywordDim).to.be.undefined;
  });

  it("should use 5 dimensions when keywords provided", () => {
    const result = heuristicScoreSearchResult(basePaper, null, ["test"]);
    const keywordDim = result.factors.find(f => f.name === "Keyword Match");
    expect(keywordDim).to.exist;
  });

  it("should detect content features in full text", () => {
    // Full text must be >100 chars to be detected as full text
    const fullText = "Our code uses the following implementation: ```def process(data): return data``` " +
      "We found that p < 0.05 with n = 150 participants. " +
      "Results show significant improvement over baseline. " +
      "References [1, 2] confirm these findings. Figure 1 illustrates the architecture.";
    const result = heuristicScoreSearchResult(basePaper, fullText);
    const featureFactor = result.factors.find(f => f.name === "Content Features");
    expect(featureFactor).to.exist;
    expect(featureFactor!.score).to.be.greaterThan(0);
  });
});
