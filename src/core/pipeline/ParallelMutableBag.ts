/**
 * ParallelMutableBag — per-sub-task state isolation for parallel investigation.
 *
 * Problem: investigation sub-tasks (one per dimension) mutate shared
 * `state.mutable` (learnings, _evidenceErrors, _recentEntityIds),
 * `state.actionLog`, the shared evidence adapter, and the process-global
 * researchGraphTracker. Running them concurrently on the shared state produces
 * lost updates, dimension-attribution scramble, and the evidence store's
 * mergedAcademicNoteId check-then-act race.
 *
 * Solution: each parallel sub-task executes against a PROXY state whose
 * mutable fields point at local arrays/objects, whose evidence adapter wraps
 * the shared one with a serialized archiveSerialized(), and whose tracker
 * calls pass an explicit dimensionIndex. After all sub-tasks settle, the bags
 * are merged back into the shared state IN ORDER (no concurrency at merge
 * time), preserving the learnings dedup invariant and per-dimension keys.
 *
 * What is NOT isolated (shared, correctness depends on the serialized wrapper):
 *   - the evidence store itself (archiveSerialized serializes archive calls)
 *   - researchGraphTracker (singleton; we pass explicit dimensionIndex so the
 *     global currentDimensionIndex is bypassed)
 *
 * Only the fields actually written by investigation's onToolResult are
 * isolated. Fields read-only during investigation (e.g. _discoveredDimensions,
 * preSearchSummary) are forwarded from the parent state unchanged.
 */

import type { RunState } from "./types";
import { appendStructuredLearning } from "./shared-hooks";
import { EvidenceChain } from "../research/EvidenceChain";

/** Shape of an isolated bag — what each parallel sub-task writes into. */
export interface ParallelMutableBag {
  /** The proxy RunState to pass into agent.execute's onIteration hooks. */
  proxyState: RunState;
  /**
   * Local learnings buffer. Seeded with a shallow copy of the parent's
   * phase-pre learnings (exploration findings) so cross-dimension feedback in
   * buildMessage stays meaningful; the sub-task's NEW learnings are appended
   * after `localLearningsStart` and only those are replayed at merge time.
   */
  learnings: any[];
  /** Index into `learnings` where this sub-task's new entries begin; entries
   *  before it are the inherited phase-pre seed (not replayed on merge). */
  localLearningsStart: number;
  /** Local actionLog buffer; concatenated back in order. */
  actionLog: any[];
  /** Local evidence-error buffer; concatenated back. */
  evidenceErrors: string[];
  /** Local recent-entity-ids buffer (project mode); concatenated back. */
  recentEntityIds: Array<[string, number]>;
  /** This sub-task's dimension index, for tracker attribution. */
  dimensionIndex: number;
  /**
   * R3: snapshot of additive-counter values at bag creation time, so mergeBag
   * can compute the delta (localVal - baseline) instead of clobbering with
   * "last merge wins". Without this, parallel subtask counters like
   * _toulminArgCount lose all but the last subtask's contribution.
   */
  additiveBaselines: Record<string, number>;
}

/**
 * Create an isolated bag for sub-task `dimensionIndex`.
 *
 * The returned proxyState is a shallow clone of `parentState` with mutable /
 * actionLog replaced by per-sub-task buffers and _evidence wrapped for
 * serialized access. Reads of fields not overridden fall through to the parent.
 *
 * learnings is SEEDED with a shallow copy of the parent's phase-pre learnings:
 * investigation buildMessage reads cross-dimension feedback from
 * mutable.learnings, and without the seed each parallel sub-task would start
 * blind (no knowledge of what exploration found). The sub-task appends its own
 * findings after `localLearningsStart`; only those are replayed at merge time
 * (the seed entries are already in the parent and replaying them would only
 * trip dedup, not add data).
 */
export function createIsolatedBag(
  parentState: RunState,
  dimensionIndex: number,
): ParallelMutableBag {
  // Seed with the parent's phase-pre learnings (shallow copy of entries —
  // entries are plain data objects, never mutated in place by the hooks).
  const parentLearnings = (parentState.mutable.learnings || []) as any[];
  const learnings: any[] = parentLearnings.slice();
  const localLearningsStart = learnings.length;
  const actionLog: any[] = [];
  const evidenceErrors: string[] = [];
  const recentEntityIds: Array<[string, number]> = [];

  // Wrap the shared evidence adapter: archive() becomes archiveSerialized()
  // so concurrent archives serialize through the shared mutex. Non-archive
  // methods (flush, getEntries, setPhaseLabel, etc.) forward unchanged.
  const parentEvidence = parentState.mutable._evidence as any;
  const evidenceProxy = parentEvidence
    ? new Proxy(parentEvidence, {
        get(target, prop: string) {
          if (prop === "archive") {
            // Return the serialized variant in place of the sync archive().
            return (toolName: string, args: any, result: any, success: boolean, opts?: any) =>
              target.archiveSerialized
                ? target.archiveSerialized(toolName, args, result, success, opts)
                : target.archive(toolName, args, result, success, opts);
          }
          const v = target[prop];
          return typeof v === "function" ? v.bind(target) : v;
        },
      })
    : undefined;

  // Per-sub-task mutable: start from a shallow copy of the parent's mutable so
  // reads of static fields (preSearchSummary, _discoveredDimensions, config
  // paths) forward correctly, but redirect writable arrays/scalars to locals.
  const mutable: Record<string, any> = Object.assign({}, parentState.mutable, {
    learnings,
    _evidenceErrors: evidenceErrors,
    _recentEntityIds: recentEntityIds,
    // Each sub-task is its own dimension — legacy dimensionIndex reads (used by
    // appendStructuredLearning) must reflect THIS sub-task, not a global.
    _currentDimensionIndex: dimensionIndex,
    _evidence: evidenceProxy,
  });

  // Proxy RunState: shallow clone, override mutable + actionLog. Reads/writes
  // of top-level methods (report, onProgress, checkCancel) forward to parent.
  const proxyState: RunState = Object.assign(Object.create(Object.getPrototypeOf(parentState)) as RunState, parentState, {
    mutable,
    actionLog,
  });

  // R3: capture additive-counter baselines for correct delta computation at merge.
  const ADDITIVE_COUNTERS = [
    '_toulminArgCount',
    '_uncertaintySignalCount',
    '_claimEvidenceLinkedCount',
  ];
  const additiveBaselines: Record<string, number> = {};
  for (const key of ADDITIVE_COUNTERS) {
    const v = mutable[key];
    if (typeof v === 'number') additiveBaselines[key] = v;
  }

  return {
    proxyState,
    learnings,
    localLearningsStart,
    actionLog,
    evidenceErrors,
    recentEntityIds,
    dimensionIndex,
    additiveBaselines,
  };
}

/**
 * Merge an isolated bag back into the shared parent state.
 *
 * MUST be called sequentially (after Promise.all settles), never concurrently.
 * Order across sub-tasks is preserved by the caller iterating bags in index
 * order, so dimension attribution in learnings stays consistent.
 *
 * - learnings: replayed through appendStructuredLearning so the parent's dedup
 *   invariant (same query+source+dimensionIndex collapses) holds. A naive
 *   concat would bypass dedup and grow learnings with duplicates.
 * - actionLog / _evidenceErrors / _recentEntityIds: concatenated in order.
 * - _iterationSummaries[subIndex] is keyed by index — the sub-task's own writes
 *   already landed there via onSubTaskStart/Complete (which used the proxyState
 *   whose mutable forwarded _iterationSummaries writes to... actually they wrote
 *   to the LOCAL mutable, so we must copy them back here).
 */
export function mergeBag(parentState: RunState, bag: ParallelMutableBag, _subIndex: number): void {
  // 1. Learnings — replay ONLY this sub-task's NEW learnings (entries at/after
  //    localLearningsStart). Entries before that index are the phase-pre seed
  //    copied from the parent at bag creation; they're already in the parent,
  //    so replaying them would just trip dedup and add nothing. Use the PARENT
  //    state so dedup sees all prior sub-tasks' already-merged learnings.
  for (let i = bag.localLearningsStart; i < bag.learnings.length; i++) {
    appendStructuredLearning(parentState, bag.learnings[i]);
  }

  // 2. actionLog — concat in order, then enforce the same 500-entry trim the
  //    serial runner applies (PipelinePhaseRunner.ts:73-75).
  if (bag.actionLog.length > 0) {
    parentState.actionLog.push(...bag.actionLog);
    if (parentState.actionLog.length > 500) {
      parentState.actionLog = parentState.actionLog.slice(-200);
    }
  }

  // 3. Evidence errors — concat with the same 20-entry cap (shared-hooks.ts:129).
  if (bag.evidenceErrors.length > 0) {
    if (!parentState.mutable._evidenceErrors) parentState.mutable._evidenceErrors = [];
    parentState.mutable._evidenceErrors.push(...bag.evidenceErrors);
    if (parentState.mutable._evidenceErrors.length > 20) {
      parentState.mutable._evidenceErrors.splice(0, parentState.mutable._evidenceErrors.length - 20);
    }
  }

  // 4. Recent entity IDs (project mode) — concat.
  if (bag.recentEntityIds.length > 0) {
    if (!parentState.mutable._recentEntityIds) parentState.mutable._recentEntityIds = [];
    parentState.mutable._recentEntityIds.push(...bag.recentEntityIds);
  }

  // 5. Per-dimension summary fields written into the local mutable by
  //    onSubTaskStart/onSubTaskComplete (e.g. _iterationSummaries[subIndex+1],
  //    _stagnation[subIndex]). Copy any keys the sub-task set locally that
  //    aren't the isolation redirects themselves.
  const REDIRECT_KEYS = new Set([
    "learnings",
    "_evidenceErrors",
    "_recentEntityIds",
    "_currentDimensionIndex",
    "_evidence",
  ]);

  // H-6: class-instance mutables need type-aware merging. The generic object
  // branch below overwrites EvidenceChain's `links`/`claimIds` field-by-field,
  // so when parallel sub-tasks each lazily created their OWN chain (exploration
  // produced no anatomy links), only the LAST merged sub-task's claim-evidence
  // links survived — silently starving contradiction detection and epistemic
  // risk scanning of their input. deserialize() is a union-merge (links dedup
  // by claimId/evidenceId/relation, stronger strength wins, claims union).
  type CustomMerger = (state: RunState, localVal: any, parentVal: any) => void;
  const CUSTOM_MERGERS: Record<string, CustomMerger> = {
    _evidenceChain: (state, localVal, parentVal) => {
      if (!(localVal instanceof EvidenceChain)) return;
      if (parentVal instanceof EvidenceChain && parentVal !== localVal) {
        parentVal.deserialize(localVal.serialize());
      } else if (!(parentVal instanceof EvidenceChain)) {
        (state.mutable as any)._evidenceChain = localVal;
      }
    },
  };

  for (const key of Object.keys(bag.proxyState.mutable)) {
    if (REDIRECT_KEYS.has(key)) continue;
    const localVal = bag.proxyState.mutable[key];
    const parentVal = (parentState.mutable as any)[key];
    // Only merge when the sub-task actually changed the value relative to the
    // parent's snapshot — avoids clobbering concurrent legitimate writes from
    // other sub-tasks to shared fields like _discoveredDimensions (read-only).
    // We detect "changed" by reference inequality for objects/arrays.
    if (localVal !== parentVal && localVal !== undefined) {
      const merger = CUSTOM_MERGERS[key];
      if (merger) {
        merger(parentState, localVal, parentVal);
        continue;
      }
      // For arrays keyed by subIndex (e.g. _iterationSummaries), merge by key
      // rather than wholesale replace, so each sub-task's entry survives.
      if (Array.isArray(localVal) && Array.isArray(parentVal)) {
        for (let k = 0; k < localVal.length; k++) {
          if (localVal[k] !== undefined && localVal[k] !== parentVal[k]) {
            parentVal[k] = localVal[k];
          }
        }
      } else if (
        localVal &&
        typeof localVal === "object" &&
        parentVal &&
        typeof parentVal === "object"
      ) {
        // Object keyed by subIndex (e.g. _iterationSummaries, _stagnation):
        // merge the keys the sub-task wrote. We can't perfectly tell which keys
        // are new vs inherited, so we only copy keys whose values differ from
        // the parent — the common case is _iterationSummaries[subIndex+1].
        for (const [k, v] of Object.entries(localVal)) {
          if (v !== undefined && !(k in parentVal)) {
            parentVal[k] = v;
          } else if (v !== undefined && v !== parentVal[k]) {
            // Sub-task rewrote an inherited key (e.g. prevDraftEnding) — last
            // merge wins, which is acceptable since merges are sequential.
            parentVal[k] = v;
          }
        }
      } else if (key in bag.additiveBaselines) {
        // R3: additive counter — compute delta from creation-time baseline
        // and add to parent's current value, instead of "last merge wins"
        // which loses all but the last subtask's contribution.
        const baseline = bag.additiveBaselines[key];
        const delta = (localVal as number) - baseline;
        const current = typeof parentVal === "number" ? parentVal : 0;
        (parentState.mutable as any)[key] = current + delta;
      } else {
        // Scalar — last merge wins.
        (parentState.mutable as any)[key] = localVal;
      }
    }
  }
}
