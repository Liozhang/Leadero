import "../setup";
import { expect } from "chai";
import FailurePatternAnalyzer from "../../src/core/experience/FailurePatternAnalyzer";
import ExperienceStore from "../../src/core/experience/ExperienceStore";

describe("FailurePatternAnalyzer", () => {
  const now = Date.now();

  beforeEach(async () => {
    testUtils.resetStores();
    // Ensure experienceLog is fully cleared even if other test files seeded data
    (Zotero as any)._dbStore.experienceLog.clear();
  });

  function makeFailureEntry(overrides: Record<string, any> = {}) {
    return {
      id: `exp-${Math.random().toString(36).slice(2)}`,
      sessionId: "sess-1",
      soulId: "__global__",
      toolId: overrides.toolId ?? "search-library",
      inputSummary: overrides.inputSummary ?? null,
      success: 0,
      errorType: overrides.errorType ?? "NetworkError",
      errorDetail: overrides.errorDetail ?? "Connection refused",
      durationMs: overrides.durationMs ?? 100,
      tokensUsed: 0,
      resultSize: 0,
      createdAt: overrides.createdAt ?? now,
    };
  }

  async function seedFailures(entries: any[]) {
    for (const entry of entries) {
      await ExperienceStore.record(entry);
    }
  }

  describe("detectPatterns", () => {
    it("should return empty when no failures exist", async () => {
      const patterns = await FailurePatternAnalyzer.detectPatterns();
      expect(patterns).to.have.length(0);
    });

    it("should detect pattern when same error appears 3+ times", async () => {
      await seedFailures([
        makeFailureEntry({ errorType: "TimeoutError", toolId: "search-web" }),
        makeFailureEntry({ errorType: "TimeoutError", toolId: "search-web" }),
        makeFailureEntry({ errorType: "TimeoutError", toolId: "search-web" }),
      ]);
      const patterns = await FailurePatternAnalyzer.detectPatterns();
      expect(patterns).to.have.length(1);
      expect(patterns[0].errorType).to.equal("TimeoutError");
      expect(patterns[0].frequency).to.equal(3);
    });

    it("should not detect pattern below minFrequency threshold", async () => {
      await seedFailures([
        makeFailureEntry({ errorType: "TimeoutError", toolId: "search-web" }),
        makeFailureEntry({ errorType: "TimeoutError", toolId: "search-web" }),
      ]);
      const patterns = await FailurePatternAnalyzer.detectPatterns({ minFrequency: 3 });
      expect(patterns).to.have.length(0);
    });

    it("should sort patterns by frequency descending", async () => {
      await seedFailures([
        makeFailureEntry({ errorType: "NetworkError" }),
        makeFailureEntry({ errorType: "NetworkError" }),
        makeFailureEntry({ errorType: "NetworkError" }),
        makeFailureEntry({ errorType: "NetworkError" }),
        makeFailureEntry({ errorType: "TimeoutError" }),
        makeFailureEntry({ errorType: "TimeoutError" }),
        makeFailureEntry({ errorType: "TimeoutError" }),
      ]);
      const patterns = await FailurePatternAnalyzer.detectPatterns();
      expect(patterns[0].errorType).to.equal("NetworkError");
      expect(patterns[1].errorType).to.equal("TimeoutError");
    });

    it("should collect up to 3 sample inputs per group", async () => {
      await seedFailures([
        makeFailureEntry({ inputSummary: "input-1" }),
        makeFailureEntry({ inputSummary: "input-2" }),
        makeFailureEntry({ inputSummary: "input-3" }),
        makeFailureEntry({ inputSummary: "input-4" }), // should be capped at 3
      ]);
      const patterns = await FailurePatternAnalyzer.detectPatterns();
      expect(patterns[0].sampleInputs).to.have.length.at.most(3);
    });

    it("should detect Chinese query language condition", async () => {
      await seedFailures([
        makeFailureEntry({ inputSummary: "搜索人工智能论文" }),
        makeFailureEntry({ inputSummary: "查找机器学习资料" }),
        makeFailureEntry({ inputSummary: "检索深度学习文献" }),
      ]);
      const patterns = await FailurePatternAnalyzer.detectPatterns();
      expect(patterns[0].conditions).to.deep.equal({ queryLanguage: "zh-CN", avgInputLength: "short" });
    });

    it("should detect long average input length condition", async () => {
      const longInput = "a".repeat(150);
      await seedFailures([
        makeFailureEntry({ inputSummary: longInput }),
        makeFailureEntry({ inputSummary: longInput }),
        makeFailureEntry({ inputSummary: longInput }),
      ]);
      const patterns = await FailurePatternAnalyzer.detectPatterns();
      expect(patterns[0].conditions).to.deep.equal({ avgInputLength: "long" });
    });

    it("should detect short average input length condition", async () => {
      await seedFailures([
        makeFailureEntry({ inputSummary: "ab" }),
        makeFailureEntry({ inputSummary: "cd" }),
        makeFailureEntry({ inputSummary: "ef" }),
      ]);
      const patterns = await FailurePatternAnalyzer.detectPatterns();
      expect(patterns[0].conditions).to.deep.equal({ avgInputLength: "short" });
    });
  });

  describe("getPatternsForTool", () => {
    it("should filter patterns by tool ID", async () => {
      await seedFailures([
        makeFailureEntry({ errorType: "TimeoutError", toolId: "search-web" }),
        makeFailureEntry({ errorType: "TimeoutError", toolId: "search-web" }),
        makeFailureEntry({ errorType: "TimeoutError", toolId: "search-web" }),
        makeFailureEntry({ errorType: "NetworkError", toolId: "search-library" }),
        makeFailureEntry({ errorType: "NetworkError", toolId: "search-library" }),
        makeFailureEntry({ errorType: "NetworkError", toolId: "search-library" }),
      ]);
      const patterns = await FailurePatternAnalyzer.getPatternsForTool("search-web");
      expect(patterns).to.have.length(1);
      expect(patterns[0].toolIds).to.include("search-web");
    });
  });

  describe("buildPatternsBlock", () => {
    it("should return empty string when no patterns", async () => {
      const block = await FailurePatternAnalyzer.buildPatternsBlock();
      expect(block).to.equal("");
    });

    it("should return markdown block with top 5 patterns", async () => {
      await seedFailures([
        makeFailureEntry({ errorType: "ErrorA", toolId: "tool-1" }),
        makeFailureEntry({ errorType: "ErrorA", toolId: "tool-1" }),
        makeFailureEntry({ errorType: "ErrorA", toolId: "tool-1" }),
        makeFailureEntry({ errorType: "ErrorB", toolId: "tool-2" }),
        makeFailureEntry({ errorType: "ErrorB", toolId: "tool-2" }),
        makeFailureEntry({ errorType: "ErrorB", toolId: "tool-2" }),
      ]);
      const block = await FailurePatternAnalyzer.buildPatternsBlock();
      expect(block).to.include("## Known Failure Patterns");
      expect(block).to.include("ErrorA");
      expect(block).to.include("ErrorB");
      expect(block).to.include("(3x)");
    });
  });
});
