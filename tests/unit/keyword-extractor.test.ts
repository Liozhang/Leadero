/**
 * Keyword Extractor — unit tests.
 *
 * Pure statistical keyword extraction. Zero external dependencies.
 */

import { expect } from "chai";
import {
  extractKeywords,
  extractPaperKeywords,
  scoreKeywordRelevance,
} from "../../src/core/skill/builtin/atomic/keyword-extractor";

describe("extractKeywords", () => {
  it("should return empty array for short text (< 50 chars)", () => {
    expect(extractKeywords("Too short text")).to.deep.equal([]);
  });

  it("should return empty array for empty/null text", () => {
    expect(extractKeywords("")).to.deep.equal([]);
  });

  it("should extract repeated terms as keywords", () => {
    const text = "Machine learning and deep learning are transforming " +
      "natural language processing. Deep learning models outperform " +
      "traditional machine learning approaches in NLP tasks.";

    const keywords = extractKeywords(text, 5);

    expect(keywords.length).to.be.greaterThan(0);
    const kwStr = keywords.map(k => k.keyword);
    expect(kwStr.some(k => k.includes("learning"))).to.be.true;
  });

  it("should respect maxKeywords limit", () => {
    const text = "Quantum computing quantum algorithms quantum supremacy " +
      "quantum entanglement quantum bits quantum gates quantum circuits " +
      "quantum error correction quantum teleportation quantum states " +
      "quantum superposition quantum decoherence quantum physics".repeat(2);

    const keywords = extractKeywords(text, 3);
    expect(keywords.length).to.be.at.most(3);
  });

  it("should respect minScore filter", () => {
    // minScore=1.0 requires perfect score (normalizedFreq=1.0 AND lengthBonus=1)
    // which only happens for single-word max-frequency terms
    const text = "alpha alpha alpha beta beta gamma delta epsilon zeta eta theta";

    const keywordsLow = extractKeywords(text, 20, 0.01);
    const keywordsHigh = extractKeywords(text, 20, 1.0);
    // High threshold should return fewer (or equal) keywords than low threshold
    expect(keywordsHigh.length).to.be.at.most(keywordsLow.length);
  });

  it("should filter out stopwords", () => {
    const text = "The research paper is a study that shows the method " +
      "and the result of the analysis of the data in the discussion ".repeat(3);

    const keywords = extractKeywords(text, 20, 0.01);
    const kwStr = keywords.map(k => k.keyword);
    // Should not contain common stopwords
    expect(kwStr).to.not.include("the");
    expect(kwStr).to.not.include("is");
    expect(kwStr).to.not.include("of");
  });

  it("should produce keywords with valid scores (0-1)", () => {
    const text = "Convolutional neural networks for image classification. " +
      "Neural networks achieve state of the art results. " +
      "Deep neural networks with many layers. ".repeat(3);

    const keywords = extractKeywords(text);
    for (const kw of keywords) {
      expect(kw.score).to.be.at.least(0);
      expect(kw.score).to.be.at.most(1);
      expect(kw.frequency).to.be.greaterThan(0);
    }
  });

  it("should sort keywords by score descending", () => {
    const text = "TensorFlow TensorFlow TensorFlow PyTorch PyTorch Keras ".repeat(5);

    const keywords = extractKeywords(text, 10, 0.01);
    for (let i = 1; i < keywords.length; i++) {
      expect(keywords[i - 1].score).to.be.at.least(keywords[i].score);
    }
  });
});

describe("extractPaperKeywords", () => {
  it("should weight title more heavily than abstract", () => {
    const title = "Quantum Error Correction";
    const abstract = "Classical computing bits registers binary logic " +
      "gates AND OR NOT NAND XOR flip flops multiplexers decoders " +
      "encoders adders subtractors multipliers dividers ALU CPU";

    const keywords = extractPaperKeywords(title, abstract, undefined, 5);

    // Title terms should rank higher due to 3x weight
    const topKeyword = keywords[0]?.keyword || "";
    expect(topKeyword).to.include("quantum");
  });

  it("should include fullText terms with lower weight", () => {
    const title = "Survey";
    const abstract = "Overview";
    const fullText = "Blockchain blockchain blockchain blockchain " +
      "decentralization consensus mechanism proof of stake".repeat(10);

    const keywords = extractPaperKeywords(title, abstract, fullText, 5);
    expect(keywords.length).to.be.greaterThan(0);
  });
});

describe("scoreKeywordRelevance", () => {
  it("should return 0 for empty text", () => {
    expect(scoreKeywordRelevance("", ["machine", "learning"])).to.equal(0);
  });

  it("should return 0 for empty keywords", () => {
    expect(scoreKeywordRelevance("some text", [])).to.equal(0);
  });

  it("should return 1 when all keywords present", () => {
    const score = scoreKeywordRelevance(
      "Machine learning deep learning neural networks",
      ["machine", "learning", "neural"],
    );
    expect(score).to.equal(1);
  });

  it("should return 0 when no keywords present", () => {
    const score = scoreKeywordRelevance(
      "Cooking recipes kitchen food",
      ["machine", "learning"],
    );
    expect(score).to.equal(0);
  });

  it("should return partial score for partial matches", () => {
    const score = scoreKeywordRelevance(
      "Machine learning is great",
      ["machine", "learning", "quantum"],
    );
    expect(score).to.be.approximately(2 / 3, 0.01);
  });

  it("should be case-insensitive", () => {
    const score = scoreKeywordRelevance(
      "MACHINE Learning NEURAL networks",
      ["machine", "learning"],
    );
    expect(score).to.equal(1);
  });
});
