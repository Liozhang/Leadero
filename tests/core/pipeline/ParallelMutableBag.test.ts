/**
 * Unit tests for ParallelMutableBag — per-sub-task state isolation + merge.
 *
 * Proves the three concurrency hazards are actually neutralized:
 *   1. learnings: each sub-task's learnings land in a local buffer and merge
 *      back via appendStructuredLearning (dedup preserved, no lost updates).
 *   2. actionLog / _evidenceErrors: per-sub-task buffers, concatenated in
 *      index order (no push-race, order deterministic).
 *   3. evidence adapter: archive() on the proxy routes to archiveSerialized
 *      (serialized) rather than the sync archive() (which would race).
 *   4. tracker dimensionIndex: proxyState.mutable._currentDimensionIndex is the
 *      sub-task's own index, so shared-hooks forwards it explicitly.
 *
 * Also verifies merge semantics:
 *   - learnings dedup: same query+source+dimensionIndex collapses across
 *     sub-tasks only when dimensionIndex differs (cross-dimension triangulation
 *     is preserved — M-B invariant from shared-hooks.ts).
 *   - parent fields NOT written by the sub-task (e.g. _discoveredDimensions)
 *     are not clobbered on merge.
 */
import { describe, it, expect } from "vitest";
import type { RunState } from "../../../src/core/pipeline/types";
import {
  createIsolatedBag,
  mergeBag,
} from "../../../src/core/pipeline/ParallelMutableBag";

// ── RunState mock builder ──

/**
 * Minimal RunState shape that createIsolatedBag + the merge path exercise.
 * The real RunState has many more fields; we stub only what these functions
 * read/write. `as any` is acceptable here — we're testing the bag mechanics,
 * not the full type contract.
 */
function makeState(): RunState {
  return {
    mutable: {
      learnings: [],
      _evidenceErrors: [],
      _recentEntityIds: [],
      _evidence: {
        // Sync archive (would race under concurrency) — the proxy must NOT call
        // this in parallel mode. We assert on which method got called.
        archive: () => {
          throw new Error("sync archive() should NOT be called on the proxy");
        },
        // Serialized variant — returns a resolved promise, simulating the mutex.
        archiveSerialized: () => Promise.resolve(),
        // Forwarding methods the proxy must keep working.
        getEntries: () => [],
        flush: () => Promise.resolve(),
      },
      _discoveredDimensions: ["alpha", "beta"],
      preSearchSummary: "snapshot",
      _iterationSummaries: {},
    },
    actionLog: [],
    // Forwarded methods — bag operations don't touch these but mergeBag reads
    // proxyState fields that forward to the parent.
  } as unknown as RunState;
}

/**
 * State pre-populated with phase-pre learnings (simulating exploration findings
 * that exist before the investigation phase runs). Used to verify the bag's
 * seed-from-parent behavior: parallel sub-tasks must see exploration's
 * findings so cross-dimension feedback in buildMessage stays meaningful.
 */
function makeStateWithLearnings(learnings: any[]): RunState {
  const s = makeState();
  (s.mutable as any).learnings = learnings;
  return s;
}

describe("createIsolatedBag — isolation", () => {
  it("gives each sub-task its own learnings buffer (no shared-array push race)", () => {
    const state = makeState();
    const bag0 = createIsolatedBag(state, 0);
    const bag1 = createIsolatedBag(state, 1);
    expect(bag0.learnings).not.toBe(bag1.learnings);
    expect(bag0.learnings).not.toBe(state.mutable.learnings);
    // Writes to one bag don't appear in the other or the parent.
    bag0.learnings.push({ query: "q0", source: "s", finding: "f", dimensionIndex: 0 });
    bag1.learnings.push({ query: "q1", source: "s", finding: "f", dimensionIndex: 1 });
    expect(bag0.learnings).toHaveLength(1);
    expect(bag1.learnings).toHaveLength(1);
    expect(state.mutable.learnings).toHaveLength(0);
  });

  it("sets _currentDimensionIndex to the sub-task's own index (tracker binding)", () => {
    const state = makeState();
    const bag3 = createIsolatedBag(state, 3);
    expect(bag3.proxyState.mutable._currentDimensionIndex).toBe(3);
    const bag7 = createIsolatedBag(state, 7);
    expect(bag7.proxyState.mutable._currentDimensionIndex).toBe(7);
  });

  it("gives each sub-task its own actionLog buffer", () => {
    const state = makeState();
    const bag0 = createIsolatedBag(state, 0);
    const bag1 = createIsolatedBag(state, 1);
    expect(bag0.actionLog).not.toBe(bag1.actionLog);
    expect(bag0.actionLog).not.toBe(state.actionLog);
    bag0.actionLog.push({ toolName: "search-web", result: "a" });
    expect(state.actionLog).toHaveLength(0);
  });

  it("proxies archive() to archiveSerialized (NOT the racing sync archive)", () => {
    const state = makeState();
    const bag = createIsolatedBag(state, 0);
    const evidence = bag.proxyState.mutable._evidence;
    // archive() on the proxy must NOT throw — it must route to the serialized
    // variant. If it called the sync archive(), the throw above would fire.
    expect(() => evidence.archive("search-web", {}, "{}", true)).not.toThrow();
    // Returns the serialized promise.
    const ret = evidence.archive("search-online-papers", {}, "{}", true);
    expect(ret).toBeInstanceOf(Promise);
  });

  it("forwards read-only parent fields (snapshot inheritance)", () => {
    const state = makeState();
    const bag = createIsolatedBag(state, 0);
    // Fields the sub-task only reads must forward to the parent snapshot.
    expect(bag.proxyState.mutable._discoveredDimensions).toEqual(["alpha", "beta"]);
    expect(bag.proxyState.mutable.preSearchSummary).toBe("snapshot");
  });
});

describe("mergeBag — sequential merge correctness", () => {
  it("replays learnings through dedup (same query+source+dim collapses within a dim)", () => {
    const state = makeState();
    const bag = createIsolatedBag(state, 0);
    // Two identical learnings in the same dimension → dedup keeps one.
    bag.learnings.push(
      { query: "machine learning", source: "search-web", finding: "f1", dimensionIndex: 0 },
      { query: "machine learning", source: "search-web", finding: "f2", dimensionIndex: 0 },
    );
    mergeBag(state, bag, 0);
    expect(state.mutable.learnings).toHaveLength(1);
  });

  it("preserves cross-dimension triangulation (same query, different dimension → both kept)", () => {
    // M-B invariant from shared-hooks.ts: different dimensions legitimately
    // issuing the same query must both be kept. The merge must NOT collapse
    // them just because the query fingerprint matches.
    const state = makeState();
    const bag0 = createIsolatedBag(state, 0);
    bag0.learnings.push({ query: "transformers", source: "search-web", finding: "f0", dimensionIndex: 0 });
    mergeBag(state, bag0, 0);

    const bag1 = createIsolatedBag(state, 1);
    bag1.learnings.push({ query: "transformers", source: "search-web", finding: "f1", dimensionIndex: 1 });
    mergeBag(state, bag1, 1);

    expect(state.mutable.learnings).toHaveLength(2);
  });

  it("concatenates actionLog in index order across sub-tasks", () => {
    const state = makeState();
    const bag0 = createIsolatedBag(state, 0);
    bag0.actionLog.push({ toolName: "search-web", result: "first" });
    const bag1 = createIsolatedBag(state, 1);
    bag1.actionLog.push({ toolName: "search-web", result: "second" });

    mergeBag(state, bag0, 0);
    mergeBag(state, bag1, 1);

    expect(state.actionLog).toHaveLength(2);
    expect(state.actionLog[0].result).toBe("first");
    expect(state.actionLog[1].result).toBe("second");
  });

  it("does NOT clobber read-only parent fields on merge", () => {
    const state = makeState();
    const bag = createIsolatedBag(state, 0);
    // Simulate the sub-task having read (inherited) _discoveredDimensions
    // without modifying it — the merge must leave the parent's value intact.
    mergeBag(state, bag, 0);
    expect(state.mutable._discoveredDimensions).toEqual(["alpha", "beta"]);
    expect(state.mutable.preSearchSummary).toBe("snapshot");
  });

  it("respects the 500-entry actionLog trim after merge (parity with serial runner)", () => {
    const state = makeState();
    const bag = createIsolatedBag(state, 0);
    for (let i = 0; i < 600; i++) {
      bag.actionLog.push({ toolName: "t", result: `r${i}` });
    }
    mergeBag(state, bag, 0);
    // Serial runner trims to last 200 when over 500 — merge must match.
    expect(state.actionLog.length).toBeLessThanOrEqual(200);
    expect(state.actionLog.length).toBeGreaterThan(0);
  });

  it("merges per-dimension _iterationSummaries written via the inherited ref", () => {
    // _iterationSummaries is lazy-init'd as an object; Object.assign copies the
    // reference, so onSubTaskStart writes _iterationSummaries[subIndex] directly
    // into the parent's object (same ref). This is actually safe (different
    // keys) and means mergeBag's object-diff path sees ref-equality and skips.
    // Test documents the behavior: writing via proxy lands in parent in-place.
    const state = makeState();
    const bag0 = createIsolatedBag(state, 0);
    // Simulate onSubTaskStart: it does `state.mutable._iterationSummaries[idx] = ...`
    bag0.proxyState.mutable._iterationSummaries[0] = { startTime: 100, toolCalls: 5 };
    // The proxy's _iterationSummaries IS the parent's (ref-copied by assign).
    expect(state.mutable._iterationSummaries[0]).toEqual({ startTime: 100, toolCalls: 5 });
    // Merge must be a no-op for this (ref-equal → skip), not a double-write.
    mergeBag(state, bag0, 0);
    expect(state.mutable._iterationSummaries[0]).toEqual({ startTime: 100, toolCalls: 5 });
  });
});

describe("createIsolatedBag — phase-pre learnings seed (cross-dimension feedback)", () => {
  it("seeds the bag's learnings with the parent's phase-pre findings (so buildMessage cross-dimension feedback stays visible)", () => {
    // Exploration discovered three findings before investigation ran. Without
    // seeding, each parallel sub-task would start blind (empty learnings) and
    // the cross-dimension feedback block in buildMessage would be suppressed.
    const exploration = [
      { query: "alpha-query", source: "search-web", finding: "f-alpha", dimensionIndex: -1 },
      { query: "beta-query", source: "search-web", finding: "f-beta", dimensionIndex: -1 },
      { query: "gamma-query", source: "search-web", finding: "f-gamma", dimensionIndex: -1 },
    ];
    const state = makeStateWithLearnings(exploration);
    const bag = createIsolatedBag(state, 0);
    // Bag inherits ALL exploration findings (read-visible).
    expect(bag.learnings).toHaveLength(3);
    expect(bag.localLearningsStart).toBe(3);
    // And they're a COPY, not the parent's array (writes don't leak).
    expect(bag.learnings).not.toBe(state.mutable.learnings);
  });

  it("appends new findings AFTER the seed (seed entries not credited to this sub-task)", () => {
    const state = makeStateWithLearnings([
      { query: "seed", source: "s", finding: "f", dimensionIndex: -1 },
    ]);
    const bag = createIsolatedBag(state, 0);
    bag.learnings.push({ query: "new", source: "s", finding: "f", dimensionIndex: 0 });
    expect(bag.learnings).toHaveLength(2);
    expect(bag.localLearningsStart).toBe(1);
    // The NEW entry is at/after localLearningsStart.
    expect(bag.learnings[bag.localLearningsStart].query).toBe("new");
  });

  it("merge replays ONLY new entries, not the seed (seed already in parent)", () => {
    // Parent already holds the exploration seed. Merging a bag that added one
    // new finding must grow the parent by exactly 1, not by (seed+1).
    const state = makeStateWithLearnings([
      { query: "seed", source: "s", finding: "f", dimensionIndex: -1 },
    ]);
    const bag = createIsolatedBag(state, 0);
    bag.learnings.push({ query: "new-from-subtask-0", source: "s", finding: "f", dimensionIndex: 0 });

    mergeBag(state, bag, 0);

    // Parent: 1 seed + 1 new = 2. If merge had replayed the seed, dedup would
    // collapse it (same query+source+dim) → parent stays at 1, masking the bug.
    // Asserting exactly 2 catches both "replayed seed (no-op)" and "lost new".
    expect(state.mutable.learnings).toHaveLength(2);
    expect((state.mutable.learnings as any[])[1].query).toBe("new-from-subtask-0");
  });

  it("seed entries are deduped against themselves on merge (not double-counted)", () => {
    // Two sub-tasks share the SAME seed. Neither's seed should be re-added on
    // merge (it's already in the parent). Only their distinct new findings grow.
    const state = makeStateWithLearnings([
      { query: "shared-seed", source: "s", finding: "f", dimensionIndex: -1 },
    ]);
    const bag0 = createIsolatedBag(state, 0);
    bag0.learnings.push({ query: "dim0-finding", source: "s", finding: "f", dimensionIndex: 0 });
    const bag1 = createIsolatedBag(state, 1);
    bag1.learnings.push({ query: "dim1-finding", source: "s", finding: "f", dimensionIndex: 1 });

    mergeBag(state, bag0, 0);
    mergeBag(state, bag1, 1);

    // Parent: 1 seed + 2 new (different dimensions → both kept). NOT 4.
    expect(state.mutable.learnings).toHaveLength(3);
  });

  it("empty parent learnings → empty seed (back-compatible with the original tests)", () => {
    // The original tests built state with learnings: []. Seeding from an empty
    // array must keep the bag empty and localLearningsStart at 0.
    const state = makeState();
    const bag = createIsolatedBag(state, 0);
    expect(bag.learnings).toHaveLength(0);
    expect(bag.localLearningsStart).toBe(0);
  });
});

