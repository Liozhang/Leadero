import { expect } from "chai";
import { groupMessagesIntoRuns, type AgentRun } from "../../src/react/utils/messageGrouping";
import { highlightText, countMatches } from "../../src/react/utils/highlight";
import { exportToMarkdown } from "../../src/react/utils/exportChat";
import type { ChatMessage } from "../../src/types/chat";

// ─── helpers ──────────────────────────────────────────────────────

function msg(overrides: Partial<ChatMessage> & Pick<ChatMessage, "id" | "role">): ChatMessage {
  return {
    sessionId: "s1",
    soulId: "default",
    content: "",
    timestamp: 0,
    ...overrides,
  };
}

// ─── groupMessagesIntoRuns ────────────────────────────────────────

describe("groupMessagesIntoRuns", () => {
  it("should return empty array for empty messages", () => {
    expect(groupMessagesIntoRuns([])).to.deep.equal([]);
  });

  it("should create a single run from one user message", () => {
    const runs = groupMessagesIntoRuns([
      msg({ id: "m1", role: "user", content: "hello" }),
    ]);
    expect(runs).to.have.length(1);
    expect(runs[0].userMessage!.id).to.equal("m1");
    expect(runs[0].assistantMessages).to.have.length(0);
  });

  it("should group consecutive assistant messages under one user run", () => {
    const runs = groupMessagesIntoRuns([
      msg({ id: "u1", role: "user", timestamp: 1000, content: "hi" }),
      msg({ id: "a1", role: "assistant", timestamp: 1001, content: "hello" }),
      msg({ id: "a2", role: "assistant", timestamp: 1002, content: "world" }),
    ]);
    expect(runs).to.have.length(1);
    expect(runs[0].assistantMessages).to.have.length(2);
    expect(runs[0].assistantMessages[0].id).to.equal("a1");
    expect(runs[0].assistantMessages[1].id).to.equal("a2");
  });

  it("should create separate runs for each user message", () => {
    const runs = groupMessagesIntoRuns([
      msg({ id: "u1", role: "user", timestamp: 1000 }),
      msg({ id: "a1", role: "assistant", timestamp: 1001 }),
      msg({ id: "u2", role: "user", timestamp: 2000 }),
      msg({ id: "a2", role: "assistant", timestamp: 2001 }),
    ]);
    expect(runs).to.have.length(2);
    expect(runs[0].userMessage!.id).to.equal("u1");
    expect(runs[1].userMessage!.id).to.equal("u2");
  });

  it("should create standalone run for orphaned assistant message", () => {
    const runs = groupMessagesIntoRuns([
      msg({ id: "a1", role: "assistant", timestamp: 100 }),
    ]);
    expect(runs).to.have.length(1);
    expect(runs[0].userMessage).to.be.null;
    expect(runs[0].assistantMessages).to.have.length(1);
    expect(runs[0].compact).to.be.false;
  });

  it("should create standalone run for system message", () => {
    const runs = groupMessagesIntoRuns([
      msg({ id: "s1", role: "system", timestamp: 100 }),
    ]);
    expect(runs).to.have.length(1);
    expect(runs[0].userMessage!.role).to.equal("system");
  });

  it("should create standalone run for error message", () => {
    const runs = groupMessagesIntoRuns([
      msg({ id: "e1", role: "error", timestamp: 100 }),
    ]);
    expect(runs).to.have.length(1);
    expect(runs[0].userMessage!.role).to.equal("error");
  });

  it("should set compact=true when gap < 5 minutes", () => {
    const runs = groupMessagesIntoRuns([
      msg({ id: "u1", role: "user", timestamp: 1000 }),
      msg({ id: "a1", role: "assistant", timestamp: 1001 }),
      msg({ id: "u2", role: "user", timestamp: 1000 + 4 * 60 * 1000 }), // 4 min gap
    ]);
    expect(runs).to.have.length(2);
    expect(runs[1].compact).to.be.true;
  });

  it("should set showTimestamp=true when gap >= 5 minutes", () => {
    const runs = groupMessagesIntoRuns([
      msg({ id: "u1", role: "user", timestamp: 1000 }),
      msg({ id: "a1", role: "assistant", timestamp: 1001 }),
      msg({ id: "u2", role: "user", timestamp: 1000 + 6 * 60 * 1000 }), // 6 min gap
    ]);
    expect(runs).to.have.length(2);
    expect(runs[1].showTimestamp).to.be.true;
    expect(runs[1].compact).to.be.false;
  });

  it("should set showTimestamp=false for first run (no previous)", () => {
    const runs = groupMessagesIntoRuns([
      msg({ id: "u1", role: "user", timestamp: 1000 }),
    ]);
    expect(runs[0].showTimestamp).to.be.false;
  });

  it("should set run id based on user message id", () => {
    const runs = groupMessagesIntoRuns([
      msg({ id: "user-abc", role: "user", timestamp: 1000 }),
    ]);
    expect(runs[0].id).to.equal("run-user-abc");
  });
});

// ─── highlightText ────────────────────────────────────────────────

describe("highlightText", () => {
  it("should wrap single match in <mark> tags", () => {
    const result = highlightText("hello world", "world");
    expect(result).to.equal('hello <mark class="leadero-search-highlight">world</mark>');
  });

  it("should wrap multiple matches case-insensitively", () => {
    const result = highlightText("Hello hello HELLO", "hello");
    expect(result).to.match(/<mark.*?>Hello<\/mark>/);
    expect(result).to.match(/<mark.*?>hello<\/mark>/);
    expect(result).to.match(/<mark.*?>HELLO<\/mark>/);
  });

  it("should return original text when query is empty", () => {
    expect(highlightText("some text", "")).to.equal("some text");
  });

  it("should return original text when text is empty", () => {
    expect(highlightText("", "query")).to.equal("");
  });

  it("should escape regex special characters in query", () => {
    const result = highlightText("file.txt and file.txt", "file.txt");
    expect(result).to.include('<mark');
    expect(result).to.not.include("undefined");
  });

  it("should return original text when no match found", () => {
    expect(highlightText("hello world", "xyz")).to.equal("hello world");
  });
});

// ─── countMatches ──────────────────────────────────────────────────

describe("countMatches", () => {
  it("should return 0 when query is empty", () => {
    expect(countMatches("text", "")).to.equal(0);
  });

  it("should return 0 when text is empty", () => {
    expect(countMatches("", "query")).to.equal(0);
  });

  it("should return correct count for single match", () => {
    expect(countMatches("hello world", "world")).to.equal(1);
  });

  it("should count case-insensitive matches", () => {
    expect(countMatches("Hello hello HELLO", "hello")).to.equal(3);
  });

  it("should return 0 for no match", () => {
    expect(countMatches("abc", "xyz")).to.equal(0);
  });
});

// ─── exportToMarkdown ──────────────────────────────────────────────

describe("exportToMarkdown", () => {
  it("should include session title as H1", () => {
    const md = exportToMarkdown({ messages: [], sessionTitle: "Test Session" });
    expect(md).to.include("# Test Session");
  });

  it("should include message count", () => {
    const md = exportToMarkdown({
      messages: [
        msg({ id: "m1", role: "user", content: "hi" }),
        msg({ id: "m2", role: "assistant", content: "hello" }),
      ],
      sessionTitle: "Test",
    });
    expect(md).to.include("**2 messages**");
  });

  it("should include each message with role and timestamp", () => {
    const md = exportToMarkdown({
      messages: [
        msg({ id: "u1", role: "user", content: "question", timestamp: 1000000 }),
        msg({ id: "a1", role: "assistant", content: "answer", timestamp: 1001000 }),
      ],
      sessionTitle: "Test",
    });
    expect(md).to.include("## User");
    expect(md).to.include("question");
    expect(md).to.include("## Assistant");
    expect(md).to.include("answer");
  });

  it("should include tool calls from metadata", () => {
    const md = exportToMarkdown({
      messages: [
        msg({
          id: "a1",
          role: "assistant",
          content: "result",
          metadata: {
            toolCalls: [
              { id: "tc1", name: "search", arguments: {}, success: true },
              { id: "tc2", name: "fetch", arguments: {}, success: false },
            ],
          },
        }),
      ],
      sessionTitle: "Test",
    });
    expect(md).to.include("### Tool Calls");
    expect(md).to.include("**search**: success");
    expect(md).to.include("**fetch**: failed");
  });

  it("should produce header-only output for empty messages", () => {
    const md = exportToMarkdown({ messages: [], sessionTitle: "Empty" });
    expect(md).to.include("# Empty");
    expect(md).to.include("**0 messages**");
  });

  it("should handle unknown role by using raw value", () => {
    const md = exportToMarkdown({
      messages: [
        msg({ id: "x1", role: "system", content: "sys msg" }),
      ],
      sessionTitle: "Test",
    });
    expect(md).to.include("## System");
  });
});
