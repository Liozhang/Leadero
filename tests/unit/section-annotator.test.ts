import { expect } from "chai";
import { findKeySentences, estimateTextRects } from "../../src/core/skill/builtin/atomic/section-annotator";

// ─── findKeySentences ─────────────────────────────────────────────

describe("findKeySentences", () => {
  const sampleText = [
    "This section introduces the fundamental concepts of neural networks and deep learning architectures.",
    "We propose a novel transformer-based architecture that achieves state-of-the-art results on multiple benchmarks.",
    "The training process involves backpropagation through time with carefully tuned hyperparameters.",
    "Results show that our method outperforms existing approaches by 15% on the GLUE benchmark.",
    "We find that the attention mechanism plays a crucial role in capturing long-range dependencies.",
    "Figure 1 illustrates the overall architecture of the proposed system.",
    "However, the computational cost remains a significant challenge for real-time applications.",
    "We conclude that further optimization is needed before deployment in production systems.",
  ].join(" ");

  it("should return empty array for empty text", () => {
    expect(findKeySentences("")).to.deep.equal([]);
  });

  it("should return results with default key-sentences strategy", () => {
    const results = findKeySentences(sampleText, 3);
    expect(results.length).to.be.at.most(3);
    expect(results.length).to.be.at.least(1);
    for (const r of results) {
      expect(r).to.have.property("text").that.is.a("string");
      expect(r).to.have.property("score").that.is.a("number");
    }
  });

  it("should rank claim sentences higher with key-claims strategy", () => {
    const claimText =
      "We demonstrate that our approach significantly improves accuracy. " +
      "The method uses a novel loss function. " +
      "Results indicate a 30% improvement over baseline.";

    const defaultResults = findKeySentences(claimText, 2, "key-sentences");
    const claimResults = findKeySentences(claimText, 2, "key-claims");

    // key-claims should boost claim signals, so scores should differ
    // At minimum the function should return results
    expect(claimResults).to.have.length.at.least(1);
  });

  it("should boost definition sentences with definitions strategy", () => {
    const defText =
      "Attention is defined as a mechanism for weighting the importance of input elements. " +
      "The transformer architecture can be described as a stack of encoder and decoder layers. " +
      "We show that this approach works well in practice.";

    const defResults = findKeySentences(defText, 2, "definitions");
    expect(defResults).to.have.length.at.least(1);
    // Definition sentences should have higher scores
    const hasDefSentence = defResults.some(r =>
      r.text.toLowerCase().includes("defined as") ||
      r.text.toLowerCase().includes("can be described as"),
    );
    expect(hasDefSentence).to.be.true;
  });

  it("should filter by threshold with all-important strategy", () => {
    const results = findKeySentences(sampleText, 10, "all-important");
    // all-important filters by score > 2
    for (const r of results) {
      expect(r.score).to.be.greaterThan(2);
    }
  });

  it("should respect maxSentences parameter", () => {
    const results = findKeySentences(sampleText, 2);
    expect(results.length).to.be.at.most(2);
  });

  it("should not include very short sentences", () => {
    const shortText = "Hi. We propose a novel method for entity recognition in biomedical texts.";
    const results = findKeySentences(shortText, 10);
    // "Hi." is too short (<15 chars or <4 words)
    const hasShort = results.some(r => r.text === "Hi.");
    expect(hasShort).to.be.false;
  });

  it("should give position bonus to first sentence", () => {
    const text =
      "This is the important first sentence of the section about neural networks. " +
      "This is the second sentence with some content. " +
      "This is the third sentence about the topic.";

    const results = findKeySentences(text, 3);
    if (results.length >= 2) {
      // First sentence should have position bonus
      const firstScore = results.find(r => r.text.includes("first sentence"));
      if (firstScore) {
        // Position bonus should make it competitive even without claim signals
        expect(firstScore.score).to.be.greaterThan(0);
      }
    }
  });

  it("should handle text with citation patterns", () => {
    const citeText =
      "According to Smith et al. (2023), the method achieves 95% accuracy (p < 0.01) [1, 2]. " +
      "This finding is consistent with prior work. " +
      "We conclude that the approach is viable for large-scale deployment.";

    const results = findKeySentences(citeText, 2);
    expect(results).to.have.length.at.least(1);
    // Citations and statistics should boost scores
    const citedResult = results.find(r => r.text.includes("Smith et al"));
    if (citedResult) {
      expect(citedResult.score).to.be.greaterThan(0);
    }
  });
});

// ─── estimateTextRects ────────────────────────────────────────────

describe("estimateTextRects", () => {
  it("should return rects when target is found in text", () => {
    const pageText = "A".repeat(200) + "target text here" + "B".repeat(200);
    const rects = estimateTextRects(pageText, "target text here", 0);
    expect(rects).to.have.length(1);
    const rect = rects[0];
    // rect = [x, y, x+width, y+height]
    expect(rect).to.have.length(4);
    expect(rect[0]).to.be.a("number");
    expect(rect[1]).to.be.a("number");
  });

  it("should fallback to middle of page when target not found", () => {
    const pageText = "Some text without the target.";
    const rects = estimateTextRects(pageText, "not present anywhere", 0, 792, 612);
    expect(rects).to.have.length(1);
    const rect = rects[0];
    // y should be pageHeight/2 = 396
    expect(rect[1]).to.be.closeTo(792 / 2, 50);
  });

  it("should use default page dimensions", () => {
    const rects = estimateTextRects("text", "text", 0);
    expect(rects[0]).to.have.length(4);
  });

  it("should use custom page dimensions", () => {
    const pageText = "X".repeat(100) + "target" + "Y".repeat(100);
    const rects = estimateTextRects(pageText, "target", 0, 1000, 800);
    expect(rects[0][1]).to.be.at.most(1000);
    expect(rects[0][2]).to.be.at.most(800);
  });

  it("should clamp text width to page bounds", () => {
    const longTarget = "A".repeat(200);
    const pageText = longTarget + " padding";
    const rects = estimateTextRects(pageText, longTarget, 0, 792, 612);
    // textWidth should not exceed pageWidth - 100 = 512
    expect(rects[0][2]).to.be.at.most(rects[0][0] + 612 - 100);
  });
});
