/**
 * discussion-pure.spec — 讨论室纯函数单测（选人算法 + 转写历史）。
 *
 * 纯函数零 Zotero 依赖 —— 编排器的会话/引擎路径由 mocha 集成层覆盖。
 * Run: npm run test:unit -- discussion-pure
 */

import { describe, it, expect } from "vitest";
import {
  selectNextSpeakerPure,
  buildTranscriptHistory,
  parseFacilitatorDecision,
  formatToolHistoryBlock,
  stagnationThreshold,
  parseRouterDecision,
  parseConvokeList,
  parseConvokeResult,
  formatTokenTotal,
} from "../src/core/discussion/discussionPure";
import type { DiscussionMessage } from "../src/types/discussion";

describe("selectNextSpeakerPure", () => {
  it("returns null for empty participants", () => {
    expect(selectNextSpeakerPure([], {}, {})).toBeNull();
  });

  it("picks someone even with no history", () => {
    const picked = selectNextSpeakerPure(["a", "b"], {}, {});
    expect(["a", "b"]).toContain(picked);
  });

  it("prefers the participant with fewer turns (deterministic without jitter when gap is large)", () => {
    // a 说过 9 次，b 说过 0 次 —— 权重 1/10 vs 1.0，抖动 15% 不可能翻转
    let pickedB = 0;
    for (let i = 0; i < 50; i++) {
      const picked = selectNextSpeakerPure(
        ["a", "b"],
        { a: 9, b: 0 },
        {},
      );
      if (picked === "b") pickedB++;
    }
    expect(pickedB).toBe(50);
  });

  it("avoids immediate repeat when others exist", () => {
    for (let i = 0; i < 20; i++) {
      const picked = selectNextSpeakerPure(
        ["a", "b", "c"],
        { a: 0, b: 0, c: 0 },
        { avoidSoulId: "a" },
      );
      expect(picked).not.toBe("a");
    }
  });

  it("keeps the only speaker even if just spoken (single participant)", () => {
    expect(
      selectNextSpeakerPure(["a"], { a: 3 }, { avoidSoulId: "a" }),
    ).toBe("a");
  });

  it("skips muted souls", () => {
    for (let i = 0; i < 20; i++) {
      const picked = selectNextSpeakerPure(
        ["a", "b"],
        {},
        { mutedSouls: ["a"] },
      );
      expect(picked).toBe("b");
    }
  });

  it("falls back to all participants when everyone is muted (no deadlock)", () => {
    const picked = selectNextSpeakerPure(
      ["a", "b"],
      {},
      { mutedSouls: ["a", "b"] },
    );
    expect(["a", "b"]).toContain(picked);
  });
});

describe("buildTranscriptHistory", () => {
  const names: Record<string, string> = {
    reviewer: "Reviewer",
    methodologist: "Methodologist",
  };
  const nameOf = (id: string) => names[id] ?? id;

  const msgs: DiscussionMessage[] = [
    {
      id: "m1",
      sessionId: "s",
      soulId: "discussion-facilitator",
      role: "system",
      content: "Discussion opened",
      turnIndex: 1,
      timestamp: 1,
    },
    {
      id: "m2",
      sessionId: "s",
      soulId: "reviewer",
      role: "assistant",
      content: "I have concerns about the baseline.",
      turnIndex: 2,
      timestamp: 2,
    },
    {
      id: "m3",
      sessionId: "s",
      soulId: "user",
      role: "user",
      content: "What about the dataset?",
      turnIndex: 3,
      timestamp: 3,
    },
    {
      id: "m4",
      sessionId: "s",
      soulId: "methodologist",
      role: "assistant",
      content: "The dataset is small.",
      turnIndex: 4,
      timestamp: 4,
    },
    {
      id: "m5",
      sessionId: "s",
      soulId: "discussion-facilitator",
      role: "error",
      content: "X skipped",
      turnIndex: 5,
      timestamp: 5,
    },
  ];

  it("renders own past speech as assistant, others as attributed user messages", () => {
    const history = buildTranscriptHistory(msgs, "reviewer", nameOf, "User");
    expect(history).toEqual([
      { role: "user", content: "[Discussion opened]" },
      { role: "assistant", content: "I have concerns about the baseline." },
      { role: "user", content: "User: What about the dataset?" },
      { role: "user", content: "Methodologist: The dataset is small." },
      { role: "user", content: "[X skipped]" },
    ]);
  });

  it("renders every participant speech as user when viewed by a third soul", () => {
    const history = buildTranscriptHistory(
      msgs,
      "outsider",
      nameOf,
      "User",
    );
    expect(history.filter((m) => m.role === "assistant")).toHaveLength(0);
    expect(history[1]).toEqual({
      role: "user",
      content: "Reviewer: I have concerns about the baseline.",
    });
  });

  it("keeps turn order stable", () => {
    const history = buildTranscriptHistory(msgs, "reviewer", nameOf, "User");
    expect(history).toHaveLength(msgs.length);
  });
});

describe("parseFacilitatorDecision", () => {
  it("parses a clean JSON object", () => {
    const d = parseFacilitatorDecision(
      '{"nextSpeaker":"peer-reviewer","reason":"has not spoken","intervention":"Please weigh in on the baseline.","suggestedPhaseTransition":"ideation"}',
    );
    expect(d).toEqual({
      nextSpeaker: "peer-reviewer",
      reason: undefined,
      intervention: "Please weigh in on the baseline.",
      suggestedPhaseTransition: "ideation",
    });
  });

  it("extracts JSON from a fenced code block with prose around it", () => {
    const d = parseFacilitatorDecision(
      'Here is my decision:\n```json\n{"intervention":"Let us move on."}\n```\nThanks.',
    );
    expect(d.intervention).toBe("Let us move on.");
    expect(d.nextSpeaker).toBeUndefined();
  });

  it("falls back to treating free text as the intervention (never throws)", () => {
    const d = parseFacilitatorDecision(
      "The methodologist should address the sample size concern.",
    );
    expect(d).toEqual({
      intervention: "The methodologist should address the sample size concern.",
    });
  });

  it("ignores invalid phase transition values", () => {
    const d = parseFacilitatorDecision(
      '{"suggestedPhaseTransition":"bananas"}',
    );
    expect(d.suggestedPhaseTransition).toBeUndefined();
  });

  it("returns empty decision for empty input", () => {
    expect(parseFacilitatorDecision("")).toEqual({});
    expect(parseFacilitatorDecision("   ")).toEqual({});
  });
});

describe("buildTranscriptHistory with digest", () => {
  const msgs: DiscussionMessage[] = [
    { id: "a", sessionId: "s", soulId: "reviewer", role: "assistant", content: "old-1", turnIndex: 1, timestamp: 1 },
    { id: "b", sessionId: "s", soulId: "user", role: "user", content: "old-2", turnIndex: 2, timestamp: 2 },
    { id: "c", sessionId: "s", soulId: "reviewer", role: "assistant", content: "new-1", turnIndex: 3, timestamp: 3 },
  ];
  const digest = { text: "[Digest v1] summary of rounds 1-2", coveredTurnIndex: 2 };

  it("prepends digest and keeps only post-coverage raw messages", () => {
    const history = buildTranscriptHistory(msgs, "reviewer", () => "X", "User", digest);
    expect(history).toEqual([
      { role: "user", content: "[Digest v1] summary of rounds 1-2" },
      { role: "assistant", content: "new-1" },
    ]);
  });

  it("without digest keeps full transcript (backward compat)", () => {
    const history = buildTranscriptHistory(msgs, "reviewer", () => "X", "User");
    expect(history).toHaveLength(3);
    expect(history[0].content).toBe("old-1");
  });
});

describe("formatToolHistoryBlock", () => {
  it("returns null for messages without tool timeline", () => {
    expect(formatToolHistoryBlock(undefined)).toBeNull();
    expect(formatToolHistoryBlock({})).toBeNull();
    expect(
      formatToolHistoryBlock({ timeline: [{ type: "thinking", text: "hm" }] }),
    ).toBeNull();
  });

  it("formats tool entries with name/success/result", () => {
    const block = formatToolHistoryBlock({
      timeline: [
        { type: "tool", name: "search-library", success: true, result: "3 hits" },
        { type: "tool", name: "read-document", success: false, result: "boom" },
      ],
    });
    expect(block).toBe(
      "<tool-call-history>\n- search-library: 3 hits\n- read-document (failed): boom\n</tool-call-history>",
    );
  });

  it("caps at 8 tools and 1500 chars per result (cross-turn memory budget)", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      type: "tool",
      name: `t${i}`,
      result: "x".repeat(2000),
    }));
    const block = formatToolHistoryBlock({ timeline: many })!;
    const lines = block.split("\n");
    expect(lines.filter((l) => l.startsWith("- "))).toHaveLength(8);
    // 每行结果体 ≤ 1500 字符（+ 前缀/标记）
    for (const line of lines) {
      if (line.startsWith("- ")) expect(line.length).toBeLessThanOrEqual(1515);
    }
  });
});

describe("buildTranscriptHistory with tool-call-history injection", () => {
  it("appends tool block to both own (assistant) and others' (user) messages", () => {
    const msgs: DiscussionMessage[] = [
      {
        id: "a",
        sessionId: "s",
        soulId: "reviewer",
        role: "assistant",
        content: "I checked the data.",
        turnIndex: 1,
        timestamp: 1,
        metadata: {
          timeline: [{ type: "tool", name: "get-item", success: true, result: "ok" }],
        },
      },
      {
        id: "b",
        sessionId: "s",
        soulId: "methodologist",
        role: "assistant",
        content: "Noted.",
        turnIndex: 2,
        timestamp: 2,
        metadata: {
          timeline: [{ type: "tool", name: "read-document", success: true, result: "text" }],
        },
      },
    ];
    const history = buildTranscriptHistory(msgs, "reviewer", (id) => id, "User");
    expect(history[0].content).toContain("I checked the data.");
    expect(history[0].content).toContain("<tool-call-history>");
    expect(history[0].content).toContain("- get-item: ok");
    // 他人发言（user 形态）同样带工具块
    expect(history[1].content).toContain("methodologist: Noted.");
    expect(history[1].content).toContain("- read-document: text");
  });
});

describe("stagnationThreshold (single source)", () => {
  it("is max(3, participants×2)", () => {
    expect(stagnationThreshold(1)).toBe(3);
    expect(stagnationThreshold(2)).toBe(4);
    expect(stagnationThreshold(5)).toBe(10);
  });
});

describe("parseRouterDecision", () => {
  it("parses reply decision", () => {
    const d = parseRouterDecision(
      '{"action":"reply","speaker":"peer-reviewer","intervention":"Go ahead."}',
    );
    expect(d).toEqual({
      action: "reply",
      speaker: "peer-reviewer",
      intervention: "Go ahead.",
    });
  });

  it("parses join decision with candidate id", () => {
    const d = parseRouterDecision('{"action":"join","joinSoul":"lab-senior"}');
    expect(d.action).toBe("join");
    expect(d.joinSoul).toBe("lab-senior");
  });

  it("degrades to silent on unparseable; speaker without action = reply (2026-08-24 冷场根因兼容)", () => {
    expect(parseRouterDecision("no json at all")).toEqual({ action: "silent" });
    // 缺 action 但给了 speaker：视为 reply 意图——旧主持人协议形状
    // （{"nextSpeaker": ...} / {"speaker": ...}）不该落成冷场
    expect(parseRouterDecision('{"speaker":"x"}')).toEqual({
      action: "reply",
      speaker: "x",
    });
    expect(parseRouterDecision("")).toEqual({ action: "silent" });
  });

  it("ignores invalid action values (safe: never routes a bogus speaker)", () => {
    const d = parseRouterDecision('{"action":"explode","speaker":"x"}');
    expect(d.action).toBe("silent");
    expect(d.speaker).toBe("x"); // 字段保留但 action 无效 → 调用方不会用
  });
});

describe("parseConvokeList", () => {
  it("parses a participants array", () => {
    expect(
      parseConvokeList('{"participants":["a","b","c"]}'),
    ).toEqual(["a", "b", "c"]);
  });

  it("parses inside a fenced block", () => {
    expect(parseConvokeList('```json\n{"participants":["a"]}\n```')).toEqual([
      "a",
    ]);
  });

  it("returns null on garbage / wrong shape", () => {
    expect(parseConvokeList("pick these folks: a, b")).toBeNull();
    expect(parseConvokeList('{"picked":["a"]}')).toBeNull();
    expect(parseConvokeList('{"participants":["a", 42]}')).toBeNull();
  });
});

describe("parseConvokeResult (含现场造人)", () => {
  it("parses pick-only result", () => {
    const r = parseConvokeResult('{"participants":["a","b"]}');
    expect(r).toEqual({ pick: ["a", "b"], create: [] });
  });

  it("parses create-only result (pool has nobody fitting)", () => {
    const r = parseConvokeResult(
      '{"participants":[],"create":[{"name":"统计学家","personality":" obsess...d"}]}',
    );
    expect(r?.pick).toEqual([]);
    expect(r?.create).toHaveLength(1);
    expect(r?.create[0].name).toBe("统计学家");
  });

  it("clamps long name/personality (sanity bound)", () => {
    const r = parseConvokeResult(
      `{"create":[{"name":"${"x".repeat(40)}","personality":"${"y".repeat(300)}"}]}`,
    );
    expect(r!.create[0].name.length).toBeLessThanOrEqual(24);
    expect(r!.create[0].personality.length).toBeLessThanOrEqual(200);
  });

  it("drops malformed create entries, keeps valid ones", () => {
    const r = parseConvokeResult(
      '{"create":[{"name":"好","personality":"谨慎"}, {"name":"","personality":"x"}, "junk"]}',
    );
    expect(r?.create).toHaveLength(1);
  });

  it("returns null when nothing usable", () => {
    expect(parseConvokeResult("garbage")).toBeNull();
    expect(parseConvokeResult('{"participants":[]}')).toBeNull();
  });
});

describe("parseRouterDecision joinCreate", () => {
  it("accepts joinCreate draft when pool has no fit", () => {
    const d = parseRouterDecision(
      '{"action":"join","joinCreate":{"name":"仪器工程师","personality":"懂质谱"}}',
    );
    expect(d.action).toBe("join");
    expect(d.joinCreate).toEqual({ name: "仪器工程师", personality: "懂质谱" });
  });

  it("ignores joinCreate with missing fields", () => {
    const d = parseRouterDecision('{"action":"join","joinCreate":{"name":"x"}}');
    expect(d.joinCreate).toBeUndefined();
  });
});

describe("formatTokenTotal", () => {
  it("formats plain and k values", () => {
    expect(formatTokenTotal(0)).toBe("0");
    expect(formatTokenTotal(942)).toBe("942");
    expect(formatTokenTotal(12345)).toBe("12.3k");
  });
});
