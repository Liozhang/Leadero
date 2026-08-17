/**
 * User model extractors — unit tests for the pure compute halves.
 *
 * The SQL collectors (collectReadingBehaviorInput / collectConversation-
 * PatternInput) touch Zotero.DB and are intentionally not covered here —
 * vitest has no Zotero global. Everything below feeds the compute functions
 * the exact shapes the collectors emit.
 */
import { describe, it, expect } from "vitest";
import {
  computeReadingBehavior,
} from "../../../src/core/memory/profile/extractors/readingBehavior";
import {
  computeConversationPatterns,
} from "../../../src/core/memory/profile/extractors/conversationPatterns";
import type { ConversationPatternInput } from "../../../src/core/memory/profile/extractors/conversationPatterns";

const NOW = Date.parse("2026-08-17T12:00:00Z");

function day(offsetFromToday: number): string {
  return new Date(NOW + offsetFromToday * 86400000).toISOString().slice(0, 10);
}

describe("computeReadingBehavior", () => {
  it("empty input yields sampleSize 0 without NaN", () => {
    const f = computeReadingBehavior({ progressRows: [], readingDays: [] }, NOW);
    expect(f.sampleSize).toBe(0);
    expect(f.completionRate).toBe(0);
    expect(f.avgProgress).toBe(0);
    expect(f.currentStreak).toBe(0);
    expect(f.avgMinutesPerActiveDay).toBe(0);
  });

  it("aggregates statuses, weighted avg progress, completion rate", () => {
    const f = computeReadingBehavior({
      progressRows: [
        { status: "unread", n: 10, avgProgress: 0.1 },
        { status: "read", n: 15, avgProgress: 0.9 },
        { status: "archived", n: 3, avgProgress: 0.5 }, // unknown status still counts in sampleSize
      ],
      readingDays: [],
    }, NOW);
    expect(f.sampleSize).toBe(28);
    expect(f.statusCounts).toEqual({ unread: 10, reading: 0, read: 15, skimmed: 0 });
    expect(f.completionRate).toBe(0.54); // round2(15/28)
    expect(f.avgProgress).toBe(0.57); // round2((0.1*10 + 0.9*15 + 0.5*3)/28)
  });

  it("counts a streak across today and preceding days", () => {
    const f = computeReadingBehavior({
      progressRows: [],
      readingDays: [
        { day: day(-4), minutes: 30, sessions: 1 },
        { day: day(-2), minutes: 20, sessions: 1 },
        { day: day(-1), minutes: 10, sessions: 1 },
        { day: day(0), minutes: 5, sessions: 1 },
      ],
    }, NOW);
    expect(f.currentStreak).toBe(3); // today + yesterday + day-before, gap at -3
    expect(f.activeDays).toBe(4);
    expect(f.totalReadingMinutes).toBe(65);
    expect(f.avgMinutesPerActiveDay).toBe(65 / 4);
  });

  it("anchors the streak at yesterday when today has no reading yet", () => {
    const f = computeReadingBehavior({
      progressRows: [],
      readingDays: [
        { day: day(-2), minutes: 15, sessions: 1 },
        { day: day(-1), minutes: 15, sessions: 1 },
      ],
    }, NOW);
    expect(f.currentStreak).toBe(2);
  });

  it("returns streak 0 when the most recent active day is stale", () => {
    const f = computeReadingBehavior({
      progressRows: [],
      readingDays: [
        { day: day(-5), minutes: 60, sessions: 2 },
        { day: day(-4), minutes: 60, sessions: 2 },
      ],
    }, NOW);
    expect(f.currentStreak).toBe(0);
  });
});

function convoInput(overrides: Partial<ConversationPatternInput> = {}): ConversationPatternInput {
  return {
    sessionCount: 10,
    distinctSouls: 2,
    avgMessagesPerSession: 8,
    firstSessionAt: NOW - 14 * 86400000,
    lastSessionAt: NOW,
    userMessages: 30,
    assistantMessages: 15,
    avgUserMessageChars: 120,
    itemContextSessions: 3,
    collectionContextSessions: 2,
    ...overrides,
  };
}

describe("computeConversationPatterns", () => {
  it("zero sessions yields all zeros", () => {
    const f = computeConversationPatterns(convoInput({
      sessionCount: 0,
      distinctSouls: 0,
      avgMessagesPerSession: null,
      firstSessionAt: null,
      lastSessionAt: null,
      userMessages: 0,
      assistantMessages: 0,
      avgUserMessageChars: null,
      itemContextSessions: 0,
      collectionContextSessions: 0,
    }));
    expect(f).toEqual({
      sampleSize: 0,
      sessionsPerWeek: 0,
      avgMessagesPerSession: 0,
      avgUserMessageChars: 0,
      userAssistantRatio: 0,
      contextMix: { item: 0, collection: 0, freeform: 0 },
      distinctSouls: 0,
    });
  });

  it("computes weekly rate over the observed span (floored at one week)", () => {
    // 10 sessions over 14 days → 2 weeks → 5/week
    expect(computeConversationPatterns(convoInput()).sessionsPerWeek).toBe(5);
    // single-day burst → denominator floors to 1 week → 10/week
    const burst = computeConversationPatterns(convoInput({ firstSessionAt: NOW - 3600000 }));
    expect(burst.sessionsPerWeek).toBe(10);
  });

  it("computes user:assistant ratio, degenerate cases included", () => {
    expect(computeConversationPatterns(convoInput()).userAssistantRatio).toBe(2);
    expect(computeConversationPatterns(convoInput({ assistantMessages: 0 })).userAssistantRatio).toBe(30);
    expect(computeConversationPatterns(
      convoInput({ userMessages: 0, assistantMessages: 0 }),
    ).userAssistantRatio).toBe(0);
  });

  it("contextMix is mutually exclusive and sums to 100", () => {
    const f = computeConversationPatterns(convoInput());
    expect(f.contextMix).toEqual({ item: 30, collection: 20, freeform: 50 });
    const sum = f.contextMix.item + f.contextMix.collection + f.contextMix.freeform;
    expect(sum).toBe(100);
  });

  it("contextMix never exceeds 100 even with overlapping raw counts", () => {
    const f = computeConversationPatterns(convoInput({
      itemContextSessions: 10,
      collectionContextSessions: 5,
    }));
    expect(f.contextMix.item).toBe(100);
    expect(f.contextMix.collection).toBe(0);
    expect(f.contextMix.freeform).toBe(0);
  });
});
