/**
 * Unit tests for modelPricing
 *
 * Covers: getPricing prefix matching, estimateCost with all token types,
 * DEFAULT_PRICING fallback, CNY vs USD, CACHE_READ/WRITE_RATIO.
 */

import { expect } from "chai";
import {
  getPricing,
  estimateCost,
  estimateCostSimple,
  DEFAULT_PRICING,
  MODEL_PRICING,
  CACHE_READ_RATIO,
  CACHE_WRITE_RATIO,
  REASONING_MULTIPLIER,
} from "../../src/core/ai/modelPricing";

describe("modelPricing", () => {
  // ── getPricing ──────────────────────────────────────────────

  describe("getPricing", () => {
    it("should match GLM-4 models (CNY)", () => {
      const p = getPricing("glm-4-flash");
      expect(p.currency).to.equal("CNY");
      expect(p.inputPer1K).to.equal(0.01);
      expect(p.outputPer1K).to.equal(0.01);
    });

    it("should match GPT-4o models (USD)", () => {
      const p = getPricing("gpt-4o-2024-08-06");
      expect(p.currency).to.equal("USD");
      expect(p.inputPer1K).to.equal(0.0025);
      expect(p.outputPer1K).to.equal(0.01);
    });

    it("should match Claude models (USD)", () => {
      const p = getPricing("claude-sonnet-4-20250514");
      expect(p.currency).to.equal("USD");
      expect(p.inputPer1K).to.equal(0.003);
      expect(p.outputPer1K).to.equal(0.015);
    });

    it("should prefer more specific gemini-2.5-pro over generic gemini", () => {
      const specific = getPricing("gemini-2.5-pro-preview");
      const generic = getPricing("gemini-1.5-pro");
      expect(specific.inputPer1K).to.equal(0.00125);
      expect(generic.inputPer1K).to.equal(0.000075);
    });

    it("should match DeepSeek (USD)", () => {
      const p = getPricing("deepseek-chat");
      expect(p.currency).to.equal("USD");
      expect(p.inputPer1K).to.equal(0.001);
    });

    it("should match Qwen (CNY)", () => {
      const p = getPricing("qwen-max");
      expect(p.currency).to.equal("CNY");
    });

    it("should return DEFAULT_PRICING for unknown model", () => {
      const p = getPricing("unknown-model-xyz");
      expect(p).to.deep.equal(DEFAULT_PRICING);
    });

    it("should return DEFAULT_PRICING for empty string", () => {
      const p = getPricing("");
      expect(p).to.deep.equal(DEFAULT_PRICING);
    });

    it("should be case-insensitive", () => {
      const upper = getPricing("GLM-4-FLASH");
      const lower = getPricing("glm-4-flash");
      expect(upper).to.deep.equal(lower);
    });

    it("should match o1/o3/o4-mini reasoning models", () => {
      const o1 = getPricing("o1-preview");
      expect(o1.currency).to.equal("USD");
      expect(o1.inputPer1K).to.equal(0.015);

      const o3 = getPricing("o3-mini");
      expect(o3.inputPer1K).to.equal(0.002);

      const o4 = getPricing("o4-mini");
      expect(o4.inputPer1K).to.equal(0.0011);
    });
  });

  // ── estimateCost ────────────────────────────────────────────

  describe("estimateCost", () => {
    it("should calculate input + output cost for GPT-4o", () => {
      const cost = estimateCost({
        inputTokens: 10000,
        outputTokens: 5000,
        modelId: "gpt-4o",
      });
      // input: 10K * $0.0025 = $0.025
      // output: 5K * $0.01 = $0.05
      expect(cost).to.be.approximately(0.075, 0.0001);
    });

    it("should calculate CNY cost for GLM-4", () => {
      const cost = estimateCost({
        inputTokens: 5000,
        outputTokens: 2000,
        modelId: "glm-4-flash",
      });
      // input: 5K * ¥0.01 = ¥0.05
      // output: 2K * ¥0.01 = ¥0.02
      expect(cost).to.be.approximately(0.07, 0.0001);
    });

    it("should apply CACHE_READ_RATIO for cache read tokens", () => {
      const cost = estimateCost({
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 1000,
        modelId: "gpt-4o",
      });
      // cache: 1K * $0.0025 * 0.1 = $0.00025
      expect(cost).to.be.approximately(0.0025 * CACHE_READ_RATIO, 0.00001);
    });

    it("should apply CACHE_WRITE_RATIO for cache write tokens", () => {
      const cost = estimateCost({
        inputTokens: 0,
        outputTokens: 0,
        cacheWriteTokens: 1000,
        modelId: "gpt-4o",
      });
      // cache: 1K * $0.0025 * 0.25 = $0.000625
      expect(cost).to.be.approximately(0.0025 * CACHE_WRITE_RATIO, 0.00001);
    });

    it("should include reasoning tokens at REASONING_MULTIPLIER", () => {
      const cost = estimateCost({
        inputTokens: 0,
        outputTokens: 0,
        reasoningTokens: 1000,
        modelId: "gpt-4o",
      });
      // reasoning: 1K * $0.01 * 1.0 = $0.01
      expect(cost).to.be.approximately(0.01 * REASONING_MULTIPLIER, 0.0001);
    });

    it("should handle zero tokens (return 0)", () => {
      const cost = estimateCost({
        inputTokens: 0,
        outputTokens: 0,
        modelId: "gpt-4o",
      });
      expect(cost).to.equal(0);
    });

    it("should use DEFAULT_PRICING for unknown model", () => {
      const cost = estimateCost({
        inputTokens: 10000,
        outputTokens: 5000,
        modelId: "unknown",
      });
      // input: 10K * $0.005 = $0.05
      // output: 5K * $0.015 = $0.075
      expect(cost).to.be.approximately(0.125, 0.0001);
    });

    it("should calculate combined cost with all token types", () => {
      const cost = estimateCost({
        inputTokens: 8000,
        outputTokens: 2000,
        cacheReadTokens: 5000,
        cacheWriteTokens: 1000,
        reasoningTokens: 500,
        modelId: "claude-sonnet-4-20250514",
      });
      // input: 8K * $0.003 = $0.024
      // output: 2K * $0.015 = $0.030
      // cacheRead: 5K * $0.003 * 0.1 = $0.0015
      // cacheWrite: 1K * $0.003 * 0.25 = $0.00075
      // reasoning: 0.5K * $0.015 * 1.0 = $0.0075
      const expected = 0.024 + 0.030 + 0.0015 + 0.00075 + 0.0075;
      expect(cost).to.be.approximately(expected, 0.0001);
    });
  });

  // ── estimateCostSimple ──────────────────────────────────────

  describe("estimateCostSimple", () => {
    it("should calculate basic cost", () => {
      const cost = estimateCostSimple(1000, 500, "gpt-4o");
      // input: 1K * $0.0025 = $0.0025
      // output: 0.5K * $0.01 = $0.005
      expect(cost).to.be.approximately(0.0075, 0.0001);
    });
  });

  // ── Constants ───────────────────────────────────────────────

  describe("constants", () => {
    it("should have correct cache ratios", () => {
      expect(CACHE_READ_RATIO).to.equal(0.1);
      expect(CACHE_WRITE_RATIO).to.equal(0.25);
    });

    it("should have DEFAULT_PRICING in USD", () => {
      expect(DEFAULT_PRICING.currency).to.equal("USD");
      expect(DEFAULT_PRICING.inputPer1K).to.be.a("number");
      expect(DEFAULT_PRICING.outputPer1K).to.be.a("number");
    });

    it("MODEL_PRICING should have at least 10 entries", () => {
      expect(MODEL_PRICING.length).to.be.at.least(10);
    });

    it("all MODEL_PRICING entries should have required fields", () => {
      for (const entry of MODEL_PRICING) {
        expect(entry.prefix).to.be.a("string").that.is.not.empty;
        expect(entry.inputPer1K).to.be.a("number").that.is.at.least(0);
        expect(entry.outputPer1K).to.be.a("number").that.is.at.least(0);
        expect(entry.currency).to.be.oneOf(["USD", "CNY"]);
      }
    });
  });
});
