/**
 * ResearchOrchestrator Pure Function Tests
 *
 * Tests private pure functions extracted from ResearchOrchestrator:
 * - parseDimensions: 5-strategy fallback dimension parser
 * - parseSections: 3-strategy fallback section parser
 * - jaccardSimilarity: token overlap metric
 * - findBestDimensionMatch: keyword-based dimension matching
 * - smartTruncate: paragraph-boundary-aware truncation
 * - extractLearningsFromTools: search result learning extractor
 *
 * All functions are private class methods accessed via (instance as any).method.
 */

import { expect } from "chai";
import ResearchOrchestrator from "../../src/core/research/ResearchOrchestrator";
import type { LearningsEntry } from "../../src/core/research/types";

// ─── Access private methods via singleton instance ──────────────────

const orch = ResearchOrchestrator.getInstance() as any;

// ────────────────────────────────────────────────────────────────────
// parseDimensions
// ────────────────────────────────────────────────────────────────────

describe("ResearchOrchestrator", () => {
  describe("parseDimensions", () => {
    it("should parse numbered H3 headers (Strategy 1)", () => {
      const content = `Some intro text

### 1. Machine Learning Approaches
Content about ML...

### 2. Rule-Based Systems
Content about rules...

### 3. Hybrid Methods
Content about hybrids...`;

      const result = orch.parseDimensions(content);
      expect(result).to.deep.equal([
        "Machine Learning Approaches",
        "Rule-Based Systems",
        "Hybrid Methods",
      ]);
    });

    it("should parse numbered H3 with various separators (. ) ) ] ）)", () => {
      const content = `### 1) First Dimension
### 2] Second Dimension
### 3、Third Dimension`;

      const result = orch.parseDimensions(content);
      expect(result).to.have.length(3);
      expect(result[0]).to.equal("First Dimension");
      expect(result[1]).to.equal("Second Dimension");
      expect(result[2]).to.equal("Third Dimension");
    });

    it("should parse unnumbered H3 headers (Strategy 2)", () => {
      const content = `Intro

### Machine Learning Approaches
Details here

### Rule-Based Systems
More details

### Hybrid Methods
Even more`;

      const result = orch.parseDimensions(content);
      expect(result).to.deep.equal([
        "Machine Learning Approaches",
        "Rule-Based Systems",
        "Hybrid Methods",
      ]);
    });

    it("should parse numbered H2 headers (Strategy 3)", () => {
      const content = `## 1. Machine Learning
Content
## 2. Rule-Based Systems
Content
## 3. Hybrid Methods
Content`;

      const result = orch.parseDimensions(content);
      expect(result).to.deep.equal([
        "Machine Learning",
        "Rule-Based Systems",
        "Hybrid Methods",
      ]);
    });

    it("should parse keyword-prefixed lines (Strategy 4)", () => {
      // Regex captures: keyword + optional-space + single-char-separator + rest
      // The replace regex strips: keyword + space + ONE separator char (digit, colon, paren)
      // So "Dimension: Neural" → strip "Dimension:" → " Neural"
      // And "Aspect 1" → strip "Aspect 1" → rest of line after digit
      const content = `Dimension: Neural Networks
Dimension: Symbolic AI
维度：知识图谱
方向) Evolutionary Computing`;

      const result = orch.parseDimensions(content);
      expect(result).to.have.length(4);
      expect(result[0]).to.equal("Neural Networks");
      expect(result[1]).to.equal("Symbolic AI");
      expect(result[2]).to.equal("知识图谱");
      expect(result[3]).to.equal("Evolutionary Computing");
    });

    it("should parse JSON array (Strategy 5)", () => {
      const content = `Here are the dimensions:
["Transformer architectures", "CNN variants", "RNN improvements"]`;

      const result = orch.parseDimensions(content);
      expect(result).to.deep.equal([
        "Transformer architectures",
        "CNN variants",
        "RNN improvements",
      ]);
    });

    it("should return empty for empty content (early return, before fallback)", () => {
      expect(orch.parseDimensions("")).to.deep.equal([]);
      expect(orch.parseDimensions("   ")).to.deep.equal([]);
    });

    it("should return fallback when only 1 dimension is found (minimum 2 required)", () => {
      const content = `### 1. Only One Dimension`;
      expect(orch.parseDimensions(content)).to.deep.equal(["General Analysis"]);
    });

    it("should cap at 10 dimensions (MAX_DIMENSIONS)", () => {
      const lines = [];
      for (let i = 1; i <= 15; i++) {
        lines.push(`### ${i}. Dimension ${i}`);
      }
      const content = lines.join("\n");
      const result = orch.parseDimensions(content);
      expect(result).to.have.length(10);
    });

    it("should handle Chinese-English mixed content", () => {
      const content = `### 1. 深度学习方法 Deep Learning
### 2. 强化学习 Reinforcement Learning
### 3. 自然语言处理 NLP`;

      const result = orch.parseDimensions(content);
      expect(result).to.have.length(3);
      expect(result[0]).to.equal("深度学习方法 Deep Learning");
      expect(result[1]).to.equal("强化学习 Reinforcement Learning");
    });

    it("should fall through strategies in order — H3 numbered takes priority", () => {
      // Has both numbered H3 and keyword lines — numbered H3 should win
      const content = `### 1. Alpha
Dimension 1: Beta
### 2. Gamma
Dimension 2: Delta`;

      const result = orch.parseDimensions(content);
      expect(result).to.deep.equal(["Alpha", "Gamma"]);
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // parseSections
  // ──────────────────────────────────────────────────────────────────

  describe("parseSections", () => {
    it("should parse ## header sections (Strategy 1)", () => {
      const outline = `# Research Report Title

## 1. Introduction
This is the intro section.

## 2. Methodology
We used a mixed-methods approach.

## 3. Results
The results show significant improvement.`;

      const sections = orch.parseSections(outline);
      expect(sections).to.have.length(3);
      expect(sections[0].title).to.equal("Introduction");
      expect(sections[0].content).to.include("intro section");
      expect(sections[1].title).to.equal("Methodology");
      expect(sections[2].title).to.equal("Results");
    });

    it("should parse ## headers without numbers", () => {
      const outline = `# Report Title

## Introduction
Intro content.

## Conclusion
Conclusion content.`;

      const sections = orch.parseSections(outline);
      expect(sections).to.have.length(2);
      expect(sections[0].title).to.equal("Introduction");
      expect(sections[1].title).to.equal("Conclusion");
    });

    it("should parse **bold** lines as section titles (Strategy 2)", () => {
      const outline = `Some intro text

**Introduction**
This is the intro.

**Methodology**
Method details here.

**Results**
Results data.`;

      const sections = orch.parseSections(outline);
      expect(sections.length).to.be.at.least(2);
      // Bold strategy returns title-only sections
      expect(sections[0].title).to.equal("Introduction");
    });

    it("should return empty for empty outline", () => {
      expect(orch.parseSections("")).to.deep.equal([]);
      expect(orch.parseSections("   ")).to.deep.equal([]);
    });

    it("should return single fallback section when outline has no structure", () => {
      const outline = `This is just plain text without any headers or structure.`;
      const sections = orch.parseSections(outline);
      // Fallback: single section with 'Main Content' title
      expect(sections).to.have.length(1);
      expect(sections[0].title).to.equal("Main Content");
    });

    it("should cap at 10 sections (MAX_SECTIONS)", () => {
      const parts = ["# Report Title"];
      for (let i = 1; i <= 15; i++) {
        parts.push(`## ${i}. Section ${i}\nContent for section ${i}.`);
      }
      const outline = parts.join("\n");
      const sections = orch.parseSections(outline);
      expect(sections).to.have.length(10);
    });

    it("should skip top-level # title (not ##)", () => {
      const outline = `# My Research Report

## 1. Background
Some background info.

## 2. Analysis
Analysis text.`;

      const sections = orch.parseSections(outline);
      expect(sections).to.have.length(2);
      // No section named "My Research Report"
      expect(sections.every(s => s.title !== "My Research Report")).to.be.true;
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // jaccardSimilarity
  // ──────────────────────────────────────────────────────────────────

  describe("jaccardSimilarity", () => {
    it("should return 1 for two empty strings", () => {
      expect(orch.jaccardSimilarity("", "")).to.equal(1);
    });

    it("should return 0 when one side is empty and the other is not", () => {
      expect(orch.jaccardSimilarity("hello world", "")).to.equal(0);
      expect(orch.jaccardSimilarity("", "hello world")).to.equal(0);
    });

    it("should return 1 for identical text", () => {
      expect(orch.jaccardSimilarity("machine learning", "machine learning")).to.equal(1);
    });

    it("should return 0 for completely different words", () => {
      // All words are different
      const sim = orch.jaccardSimilarity("alpha beta gamma", "delta epsilon zeta");
      expect(sim).to.equal(0);
    });

    it("should compute partial overlap correctly", () => {
      // "machine learning deep" vs "machine learning models"
      // setA = {machine, learning, deep}, setB = {machine, learning, models}
      // intersection = 2, union = 4 → 2/4 = 0.5
      const sim = orch.jaccardSimilarity("machine learning deep", "machine learning models");
      expect(sim).to.equal(0.5);
    });

    it("should be case-insensitive", () => {
      const sim = orch.jaccardSimilarity("Machine Learning", "machine learning");
      expect(sim).to.equal(1);
    });

    it("should handle Chinese text (CJK characters)", () => {
      // Chinese text without spaces: each CJK string is treated as a single token
      // because the regex /[^a-zA-Z0-9\u4e00-\u9fff]+/ only splits on non-CJK chars.
      // Two identical strings → similarity = 1
      const sim1 = orch.jaccardSimilarity("深度学习模型", "深度学习模型");
      expect(sim1).to.equal(1);

      // With spaces as separators, tokens become individual CJK words
      // With spaces as separators, tokens become individual CJK words
      // e.g. "word1 word2 word3" → {word1, word2, word3}
      // e.g. "word1 word2 other" → {word1, word2, other}
      // intersection = 2, union = 4 → 0.5
      const sim2 = orch.jaccardSimilarity("深度 学习 模型", "深度 学习 算法");
      expect(sim2).to.equal(0.5);
    });

    it("should filter words shorter than 2 characters", () => {
      // "a big cat" → only "big" and "cat" survive (a is too short)
      // "big dog" → "big" and "dog"
      // intersection = {big}, union = {big, cat, dog} → 1/3
      const sim = orch.jaccardSimilarity("a big cat", "big dog");
      expect(sim).to.be.closeTo(1 / 3, 0.01);
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // findBestDimensionMatch
  // ──────────────────────────────────────────────────────────────────

  describe("findBestDimensionMatch", () => {
    it("should find exact keyword match", () => {
      const dimensions = [
        "Machine Learning Approaches",
        "Rule-Based Systems",
        "Neural Network Architectures",
      ];
      const idx = orch.findBestDimensionMatch("Neural Network Deep Dive", dimensions);
      expect(idx).to.equal(2);
    });

    it("should find fuzzy match via word overlap", () => {
      const dimensions = [
        "Natural Language Processing",
        "Computer Vision Methods",
        "Reinforcement Learning Techniques",
      ];
      const idx = orch.findBestDimensionMatch("Vision and Image Methods", dimensions);
      expect(idx).to.equal(1);
    });

    it("should return -1 when no words overlap (score < 0.1)", () => {
      const dimensions = [
        "Quantum Computing Algorithms",
        "Cryptography Protocols",
      ];
      const idx = orch.findBestDimensionMatch("Marine Biology Ecosystems", dimensions);
      expect(idx).to.equal(-1);
    });

    it("should return 0 for empty section title (default fallback)", () => {
      const dimensions = ["Machine Learning", "Deep Learning"];
      // Empty string → split produces [""] → filter w.length > 2 removes it → size 0
      // Source code returns 0 when sectionWords.size === 0
      const idx = orch.findBestDimensionMatch("", dimensions);
      expect(idx).to.equal(0);
    });

    it("should return 0 when dimensions array is empty (edge case)", () => {
      // Empty dimensions → no iterations → bestIdx stays 0, bestScore stays 0
      // 0 is not > 0.1, so returns -1
      const idx = orch.findBestDimensionMatch("Machine Learning", []);
      expect(idx).to.equal(-1);
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // smartTruncate
  // ──────────────────────────────────────────────────────────────────

  describe("smartTruncate", () => {
    it("should return content unchanged when shorter than budget", () => {
      const content = "Short content here.";
      const result = orch.smartTruncate(content, 1000);
      expect(result).to.equal(content);
    });

    it("should return content unchanged when exactly at budget", () => {
      // content.length === budget → not > budget
      const content = "a".repeat(500);
      const result = orch.smartTruncate(content, 500);
      expect(result).to.equal(content);
    });

    it("should truncate at paragraph boundary when over budget", () => {
      const para1 = "a".repeat(400);
      const para2 = "b".repeat(400);
      const para3 = "c".repeat(400);
      const content = `${para1}\n\n${para2}\n\n${para3}`;
      // Budget = 500, 95% = 475
      // para1 is 400 chars, total after para1 = 400 + 2 = 402
      // para2 is 400 chars, 402 + 400 = 802 > 475 → stop
      // Only para1 fits
      const result = orch.smartTruncate(content, 500);
      expect(result).to.include(para1);
      expect(result).to.not.include(para3);
      expect(result).to.include("truncated");
    });

    it("should handle single-paragraph content (no paragraph breaks)", () => {
      // One long paragraph — loop adds it if it fits in 95% budget
      const content = "a".repeat(2000);
      const result = orch.smartTruncate(content, 500);
      // Single paragraph: 2000 > 500*0.95=475, so it gets skipped
      // Result: only truncation notice
      expect(result.length).to.be.lessThan(content.length);
    });

    it("should preserve as many complete paragraphs as fit in budget", () => {
      const para1 = "First paragraph with enough content.";
      const para2 = "Second paragraph content here.";
      const para3 = "Third paragraph that should be cut off.";
      const content = `${para1}\n\n${para2}\n\n${para3}`;

      // Budget large enough for first two paragraphs
      const budget = para1.length + para2.length + 20;
      const result = orch.smartTruncate(content, budget);
      expect(result).to.include(para1);
      expect(result).to.include(para2);
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // extractLearningsFromTools
  // ──────────────────────────────────────────────────────────────────

  describe("extractLearningsFromTools", () => {
    it("should extract learnings from search-web results", () => {
      const tools = [
        {
          name: "search-web",
          arguments: JSON.stringify({ query: "transformer architecture" }),
          result: JSON.stringify({
            results: [
              { title: "Attention Is All You Need" },
              { title: "BERT: Pre-training of Deep Bidirectional Transformers" },
              { title: "GPT-3: Language Models are Few-Shot Learners" },
            ],
          }),
          success: true,
        },
      ];

      const learnings = orch.extractLearningsFromTools(tools, 0) as LearningsEntry[];
      expect(learnings).to.have.length(1);
      expect(learnings[0].query).to.equal("transformer architecture");
      expect(learnings[0].source).to.equal("search-web");
      expect(learnings[0].finding).to.include("Attention Is All You Need");
      expect(learnings[0].dimensionIndex).to.equal(0);
    });

    it("should extract learnings from search-library results", () => {
      const tools = [
        {
          name: "search-library",
          arguments: JSON.stringify({ query: "neural networks" }),
          result: JSON.stringify({
            items: [
              { title: "Paper A" },
              { title: "Paper B" },
            ],
          }),
          success: true,
        },
      ];

      const learnings = orch.extractLearningsFromTools(tools, 2) as LearningsEntry[];
      expect(learnings).to.have.length(1);
      expect(learnings[0].source).to.equal("search-library");
      expect(learnings[0].dimensionIndex).to.equal(2);
    });

    it("should skip failed tool calls", () => {
      const tools = [
        {
          name: "search-web",
          arguments: JSON.stringify({ query: "test" }),
          result: "error occurred",
          success: false,
        },
      ];

      const learnings = orch.extractLearningsFromTools(tools, 0) as LearningsEntry[];
      expect(learnings).to.have.length(0);
    });

    it("should skip non-search tools", () => {
      const tools = [
        {
          name: "get-pdf-text",
          arguments: JSON.stringify({ itemId: 123 }),
          result: JSON.stringify({ text: "some pdf content" }),
          success: true,
        },
      ];

      const learnings = orch.extractLearningsFromTools(tools, 0) as LearningsEntry[];
      expect(learnings).to.have.length(0);
    });

    it("should handle malformed JSON gracefully", () => {
      const tools = [
        {
          name: "search-web",
          arguments: "not json at all",
          result: "also not json",
          success: true,
        },
        {
          name: "search-web",
          arguments: JSON.stringify({ query: "test" }),
          result: "malformed response",
          success: true,
        },
      ];

      // Should not throw, return empty or partial
      const learnings = orch.extractLearningsFromTools(tools, 0) as LearningsEntry[];
      expect(learnings).to.have.length(0);
    });

    it("should handle tool with no query argument", () => {
      const tools = [
        {
          name: "search-web",
          arguments: JSON.stringify({ keywords: "test" }), // no 'query' field
          result: JSON.stringify({ results: [{ title: "Paper" }] }),
          success: true,
        },
      ];

      const learnings = orch.extractLearningsFromTools(tools, 0) as LearningsEntry[];
      expect(learnings).to.have.length(0);
    });

    it("should handle tool with empty results array", () => {
      const tools = [
        {
          name: "search-web",
          arguments: JSON.stringify({ query: "obscure topic" }),
          result: JSON.stringify({ results: [] }),
          success: true,
        },
      ];

      const learnings = orch.extractLearningsFromTools(tools, 0) as LearningsEntry[];
      expect(learnings).to.have.length(0); // No titles → empty finding → skipped
    });

    it("should limit to first 3 items in finding text", () => {
      const tools = [
        {
          name: "search-web",
          arguments: JSON.stringify({ query: "test" }),
          result: JSON.stringify({
            results: [
              { title: "Paper 1" },
              { title: "Paper 2" },
              { title: "Paper 3" },
              { title: "Paper 4" },
              { title: "Paper 5" },
            ],
          }),
          success: true,
        },
      ];

      const learnings = orch.extractLearningsFromTools(tools, 0) as LearningsEntry[];
      expect(learnings).to.have.length(1);
      expect(learnings[0].finding).to.include("Paper 1");
      expect(learnings[0].finding).to.include("Paper 3");
      expect(learnings[0].finding).to.not.include("Paper 4");
    });

    it("should handle arguments as object (not string)", () => {
      const tools = [
        {
          name: "search-web",
          arguments: { query: "object args" }, // not stringified
          result: JSON.stringify({
            results: [{ title: "Found Paper" }],
          }),
          success: true,
        },
      ];

      const learnings = orch.extractLearningsFromTools(tools, 1) as LearningsEntry[];
      expect(learnings).to.have.length(1);
      expect(learnings[0].query).to.equal("object args");
    });
  });
});
