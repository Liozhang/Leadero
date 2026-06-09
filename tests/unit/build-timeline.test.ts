import { expect } from "chai";
import { buildTimeline } from "../../src/bridge/handlers/sendMessage";

// ─── buildTimeline ─────────────────────────────────────────────────

describe("buildTimeline", () => {
  it("should return empty array when both inputs are empty", () => {
    expect(buildTimeline([], [])).to.deep.equal([]);
  });

  it("should interleave thinking steps before actions of each iteration", () => {
    const actions = [
      { iteration: 1, toolCallId: "t1", toolName: "search", arguments: {}, result: null, success: true },
      { iteration: 2, toolCallId: "t2", toolName: "fetch", arguments: {}, result: null, success: true },
    ];
    const thinking = ["thinking step 1", "thinking step 2"];

    const timeline = buildTimeline(actions, thinking);
    expect(timeline[0]).to.deep.equal({ type: "thinking", content: "thinking step 1" });
    expect(timeline[1]).to.deep.include({ type: "tool", name: "search" });
    expect(timeline[2]).to.deep.equal({ type: "thinking", content: "thinking step 2" });
    expect(timeline[3]).to.deep.include({ type: "tool", name: "fetch" });
  });

  it("should group actions by iteration number", () => {
    const actions = [
      { iteration: 1, toolCallId: "t1", toolName: "search", arguments: {}, result: null, success: true },
      { iteration: 1, toolCallId: "t2", toolName: "fetch", arguments: {}, result: null, success: true },
      { iteration: 2, toolCallId: "t3", toolName: "analyze", arguments: {}, result: null, success: true },
    ];
    const thinking = ["think1", "think2"];

    const timeline = buildTimeline(actions, thinking);
    // After think1, two tools for iteration 1, then think2, then tool for iteration 2
    const iter1Tools = timeline.filter((e: any) => e.type === "tool" && e.name === "search");
    expect(iter1Tools).to.have.length(1);
  });

  it("should sort iterations in ascending order", () => {
    const actions = [
      { iteration: 3, toolCallId: "t3", toolName: "c", arguments: {}, result: null, success: true },
      { iteration: 1, toolCallId: "t1", toolName: "a", arguments: {}, result: null, success: true },
      { iteration: 2, toolCallId: "t2", toolName: "b", arguments: {}, result: null, success: true },
    ];
    const thinking = ["t1", "t2", "t3"];

    const timeline = buildTimeline(actions, thinking);
    const toolNames = timeline.filter((e: any) => e.type === "tool").map((e: any) => e.name);
    expect(toolNames).to.deep.equal(["a", "b", "c"]);
  });

  it("should append remaining thinking steps when more than iterations", () => {
    const actions = [
      { iteration: 1, toolCallId: "t1", toolName: "search", arguments: {}, result: null, success: true },
    ];
    const thinking = ["think1", "think2", "think3"];

    const timeline = buildTimeline(actions, thinking);
    const thinkingEntries = timeline.filter((e: any) => e.type === "thinking");
    expect(thinkingEntries).to.have.length(3);
  });

  it("should include actions when no thinking steps provided", () => {
    const actions = [
      { iteration: 1, toolCallId: "t1", toolName: "search", arguments: { q: "test" }, result: "found", success: true },
    ];
    const timeline = buildTimeline(actions, []);
    expect(timeline).to.have.length(1);
    expect(timeline[0]).to.deep.include({
      type: "tool",
      id: "t1",
      name: "search",
      arguments: { q: "test" },
      result: "found",
      success: true,
    });
  });

  it("should default iteration to 1 when not specified", () => {
    const actions = [
      { toolCallId: "t1", toolName: "search", arguments: {}, result: null, success: true },
    ];
    const timeline = buildTimeline(actions, ["think1"]);
    expect(timeline).to.have.length.at.least(1);
    // Action should be included
    const tools = timeline.filter((e: any) => e.type === "tool");
    expect(tools).to.have.length(1);
  });

  it("should preserve _preState in tool entries", () => {
    const actions = [
      { iteration: 1, toolCallId: "t1", toolName: "edit", arguments: {}, result: null, success: true, _preState: { key: "value" } },
    ];
    const timeline = buildTimeline(actions, []);
    expect(timeline[0]._preState).to.deep.equal({ key: "value" });
  });
});
