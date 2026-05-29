/**
 * Unit tests for ReflectionEngine
 *
 * Tests heuristic failure evaluation, shouldRetry threshold,
 * and heuristicSessionAssessment.
 *
 * Mock strategy: Install experience mock DB for storeReflection,
 * and mock SkillMetricsManager via module override.
 */

import { expect } from "chai";
import type { ErrorType } from "../../src/types/experience";

// ─── Install experience mock for storeReflection ───────────────────
// (Shared with experience-store.test.ts pattern)

let reflectionStore = new Map<string, any>();

function resetReflectionStores(): void {
  reflectionStore.clear();
}

function installReflectionMock(): void {
  const zotero = (globalThis as any).Zotero;
  const originalQuery = zotero.DB.query.bind(zotero.DB);

  // Reuse experience store if it was set up by another test
  const getExpStore = (): Map<string, any> => {
    return (globalThis as any).__expStore || new Map<string, any>();
  };

  function handleReflectionQuery(sql: string, params?: any[]): any[] {
    // ── CREATE TABLE ────────────────────────────────────────
    if (sql.includes("CREATE TABLE IF NOT EXISTS")) return [];
    if (sql.includes("CREATE INDEX IF NOT EXISTS")) return [];
    if (sql.includes("CREATE UNIQUE INDEX IF NOT EXISTS")) return [];
    if (sql.includes("ALTER TABLE")) return [];
    if (sql.includes("sqlite_master")) return [];

    // ── INSERT INTO leadero_reflections ──────────────────────
    if (sql.includes("INSERT INTO leadero_reflections")) {
      const id = params![0];
      reflectionStore.set(id, {
        id: params![0],
        session_id: params![1],
        soul_id: params![2],
        trigger_type: params![3],
        confidence: params![4],
        satisfaction: params![5],
        issues: params![6],
        improvements: params![7],
        outcome_summary: params![8],
        created_at: params![9],
      });
      return [];
    }

    // ── INSERT INTO leadero_experience_log ───────────────────
    if (sql.includes("INSERT INTO leadero_experience_log")) {
      return [];
    }

    // ── Don't handle experience_log queries — let fallback handle them ──

    // Not a reflection query — let the chain handle it
    return undefined as any;
  }

  zotero.DB.query = (sql: string, params?: any[]): any[] => {
    const result = handleReflectionQuery(sql, params);
    if (result !== undefined) return result;
    return originalQuery(sql, params);
  };

  zotero.DB.queryAsync = async (sql: string, params?: any[]): Promise<any[]> => {
    return zotero.DB.query(sql, params);
  };
}

// Import after mock is installed
import reflectionEngine from "../../src/core/experience/ReflectionEngine";

// ─── Tests ─────────────────────────────────────────────────────────

describe("ReflectionEngine", () => {
  before(() => {
    installReflectionMock();
  });

  beforeEach(() => {
    resetReflectionStores();
  });

  // ── evaluateToolFailure ──────────────────────────────────────

  describe("evaluateToolFailure()", () => {
    it("should return confidence 0.2 for validation error", async () => {
      const result = await reflectionEngine.evaluateToolFailure({
        toolId: "test-tool",
        errorType: "validation",
        sessionId: "s1",
      });
      expect(result.confidence).to.equal(0.2);
      expect(result.shouldRetry).to.be.false;
    });

    it("should return confidence 0.5 for timeout error", async () => {
      const result = await reflectionEngine.evaluateToolFailure({
        toolId: "test-tool",
        errorType: "timeout",
        sessionId: "s1",
      });
      expect(result.confidence).to.equal(0.5);
      expect(result.shouldRetry).to.be.true;
    });

    it("should return confidence 0.6 for rate_limit error", async () => {
      const result = await reflectionEngine.evaluateToolFailure({
        toolId: "test-tool",
        errorType: "rate_limit",
        sessionId: "s1",
      });
      expect(result.confidence).to.equal(0.6);
      expect(result.shouldRetry).to.be.true;
    });

    it("should return confidence 0.4 for empty_result error", async () => {
      const result = await reflectionEngine.evaluateToolFailure({
        toolId: "test-tool",
        errorType: "empty_result",
        sessionId: "s1",
      });
      expect(result.confidence).to.equal(0.4);
      expect(result.shouldRetry).to.be.true;
    });

    it("should return confidence 0.3 for api_error", async () => {
      const result = await reflectionEngine.evaluateToolFailure({
        toolId: "test-tool",
        errorType: "api_error",
        sessionId: "s1",
      });
      expect(result.confidence).to.equal(0.3);
      expect(result.shouldRetry).to.be.false;
    });

    it("should return confidence 0.1 for auth_error", async () => {
      const result = await reflectionEngine.evaluateToolFailure({
        toolId: "test-tool",
        errorType: "auth_error",
        sessionId: "s1",
      });
      expect(result.confidence).to.equal(0.1);
      expect(result.shouldRetry).to.be.false;
    });

    it("should return default confidence 0.5 for unknown error type", async () => {
      const result = await reflectionEngine.evaluateToolFailure({
        toolId: "test-tool",
        errorType: "unknown" as ErrorType,
        sessionId: "s1",
      });
      expect(result.confidence).to.equal(0.5);
      expect(result.shouldRetry).to.be.true;
    });
  });

  // ── shouldRetry threshold ────────────────────────────────────

  describe("shouldRetry threshold", () => {
    it("should return shouldRetry=true when confidence >= 0.4", async () => {
      // rate_limit = 0.6 => should retry
      const result = await reflectionEngine.evaluateToolFailure({
        toolId: "t",
        errorType: "rate_limit",
        sessionId: "s",
      });
      expect(result.shouldRetry).to.be.true;
    });

    it("should return shouldRetry=false when confidence < 0.4", async () => {
      // auth_error = 0.1 => no retry
      const result = await reflectionEngine.evaluateToolFailure({
        toolId: "t",
        errorType: "auth_error",
        sessionId: "s",
      });
      expect(result.shouldRetry).to.be.false;
    });

    it("should return shouldRetry=true at exactly 0.4", async () => {
      // empty_result = 0.4 => should retry (>= 0.4)
      const result = await reflectionEngine.evaluateToolFailure({
        toolId: "t",
        errorType: "empty_result",
        sessionId: "s",
      });
      expect(result.shouldRetry).to.be.true;
    });
  });

  // ── storeReflection on evaluateToolFailure ────────────────────

  describe("storeReflection on evaluateToolFailure", () => {
    it("should store a reflection entry", async () => {
      await reflectionEngine.evaluateToolFailure({
        toolId: "my-tool",
        errorType: "timeout",
        errorDetail: "Request took too long",
        sessionId: "session-42",
      });

      // Check that a reflection was stored
      expect(reflectionStore.size).to.be.greaterThan(0);

      const reflection = Array.from(reflectionStore.values())[0];
      expect(reflection.trigger_type).to.equal("tool_failure");
      expect(reflection.session_id).to.equal("session-42");
      expect(reflection.confidence).to.equal(0.5);
      expect(reflection.issues).to.include("timeout");
    });
  });

  // ── heuristicSessionAssessment (tested via evaluateSessionEnd) ─

  describe("heuristicSessionAssessment (via evaluateSessionEnd)", () => {
    it("should assess all-success session with high satisfaction", async () => {
      // evaluateSessionEnd will fall back to heuristic when no LLM provider
      await reflectionEngine.evaluateSessionEnd({
        sessionId: "session-ok",
        messages: [
          { role: "user", content: "Hello" },
          { role: "assistant", content: "Hi there" },
        ],
        toolActions: [
          { name: "search-library", success: true },
          { name: "get-item", success: true },
        ],
      });

      expect(reflectionStore.size).to.be.greaterThan(0);
      const reflection = Array.from(reflectionStore.values()).find(
        (r) => r.session_id === "session-ok" && r.trigger_type === "session_end",
      );
      expect(reflection).to.not.be.undefined;
      expect(reflection!.satisfaction).to.equal(1.0);
      expect(reflection!.outcome_summary).to.include("2 succeeded");
    });

    it("should reduce satisfaction for mixed failures", async () => {
      await reflectionEngine.evaluateSessionEnd({
        sessionId: "session-mixed",
        messages: [{ role: "user", content: "test" }],
        toolActions: [
          { name: "search-library", success: true },
          { name: "get-pdf-text", success: false, error: "timeout" },
          { name: "translate", success: false, error: "rate limited" },
        ],
      });

      const reflection = Array.from(reflectionStore.values()).find(
        (r) => r.session_id === "session-mixed" && r.trigger_type === "session_end",
      );
      expect(reflection).to.not.be.undefined;
      // failureRate = 2/3 => satisfaction = 1.0 - (2/3)*0.5 ≈ 0.67
      expect(reflection!.satisfaction).to.be.lessThan(1.0);
      expect(reflection!.satisfaction).to.be.greaterThan(0);
    });

    it("should handle empty tool actions", async () => {
      await reflectionEngine.evaluateSessionEnd({
        sessionId: "session-empty",
        messages: [{ role: "user", content: "hi" }],
        toolActions: [],
      });

      const reflection = Array.from(reflectionStore.values()).find(
        (r) => r.session_id === "session-empty" && r.trigger_type === "session_end",
      );
      expect(reflection).to.not.be.undefined;
      // No tools used => satisfaction = 1.0 - 0.1 = 0.9
      expect(reflection!.satisfaction).to.equal(0.9);
      expect(reflection!.outcome_summary).to.include("No tools used");
    });

    it("should handle undefined tool actions", async () => {
      await reflectionEngine.evaluateSessionEnd({
        sessionId: "session-undefined",
        messages: [{ role: "user", content: "hi" }],
        toolActions: undefined,
      });

      const reflection = Array.from(reflectionStore.values()).find(
        (r) => r.session_id === "session-undefined" && r.trigger_type === "session_end",
      );
      expect(reflection).to.not.be.undefined;
      expect(reflection!.satisfaction).to.equal(0.9);
    });
  });
});
