import "../setup";
import { expect } from "chai";
import SkillMetricsManager from "../../src/core/experience/SkillMetricsManager";

describe("SkillMetricsManager", () => {
  beforeEach(() => {
    testUtils.resetStores();
    // Reset initialized flag so each test starts fresh
    (SkillMetricsManager as any).initialized = false;
  });

  describe("recordCall", () => {
    it("should handle first call (INSERT path)", async () => {
      await SkillMetricsManager.recordCall({
        toolId: "search-library",
        success: true,
        durationMs: 100,
        tokensUsed: 500,
        resultSize: 200,
      });

      const metric = await SkillMetricsManager.getMetric("search-library");
      expect(metric).to.not.be.null;
      expect(metric!.totalCalls).to.equal(1);
      expect(metric!.successCount).to.equal(1);
      expect(metric!.failCount).to.equal(0);
      expect(metric!.totalTokens).to.equal(500);
    });

    it("should track failure on first call", async () => {
      await SkillMetricsManager.recordCall({
        toolId: "search-web",
        success: false,
        durationMs: 5000,
        errorType: "TimeoutError",
      });

      const metric = await SkillMetricsManager.getMetric("search-web");
      expect(metric!.failCount).to.equal(1);
      expect(metric!.dominantError).to.equal("TimeoutError");
    });

    it("should use Welford's online mean for subsequent calls", async () => {
      // Record 3 calls: 100ms, 200ms, 300ms → avg should be 200ms
      for (const dur of [100, 200, 300]) {
        await SkillMetricsManager.recordCall({
          toolId: "get-item",
          success: true,
          durationMs: dur,
        });
      }

      const metric = await SkillMetricsManager.getMetric("get-item");
      expect(metric!.totalCalls).to.equal(3);
      expect(metric!.avgDurationMs).to.equal(200); // exact mean of 100,200,300
    });

    it("should increment error pattern for same error type", async () => {
      await SkillMetricsManager.recordCall({
        toolId: "search-web",
        success: false,
        errorType: "TimeoutError",
        durationMs: 100,
      });
      await SkillMetricsManager.recordCall({
        toolId: "search-web",
        success: false,
        errorType: "TimeoutError",
        durationMs: 200,
      });

      const metric = await SkillMetricsManager.getMetric("search-web");
      expect(metric!.totalCalls).to.equal(2);
      const timeoutPattern = metric!.errorPatterns.find(p => p.errorType === "TimeoutError");
      expect(timeoutPattern).to.exist;
      expect(timeoutPattern!.count).to.equal(2);
    });

    it("should add new error type to patterns", async () => {
      await SkillMetricsManager.recordCall({
        toolId: "search-web",
        success: false,
        errorType: "TimeoutError",
        durationMs: 100,
      });
      await SkillMetricsManager.recordCall({
        toolId: "search-web",
        success: false,
        errorType: "NetworkError",
        durationMs: 200,
      });

      const metric = await SkillMetricsManager.getMetric("search-web");
      expect(metric!.errorPatterns).to.have.length(2);
    });

    it("should not update error patterns on success", async () => {
      await SkillMetricsManager.recordCall({
        toolId: "get-item",
        success: false,
        errorType: "TimeoutError",
        durationMs: 100,
      });
      await SkillMetricsManager.recordCall({
        toolId: "get-item",
        success: true,
        durationMs: 50,
      });

      const metric = await SkillMetricsManager.getMetric("get-item");
      expect(metric!.errorPatterns).to.have.length(1); // Only the failure error
    });
  });

  describe("getEffectiveness", () => {
    it("should return null when no metrics exist", async () => {
      const result = await SkillMetricsManager.getEffectiveness("nonexistent");
      expect(result).to.be.null;
    });

    it("should compute correct success rate", async () => {
      await SkillMetricsManager.recordCall({ toolId: "t", success: true, durationMs: 100 });
      await SkillMetricsManager.recordCall({ toolId: "t", success: true, durationMs: 100 });
      await SkillMetricsManager.recordCall({ toolId: "t", success: false, durationMs: 100 });

      const eff = await SkillMetricsManager.getEffectiveness("t");
      expect(eff!.successRate).to.be.closeTo(2 / 3, 0.01);
      expect(eff!.totalCalls).to.equal(3);
    });
  });

  describe("getTopTools / getWorstTools", () => {
    it("should require minimum 3 calls for ranking", async () => {
      await SkillMetricsManager.recordCall({ toolId: "a", success: true, durationMs: 100 });
      await SkillMetricsManager.recordCall({ toolId: "a", success: true, durationMs: 100 });

      const top = await SkillMetricsManager.getTopTools();
      expect(top).to.have.length(0); // < 3 calls
    });

    it("should rank by success rate descending for top tools", async () => {
      for (let i = 0; i < 5; i++) {
        await SkillMetricsManager.recordCall({ toolId: "perfect", success: true, durationMs: 100 });
      }
      for (let i = 0; i < 5; i++) {
        await SkillMetricsManager.recordCall({ toolId: "mixed", success: i < 3, durationMs: 100 });
      }

      const top = await SkillMetricsManager.getTopTools();
      expect(top[0].toolId).to.equal("perfect");
      expect(top[0].successRate).to.equal(1);
    });

    it("should return worst tools with failures only", async () => {
      for (let i = 0; i < 5; i++) {
        await SkillMetricsManager.recordCall({ toolId: "bad", success: false, durationMs: 100, errorType: "ErrorA" });
      }
      for (let i = 0; i < 5; i++) {
        await SkillMetricsManager.recordCall({ toolId: "good", success: true, durationMs: 100 });
      }

      const worst = await SkillMetricsManager.getWorstTools();
      expect(worst).to.have.length(1);
      expect(worst[0].toolId).to.equal("bad");
      expect(worst[0].dominantError).to.equal("ErrorA");
    });
  });

  describe("findDominantError (private)", () => {
    it("should return undefined for empty patterns", () => {
      const result = (SkillMetricsManager as any).findDominantError([]);
      expect(result).to.be.undefined;
    });

    it("should return the error type with highest count", () => {
      const patterns = [
        { errorType: "A", count: 1 },
        { errorType: "B", count: 5 },
        { errorType: "C", count: 3 },
      ];
      const result = (SkillMetricsManager as any).findDominantError(patterns);
      expect(result).to.equal("B");
    });

    it("should return first when tied", () => {
      const patterns = [
        { errorType: "A", count: 3 },
        { errorType: "B", count: 3 },
      ];
      const result = (SkillMetricsManager as any).findDominantError(patterns);
      expect(result).to.equal("A");
    });
  });

  describe("updateErrorPatterns (private)", () => {
    it("should add new error type to empty patterns", () => {
      const result = (SkillMetricsManager as any).updateErrorPatterns([], "TimeoutError");
      expect(result).to.deep.equal([{ errorType: "TimeoutError", count: 1 }]);
    });

    it("should increment count for existing error type", () => {
      const result = (SkillMetricsManager as any).updateErrorPatterns(
        [{ errorType: "TimeoutError", count: 2 }],
        "TimeoutError",
      );
      expect(result).to.deep.equal([{ errorType: "TimeoutError", count: 3 }]);
    });

    it("should return unchanged patterns when no errorType provided", () => {
      const original = [{ errorType: "A", count: 1 }];
      const result = (SkillMetricsManager as any).updateErrorPatterns(original, undefined);
      expect(result).to.deep.equal(original);
    });
  });
});
