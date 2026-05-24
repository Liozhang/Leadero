/**
 * TokenBudgetEstimator Tests
 *
 * Tests pure logic of token budget estimation:
 * - EMA(alpha=0.3) self-calibration
 * - chars/token ratio computation
 * - Budget estimation
 * - Clamping to [1, 6] range
 * - Convergence behavior
 * - Edge cases
 *
 * Note: Some of these cases also exist in similarity-token.test.ts;
 * this file provides focused, comprehensive coverage of the estimator alone.
 */

import { expect } from "chai";
import TokenBudgetEstimatorModule from "../../../src/core/agent/TokenBudgetEstimator";

// The module exports a singleton; we access the class for fresh instances
const Estimator = TokenBudgetEstimatorModule.constructor as any;

describe("TokenBudgetEstimator (focused)", () => {
  let estimator: any;

  beforeEach(() => {
    estimator = new Estimator();
  });

  // ─── Initial State ─────────────────────────────────────────────────

  describe("initial state", () => {
    it("should start at 2.5 chars per token", () => {
      expect(estimator.getCharsPerToken()).to.approximately(2.5, 0.001);
    });

    it("should estimate 40 tokens for 100 chars at default ratio", () => {
      // 100 / 2.5 = 40
      expect(estimator.estimate(100)).to.equal(40);
    });

    it("should estimate 0 tokens for 0 chars", () => {
      expect(estimator.estimate(0)).to.equal(0);
    });
  });

  // ─── EMA Calibration ───────────────────────────────────────────────

  describe("EMA(alpha=0.3) calibration", () => {
    it("should apply EMA formula: new = old * 0.7 + measured * 0.3", () => {
      // 500 chars, 100 tokens → measured = 5.0
      estimator.calibrate(500, 100);
      // 2.5 * 0.7 + 5.0 * 0.3 = 1.75 + 1.5 = 3.25
      expect(estimator.getCharsPerToken()).to.approximately(3.25, 0.001);
    });

    it("should apply second calibration on top of first", () => {
      estimator.calibrate(500, 100); // → 3.25
      // Now calibrate with 600 chars, 300 tokens → measured = 2.0
      estimator.calibrate(600, 300);
      // 3.25 * 0.7 + 2.0 * 0.3 = 2.275 + 0.6 = 2.875
      expect(estimator.getCharsPerToken()).to.approximately(2.875, 0.001);
    });

    it("should converge toward repeated measured ratio", () => {
      // Repeatedly calibrate at 4 chars/token
      for (let i = 0; i < 20; i++) {
        estimator.calibrate(400, 100); // measured = 4.0
      }
      expect(estimator.getCharsPerToken()).to.approximately(4.0, 0.05);
    });

    it("should converge toward 1.5 chars/token (Chinese-heavy text)", () => {
      for (let i = 0; i < 30; i++) {
        estimator.calibrate(1500, 1000); // measured = 1.5
      }
      expect(estimator.getCharsPerToken()).to.approximately(1.5, 0.05);
    });

    it("should converge toward 5.0 chars/token (English-heavy text)", () => {
      for (let i = 0; i < 30; i++) {
        estimator.calibrate(5000, 1000); // measured = 5.0
      }
      expect(estimator.getCharsPerToken()).to.approximately(5.0, 0.05);
    });
  });

  // ─── Clamping ──────────────────────────────────────────────────────

  describe("clamping to [1, 6]", () => {
    it("should clamp measured ratio to 6 when measured is very high", () => {
      // 1000 chars, 1 token → measured = 1000, clamped to 6
      estimator.calibrate(1000, 1);
      // 2.5 * 0.7 + 6 * 0.3 = 1.75 + 1.8 = 3.55
      expect(estimator.getCharsPerToken()).to.approximately(3.55, 0.001);
    });

    it("should clamp measured ratio to 1 when measured is very low", () => {
      // 10 chars, 100 tokens → measured = 0.1, clamped to 1
      estimator.calibrate(10, 100);
      // 2.5 * 0.7 + 1 * 0.3 = 1.75 + 0.3 = 2.05
      expect(estimator.getCharsPerToken()).to.approximately(2.05, 0.001);
    });

    it("should not clamp ratios within [1, 6]", () => {
      estimator.calibrate(300, 100); // measured = 3.0, within range
      // 2.5 * 0.7 + 3.0 * 0.3 = 1.75 + 0.9 = 2.65
      expect(estimator.getCharsPerToken()).to.approximately(2.65, 0.001);
    });
  });

  // ─── Invalid Inputs ────────────────────────────────────────────────

  describe("invalid inputs", () => {
    it("should ignore calibrate(0, N)", () => {
      estimator.calibrate(0, 100);
      expect(estimator.getCharsPerToken()).to.approximately(2.5, 0.001);
    });

    it("should ignore calibrate(N, 0)", () => {
      estimator.calibrate(100, 0);
      expect(estimator.getCharsPerToken()).to.approximately(2.5, 0.001);
    });

    it("should ignore calibrate(-N, N)", () => {
      estimator.calibrate(-100, 50);
      expect(estimator.getCharsPerToken()).to.approximately(2.5, 0.001);
    });

    it("should ignore calibrate(N, -N)", () => {
      estimator.calibrate(100, -50);
      expect(estimator.getCharsPerToken()).to.approximately(2.5, 0.001);
    });
  });

  // ─── Estimate ──────────────────────────────────────────────────────

  describe("estimate()", () => {
    it("should use Math.ceil for rounding up", () => {
      // 101 chars / 2.5 = 40.4 → ceil = 41
      expect(estimator.estimate(101)).to.equal(41);
    });

    it("should give exact result for multiples", () => {
      // 250 chars / 2.5 = 100
      expect(estimator.estimate(250)).to.equal(100);
    });

    it("should update estimates after calibration", () => {
      // Before: 1000 / 2.5 = 400
      expect(estimator.estimate(1000)).to.equal(400);

      // Calibrate to 4.0 chars/token
      for (let i = 0; i < 30; i++) {
        estimator.calibrate(400, 100);
      }

      // After: 1000 / ~4.0 ≈ 250
      expect(estimator.estimate(1000)).to.approximately(250, 5);
    });
  });

  // ─── Reset ─────────────────────────────────────────────────────────

  describe("reset()", () => {
    it("should restore initial 2.5 ratio after calibration", () => {
      for (let i = 0; i < 10; i++) {
        estimator.calibrate(1000, 100); // Push toward 10 (clamped to 6)
      }
      // Ratio has drifted from 2.5
      expect(estimator.getCharsPerToken()).to.not.approximately(2.5, 0.01);

      estimator.reset();
      expect(estimator.getCharsPerToken()).to.approximately(2.5, 0.001);
    });

    it("should produce correct estimates after reset", () => {
      estimator.calibrate(500, 100);
      estimator.reset();
      expect(estimator.estimate(250)).to.equal(100);
    });
  });

  // ─── Academic Use Cases ────────────────────────────────────────────

  describe("academic use cases", () => {
    it("should handle Chinese academic text (lower chars/token)", () => {
      // Chinese text: ~1.5 chars/token
      estimator.calibrate(3000, 2000);
      // 2.5 * 0.7 + 1.5 * 0.3 = 1.75 + 0.45 = 2.2
      expect(estimator.getCharsPerToken()).to.approximately(2.2, 0.001);

      // Estimate for 8000-char Chinese abstract
      const tokens = estimator.estimate(8000);
      expect(tokens).to.be.approximately(Math.ceil(8000 / 2.2), 1);
    });

    it("should handle mixed Chinese/English paper", () => {
      // Mixed: ~2.0 chars/token
      estimator.calibrate(2000, 1000);
      // 2.5 * 0.7 + 2.0 * 0.3 = 1.75 + 0.6 = 2.35
      expect(estimator.getCharsPerToken()).to.approximately(2.35, 0.001);
    });

    it("should handle pure English academic text (higher chars/token)", () => {
      // English: ~4.0 chars/token
      estimator.calibrate(4000, 1000);
      // 2.5 * 0.7 + 4.0 * 0.3 = 1.75 + 1.2 = 2.95
      expect(estimator.getCharsPerToken()).to.approximately(2.95, 0.001);
    });

    it("should handle context window budget calculation", () => {
      // Suppose we have 128K context, using half for input
      const contextBudget = 64000; // tokens
      const charsPerToken = estimator.getCharsPerToken();
      const maxChars = Math.floor(contextBudget * charsPerToken);

      // 64000 * 2.5 = 160000 chars
      expect(maxChars).to.equal(160000);
    });
  });
});
