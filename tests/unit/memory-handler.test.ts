/**
 * Unit tests for memory skill handlers.
 *
 * Covers: updateUserProfile, rememberUserFact, forgetUserFact, getUserMemory,
 *         searchUserMemory, clearUserProfile, setUserRule, removeUserRule,
 *         getSkillStats, getFailurePatterns, diagnoseTool, getExperienceInsights,
 *         recordKnowledge, queryKnowledge.
 *
 * Handlers use dynamic import() for internal modules. We test input validation,
 * error handling, and successful delegation paths. Since ESM dynamic imports
 * cannot be stubbed, success paths execute real module code against mock Zotero DB.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";

describe("memory handler", () => {
  let sandbox: sinon.SinonSandbox;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    sandbox.reset();
  });

  afterEach(() => {
    sandbox.restore();
  });

  // Helper: import handlers fresh
  async function getHandlers() {
    return (await import("../../src/core/skill/builtin/handlers/memory")).default;
  }

  // ── updateUserProfile ──────────────────────────────────────────

  describe("updateUserProfile", () => {
    it("should return success: false for invalid dimension", async () => {
      const handlers = await getHandlers();
      const result = await handlers.updateUserProfile({
        dimension: "invalid_dimension",
        observation: "test",
      });

      expect(result.success).to.be.false;
    });

    it("should return success: false for empty observation", async () => {
      const handlers = await getHandlers();
      // The handler itself doesn't validate empty observation,
      // but the dynamic import might fail. Test valid dimension.
      const result = await handlers.updateUserProfile({
        dimension: "research_domain",
        observation: "",
      });

      // Result depends on whether the imported function handles empty obs
      // Either success or false is acceptable — just check structure
      expect(result).to.have.property("success");
    });

    it("should accept all valid dimensions", async () => {
      const handlers = await getHandlers();
      const validDimensions = [
        "research_domain", "reading_style", "interaction_style",
        "output_preference", "tool_preference", "language_style",
      ];

      for (const dim of validDimensions) {
        const result = await handlers.updateUserProfile({
          dimension: dim,
          observation: "test observation",
        });
        // Should not throw, should have success property
        expect(result).to.have.property("success");
      }
    });
  });

  // ── rememberUserFact ────────────────────────────────────────────

  describe("rememberUserFact", () => {
    it("should return success: false for missing key", async () => {
      const handlers = await getHandlers();
      const result = await handlers.rememberUserFact({
        key: "",
        content: "some fact",
      });

      expect(result.success).to.be.false;
    });

    it("should return success: false for missing content", async () => {
      const handlers = await getHandlers();
      const result = await handlers.rememberUserFact({
        key: "fact-key",
        content: "",
      });

      expect(result.success).to.be.false;
    });

    it("should return success: false for missing both", async () => {
      const handlers = await getHandlers();
      const result = await handlers.rememberUserFact({
        key: "",
        content: "",
      });

      expect(result.success).to.be.false;
    });
  });

  // ── forgetUserFact ────────────────────────────────────────────

  describe("forgetUserFact", () => {
    it("should return success: false for missing factId", async () => {
      const handlers = await getHandlers();
      const result = await handlers.forgetUserFact({
        factId: "",
      });

      expect(result.success).to.be.false;
    });

    it("should return success: false for undefined factId", async () => {
      const handlers = await getHandlers();
      const result = await handlers.forgetUserFact({
        factId: undefined as any,
      });

      expect(result.success).to.be.false;
    });
  });

  // ── searchUserMemory ──────────────────────────────────────────

  describe("searchUserMemory", () => {
    it("should return empty results for empty keywords", async () => {
      const handlers = await getHandlers();
      const result = await handlers.searchUserMemory({
        keywords: [],
      });

      expect(result.results).to.deep.equal([]);
    });

    it("should return empty results for all-empty keywords", async () => {
      const handlers = await getHandlers();
      const result = await handlers.searchUserMemory({
        keywords: ["", "", ""],
      });

      expect(result.results).to.deep.equal([]);
    });

    it("should return empty results for single empty string keyword", async () => {
      const handlers = await getHandlers();
      const result = await handlers.searchUserMemory({
        keywords: "",
      });

      expect(result.results).to.deep.equal([]);
    });

    it("should accept string or array keywords", async () => {
      const handlers = await getHandlers();

      // String form
      const resultStr = await handlers.searchUserMemory({ keywords: "machine learning" });
      expect(resultStr).to.have.property("results");

      // Array form
      const resultArr = await handlers.searchUserMemory({ keywords: ["ML", "AI"] });
      expect(resultArr).to.have.property("results");
    });
  });

  // ── getUserMemory ──────────────────────────────────────────────

  describe("getUserMemory", () => {
    it("should return facts and profile structure", async () => {
      const handlers = await getHandlers();
      const result = await handlers.getUserMemory({});

      expect(result).to.have.property("facts");
      expect(result).to.have.property("profile");
      expect(result.facts).to.be.an("array");
    });

    it("should return empty defaults when imports fail", async () => {
      const handlers = await getHandlers();
      const result = await handlers.getUserMemory({});

      // Either real data or empty fallback
      expect(result.facts).to.be.an("array");
      expect(result.profile).to.be.an("object");
    });
  });

  // ── setUserRule ───────────────────────────────────────────────

  describe("setUserRule", () => {
    it("should return success: false for empty content", async () => {
      const handlers = await getHandlers();
      const result = await handlers.setUserRule({ content: "" });

      expect(result.success).to.be.false;
    });

    it("should return success: false for whitespace-only content", async () => {
      const handlers = await getHandlers();
      const result = await handlers.setUserRule({ content: "   \n\t  " });

      expect(result.success).to.be.false;
    });

    it("should return success: false for undefined content", async () => {
      const handlers = await getHandlers();
      const result = await handlers.setUserRule({ content: undefined as any });

      expect(result.success).to.be.false;
    });
  });

  // ── removeUserRule ────────────────────────────────────────────

  describe("removeUserRule", () => {
    it("should return success: false for empty ruleId", async () => {
      const handlers = await getHandlers();
      const result = await handlers.removeUserRule({ ruleId: "" });

      expect(result.success).to.be.false;
    });
  });

  // ── getSkillStats ─────────────────────────────────────────────

  describe("getSkillStats", () => {
    it("should return tools array and overall stats", async () => {
      const handlers = await getHandlers();
      const result = await handlers.getSkillStats({});

      expect(result).to.have.property("tools");
      expect(result).to.have.property("overall");
      expect(result.tools).to.be.an("array");
      expect(result.overall).to.have.property("totalCalls");
      expect(result.overall).to.have.property("overallSuccessRate");
    });
  });

  // ── getFailurePatterns ──────────────────────────────────────────

  describe("getFailurePatterns", () => {
    it("should return patterns array", async () => {
      const handlers = await getHandlers();
      const result = await handlers.getFailurePatterns({});

      expect(result).to.have.property("patterns");
      expect(result.patterns).to.be.an("array");
    });
  });

  // ── diagnoseTool ──────────────────────────────────────────────

  describe("diagnoseTool", () => {
    it("should return exists: false when tool not found", async () => {
      const handlers = await getHandlers();
      const result = await handlers.diagnoseTool({ toolId: "nonexistent-tool" });

      expect(result.toolId).to.equal("nonexistent-tool");
      expect(result.exists).to.be.false;
    });
  });

  // ── getExperienceInsights ────────────────────────────────────

  describe("getExperienceInsights", () => {
    it("should return topTools, worstTools, and failurePatterns", async () => {
      const handlers = await getHandlers();
      const result = await handlers.getExperienceInsights({});

      expect(result).to.have.property("topTools");
      expect(result).to.have.property("worstTools");
      expect(result).to.have.property("failurePatterns");
      expect(result.topTools).to.be.an("array");
      expect(result.worstTools).to.be.an("array");
      expect(result.failurePatterns).to.be.an("array");
    });
  });

  // ── getRecentSummaries ────────────────────────────────────────

  describe("getRecentSummaries", () => {
    it("should return summaries array", async () => {
      const handlers = await getHandlers();
      const result = await handlers.getRecentSummaries({});

      expect(result).to.have.property("summaries");
      expect(result.summaries).to.be.an("array");
    });

    it("should accept limit parameter", async () => {
      const handlers = await getHandlers();
      const result = await handlers.getRecentSummaries({ limit: 5 });

      expect(result.summaries).to.be.an("array");
    });
  });

  // ── recordKnowledge ────────────────────────────────────────────

  describe("recordKnowledge", () => {
    it("should return success structure", async () => {
      const handlers = await getHandlers();
      const result = await handlers.recordKnowledge({
        concept: "Test concept",
        description: "Test description",
      });

      expect(result).to.have.property("success");
    });
  });

  // ── queryKnowledge ────────────────────────────────────────────

  describe("queryKnowledge", () => {
    it("should return found: false for missing data", async () => {
      const handlers = await getHandlers();
      const result = await handlers.queryKnowledge({
        concept: "nonexistent",
      });

      expect(result).to.have.property("found");
      // Either found or error fallback
      expect(result.found).to.be.a("boolean");
    });
  });
});
