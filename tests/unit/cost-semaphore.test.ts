/**
 * CostTracker + Semaphore Tests
 *
 * CostTracker: Tracks per-session token usage and estimates API costs.
 * Used by academic researchers to monitor their spending across models
 * (GLM, GPT-4o, Claude, Gemini, DeepSeek).
 *
 * Semaphore: Async concurrency primitive used to limit parallel
 * operations (e.g., embedding generation, API calls).
 */

import { expect } from "chai";
import { Semaphore } from "../../src/utils/Semaphore";

// CostTracker is a singleton; create fresh instance per test
import CostTrackerModule from "../../src/core/ai/CostTracker";
const CostTracker = CostTrackerModule.constructor as any;

// ─── CostTracker ─────────────────────────────────────────────────────

describe("CostTracker", () => {
  let tracker: any;

  beforeEach(() => {
    tracker = new CostTracker();
  });

  // --- Basic recording ---
  it("should return null for unknown session", () => {
    expect(tracker.getTotal("nonexistent")).to.be.null;
  });

  it("should record single API usage", () => {
    tracker.recordUsage("s1", {
      promptTokens: 1000,
      completionTokens: 500,
      totalTokens: 1500,
    }, "gpt-4o");

    const total = tracker.getTotal("s1");
    expect(total).to.not.be.null;
    expect(total.inputTokens).to.equal(1000);
    expect(total.outputTokens).to.equal(500);
  });

  it("should accumulate usage across multiple calls", () => {
    tracker.recordUsage("s1", {
      promptTokens: 1000,
      completionTokens: 200,
      totalTokens: 1200,
    }, "gpt-4o");

    tracker.recordUsage("s1", {
      promptTokens: 2000,
      completionTokens: 300,
      totalTokens: 2300,
    }, "gpt-4o");

    const total = tracker.getTotal("s1");
    expect(total.inputTokens).to.equal(3000);
    expect(total.outputTokens).to.equal(500);
  });

  it("should track cache tokens separately", () => {
    tracker.recordUsage("s1", {
      promptTokens: 1000,
      completionTokens: 100,
      totalTokens: 1100,
      cacheReadTokens: 800,
      cacheWriteTokens: 200,
    }, "claude-3-sonnet");

    const total = tracker.getTotal("s1");
    expect(total.cacheReadTokens).to.equal(800);
    expect(total.cacheWriteTokens).to.equal(200);
  });

  it("should handle missing usage fields gracefully (default to 0)", () => {
    tracker.recordUsage("s1", {
      promptTokens: 500,
      completionTokens: 100,
      totalTokens: 600,
    }, "gpt-4o");

    const total = tracker.getTotal("s1");
    expect(total.cacheReadTokens).to.equal(0);
    expect(total.cacheWriteTokens).to.equal(0);
  });

  // --- Cost estimation ---
  it("should estimate cost for GPT-4o (USD)", () => {
    tracker.recordUsage("s1", {
      promptTokens: 10000,
      completionTokens: 5000,
      totalTokens: 15000,
    }, "gpt-4o");

    const cost = tracker.estimateCost("s1");
    // input: 10K * $0.0025 = $0.025
    // output: 5K * $0.01 = $0.05
    // total = $0.075
    expect(cost).to.be.approximately(0.075, 0.0001);
  });

  it("should estimate cost for GLM-4 (CNY)", () => {
    tracker.recordUsage("s1", {
      promptTokens: 5000,
      completionTokens: 2000,
      totalTokens: 7000,
    }, "glm-4-flash");

    const cost = tracker.estimateCost("s1");
    // input: 5K * ¥0.01 = ¥0.05
    // output: 2K * ¥0.01 = ¥0.02
    // total = ¥0.07
    expect(cost).to.be.approximately(0.07, 0.0001);
  });

  it("should apply 10% discount for cache read tokens", () => {
    tracker.recordUsage("s1", {
      promptTokens: 1000,
      completionTokens: 0,
      totalTokens: 1800,
      cacheReadTokens: 800,
    }, "gpt-4o");

    const cost = tracker.estimateCost("s1");
    // input: 1K * $0.0025 = $0.0025
    // cache: 0.8K * $0.0025 * 0.1 = $0.0002
    // total ≈ $0.0027
    expect(cost).to.be.approximately(0.0025 + 0.0002, 0.00001);
  });

  it("should use default pricing for unknown models", () => {
    tracker.recordUsage("s1", {
      promptTokens: 10000,
      completionTokens: 5000,
      totalTokens: 15000,
    }, "unknown-model-xyz");

    const cost = tracker.estimateCost("s1");
    // Default: $0.005/1K input, $0.015/1K output
    // input: 10K * $0.005 = $0.05
    // output: 5K * $0.015 = $0.075
    // total = $0.125
    expect(cost).to.be.approximately(0.125, 0.0001);
  });

  // --- Format cost ---
  it("should format USD cost with $ prefix", () => {
    tracker.recordUsage("s1", {
      promptTokens: 1000,
      completionTokens: 500,
      totalTokens: 1500,
    }, "gpt-4o");

    const formatted = tracker.formatCost("s1");
    expect(formatted).to.match(/^\$0\.\d{4}$/);
  });

  it("should format CNY cost with ¥ prefix", () => {
    tracker.recordUsage("s1", {
      promptTokens: 1000,
      completionTokens: 500,
      totalTokens: 1500,
    }, "glm-4");

    const formatted = tracker.formatCost("s1");
    expect(formatted).to.match(/^¥0\.\d{4}$/);
  });

  it("should format zero cost for nonexistent session", () => {
    expect(tracker.formatCost("none")).to.equal("$0.0000");
  });

  // --- Reset ---
  it("should reset a session", () => {
    tracker.recordUsage("s1", {
      promptTokens: 1000,
      completionTokens: 500,
      totalTokens: 1500,
    }, "gpt-4o");
    tracker.resetSession("s1");
    expect(tracker.getTotal("s1")).to.be.null;
    expect(tracker.estimateCost("s1")).to.equal(0);
  });

  // --- Multi-session isolation ---
  it("should isolate sessions from each other", () => {
    tracker.recordUsage("session-a", {
      promptTokens: 1000,
      completionTokens: 100,
      totalTokens: 1100,
    }, "gpt-4o");

    tracker.recordUsage("session-b", {
      promptTokens: 5000,
      completionTokens: 500,
      totalTokens: 5500,
    }, "glm-4");

    expect(tracker.estimateCost("session-a")).to.not.equal(
      tracker.estimateCost("session-b"),
    );
    expect(tracker.getTotal("session-a")!.inputTokens).to.equal(1000);
    expect(tracker.getTotal("session-b")!.inputTokens).to.equal(5000);
  });

  // --- Academic use case: typical research session ---
  it("should track realistic multi-model research session", () => {
    // Session starts with GLM-4 for initial analysis
    tracker.recordUsage("research-1", {
      promptTokens: 8000,
      completionTokens: 2000,
      totalTokens: 10000,
    }, "glm-4-flash");

    // Switch to Claude for deeper reasoning
    tracker.recordUsage("research-1", {
      promptTokens: 15000,
      completionTokens: 3000,
      totalTokens: 18000,
      cacheReadTokens: 10000,
    }, "claude-sonnet-4-20250514");

    const total = tracker.getTotal("research-1");
    expect(total.inputTokens).to.equal(23000);
    expect(total.outputTokens).to.equal(5000);
    // modelId keeps the first recorded model (prevents mid-session cost corruption)
    expect(total.modelId).to.equal("glm-4-flash");
  });

  // --- Cleanup ---
  it("should clean up sessions older than maxAgeMs", () => {
    tracker.recordUsage("old-session", { promptTokens: 100, completionTokens: 50, totalTokens: 150 }, "gpt-4o");

    // Use maxAgeMs=-1 so (now - time) > -1 is always true
    tracker.cleanup(-1);
    expect(tracker.getTotal("old-session")).to.be.null;
  });

  it("should keep recent sessions during cleanup", () => {
    tracker.recordUsage("recent", { promptTokens: 100, completionTokens: 50, totalTokens: 150 }, "gpt-4o");

    // Use maxAgeMs=Infinity — nothing should be cleaned
    tracker.cleanup(Infinity);
    expect(tracker.getTotal("recent")).to.not.be.null;
  });

  // --- Currency ---
  it("should return USD currency for GPT models", () => {
    tracker.recordUsage("s1", { promptTokens: 100, completionTokens: 50, totalTokens: 150 }, "gpt-4o");
    expect(tracker.getCurrency("s1")).to.equal("USD");
  });

  it("should return CNY currency for GLM models", () => {
    tracker.recordUsage("s1", { promptTokens: 100, completionTokens: 50, totalTokens: 150 }, "glm-4-flash");
    expect(tracker.getCurrency("s1")).to.equal("CNY");
  });

  it("should return USD for nonexistent session (default)", () => {
    expect(tracker.getCurrency("none")).to.equal("USD");
  });

  // --- Reasoning tokens ---
  it("should accumulate reasoning tokens", () => {
    tracker.recordUsage("s1", {
      promptTokens: 1000,
      completionTokens: 200,
      totalTokens: 1200,
      reasoningTokens: 500,
    }, "gpt-4o");

    const total = tracker.getTotal("s1");
    expect(total.reasoningTokens).to.equal(500);
  });

  it("should accumulate reasoning tokens across multiple calls", () => {
    tracker.recordUsage("s1", {
      promptTokens: 1000,
      completionTokens: 200,
      totalTokens: 1200,
      reasoningTokens: 500,
    }, "gpt-4o");

    tracker.recordUsage("s1", {
      promptTokens: 2000,
      completionTokens: 300,
      totalTokens: 2300,
      reasoningTokens: 300,
    }, "gpt-4o");

    const total = tracker.getTotal("s1");
    expect(total.reasoningTokens).to.equal(800);
  });

  // --- formatCost edge cases ---
  it("should format CNY cost with ¥ prefix for Qwen model", () => {
    tracker.recordUsage("s1", {
      promptTokens: 1000,
      completionTokens: 500,
      totalTokens: 1500,
    }, "qwen-max");

    const formatted = tracker.formatCost("s1");
    expect(formatted).to.match(/^¥0\.\d{4}$/);
  });
});

// ─── Semaphore ───────────────────────────────────────────────────────

describe("Semaphore", () => {
  it("should allow up to max concurrent acquires", async () => {
    const sem = new Semaphore(3);
    await sem.acquire();
    await sem.acquire();
    await sem.acquire();
    // All 3 should resolve immediately
    sem.release();
    sem.release();
    sem.release();
  });

  it("should queue excess acquires and resolve on release", async () => {
    const sem = new Semaphore(1);
    const order: number[] = [];

    await sem.acquire(); // takes the slot
    const p2 = sem.acquire().then(() => order.push(2));
    const p3 = sem.acquire().then(() => order.push(3));

    // Release in order
    sem.release(); // resolves p2
    await p2;
    expect(order).to.deep.equal([2]);

    sem.release(); // resolves p3
    await p3;
    expect(order).to.deep.equal([2, 3]);

    sem.release(); // clean up
  });

  it("should handle release when no one is waiting (decrement active)", async () => {
    const sem = new Semaphore(2);
    await sem.acquire();
    await sem.acquire();
    sem.release();
    sem.release();
    // Now active = 0, should be able to acquire again
    await sem.acquire();
    sem.release();
  });

  // --- Academic use case: throttling parallel embedding requests ---
  it("should limit parallel API calls to configured max", async () => {
    const sem = new Semaphore(2);
    const executionOrder: number[] = [];

    const tasks = Array.from({ length: 5 }, (_, i) =>
      sem.acquire().then(async () => {
        executionOrder.push(i);
        // Simulate async work
        await new Promise((r) => setTimeout(r, 10));
        sem.release();
      }),
    );

    await Promise.all(tasks);

    // All 5 should have executed
    expect(executionOrder).to.have.length(5);
    // First two should start before any release (0, 1)
    expect(executionOrder.slice(0, 2)).to.include(0);
    expect(executionOrder.slice(0, 2)).to.include(1);
  });

  it("should work with max=1 as a simple mutex", async () => {
    const sem = new Semaphore(1);
    let counter = 0;

    const tasks = Array.from({ length: 10 }, () =>
      sem.acquire().then(async () => {
        const val = counter;
        await new Promise((r) => setTimeout(r, 1));
        counter = val + 1;
        sem.release();
      }),
    );

    await Promise.all(tasks);
    expect(counter).to.equal(10); // No race condition
  });
});
