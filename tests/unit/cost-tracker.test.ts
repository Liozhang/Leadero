import { expect } from "chai";
import sinon from "sinon";
import costTracker from "../../src/core/ai/CostTracker";

// ─── CostTracker singleton ────────────────────────────────────────

describe("CostTracker", () => {
  const sandbox = sinon.createSandbox();

  afterEach(() => {
    // Reset the singleton state between tests
    costTracker.resetSession("test-session-1");
    costTracker.resetSession("test-session-2");
    costTracker.resetSession("test-session-old");
  });

  after(() => {
    sandbox.restore();
  });

  it("should return null for unknown session", () => {
    expect(costTracker.getTotal("nonexistent")).to.be.null;
  });

  it("should record usage and return accumulated totals", () => {
    costTracker.recordUsage("test-session-1", {
      promptTokens: 100,
      completionTokens: 50,
      cacheReadTokens: 10,
      cacheWriteTokens: 5,
      reasoningTokens: 20,
    }, "gpt-4");

    const total = costTracker.getTotal("test-session-1");
    expect(total).to.not.be.null;
    expect(total!.inputTokens).to.equal(100);
    expect(total!.outputTokens).to.equal(50);
    expect(total!.cacheReadTokens).to.equal(10);
    expect(total!.cacheWriteTokens).to.equal(5);
    expect(total!.reasoningTokens).to.equal(20);
    expect(total!.total).to.equal(150); // input + output
    expect(total!.modelId).to.equal("gpt-4");
  });

  it("should accumulate tokens across multiple calls", () => {
    costTracker.recordUsage("test-session-1", {
      promptTokens: 100,
      completionTokens: 50,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
    }, "gpt-4");

    costTracker.recordUsage("test-session-1", {
      promptTokens: 200,
      completionTokens: 100,
      cacheReadTokens: 50,
      cacheWriteTokens: 25,
      reasoningTokens: 10,
    }, "gpt-4");

    const total = costTracker.getTotal("test-session-1");
    expect(total!.inputTokens).to.equal(300);
    expect(total!.outputTokens).to.equal(150);
    expect(total!.cacheReadTokens).to.equal(50);
    expect(total!.cacheWriteTokens).to.equal(25);
    expect(total!.reasoningTokens).to.equal(10);
    expect(total!.total).to.equal(450);
  });

  it("should keep first modelId and not overwrite", () => {
    costTracker.recordUsage("test-session-1", {
      promptTokens: 10,
      completionTokens: 10,
    }, "gpt-4");

    costTracker.recordUsage("test-session-1", {
      promptTokens: 10,
      completionTokens: 10,
    }, "gpt-3.5");

    const total = costTracker.getTotal("test-session-1");
    expect(total!.modelId).to.equal("gpt-4");
  });

  it("should handle missing token fields as 0", () => {
    costTracker.recordUsage("test-session-1", {} as any, "gpt-4");

    const total = costTracker.getTotal("test-session-1");
    expect(total!.inputTokens).to.equal(0);
    expect(total!.outputTokens).to.equal(0);
    expect(total!.total).to.equal(0);
  });

  it("should reset session and remove its data", () => {
    costTracker.recordUsage("test-session-1", {
      promptTokens: 100,
      completionTokens: 50,
    }, "gpt-4");

    costTracker.resetSession("test-session-1");
    expect(costTracker.getTotal("test-session-1")).to.be.null;
  });

  it("should track sessions independently", () => {
    costTracker.recordUsage("test-session-1", {
      promptTokens: 100,
      completionTokens: 50,
    }, "gpt-4");

    costTracker.recordUsage("test-session-2", {
      promptTokens: 200,
      completionTokens: 100,
    }, "claude-3");

    const t1 = costTracker.getTotal("test-session-1");
    const t2 = costTracker.getTotal("test-session-2");
    expect(t1!.inputTokens).to.equal(100);
    expect(t2!.inputTokens).to.equal(200);
    expect(t1!.modelId).to.equal("gpt-4");
    expect(t2!.modelId).to.equal("claude-3");
  });

  it("should cleanup old sessions based on maxAgeMs", () => {
    costTracker.recordUsage("test-session-1", {
      promptTokens: 100,
      completionTokens: 50,
    }, "gpt-4");

    costTracker.recordUsage("test-session-old", {
      promptTokens: 10,
      completionTokens: 5,
    }, "gpt-4");

    // Cleanup with maxAge=-1 should remove everything (now - time > -1 always true)
    costTracker.cleanup(-1);
    expect(costTracker.getTotal("test-session-1")).to.be.null;
    expect(costTracker.getTotal("test-session-old")).to.be.null;
  });

  it("should preserve recent sessions during cleanup", () => {
    costTracker.recordUsage("test-session-1", {
      promptTokens: 100,
      completionTokens: 50,
    }, "gpt-4");

    // Cleanup with a very large maxAge should keep everything
    costTracker.cleanup(365 * 24 * 60 * 60 * 1000);
    expect(costTracker.getTotal("test-session-1")).to.not.be.null;
  });
});
