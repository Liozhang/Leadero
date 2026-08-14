/**
 * Unit tests for citation-verification pure functions.
 *
 * These functions are synchronous readers of RunState.mutable plus an optional
 * globalThis.Zotero stub. No LLM, no DB, no async. We construct minimal
 * RunState-shaped mocks via `as any` and stub Zotero.Items.get only where the
 * source under test actually consults it (creator/year balance signals, and the
 * Zotero fallback in checkDimensionCoverage).
 */
import { describe, it, expect, beforeEach } from "vitest";
import type { RunState } from "../../../src/core/pipeline/types";
import {
  verifyCitations,
  calculateConfidence,
  getEvidenceEntries,
  checkDimensionCoverage,
  checkCitationBalance,
} from "../../../src/core/pipeline/presets/research-task/citation-verification";

// ── RunState mock builder ──

interface EvidenceEntryLike {
  parentItemId?: number;
  noteId?: number;
  excerpt?: string;
  title?: string;
}

function makeState(opts: {
  evidence?: EvidenceEntryLike[] | { getEntries?: () => EvidenceEntry[] };
  readNoteIds?: number[];
  discoveredDimensions?: string[];
}): RunState {
  const evidence =
    opts.evidence === undefined
      ? { getEntries: () => [] }
      : Array.isArray(opts.evidence)
        ? { getEntries: () => opts.evidence as EvidenceEntry[] }
        : opts.evidence;
  return {
    mutable: {
      _evidence: evidence,
      _readNoteIds: opts.readNoteIds ?? [],
      _discoveredDimensions: opts.discoveredDimensions,
    },
  } as unknown as RunState;
}

type EvidenceEntry = EvidenceEntryLike;

// ── Zotero stub helpers (mirrors MetadataVerifier.test.ts pattern) ──

interface MockItem {
  id: number;
  getCreators: () => Array<{ lastName?: string; name?: string }>;
  getField: (field: string) => string;
}

function stubZotero(items: Record<number, MockItem>): void {
  (globalThis as any).Zotero = {
    Items: {
      // Mirrors Zotero's overloaded API: single id → single item (or null),
      // array → array of items. citation-verification uses both call shapes
      // (checkDimensionCoverage passes a single id; checkCitationBalance an array).
      get: (ids: number | number[]) =>
        Array.isArray(ids)
          ? ids.map((id) => items[id] ?? null)
          : (items[ids] ?? null),
    },
  };
}

function makeMockItem(opts: {
  id: number;
  lastName?: string;
  date?: string;
  title?: string;
}): MockItem {
  return {
    id: opts.id,
    getCreators: () => (opts.lastName ? [{ lastName: opts.lastName }] : []),
    getField: (field: string) =>
      field === "date"
        ? (opts.date ?? "")
        : field === "title"
          ? (opts.title ?? "")
          : "",
  };
}

// ── getEvidenceEntries ──

describe("getEvidenceEntries", async () => {
  it("returns entries from the evidence adapter when present", async () => {
    const entries: EvidenceEntry[] = [
      { parentItemId: 1, noteId: 10, excerpt: "alpha" },
      { parentItemId: 2, noteId: 20, excerpt: "beta" },
    ];
    const state = makeState({ evidence: entries });
    expect(getEvidenceEntries(state)).toEqual(entries);
  });

  it("returns [] when the adapter is missing", async () => {
    const state = { mutable: {} } as unknown as RunState;
    expect(getEvidenceEntries(state)).toEqual([]);
  });

  it("returns [] when getEntries is not a function", async () => {
    const state = { mutable: { _evidence: {} } } as unknown as RunState;
    expect(getEvidenceEntries(state)).toEqual([]);
  });

  it("returns [] when getEntries throws", async () => {
    const state = {
      mutable: {
        _evidence: {
          getEntries: () => {
            throw new Error("boom");
          },
        },
      },
    } as unknown as RunState;
    expect(getEvidenceEntries(state)).toEqual([]);
  });
});

// ── verifyCitations ──

describe("verifyCitations", async () => {
  it("strips claim-evidence-links emission blocks", async () => {
    const content =
      "Intro text.\n\n<!-- claim-evidence-links -->\nIGNORED INTERNAL DATA\n<!-- /claim-evidence-links -->\n\nOutro.";
    const state = makeState({});
    const result = await verifyCitations(content, state);
    expect(result.content).not.toContain("claim-evidence-links");
    expect(result.content).not.toContain("IGNORED INTERNAL DATA");
    expect(result.content).toContain("Intro text.");
    expect(result.content).toContain("Outro.");
    expect(result.invalidCount).toBe(0);
    expect(result.unverifiedCount).toBe(0);
    expect(result.lowSimCount).toBe(0);
  });

  it("strips self-review markers", async () => {
    const content = "Intro. <!-- self-review: done --> Outro.";
    const state = makeState({});
    const result = await verifyCitations(content, state);
    expect(result.content).not.toContain("self-review");
    expect(result.content).toContain("Intro.");
    expect(result.content).toContain("Outro.");
  });

  it("R9: removes citations whose itemId is not in evidence parentItemId set", async () => {
    const content = "See [[itemId:1]] and [[itemId:999]] here.";
    // Only parentItemId 1 is known; 999 is invalid.
    const state = makeState({
      evidence: [{ parentItemId: 1, noteId: 10, excerpt: "see alpha here" }],
      readNoteIds: [10],
    });
    const result = await verifyCitations(content, state);
    expect(result.invalidCount).toBe(1);
    expect(result.content).toContain("[[itemId:1]]");
    expect(result.content).not.toContain("[[itemId:999]]");
  });

  it("R9: ignores evidence entries with non-positive parentItemId when building validItemIds", async () => {
    // parentItemId 0 / missing should not contribute to validItemIds.
    const content = "[[itemId:1]] [[itemId:2]]";
    const state = makeState({
      evidence: [
        { parentItemId: 0, noteId: 5 },
        { noteId: 5 },
        { parentItemId: 1, noteId: 10 },
      ],
      readNoteIds: [10],
    });
    const result = await verifyCitations(content, state);
    // itemId:1 valid, itemId:2 invalid
    expect(result.invalidCount).toBe(1);
    expect(result.content).toContain("[[itemId:1]]");
    expect(result.content).not.toContain("[[itemId:2]]");
  });

  it("P1: removes valid citations whose noteId is not in _readNoteIds", async () => {
    const content = "See [[itemId:1]] and [[itemId:2]] in context.";
    const state = makeState({
      evidence: [
        { parentItemId: 1, noteId: 10, excerpt: "see one in context" },
        { parentItemId: 2, noteId: 20, excerpt: "see two in context" },
      ],
      // readNoteIds non-empty, but note 20 was never read.
      readNoteIds: [10],
    });
    const result = await verifyCitations(content, state);
    expect(result.invalidCount).toBe(0);
    expect(result.unverifiedCount).toBe(1);
    expect(result.content).toContain("[[itemId:1]]");
    expect(result.content).not.toContain("[[itemId:2]]");
  });

  it("P1: zero read records means every citation is unread (M-6)", async () => {
    // The old behavior skipped the whole P1 layer when the agent read
    // NOTHING — the all-fabricated scenario was exactly the one that went
    // unchecked. Now: no reads → every cited item is treated as unread and
    // stripped.
    const content = "See [[itemId:1]] in context.";
    const state = makeState({
      evidence: [
        { parentItemId: 1, noteId: 10, excerpt: "see one in context" },
      ],
      readNoteIds: [],
    });
    const result = await verifyCitations(content, state);
    expect(result.unverifiedCount).toBe(1);
    expect(result.content).not.toContain("[[itemId:1]]");
  });

  it("R10: removes citations whose surrounding context has Jaccard similarity < 0.1 vs excerpt", async () => {
    // Context shares no 2+ char tokens with excerpt → similarity 0 → flagged.
    const content =
      "Completely unrelated prose around [[itemId:1]] marker here.";
    const state = makeState({
      evidence: [
        {
          parentItemId: 1,
          noteId: 10,
          excerpt: "alpha beta gamma delta epsilon zeta",
        },
      ],
      readNoteIds: [10],
    });
    const result = await verifyCitations(content, state);
    expect(result.lowSimCount).toBe(1);
    expect(result.content).not.toContain("[[itemId:1]]");
  });

  it("R10: preserves citation when context overlaps the excerpt (similarity >= 0.1)", async () => {
    // Use long shared tokens so the Jaccard ratio crosses 0.1.
    const shared = "alphabeta gammatext";
    const content = `Discussion of ${shared} surrounding the [[itemId:1]] citation point ${shared} more.`;
    const state = makeState({
      evidence: [
        { parentItemId: 1, noteId: 10, excerpt: shared + " epsilonzeta" },
      ],
      readNoteIds: [10],
    });
    const result = await verifyCitations(content, state);
    expect(result.lowSimCount).toBe(0);
    expect(result.content).toContain("[[itemId:1]]");
  });

  it("fully valid citation (known item, note read, sufficient similarity) is preserved", async () => {
    const shared = "methodology framework analysis";
    const content = `The ${shared} described [[itemId:1]] remains influential ${shared}.`;
    const state = makeState({
      evidence: [{ parentItemId: 1, noteId: 10, excerpt: shared + " results" }],
      readNoteIds: [10],
    });
    const result = await verifyCitations(content, state);
    expect(result.invalidCount).toBe(0);
    expect(result.unverifiedCount).toBe(0);
    expect(result.lowSimCount).toBe(0);
    expect(result.content).toContain("[[itemId:1]]");
  });

  it("does not double-count an item across tiers (flaggedItemIds dedup)", async () => {
    // itemId:1 is both invalid AND would be low-sim — invalid tier wins,
    // lowSimCount must stay 0 because the item is already flagged.
    const content = "Random unrelated text [[itemId:1]] end.";
    const state = makeState({
      // parentItemId 1 absent → invalid; excerpt present for a different item.
      evidence: [
        { parentItemId: 2, noteId: 20, excerpt: "alpha beta gamma delta" },
      ],
      readNoteIds: [20],
    });
    const result = await verifyCitations(content, state);
    expect(result.invalidCount).toBe(1);
    expect(result.lowSimCount).toBe(0);
    expect(result.unverifiedCount).toBe(0);
  });

  it("returns the four-field VerifyResult shape with correct counts", async () => {
    // itemId:1 survives (valid, read, sufficient similarity). Its surrounding
    // context must overlap the excerpt so the R10 tier doesn't flag it — note
    // the other [[itemId:N]] markers get stripped from context before sim is
    // computed, so shared tokens must appear in the bare prose.
    const shared = "methodology framework analysis";
    const content = `${shared} prose [[itemId:1]] ${shared} [[itemId:2]] [[itemId:3]] [[itemId:999]]`;
    const state = makeState({
      evidence: [
        { parentItemId: 1, noteId: 10, excerpt: `${shared} results` },
        { parentItemId: 2, noteId: 20, excerpt: `${shared} results` },
        { parentItemId: 3, noteId: 30, excerpt: `${shared} results` },
      ],
      // Only note 10 was read → items 2 and 3 are unread.
      readNoteIds: [10],
    });
    const result = await verifyCitations(content, state);
    expect(result).toEqual({
      content: expect.stringContaining("[[itemId:1]]"),
      invalidCount: 1, // 999
      unverifiedCount: 2, // 2 and 3
      lowSimCount: 0,
      retractedCount: 0,
      totalCitations: 4, // C2: post-normalization count
    });
    expect(result.content).not.toContain("[[itemId:2]]");
    expect(result.content).not.toContain("[[itemId:3]]");
    expect(result.content).not.toContain("[[itemId:999]]");
  });
});

// ── calculateConfidence ──

describe("calculateConfidence", async () => {
  it("returns null when totalCitations is 0", async () => {
    expect(calculateConfidence(0, 0, 0, 0)).toBeNull();
  });

  it("returns 1.0 when all citations are valid (no flags)", async () => {
    expect(calculateConfidence(2, 0, 0, 0)).toBe(1);
  });

  it("returns (total - flagged) / total when some citations are flagged", async () => {
    // 4 total, 1 flagged → 3/4 = 0.75
    expect(calculateConfidence(4, 1, 0, 0)).toBeCloseTo(0.75);
  });

  it("sums invalid + unverified + lowSim into the flagged count", async () => {
    // 5 total, 1+1+1 = 3 flagged → 2/5 = 0.4
    expect(calculateConfidence(5, 1, 1, 1)).toBeCloseTo(0.4);
  });

  it("returns 0 when every citation is flagged", async () => {
    expect(calculateConfidence(2, 2, 0, 0)).toBe(0);
  });

  it("clamps to 0 when flagged exceeds total (defensive)", async () => {
    expect(calculateConfidence(1, 5, 0, 0)).toBe(0);
  });
});

// ── checkDimensionCoverage ──

describe("checkDimensionCoverage", async () => {
  beforeEach(() => {
    // Safe empty stub so the Zotero fallback path never throws.
    stubZotero({});
  });

  it("returns [] when there are no discovered dimensions", async () => {
    const state = makeState({ discoveredDimensions: [] });
    const sections: [string, unknown][] = [["s", "[[itemId:1]] text"]];
    expect(checkDimensionCoverage(state, sections)).toEqual([]);
  });

  it("returns [] when discoveredDimensions is undefined", async () => {
    const state = makeState({});
    const sections: [string, unknown][] = [["s", "[[itemId:1]] text"]];
    expect(checkDimensionCoverage(state, sections)).toEqual([]);
  });

  it("returns [] when no items are cited", async () => {
    const state = makeState({ discoveredDimensions: ["methods", "results"] });
    const sections: [string, unknown][] = [["s", "no citations at all"]];
    expect(checkDimensionCoverage(state, sections)).toEqual([]);
  });

  it("warns when coverage is below the default 0.5 threshold", async () => {
    // 2 dimensions, 1 covered → ratio 0.5 is NOT below 0.5; use 3 dims so the
    // ratio is 1/3 ≈ 0.33, clearly below 0.5.
    const state = makeState({
      discoveredDimensions: [
        "methods analysis",
        "results data",
        "discussion section",
      ],
      evidence: [
        // Only the "methods" dimension is covered.
        { parentItemId: 1, title: "Methods Analysis Paper" },
      ],
    });
    const sections: [string, unknown][] = [["s", "[[itemId:1]] body"]];
    const warnings = checkDimensionCoverage(state, sections);
    expect(warnings.length).toBe(1);
    expect(warnings[0]).toContain("[Coverage]");
    expect(warnings[0]).toContain("1/3");
    expect(warnings[0]).toContain("33%");
    expect(warnings[0]).toContain("threshold 50%");
  });

  it("returns [] when coverage meets or exceeds the default threshold", async () => {
    const state = makeState({
      discoveredDimensions: ["methods analysis", "results data"],
      evidence: [
        { parentItemId: 1, title: "Methods Analysis" },
        { parentItemId: 2, title: "Results Data" },
      ],
    });
    const sections: [string, unknown][] = [
      ["s1", "[[itemId:1]] body"],
      ["s2", "[[itemId:2]] body"],
    ];
    expect(checkDimensionCoverage(state, sections)).toEqual([]);
  });

  it("honors a custom (lower) threshold", async () => {
    // 1/3 covered ≈ 33%; with a 0.3 threshold this should pass.
    const state = makeState({
      discoveredDimensions: [
        "methods analysis",
        "results data",
        "discussion section",
      ],
      evidence: [{ parentItemId: 1, title: "Methods Analysis Paper" }],
    });
    const sections: [string, unknown][] = [["s", "[[itemId:1]] body"]];
    expect(checkDimensionCoverage(state, sections, 0.3)).toEqual([]);
  });

  it("honors a custom (stricter) threshold", async () => {
    // 1/2 covered = 0.5; default threshold would pass, but 0.9 should fail.
    const state = makeState({
      discoveredDimensions: ["methods analysis", "results data"],
      evidence: [{ parentItemId: 1, title: "Methods Analysis" }],
    });
    const sections: [string, unknown][] = [
      ["s", "[[itemId:1]] body [[itemId:2]]"],
    ];
    const warnings = checkDimensionCoverage(state, sections, 0.9);
    expect(warnings.length).toBe(1);
    expect(warnings[0]).toContain("1/2");
    expect(warnings[0]).toContain("threshold 90%");
  });

  it("falls back to Zotero.Items.get for item titles not in evidence entries", async () => {
    // itemId:1 has no title in evidence; Zotero fallback supplies it so the
    // "methods analysis" dimension is covered.
    stubZotero({ 1: makeMockItem({ id: 1, title: "Methods Analysis" }) });
    const state = makeState({
      discoveredDimensions: ["methods analysis", "unrelated dimension"],
      evidence: [{ parentItemId: 1 }], // no title
    });
    const sections: [string, unknown][] = [["s", "[[itemId:1]] body"]];
    // 1/2 = 0.5, not below default 0.5 → no warning.
    expect(checkDimensionCoverage(state, sections)).toEqual([]);
  });
});

// ── checkCitationBalance ──

describe("checkCitationBalance", async () => {
  beforeEach(() => {
    stubZotero({});
  });

  it("returns [] when there are no citations", async () => {
    const state = makeState({});
    const sections: [string, unknown][] = [["s", "no citations"]];
    expect(checkCitationBalance(state, sections)).toEqual([]);
  });

  it("Signal 1: flags a single source cited > 40% (non-strict default)", async () => {
    // 5 citations: 3 of itemId:1 (60%) → exceeds 40%.
    const state = makeState({});
    const sections: [string, unknown][] = [
      ["s", "[[itemId:1]] [[itemId:1]] [[itemId:1]] [[itemId:2]] [[itemId:3]]"],
    ];
    const warnings = checkCitationBalance(state, sections);
    expect(warnings.length).toBeGreaterThanOrEqual(1);
    const source = warnings.find((w) => w.includes("Single source"));
    expect(source).toBeDefined();
    expect(source!).toContain("itemId:1");
    expect(source!).toContain("3/5");
    expect(source!).toContain("60%");
    expect(source!).toContain("threshold 40%");
  });

  it("Signal 1: does not flag when no single source exceeds 40% (non-strict)", async () => {
    // 4 distinct itemIds each cited once — 25% each, below 40%.
    const state = makeState({});
    const sections: [string, unknown][] = [
      ["s", "[[itemId:1]] [[itemId:2]] [[itemId:3]] [[itemId:4]]"],
    ];
    // Without Zotero metadata, only Signal 1 can fire; verify it doesn't.
    expect(checkCitationBalance(state, sections)).toEqual([]);
  });

  it("Signal 1 (strict): uses the tightened 25% source threshold", async () => {
    // 4 citations, itemId:1 cited twice → 50%. In non-strict that's > 40% (flag);
    // here we check strict also flags with the 25% threshold in the message.
    const state = makeState({});
    const sections: [string, unknown][] = [
      ["s", "[[itemId:1]] [[itemId:1]] [[itemId:2]] [[itemId:3]]"],
    ];
    const warnings = checkCitationBalance(state, sections, true);
    const source = warnings.find((w) => w.includes("Single source"));
    expect(source).toBeDefined();
    expect(source!).toContain("threshold 25%");
  });

  it("Signal 2: flags a single creator accounting for > 50% of cited items", async () => {
    // 3 distinct itemIds all by "Smith"; cited 4 times total, all Smith → 100%.
    stubZotero({
      1: makeMockItem({ id: 1, lastName: "Smith", date: "2020" }),
      2: makeMockItem({ id: 2, lastName: "Smith", date: "2021" }),
      3: makeMockItem({ id: 3, lastName: "Jones", date: "2019" }),
    });
    const state = makeState({});
    // Smith cited via itemId 1 (x2) and 2 (x1) = 3/4 = 75% > 50%.
    const sections: [string, unknown][] = [
      ["s", "[[itemId:1]] [[itemId:1]] [[itemId:2]] [[itemId:3]]"],
    ];
    const warnings = checkCitationBalance(state, sections);
    const creator = warnings.find((w) => w.includes("Author"));
    expect(creator).toBeDefined();
    expect(creator!).toContain("Smith");
    expect(creator!).toContain("3/4");
    expect(creator!).toContain("75%");
    expect(creator!).toContain("threshold 50%");
  });

  it("Signal 2 (strict): uses the tightened 35% creator threshold", async () => {
    stubZotero({
      1: makeMockItem({ id: 1, lastName: "Smith" }),
      2: makeMockItem({ id: 2, lastName: "Jones" }),
      3: makeMockItem({ id: 3, lastName: "Lee" }),
    });
    const state = makeState({});
    // 3 Smith / 4 total = 75%; strict threshold 35% should appear.
    const sections: [string, unknown][] = [
      ["s", "[[itemId:1]] [[itemId:1]] [[itemId:1]] [[itemId:2]]"],
    ];
    const warnings = checkCitationBalance(state, sections, true);
    const creator = warnings.find((w) => w.includes("Author"));
    expect(creator).toBeDefined();
    expect(creator!).toContain("threshold 35%");
  });

  it("Signal 3: flags a single publication year accounting for > 50% of cited items", async () => {
    stubZotero({
      1: makeMockItem({ id: 1, lastName: "Smith", date: "2020-05-01" }),
      2: makeMockItem({ id: 2, lastName: "Jones", date: "2020" }),
      3: makeMockItem({ id: 3, lastName: "Lee", date: "2019" }),
    });
    const state = makeState({});
    // 2020 cited via itemId 1 (x2) + 2 (x1) = 3/4 = 75% > 50%.
    const sections: [string, unknown][] = [
      ["s", "[[itemId:1]] [[itemId:1]] [[itemId:2]] [[itemId:3]]"],
    ];
    const warnings = checkCitationBalance(state, sections);
    const year = warnings.find((w) => w.includes("Year"));
    expect(year).toBeDefined();
    expect(year!).toContain("2020");
    expect(year!).toContain("3/4");
    expect(year!).toContain("75%");
    expect(year!).toContain("threshold 50%");
  });

  it("Signal 3 (strict): uses the tightened 40% year threshold", async () => {
    stubZotero({
      1: makeMockItem({ id: 1, lastName: "Smith", date: "2020" }),
      2: makeMockItem({ id: 2, lastName: "Jones", date: "2018" }),
      3: makeMockItem({ id: 3, lastName: "Lee", date: "2019" }),
    });
    const state = makeState({});
    // 2020 = 3/4 = 75%; strict threshold 40%.
    const sections: [string, unknown][] = [
      ["s", "[[itemId:1]] [[itemId:1]] [[itemId:1]] [[itemId:2]]"],
    ];
    const warnings = checkCitationBalance(state, sections, true);
    const year = warnings.find((w) => w.includes("Year"));
    expect(year).toBeDefined();
    expect(year!).toContain("threshold 40%");
  });

  it("emits all applicable signals independently", async () => {
    // itemId:1 cited 3/4 (75% > 40% → Signal 1); all items same author/year.
    stubZotero({
      1: makeMockItem({ id: 1, lastName: "Smith", date: "2020" }),
      2: makeMockItem({ id: 2, lastName: "Smith", date: "2020" }),
    });
    const state = makeState({});
    const sections: [string, unknown][] = [
      ["s", "[[itemId:1]] [[itemId:1]] [[itemId:1]] [[itemId:2]]"],
    ];
    const warnings = checkCitationBalance(state, sections);
    expect(warnings.some((w) => w.includes("Single source"))).toBe(true);
    expect(warnings.some((w) => w.includes("Author"))).toBe(true);
    expect(warnings.some((w) => w.includes("Year"))).toBe(true);
  });

  it("skips creator/year signals gracefully when Zotero.Items.get returns no items", async () => {
    // No Zotero stub data for the cited ids → itemsById empty → only Signal 1
    // can fire, and the call must not throw.
    const state = makeState({});
    const sections: [string, unknown][] = [
      ["s", "[[itemId:1]] [[itemId:1]] [[itemId:2]] [[itemId:3]]"],
    ];
    expect(() => checkCitationBalance(state, sections)).not.toThrow();
    const warnings = checkCitationBalance(state, sections);
    // itemId:1 = 2/4 = 50% > 40% → Signal 1 fires; no Author/Year possible.
    expect(warnings.some((w) => w.includes("Single source"))).toBe(true);
    expect(warnings.some((w) => w.includes("Author"))).toBe(false);
    expect(warnings.some((w) => w.includes("Year"))).toBe(false);
  });
});
