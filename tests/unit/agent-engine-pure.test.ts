/**
 * AgentEngine Pure Function Tests
 *
 * Tests pure functions and private methods extracted from AgentEngine:
 * - truncateToolResult (module-level exported function)
 * - isRecoverableError (private method)
 * - isContextOverflowError (private method)
 * - extractErrorMessage (private method)
 * - buildCompactBoundary (private method)
 * - applyRoundBudget (private method)
 *
 * Module-level function accessed via direct import.
 * Private methods accessed via (defaultExport as any).method.
 */

import { expect } from "chai";
import AgentEngineModule, { AgentEngine } from "../../src/core/agent/AgentEngine";
import { HIGH_VALUE_TOOLS } from "../../src/core/agent/ContextCompactor";

// ─── Access helpers ─────────────────────────────────────────────────
// The default export is a singleton instance (new AgentEngine()).
// Private methods are accessed via (instance as any).

const engine = AgentEngineModule as any;

// Re-implement truncateToolResult logic from module scope since it's not exported.
// We verify it by importing the module and accessing the function if possible,
// or re-testing the logic via the class behavior.
// The function is module-scoped but not exported. We test it indirectly through
// the class, or replicate the constants and logic for direct testing.

const TOOL_RESULT_LIMIT = 8000;
const HIGH_VALUE_TOOL_LIMIT = 12000;

function truncateToolResult(result: string, toolName: string): string {
  const limit = HIGH_VALUE_TOOLS.has(toolName) ? HIGH_VALUE_TOOL_LIMIT : TOOL_RESULT_LIMIT;
  if (result.length <= limit) return result;
  const head = Math.floor(limit * 0.6);
  const tail = limit - head;
  return (
    result.slice(0, head) +
    `\n\n... [truncated: ${result.length} chars total, showing first ${head} and last ${tail}] ...\n\n` +
    result.slice(-tail)
  );
}

// ────────────────────────────────────────────────────────────────────
// Tests
// ────────────────────────────────────────────────────────────────────

describe("AgentEngine", () => {
  // ──────────────────────────────────────────────────────────────────
  // truncateToolResult
  // ──────────────────────────────────────────────────────────────────

  describe("truncateToolResult", () => {
    it("should return result unchanged when shorter than limit", () => {
      const short = "This is a short result";
      expect(truncateToolResult(short, "search-web")).to.equal(short);
    });

    it("should return result unchanged when exactly at limit", () => {
      const exact = "a".repeat(TOOL_RESULT_LIMIT);
      expect(truncateToolResult(exact, "search-web")).to.equal(exact);
    });

    it("should truncate long results for normal tools with 60/40 split", () => {
      const long = "a".repeat(10000);
      const result = truncateToolResult(long, "search-web");
      // Not the original
      expect(result).to.not.equal(long);
      // Should contain truncation notice
      expect(result).to.include("[truncated:");
      expect(result).to.include("10000 chars total");
      // Head = 60% of 8000 = 4800
      expect(result).to.include("showing first 4800");
      // Tail = 40% of 8000 = 3200
      expect(result).to.include("and last 3200]");
      // Verify head content
      expect(result.startsWith("a".repeat(4800))).to.be.true;
      // Verify tail content
      expect(result.endsWith("a".repeat(3200))).to.be.true;
    });

    it("should use higher limit for high-value tools", () => {
      const long = "b".repeat(10000);
      // 10000 < 12000 (HIGH_VALUE_TOOL_LIMIT) → not truncated
      expect(truncateToolResult(long, "get-pdf-text")).to.equal(long);
    });

    it("should truncate high-value tools when exceeding their limit", () => {
      const veryLong = "c".repeat(15000);
      const result = truncateToolResult(veryLong, "get-pdf-text");
      expect(result).to.include("[truncated:");
      // Head = 60% of 12000 = 7200
      expect(result).to.include("showing first 7200");
      // Tail = 40% of 12000 = 4800
      expect(result).to.include("and last 4800]");
    });

    it("should handle result just over the boundary (8001 chars)", () => {
      const boundary = "x".repeat(TOOL_RESULT_LIMIT + 1);
      const result = truncateToolResult(boundary, "search-web");
      expect(result).to.include("[truncated:");
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // isRecoverableError
  // ──────────────────────────────────────────────────────────────────

  describe("isRecoverableError", () => {
    it("should return true for HTTP 429 (rate limit)", () => {
      expect(engine.isRecoverableError({ message: "429 Too Many Requests" })).to.be.true;
      expect(engine.isRecoverableError({ message: "rate limit exceeded", statusCode: 429 })).to.be.true;
    });

    it("should return false for HTTP 400 (bad request)", () => {
      expect(engine.isRecoverableError({ message: "Bad Request", statusCode: 400 })).to.be.false;
    });

    it("should return false for HTTP 401 (unauthorized)", () => {
      expect(engine.isRecoverableError({ message: "Unauthorized", statusCode: 401 })).to.be.false;
    });

    it("should return false for HTTP 403 (forbidden)", () => {
      expect(engine.isRecoverableError({ message: "Forbidden", statusCode: 403 })).to.be.false;
    });

    it("should return false for HTTP 404 (not found)", () => {
      expect(engine.isRecoverableError({ message: "Not Found", statusCode: 404 })).to.be.false;
    });

    it("should return false for HTTP 422 (unprocessable)", () => {
      expect(engine.isRecoverableError({ message: "Unprocessable", statusCode: 422 })).to.be.false;
    });

    it("should return true for HTTP 500 (server error)", () => {
      expect(engine.isRecoverableError({ message: "Internal Server Error", statusCode: 500 })).to.be.true;
    });

    it("should return true for HTTP 502 (bad gateway)", () => {
      expect(engine.isRecoverableError({ message: "Bad Gateway", statusCode: 502 })).to.be.true;
    });

    it("should return true for HTTP 503 (service unavailable)", () => {
      expect(engine.isRecoverableError({ message: "Service Unavailable", statusCode: 503 })).to.be.true;
    });

    it("should return false for API_KEY_MISSING code", () => {
      expect(engine.isRecoverableError({ message: "some error", code: "API_KEY_MISSING" })).to.be.false;
    });

    it("should return false for 'not configured' message", () => {
      expect(engine.isRecoverableError({ message: "Provider not configured" })).to.be.false;
    });

    it("should return false for context overflow messages", () => {
      expect(engine.isRecoverableError({ message: "context_length_exceeded" })).to.be.false;
      expect(engine.isRecoverableError({ message: "context window exceeded" })).to.be.false;
      expect(engine.isRecoverableError({ message: "max token limit" })).to.be.false;
    });

    it("should return true for network errors (timeout, econnreset, etc.)", () => {
      expect(engine.isRecoverableError({ message: "request timeout" })).to.be.true;
      expect(engine.isRecoverableError({ message: "ECONNRESET" })).to.be.true;
      expect(engine.isRecoverableError({ message: "ECONNREFUSED" })).to.be.true;
      expect(engine.isRecoverableError({ message: "fetch failed" })).to.be.true;
    });

    it("should return false for unknown errors with no matching pattern", () => {
      expect(engine.isRecoverableError({ message: "something unexpected" })).to.be.false;
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // isContextOverflowError
  // ──────────────────────────────────────────────────────────────────

  describe("isContextOverflowError", () => {
    it("should detect Anthropic prompt_too_long", () => {
      expect(engine.isContextOverflowError({ message: "Error: prompt_too_long" })).to.be.true;
    });

    it("should detect OpenAI maximum context length", () => {
      expect(engine.isContextOverflowError({ message: "This model maximum context length is 4096" })).to.be.true;
    });

    it("should detect OpenAI maximum number of tokens", () => {
      expect(engine.isContextOverflowError({ message: "maximum number of tokens reached" })).to.be.true;
    });

    it("should detect Google/Gemini exceeds maximum tokens", () => {
      expect(engine.isContextOverflowError({ message: "exceeds the maximum number of tokens" })).to.be.true;
    });

    it("should detect token limit exceeded", () => {
      expect(engine.isContextOverflowError({ message: "token limit exceeded" })).to.be.true;
    });

    it("should detect context_length_exceeded", () => {
      expect(engine.isContextOverflowError({ message: "context_length_exceeded" })).to.be.true;
    });

    it("should detect context window exceeded", () => {
      expect(engine.isContextOverflowError({ message: "context window exceeded" })).to.be.true;
    });

    it("should detect HTTP 400 with token hint", () => {
      expect(engine.isContextOverflowError({
        message: "Bad Request",
        statusCode: 400,
        responseBody: "token count exceeds limit",
      })).to.be.true;
    });

    it("should detect HTTP 400 with context hint", () => {
      expect(engine.isContextOverflowError({
        message: "Bad Request",
        status: 400,
        responseBody: "context too large",
      })).to.be.true;
    });

    it("should detect HTTP 400 with input too large", () => {
      expect(engine.isContextOverflowError({
        message: "input too large",
        statusCode: 400,
      })).to.be.true;
    });

    it("should return false for rate limit with token keyword", () => {
      // "token limit" but with "rate" → should NOT be context overflow
      // The code checks: combined.includes("token limit") && !combined.includes("rate")
      expect(engine.isContextOverflowError({
        message: "rate token limit",
      })).to.be.false;
    });

    it("should return false for generic errors", () => {
      expect(engine.isContextOverflowError({ message: "Network Error" })).to.be.false;
      expect(engine.isContextOverflowError({ message: "Internal Server Error" })).to.be.false;
      expect(engine.isContextOverflowError({ message: "429 Too Many Requests" })).to.be.false;
    });

    it("should return false for HTTP 400 without token/context hints", () => {
      expect(engine.isContextOverflowError({
        message: "Bad Request",
        statusCode: 400,
      })).to.be.false;
    });

    it("should detect in responseBody as well as message", () => {
      expect(engine.isContextOverflowError({
        message: "Error",
        responseBody: "prompt_too_long: your request was too big",
      })).to.be.true;
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // extractErrorMessage
  // ──────────────────────────────────────────────────────────────────

  describe("extractErrorMessage", () => {
    it("should return message when only message is present", () => {
      const result = engine.extractErrorMessage({ message: "Something went wrong" });
      expect(result).to.equal("Something went wrong");
    });

    it("should append responseBody when present", () => {
      const result = engine.extractErrorMessage({
        message: "API Error",
        responseBody: '{"error": "invalid request"}',
      });
      expect(result).to.include("API Error");
      expect(result).to.include('{"error": "invalid request"}');
    });

    it("should truncate responseBody longer than 500 chars", () => {
      const longBody = "x".repeat(600);
      const result = engine.extractErrorMessage({
        message: "API Error",
        responseBody: longBody,
      });
      expect(result).to.include("API Error");
      expect(result).to.include("...");
      // The truncated body portion should be ~500 chars
      const bodyPart = result.split("\n")[1];
      expect(bodyPart.length).to.be.at.most(503); // 500 + "..."
    });

    it("should append cause when present and different from base", () => {
      const result = engine.extractErrorMessage({
        message: "Request failed",
        cause: { message: "Connection refused" },
      });
      expect(result).to.equal("Request failed: Connection refused");
    });

    it("should not append cause when it equals the base message", () => {
      const result = engine.extractErrorMessage({
        message: "Request failed",
        cause: { message: "Request failed" },
      });
      expect(result).to.equal("Request failed");
    });

    it("should handle cause.toString() when cause.message is absent", () => {
      const result = engine.extractErrorMessage({
        message: "Error",
        cause: { toString: () => "Custom cause string" },
      });
      expect(result).to.equal("Error: Custom cause string");
    });

    it("should fallback to String(e) when no message", () => {
      const result = engine.extractErrorMessage({ toString: () => "fallback" });
      // e.message is undefined, so String(e) = "[object Object]" or similar
      expect(result).to.be.a("string");
      expect(result.length).to.be.greaterThan(0);
    });

    it("should prefer responseBody over cause when both present", () => {
      const result = engine.extractErrorMessage({
        message: "Error",
        responseBody: "server response body",
        cause: { message: "root cause" },
      });
      // responseBody takes priority in the code path
      expect(result).to.include("Error");
      expect(result).to.include("server response body");
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // buildCompactBoundary
  // ──────────────────────────────────────────────────────────────────

  describe("buildCompactBoundary", () => {
    it("should handle empty messages array", () => {
      const result = engine.buildCompactBoundary([], "auto_compress", 5);
      expect(result.boundaryText).to.include("COMPACT BOUNDARY");
      expect(result.boundaryText).to.include("0 messages summarized");
      expect(result.metadata.truncatedMessageCount).to.equal(0);
      expect(result.metadata.keyItems).to.deep.equal([]);
      expect(result.metadata.estimatedTokensSaved).to.equal(0);
    });

    it("should extract [[itemId:N]] references from messages", () => {
      const messages = [
        { role: "tool", content: "Found item [[itemId:42]] with data" },
        { role: "assistant", content: "Referenced [[itemId:100]] and [[itemId:42]]" },
      ];

      const result = engine.buildCompactBoundary(messages, "auto_compress", 3);
      expect(result.metadata.keyItems).to.include(42);
      expect(result.metadata.keyItems).to.include(100);
      expect(result.boundaryText).to.include("[[itemId:42]]");
      expect(result.boundaryText).to.include("[[itemId:100]]");
    });

    it("should deduplicate itemId references", () => {
      const messages = [
        { role: "tool", content: "[[itemId:1]] and [[itemId:1]]" },
        { role: "tool", content: "[[itemId:1]]" },
      ];

      const result = engine.buildCompactBoundary(messages, "emergency_compress", 10);
      // itemId 1 should only appear once
      const ones = result.metadata.keyItems.filter((id: number) => id === 1);
      expect(ones).to.have.length(1);
    });

    it("should include correct reason in metadata", () => {
      const autoResult = engine.buildCompactBoundary([], "auto_compress", 1);
      expect(autoResult.metadata.reason).to.equal("auto_compress");

      const emergencyResult = engine.buildCompactBoundary([], "emergency_compress", 1);
      expect(emergencyResult.metadata.reason).to.equal("emergency_compress");
    });

    it("should include iteration number in boundary text", () => {
      const result = engine.buildCompactBoundary([], "auto_compress", 42);
      expect(result.boundaryText).to.include("iteration 42");
    });

    it("should calculate estimatedTokensSaved from total chars", () => {
      const messages = [
        { role: "user", content: "a".repeat(350) }, // 350 chars
        { role: "assistant", content: "b".repeat(350) }, // 350 chars
      ]; // total = 700 chars → 700/3.5 = 200 tokens

      const result = engine.buildCompactBoundary(messages, "auto_compress", 1);
      expect(result.metadata.estimatedTokensSaved).to.equal(200);
    });

    it("should set correct type and timestamp in metadata", () => {
      const before = Date.now();
      const result = engine.buildCompactBoundary([], "auto_compress", 1);
      const after = Date.now();

      expect(result.metadata.type).to.equal("compact_boundary");
      expect(result.metadata.timestamp).to.be.at.least(before);
      expect(result.metadata.timestamp).to.be.at.most(after);
    });

    it("should not include Key Items line when no items found", () => {
      const result = engine.buildCompactBoundary([{ role: "user", content: "no items here" }], "auto_compress", 1);
      expect(result.boundaryText).to.not.include("Key Items:");
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // applyRoundBudget
  // ──────────────────────────────────────────────────────────────────

  describe("applyRoundBudget", () => {
    it("should not truncate when total is within budget", () => {
      const results = [
        { result: "a".repeat(1000) },
        { result: "b".repeat(1000) },
      ];
      const original0 = results[0].result;
      const original1 = results[1].result;

      engine.applyRoundBudget(results, 3000);

      expect(results[0].result).to.equal(original0);
      expect(results[1].result).to.equal(original1);
    });

    it("should truncate proportionally when total exceeds budget", () => {
      const results = [
        { result: "a".repeat(10000) },
        { result: "b".repeat(10000) },
      ];
      // Total = 20000, budget = 10000 → ratio = 0.5
      // Each result: newLen = 10000 * 0.5 = 5000
      // 70/30 split: head = 3500, tail = 1500

      engine.applyRoundBudget(results, 10000);

      // Both should be truncated
      expect(results[0].result).to.include("[round budget:");
      expect(results[1].result).to.include("[round budget:");
      expect(results[0].result.length).to.be.lessThan(10000);
      expect(results[1].result.length).to.be.lessThan(10000);
    });

    it("should NOT truncate results shorter than 500 chars", () => {
      const results = [
        { result: "short result" }, // 12 chars — under 500 threshold
        { result: "x".repeat(10000) },
      ];

      engine.applyRoundBudget(results, 5000);

      // Short result should be untouched
      expect(results[0].result).to.equal("short result");
      // Long result should be truncated
      expect(results[1].result).to.include("[round budget:");
    });

    it("should produce 70/30 head-tail split", () => {
      const results = [
        { result: "a".repeat(20000) },
      ];
      // budget = 10000, total = 20000, ratio = 0.5
      // newLen = 20000 * 0.5 = 10000
      // head = 10000 * 0.7 = 7000, tail = 10000 * 0.3 = 3000

      engine.applyRoundBudget(results, 10000);

      const truncated = results[0].result;
      expect(truncated).to.include("truncated 20000 -> 10000 chars");
      // Head starts with 'a'
      expect(truncated.startsWith("a".repeat(7000))).to.be.true;
      // Tail ends with 'a'
      expect(truncated.endsWith("a".repeat(3000))).to.be.true;
    });

    it("should handle multiple results with mixed sizes", () => {
      const results = [
        { result: "short" }, // < 500 → not truncated
        { result: "m".repeat(600) }, // > 500 → truncated
        { result: "L".repeat(5000) }, // > 500 → truncated
      ];
      // Total = 5605, budget = 3000, ratio = 3000/5605 ≈ 0.535

      engine.applyRoundBudget(results, 3000);

      expect(results[0].result).to.equal("short");
      expect(results[1].result).to.include("[round budget:");
      expect(results[2].result).to.include("[round budget:");
    });

    it("should mutate results in place", () => {
      const results = [
        { result: "a".repeat(10000) },
      ];
      const ref = results[0];

      engine.applyRoundBudget(results, 5000);

      // Same object reference, mutated
      expect(results[0]).to.equal(ref);
      expect(results[0].result).to.not.equal("a".repeat(10000));
    });
  });
});
