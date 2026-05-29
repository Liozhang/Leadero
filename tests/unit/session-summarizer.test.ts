/**
 * SessionSummarizer Tests
 */

import { expect } from "chai";
import sinon from "sinon";

import { summarize } from "../../src/core/memory/SessionSummarizer";
import AIProviderRegistry from "../../src/core/ai/AIProviderRegistry";

describe("SessionSummarizer", () => {
  afterEach(() => { sinon.restore(); });

  function disableAI() {
    sinon.stub(AIProviderRegistry, "getProviderForFeature").returns(null);
  }

  describe("summarize empty input", () => {
    it("should return empty summary for empty string", async () => {
      const result = await summarize("");
      expect(result.summary).to.equal("");
      expect(result.topics).to.deep.equal([]);
    });

    it("should return empty summary for whitespace", async () => {
      const result = await summarize("   \n\t  ");
      expect(result.summary).to.equal("");
      expect(result.topics).to.deep.equal([]);
    });
  });

  describe("heuristic fallback when AI unavailable", () => {
    it("should use first paragraph as summary", async () => {
      disableAI();
      const t = "First paragraph about ML.\n\nSecond paragraph.";
      const result = await summarize(t);
      expect(result.summary).to.equal("First paragraph about ML.");
    });

    it("should truncate first paragraph over 300 chars", async () => {
      disableAI();
      const t = "A".repeat(400) + "\n\nSecond.";
      const result = await summarize(t);
      expect(result.summary.length).to.be.at.most(303);
      expect(result.summary.endsWith("...")).to.be.true;
    });

    it("should not truncate short first paragraph", async () => {
      disableAI();
      const t = "Short paragraph.\n\nMore.";
      const result = await summarize(t);
      expect(result.summary).to.equal("Short paragraph.");
      expect(result.summary.endsWith("...")).to.be.false;
    });

    it("should extract high-frequency words as topics", async () => {
      disableAI();
      const t = [
        "We discussed neural networks and training neural networks.",
        "The neural approach works well for classification.",
        "Training data quality matters for networks.",
      ].join("\n\n");
      const result = await summarize(t);
      expect(result.topics).to.include("neural");
      expect(result.topics).to.include("networks");
    });

    it("should filter stopwords from topics", async () => {
      disableAI();
      const t = "The research about research methods for research papers please research more.";
      const result = await summarize(t);
      expect(result.topics).to.not.include("research");
      expect(result.topics).to.not.include("please");
    });

    it("should only include words with frequency >= 2", async () => {
      disableAI();
      const t = "Quantum entanglement is fascinating. But quantum computing too.";
      const result = await summarize(t);
      expect(result.topics).to.include("quantum");
      expect(result.topics).to.not.include("fascinating");
    });

    it("should only include words longer than 4 chars", async () => {
      disableAI();
      const t = "Testing testing testing the big big big data data data.";
      const result = await summarize(t);
      expect(result.topics).to.include("testing");
      expect(result.topics).to.not.include("big");
    });

    it("should return at most 5 topics", async () => {
      disableAI();
      const ws = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "theta"];
      const lines = ws.map((w) => w + " " + w + " " + w + " " + w);
      const result = await summarize(lines.join("\n\n"));
      expect(result.topics.length).to.be.at.most(5);
    });

    it("should sort topics by frequency descending", async () => {
      disableAI();
      const t = [
        "testing testing testing testing testing",
        "parsing parsing parsing parsing",
        "building building building",
      ].join("\n\n");
      const result = await summarize(t);
      if (result.topics.length >= 2) {
        expect(result.topics.indexOf("testing")).to.be.lessThan(result.topics.indexOf("parsing"));
      }
    });
  });

  describe("summarize AI unavailable", () => {
    it("should fall back to heuristic when no provider", async () => {
      disableAI();
      const t = "We discussed reinforcement learning for robotics.\n\nMore.";
      const result = await summarize(t);
      expect(result.summary).to.include("reinforcement learning");
    });

    it("should fall back to heuristic when AI throws", async () => {
      const fp = { execute: sinon.stub().rejects(new Error("AI unavailable")) };
      sinon.stub(AIProviderRegistry, "getProviderForFeature").returns(fp);
      const t = "Discussion about attention mechanisms in transformers.\n\nEnd.";
      const result = await summarize(t);
      expect(result.summary).to.include("attention mechanisms");
    });
  });

  describe("summarize AI with generateObject", () => {
    it("should use structured extraction when available", async () => {
      const structured = {
        title: "ML Discussion", summary: "Discussion about neural networks",
        topics: ["neural", "networks"], researchQuestions: ["How to optimize?"],
        papersReferenced: [], keyFindings: ["Transformer is best"],
        toolsUsed: ["searchLibrary"], pendingTasks: [], userPreferences: [], errors: [],
      };
      const fp = { generateObject: sinon.stub().resolves({ object: structured }) };
      sinon.stub(AIProviderRegistry, "getProviderForFeature").returns(fp);
      const result = await summarize("Some transcript about neural networks.");
      expect(result.summary).to.equal("Discussion about neural networks");
      expect(result.topics).to.deep.equal(["neural", "networks"]);
      expect(result.structured).to.not.be.undefined;
      expect(result.structured!.title).to.equal("ML Discussion");
      expect(result.structured!.toolsUsed).to.deep.equal(["searchLibrary"]);
    });
  });

  describe("summarize AI with execute JSON fallback", () => {
    it("should parse JSON response", async () => {
      const json = JSON.stringify({
        title: "Research Chat", summary: "Summary of research",
        topics: ["topic1"], researchQuestions: [], papersReferenced: [123],
        keyFindings: [], toolsUsed: [], pendingTasks: [],
        userPreferences: [], errors: [],
      });
      const fp = { execute: sinon.stub().resolves({ content: json }) };
      sinon.stub(AIProviderRegistry, "getProviderForFeature").returns(fp);
      const result = await summarize("Some transcript.");
      expect(result.summary).to.equal("Summary of research");
      expect(result.structured).to.not.be.undefined;
      expect(result.structured!.papersReferenced).to.deep.equal([123]);
    });

    it("should handle JSON wrapped in code fences", async () => {
      const body = JSON.stringify({
        title: "Test", summary: "Fenced JSON", topics: [],
        researchQuestions: [], papersReferenced: [], keyFindings: [],
        toolsUsed: [], pendingTasks: [], userPreferences: [], errors: [],
      });
      const fence = String.fromCharCode(96).repeat(3);
      const fenced = fence + "json\n" + body + "\n" + fence;
      const fp = {
        execute: sinon.stub().resolves({ content: fenced }),
      };
      sinon.stub(AIProviderRegistry, "getProviderForFeature").returns(fp);
      const result = await summarize("Transcript text.");
      expect(result.summary).to.equal("Fenced JSON");
    });
  });
});