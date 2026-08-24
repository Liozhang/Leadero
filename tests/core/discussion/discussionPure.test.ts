/**
 * discussionPure — 讨论室纯函数单元测试（2026-08-23 全链条审计补齐：
 * 文件自称「vitest 直接覆盖」但此前零单测；审计 P0-2/P0-3 两类 bug
 * 恰好长在这些纯函数的边界上）。
 *
 * 覆盖：selectNextSpeakerPure（禁言/避免连说/全员禁言解除）、
 * buildTranscriptHistory（视角转换/digest 覆盖线/工具历史块）、
 * parseRouterDecision / parseFacilitatorDecision / parseConvokeResult
 * （围栏/裸 JSON/坏输入容错）、stagnationThreshold、formatTokenTotal。
 */
import { describe, it, expect } from "vitest";
import {
  selectNextSpeakerPure,
  buildTranscriptHistory,
  parseRouterDecision,
  resolveRouterSpeaker,
  parseFacilitatorDecision,
  parseConvokeResult,
  stagnationThreshold,
  formatTokenTotal,
} from "../../../src/core/discussion/discussionPure";
import type { DiscussionMessage } from "../../../src/types/discussion";

function msg(partial: Partial<DiscussionMessage> & { soulId: string }): DiscussionMessage {
  return {
    id: `m-${Math.random().toString(36).slice(2, 8)}`,
    sessionId: "s1",
    role: "assistant",
    content: "hello",
    turnIndex: 0,
    timestamp: 0,
    ...partial,
  };
}

describe("selectNextSpeakerPure", () => {
  it("返回 null 当参与者为空", () => {
    expect(selectNextSpeakerPure([], {}, {})).toBeNull();
  });

  it("禁言名单内的人不入选；全员禁言时解除防死锁", () => {
    const picked = selectNextSpeakerPure(
      ["a", "b"],
      {},
      { mutedSouls: ["a", "b"] },
    );
    expect(["a", "b"]).toContain(picked);
  });

  it("禁言者被跳过", () => {
    for (let i = 0; i < 10; i++) {
      expect(
        selectNextSpeakerPure(["a", "b"], {}, { mutedSouls: ["a"] }),
      ).toBe("b");
    }
  });

  it("多人时避免同一人连续发言（avoidSoulId）", () => {
    for (let i = 0; i < 10; i++) {
      expect(
        selectNextSpeakerPure(["a", "b", "c"], {}, { avoidSoulId: "a" }),
      ).not.toBe("a");
    }
  });

  it("单人时 avoidSoulId 不排除唯一参与者", () => {
    expect(selectNextSpeakerPure(["a"], {}, { avoidSoulId: "a" })).toBe("a");
  });

  it("发言少者优先：计数高者永不出线（无抖动翻转）", () => {
    for (let i = 0; i < 20; i++) {
      expect(
        selectNextSpeakerPure(["a", "b"], { a: 5, b: 0 }, {}),
      ).toBe("b");
    }
  });
});

describe("buildTranscriptHistory", () => {
  const souls = (id: string) => `Name:${id}`;

  it("自己的 assistant 发言保持 assistant 角色", () => {
    const out = buildTranscriptHistory(
      [msg({ soulId: "a", role: "assistant", content: "mine" })],
      "a",
      souls,
      "You",
    );
    expect(out).toEqual([{ role: "assistant", content: "mine" }]);
  });

  it("他人发言 = user + 名字前缀；用户插话 = user + You 前缀", () => {
    const out = buildTranscriptHistory(
      [
        msg({ soulId: "b", role: "assistant", content: "theirs" }),
        msg({ soulId: "user", role: "user", content: "hi" }),
      ],
      "a",
      souls,
      "You",
    );
    expect(out).toEqual([
      { role: "user", content: "Name:b: theirs" },
      { role: "user", content: "You: hi" },
    ]);
  });

  it("system/error 消息用方括号包裹，不冒充发言", () => {
    const out = buildTranscriptHistory(
      [
        msg({ soulId: "discussion-facilitator", role: "system", content: "opened" }),
        msg({ soulId: "discussion-facilitator", role: "error", content: "boom" }),
      ],
      "a",
      souls,
      "You",
    );
    expect(out).toEqual([
      { role: "user", content: "[opened]" },
      { role: "user", content: "[boom]" },
    ]);
  });

  it("digest 快照在首位，覆盖线之前的原文被剔除", () => {
    const out = buildTranscriptHistory(
      [
        msg({ soulId: "b", content: "old1", turnIndex: 1 }),
        msg({ soulId: "b", content: "old2", turnIndex: 2 }),
        msg({ soulId: "b", content: "new", turnIndex: 3 }),
      ],
      "a",
      souls,
      "You",
      { text: "[digest] summary", coveredTurnIndex: 2 },
    );
    expect(out).toEqual([
      { role: "user", content: "[digest] summary" },
      { role: "user", content: "Name:b: new" },
    ]);
  });

  it("assistant 消息带工具 timeline 时追加 tool-call-history 块", () => {
    const out = buildTranscriptHistory(
      [
        msg({
          soulId: "b",
          content: "with tools",
          metadata: {
            timeline: [
              { type: "tool", name: "search", success: true, result: "r" },
              { type: "thinking", text: "t" },
            ],
          },
        }),
      ],
      "a",
      souls,
      "You",
    );
    expect(out[0].content).toBe(
      'Name:b: with tools\n\n<tool-call-history>\n- search: r\n</tool-call-history>',
    );
  });
});

describe("parseRouterDecision", () => {
  it("裸 JSON 正常解析", () => {
    const d = parseRouterDecision(
      '{"action":"reply","speaker":"peer-reviewer"}',
    );
    expect(d.action).toBe("reply");
    expect(d.speaker).toBe("peer-reviewer");
  });

  it("markdown 围栏包裹也能解析", () => {
    const d = parseRouterDecision(
      '```json\n{"action":"join","joinSoul":"lab-senior"}\n```',
    );
    expect(d.action).toBe("join");
    expect(d.joinSoul).toBe("lab-senior");
  });

  it("joinCreate 长度钳制（name ≤24 / personality ≤200）", () => {
    const d = parseRouterDecision(
      JSON.stringify({
        action: "join",
        joinCreate: { name: "x".repeat(50), personality: "y".repeat(300) },
      }),
    );
    expect(d.joinCreate?.name.length).toBe(24);
    expect(d.joinCreate?.personality.length).toBe(200);
  });

  it("非法 action 降级 silent（宁可冷场不让无效 speaker 进编排器）", () => {
    const d = parseRouterDecision('{"action":"shout","speaker":"a"}');
    expect(d.action).toBe("silent");
  });

  it("无 JSON / 坏 JSON 降级 silent 而非 throw", () => {
    expect(parseRouterDecision("no json here").action).toBe("silent");
    expect(parseRouterDecision('{"broken":').action).toBe("silent");
    expect(parseRouterDecision("").action).toBe("silent");
  });

  it("旧主持人协议别名：nextSpeaker 视为 speaker、缺 action 视为 reply（冷场根因兼容）", () => {
    const d = parseRouterDecision(
      '{"nextSpeaker":"peer-reviewer","reason":"wants to respond"}',
    );
    expect(d.action).toBe("reply");
    expect(d.speaker).toBe("peer-reviewer");
  });

  it("显式 silent 优先于 nextSpeaker 别名（矛盾输出尊重 explicit）", () => {
    const d = parseRouterDecision(
      '{"action":"silent","nextSpeaker":"peer-reviewer"}',
    );
    expect(d.action).toBe("silent");
  });
});

describe("resolveRouterSpeaker", () => {
  const names: Record<string, string> = {
    "peer-reviewer": "Peer Reviewer",
    "lab-senior": "Lab Senior",
  };
  const soulName = (id: string) => names[id] ?? id;
  const participants = ["peer-reviewer", "lab-senior"];

  it("精确 id 直接命中", () => {
    expect(resolveRouterSpeaker("lab-senior", participants, soulName)).toBe(
      "lab-senior",
    );
  });

  it("忽略大小写命中 id", () => {
    expect(resolveRouterSpeaker("Peer-Reviewer", participants, soulName)).toBe(
      "peer-reviewer",
    );
  });

  it("展示名回显映射到 id", () => {
    expect(resolveRouterSpeaker("Peer Reviewer", participants, soulName)).toBe(
      "peer-reviewer",
    );
  });

  it("未知名返回 undefined（调用方走冷场/降级）", () => {
    expect(resolveRouterSpeaker("ghost", participants, soulName)).toBeUndefined();
    expect(resolveRouterSpeaker(undefined, participants, soulName)).toBeUndefined();
    expect(resolveRouterSpeaker("  ", participants, soulName)).toBeUndefined();
  });
});

describe("parseFacilitatorDecision", () => {
  it("正常解析 nextSpeaker/intervention/phase", () => {
    const d = parseFacilitatorDecision(
      '{"nextSpeaker":"b","intervention":"go","suggestedPhaseTransition":"ideation"}',
    );
    expect(d.nextSpeaker).toBe("b");
    expect(d.intervention).toBe("go");
    expect(d.suggestedPhaseTransition).toBe("ideation");
  });

  it("非法 phase 被丢弃", () => {
    const d = parseFacilitatorDecision('{"suggestedPhaseTransition":"chaos"}');
    expect(d.suggestedPhaseTransition).toBeUndefined();
  });

  it("无 JSON 时全文当 intervention（自由文本仍有引导价值）", () => {
    const d = parseFacilitatorDecision("Let's hear from the methodologist.");
    expect(d.intervention).toBe("Let's hear from the methodologist.");
  });

  it("空串返回空对象", () => {
    expect(parseFacilitatorDecision("")).toEqual({});
  });
});

describe("parseConvokeResult", () => {
  it("pick + create 正常解析", () => {
    const r = parseConvokeResult(
      '{"participants":["a","b"],"create":[{"name":"N","personality":"P"}]}',
    );
    expect(r?.pick).toEqual(["a", "b"]);
    expect(r?.create).toEqual([{ name: "N", personality: "P" }]);
  });

  it("空 participants + 空 create 返回 null（调用方走默认搭档兜底）", () => {
    expect(parseConvokeResult('{"participants":[],"create":[]}')).toBeNull();
  });

  it("坏输入返回 null", () => {
    expect(parseConvokeResult("garbage")).toBeNull();
  });

  it("create 条目缺字段被丢弃", () => {
    const r = parseConvokeResult(
      '{"create":[{"name":"N"},{"name":"M","personality":"P"}]}',
    );
    expect(r?.create).toEqual([{ name: "M", personality: "P" }]);
  });
});

describe("stagnationThreshold / formatTokenTotal", () => {
  it("阈值 = max(3, participants×2)", () => {
    expect(stagnationThreshold(1)).toBe(3);
    expect(stagnationThreshold(3)).toBe(6);
    expect(stagnationThreshold(10)).toBe(20);
  });

  it("token 千位进 k", () => {
    expect(formatTokenTotal(999)).toBe("999");
    expect(formatTokenTotal(1234)).toBe("1.2k");
  });
});
