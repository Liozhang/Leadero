import { describe, it, expect } from "vitest";
import { getProgressReport } from "../../../src/core/pipeline/PipelineProgressManager";
import type { RunState } from "../../../src/core/pipeline/types";

/**
 * Build a minimal RunState mock that exposes just the fields
 * `getProgressReport` reads. Everything else is omitted / defaulted.
 *
 * Read surface (per PipelineProgressManager.buildSemanticProgress + inferDirection):
 *   - state.mutable._evidence             : { getEntries(): any[] }
 *   - state.mutable._discoveredDimensions : string[]
 *   - state.mutable.learnings             : any[]
 *   - state.mutable._stagnationWarnings   : string[]
 *   - state.mutable._qualityWarnings      : string[]
 *   - state.mutable._evidenceErrors       : string[]
 *   - state.subTaskOutputs['investigation']   : Record<subIndex, string>
 *   - state.subTaskOutputs['section-writing'] : Record<subIndex, string>
 */
function makeState(overrides: {
  evidenceEntries?: any[];
  discoveredDimensions?: string[];
  learnings?: any[];
  stagnationWarnings?: string[];
  qualityWarnings?: string[];
  evidenceErrors?: string[];
  investigationOutputs?: Record<number, string>;
  writingOutputs?: Record<number, string>;
} = {}): RunState {
  const mutable: Record<string, any> = {
    _evidence: { getEntries: () => overrides.evidenceEntries ?? [] },
    _discoveredDimensions: overrides.discoveredDimensions ?? [],
    learnings: overrides.learnings ?? [],
    _stagnationWarnings: overrides.stagnationWarnings ?? [],
    _qualityWarnings: overrides.qualityWarnings ?? [],
    _evidenceErrors: overrides.evidenceErrors ?? [],
  };
  return {
    // The fields below are unused by getProgressReport but required by the
    // RunState type. We stub them with minimal valid shapes.
    sessionId: "test",
    definition: { type: "test", label: "Test", description: "", phases: [] },
    config: { question: "test" },
    evidenceStore: {},
    phaseOutputs: {},
    subTaskOutputs: {
      investigation: overrides.investigationOutputs ?? {},
      "section-writing": overrides.writingOutputs ?? {},
    },
    actionLog: [],
    report: () => {},
    queueId: "q",
    subIndexTracker: { value: 0 },
    mutable,
  } as unknown as RunState;
}

describe("getProgressReport", () => {
  // ── Direction hint transitions ──

  it("returns 'stuck' when _stagnationWarnings has any entries", () => {
    const report = getProgressReport(
      makeState({ stagnationWarnings: ["no-progress"] }),
    );
    expect(report.directionHint).toBe("stuck");
    expect(report.directionDescription).toContain("stalled");
  });

  it("returns 'pivoting' when total warnings count > 3 (stagnation + quality + evidence)", () => {
    // stagnation must be empty so 'stuck' doesn't take precedence.
    const report = getProgressReport(
      makeState({
        qualityWarnings: ["q1", "q2"],
        evidenceErrors: ["e1", "e2"], // 2 + 2 = 4 > 3
      }),
    );
    expect(report.directionHint).toBe("pivoting");
    expect(report.directionDescription).toContain("adjustment");
  });

  it("does NOT return 'pivoting' when total warnings <= 3", () => {
    const report = getProgressReport(
      makeState({
        qualityWarnings: ["q1", "q2"],
        evidenceErrors: ["e1"], // 2 + 1 = 3, not > 3
      }),
    );
    expect(report.directionHint).not.toBe("pivoting");
  });

  it("'stuck' takes precedence over 'pivoting' even when warnings > 3", () => {
    const report = getProgressReport(
      makeState({
        stagnationWarnings: ["stuck!"],
        qualityWarnings: ["q1", "q2", "q3", "q4"],
        evidenceErrors: ["e1", "e2"],
      }),
    );
    expect(report.directionHint).toBe("stuck");
  });

  it("returns 'exploring' when dimensionsInvestigated === 0 && evidenceCount > 0", () => {
    const report = getProgressReport(
      makeState({
        evidenceEntries: [{ id: 1 }, { id: 2 }],
        investigationOutputs: {},
      }),
    );
    expect(report.directionHint).toBe("exploring");
    expect(report.semantic.dimensionsInvestigated).toBe(0);
    expect(report.semantic.evidenceCount).toBe(2);
  });

  it("does NOT return 'exploring' when evidenceCount === 0", () => {
    const report = getProgressReport(
      makeState({ evidenceEntries: [], investigationOutputs: {} }),
    );
    expect(report.directionHint).not.toBe("exploring");
  });

  it("returns 'narrowing' when dimensionsInvestigated > 0 && < dimensionsDiscovered", () => {
    const report = getProgressReport(
      makeState({
        discoveredDimensions: ["a", "b", "c", "d"],
        investigationOutputs: { 0: "draft-a", 1: "draft-b" }, // 2 of 4
      }),
    );
    expect(report.directionHint).toBe("narrowing");
    expect(report.semantic.dimensionsInvestigated).toBe(2);
    expect(report.semantic.dimensionsDiscovered).toBe(4);
    expect(report.directionDescription).toContain("2/4");
  });

  it("returns 'on_track' when investigation complete (investigated === discovered)", () => {
    const report = getProgressReport(
      makeState({
        discoveredDimensions: ["a", "b"],
        investigationOutputs: { 0: "a", 1: "b" }, // 2 of 2
      }),
    );
    expect(report.directionHint).toBe("on_track");
  });

  it("returns 'on_track' as default when no warning signs and no evidence", () => {
    const report = getProgressReport(makeState());
    expect(report.directionHint).toBe("on_track");
    expect(report.directionDescription).toBe("Research is progressing normally.");
  });

  it("returns 'on_track' when investigated >= discovered (safety — over-completion)", () => {
    const report = getProgressReport(
      makeState({
        discoveredDimensions: ["a", "b"],
        investigationOutputs: { 0: "a", 1: "b", 2: "c" }, // 3 > 2
      }),
    );
    expect(report.directionHint).toBe("on_track");
  });

  // ── Semantic object counts ──

  it("reports evidenceCount from _evidence.getEntries().length", () => {
    const report = getProgressReport(
      makeState({ evidenceEntries: [{ id: 1 }, { id: 2 }, { id: 3 }] }),
    );
    expect(report.semantic.evidenceCount).toBe(3);
  });

  it("reports learningsCount from state.mutable.learnings.length", () => {
    const report = getProgressReport(
      makeState({ learnings: [{}, {}, {}, {}] }),
    );
    expect(report.semantic.learningsCount).toBe(4);
  });

  it("reports warningsCount as sum of stagnation + quality + evidence errors", () => {
    const report = getProgressReport(
      makeState({
        stagnationWarnings: ["s1", "s2"], // note: triggers 'stuck' but count still aggregated
        qualityWarnings: ["q1", "q2", "q3"],
        evidenceErrors: ["e1"],
      }),
    );
    // 2 + 3 + 1 = 6
    expect(report.semantic.warningsCount).toBe(6);
  });

  it("reports dimensionsDiscovered from _discoveredDimensions length", () => {
    const report = getProgressReport(
      makeState({ discoveredDimensions: ["x", "y", "z"] }),
    );
    expect(report.semantic.dimensionsDiscovered).toBe(3);
  });

  it("reports dimensionsInvestigated from subTaskOutputs['investigation'] key count", () => {
    const report = getProgressReport(
      makeState({
        investigationOutputs: { 0: "a", 1: "b", 2: "c", 3: "d", 4: "e" },
      }),
    );
    expect(report.semantic.dimensionsInvestigated).toBe(5);
  });

  it("reports sectionsCompleted from subTaskOutputs['section-writing'] key count", () => {
    const report = getProgressReport(
      makeState({
        discoveredDimensions: ["a", "b", "c"],
        writingOutputs: { 0: "section-a", 1: "section-b" },
      }),
    );
    expect(report.semantic.sectionsCompleted).toBe(2);
    expect(report.semantic.sectionsTotal).toBe(3); // mirrors dimensionsDiscovered
  });

  it("sectionsTotal mirrors dimensionsDiscovered (0 when none discovered)", () => {
    const report = getProgressReport(makeState({ writingOutputs: { 0: "a" } }));
    expect(report.semantic.sectionsTotal).toBe(0);
  });

  // ── Empty-state semantic defaults ──

  it("returns all-zero semantic when nothing has happened yet", () => {
    const report = getProgressReport(makeState());
    expect(report.semantic).toEqual({
      evidenceCount: 0,
      dimensionsDiscovered: 0,
      dimensionsInvestigated: 0,
      learningsCount: 0,
      warningsCount: 0,
      sectionsCompleted: 0,
      sectionsTotal: 0,
    });
  });

  // ── Defensive handling of missing/odd inputs ──

  it("treats missing _evidence adapter as 0 evidenceCount", () => {
    const state = makeState();
    delete (state.mutable as any)._evidence;
    const report = getProgressReport(state);
    expect(report.semantic.evidenceCount).toBe(0);
  });

  it("treats _evidence.getEntries throwing as 0 evidenceCount", () => {
    const state = makeState();
    (state.mutable as any)._evidence = {
      getEntries: () => {
        throw new Error("boom");
      },
    };
    const report = getProgressReport(state);
    expect(report.semantic.evidenceCount).toBe(0);
  });

  it("treats non-array mutable fields as 0 counts (defensive)", () => {
    const state = makeState();
    (state.mutable as any)._discoveredDimensions = "not-an-array";
    (state.mutable as any).learnings = null;
    (state.mutable as any)._stagnationWarnings = undefined;
    (state.mutable as any)._qualityWarnings = {};
    (state.mutable as any)._evidenceErrors = 42;
    const report = getProgressReport(state);
    expect(report.semantic.dimensionsDiscovered).toBe(0);
    expect(report.semantic.learningsCount).toBe(0);
    expect(report.semantic.warningsCount).toBe(0);
  });

  it("treats missing subTaskOutputs keys as empty maps", () => {
    const state = makeState();
    delete (state.subTaskOutputs as any).investigation;
    delete (state.subTaskOutputs as any)["section-writing"];
    const report = getProgressReport(state);
    expect(report.semantic.dimensionsInvestigated).toBe(0);
    expect(report.semantic.sectionsCompleted).toBe(0);
  });

  // ── Top-level error safety ──

  it("returns a safe default (on_track + empty semantic) when state access throws", () => {
    // A getter that throws on access propagates inside buildSemanticProgress,
    // which the top-level try/catch in getProgressReport neutralizes.
    const state = makeState();
    Object.defineProperty(state.mutable, "_discoveredDimensions", {
      get() {
        throw new Error("inaccessible");
      },
      configurable: true,
    });
    const report = getProgressReport(state);
    expect(report.directionHint).toBe("on_track");
    expect(report.directionDescription).toBe("");
    expect(report.semantic).toEqual({
      evidenceCount: 0,
      dimensionsDiscovered: 0,
      dimensionsInvestigated: 0,
      learningsCount: 0,
      warningsCount: 0,
      sectionsCompleted: 0,
      sectionsTotal: 0,
    });
  });
});
