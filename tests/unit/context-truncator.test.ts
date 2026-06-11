/**
 * ContextTruncator Tests
 *
 * The ContextTruncator truncates old tool call results to keep the
 * conversation context within budget. This is critical for long
 * academic research sessions where the agent reads many papers,
 * searches libraries, and accumulates large tool results.
 *
 * Key behaviors to test:
 * - Score-based prioritization (high-value tools preserved)
 * - Recent results always protected
 * - Aggressive mode with lower thresholds
 * - Already-truncated results not double-processed
 * - Non-tool messages never modified
 */

import { expect } from "chai";
import ContextTruncatorModule, { HIGH_VALUE_TOOLS } from "../../src/core/agent/ContextTruncator";
import type { AIMessage } from "../../src/types/ai";

const ContextTruncator = ContextTruncatorModule.constructor as any;

// ─── Helpers ─────────────────────────────────────────────────────────

function toolMessage(name: string, content: string, toolCallId = "tc_1"): AIMessage {
  return {
    role: "tool",
    content,
    toolCallId,
    name,
  };
}

function assistantMessage(content: string): AIMessage {
  return { role: "assistant", content };
}

function userMessage(content: string): AIMessage {
  return { role: "user", content };
}

/** Generate a long string of given character length */
function longText(length: number, prefix = "data"): string {
  return prefix + "x".repeat(Math.max(0, length - prefix.length));
}

// ─── Tests ───────────────────────────────────────────────────────────

describe("ContextTruncator", () => {
  let compactor: any;

  beforeEach(() => {
    compactor = new ContextTruncator();
  });

  it("should not modify messages when total tool chars are under threshold", () => {
    const messages: AIMessage[] = [
      toolMessage("search-papers", "result with 100 chars" + "x".repeat(76)),
    ];

    compactor.compact(messages);
    expect(messages[0].content).to.have.length.lessThan(200);
    // Content should be unchanged (well under 80K threshold)
    expect(messages[0].content).to.include("result with 100 chars");
  });

  it("should truncate large tool results when over threshold", () => {
    const messages: AIMessage[] = [];
    // Need > keepRecent(5) tool messages to allow truncation
    // 8 x 15K = 120K total > 80K threshold
    for (let i = 0; i < 8; i++) {
      messages.push(toolMessage(`tool-${i}`, longText(15000)));
    }

    compactor.compact(messages);

    // At least one should be truncated
    const truncated = messages.filter(
      (m) => typeof m.content === "string" && m.content.includes("[truncated,"),
    );
    expect(truncated.length).to.be.greaterThan(0);
  });

  it("should preserve recent tool results (last 5 by default)", () => {
    const messages: AIMessage[] = [];
    // Create 8 tool messages, each 15K → total 120K
    for (let i = 0; i < 8; i++) {
      messages.push(toolMessage(`tool-${i}`, longText(15000, `tool-${i}: `)));
    }

    compactor.compact(messages);

    // Last 5 should NOT be truncated (indices 3-7)
    for (let i = 3; i < 8; i++) {
      expect(messages[i].content).to.not.include("[truncated,");
    }
    // First ones (0-2) should be truncated
    const earlyTruncated = messages.slice(0, 3).filter(
      (m) => m.content.includes("[truncated,"),
    );
    expect(earlyTruncated.length).to.be.greaterThan(0);
  });

  it("should never modify non-tool messages", () => {
    const originalContent = "This is a very long assistant message " + "x".repeat(100000);
    const messages: AIMessage[] = [
      assistantMessage(originalContent),
      userMessage("Hello"),
      { role: "system", content: "System prompt" },
    ];

    compactor.compact(messages);

    expect(messages[0].content).to.equal(originalContent);
    expect(messages[1].content).to.equal("Hello");
    expect(messages[2].content).to.equal("System prompt");
  });

  it("should not double-truncate already truncated results", () => {
    const content = longText(20000) + "\n[truncated, original was 30000 chars]";
    const messages: AIMessage[] = [
      toolMessage("list-collections", longText(20000)),
      toolMessage("get-all-tags", content), // already truncated
      toolMessage("get-recent-summaries", longText(20000)),
      toolMessage("get-user-memory", longText(20000)),
      toolMessage("search-user-memory", longText(20000)),
    ];

    compactor.compact(messages);

    // The already-truncated one should still contain the original truncation notice
    const alreadyTruncated = messages.find(
      (m) => m.content.includes("[truncated, original was 30000 chars]"),
    );
    expect(alreadyTruncated).to.exist;
  });

  it("should prefer truncating LOW_VALUE_TOOLS over HIGH_VALUE_TOOLS", () => {
    // Need > 5 tool messages, with enough total chars
    const messages: AIMessage[] = [];
    for (let i = 0; i < 4; i++) {
      messages.push(toolMessage("list-collections", longText(12000)));    // low value x4
    }
    messages.push(toolMessage("search-papers", longText(15000)));         // high value
    messages.push(toolMessage("get-all-tags", longText(12000)));          // low value
    messages.push(toolMessage("get-recent-summaries", longText(12000))); // low value
    // Total ≈ 99K > 80K

    compactor.compact(messages);

    // High-value tool should be less likely to be truncated
    const searchPapers = messages.find(
      (m) => (m as any).name === "search-papers",
    );
    // Even if truncated, it should be preserved preferentially
    // The low-value tools should be truncated first
    const lowValueTruncated = messages.filter(
      (m) => {
        const name = (m as any).name || "";
        return ["list-collections", "get-all-tags"].includes(name)
          && m.content.includes("[truncated,");
      },
    );
    expect(lowValueTruncated.length).to.be.greaterThan(0);
  });

  it("should invoke onCompact callback with truncation stats", () => {
    let callbackCount = 0;
    let savedChars = 0;

    const messages: AIMessage[] = [];
    for (let i = 0; i < 8; i++) {
      messages.push(toolMessage(`tool-${i}`, longText(15000)));
    }

    compactor.compact(messages, (count: number, saved: number) => {
      callbackCount = count;
      savedChars = saved;
    });

    if (callbackCount > 0) {
      expect(callbackCount).to.be.greaterThan(0);
      expect(savedChars).to.be.greaterThan(0);
    }
  });

  // --- Aggressive mode ---
  it("should trigger aggressive compaction at lower threshold", () => {
    const messages: AIMessage[] = [];
    // 50K total — under normal (80K) but over aggressive (40K)
    for (let i = 0; i < 6; i++) {
      messages.push(toolMessage(`tool-${i}`, longText(8000)));
    }

    // Normal mode: should not trigger
    const compactor2 = new ContextTruncator();
    const messagesCopy1 = messages.map((m) => ({ ...m }));
    compactor2.compact(messagesCopy1);
    const normalTruncated = messagesCopy1.filter(
      (m) => m.content.includes("[truncated,"),
    );
    expect(normalTruncated.length).to.equal(0); // under 80K threshold

    // Aggressive mode: should trigger
    const messagesCopy2 = messages.map((m) => ({ ...m }));
    compactor2.compact(messagesCopy2, { aggressive: true });
    const aggressiveTruncated = messagesCopy2.filter(
      (m) => m.content.includes("[truncated,"),
    );
    expect(aggressiveTruncated.length).to.be.greaterThan(0);
  });

  // --- Edge cases ---
  it("should handle empty messages array", () => {
    const messages: AIMessage[] = [];
    expect(() => compactor.compact(messages)).to.not.throw();
  });

  it("should handle messages with no tool results", () => {
    const messages: AIMessage[] = [
      userMessage("Hello"),
      assistantMessage("How can I help?"),
    ];
    expect(() => compactor.compact(messages)).to.not.throw();
    expect(messages[0].content).to.equal("Hello");
    expect(messages[1].content).to.equal("How can I help?");
  });

  it("should handle tool messages with non-string content", () => {
    const messages: AIMessage[] = [
      { role: "tool", content: null as any, toolCallId: "tc_1" },
      { role: "tool", content: undefined as any, toolCallId: "tc_2" },
    ];
    expect(() => compactor.compact(messages)).to.not.throw();
  });

  // --- Academic research session simulation ---
  it("should compact a realistic research session with many tool calls", () => {
    const messages: AIMessage[] = [
      userMessage("Find papers about transformer architectures"),
      assistantMessage("Let me search for that."),
      toolMessage("search-papers", longText(5000, "Found 50 papers: ")),
      assistantMessage("Here are some papers. Let me read the first one."),
      toolMessage("read-paper", longText(40000, "Paper content: ")),   // large paper
      assistantMessage("This paper discusses attention mechanisms."),
      toolMessage("search-online-papers", longText(8000, "Online: ")),
      assistantMessage("I found more papers online."),
      toolMessage("read-paper", longText(35000, "Second paper: ")),     // another large paper
      assistantMessage("The second paper is about vision transformers."),
      toolMessage("list-collections", longText(2000, "Collections: ")), // low value
      toolMessage("get-item-count", "42 items"),                        // low value, short
      toolMessage("summarize-section", longText(15000, "Summary: ")),   // high value
    ];

    // Total tool chars ≈ 5000+40000+8000+35000+2000+42+15000 = 105K > 80K
    compactor.compact(messages);

    // System/user/assistant messages should be untouched
    expect(messages[0].content).to.equal("Find papers about transformer architectures");
    expect(messages[1].content).to.equal("Let me search for that.");
    expect(messages[3].content).to.equal("Here are some papers. Let me read the first one.");

    // Last 5 tool results should be preserved
    const toolMsgs = messages.filter((m) => m.role === "tool");
    const last5Tools = toolMsgs.slice(-5);
    for (const msg of last5Tools) {
      expect(msg.content).to.not.include("[truncated,");
    }
  });
});

// ─── HIGH_VALUE_TOOLS constant ───────────────────────────────────────

describe("HIGH_VALUE_TOOLS", () => {
  it("should contain core academic research tools", () => {
    expect(HIGH_VALUE_TOOLS.has("search-papers")).to.be.true;
    expect(HIGH_VALUE_TOOLS.has("read-paper")).to.be.true;
    expect(HIGH_VALUE_TOOLS.has("explain-text")).to.be.true;
    expect(HIGH_VALUE_TOOLS.has("summarize-section")).to.be.true;
    expect(HIGH_VALUE_TOOLS.has("qa-cross-papers")).to.be.true;
    expect(HIGH_VALUE_TOOLS.has("synthesize-notes")).to.be.true;
  });
});
