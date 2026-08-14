/**
 * PipelineStateBuilder — RunState / PhaseState construction
 *
 * Extracted from PipelineEngine to keep file under 1000 lines.
 * Pure functions: take inputs, return RunState / PipelinePhaseState.
 * No MemoryStore access, no side effects beyond EvidenceChain serialization
 * (which mutates state.mutable._evidenceChainSerialized in-place, matching
 * the original in-class behavior so preset.onResume can read it).
 */

import type {
  PipelinePreset,
  PipelineConfig,
  PipelineSession,
  PipelinePhaseState,
  PipelineProgressEvent,
  RunState,
} from "./types";

/** Return type from preset.beforePipeline — duplicated here to avoid coupling. */
export interface BeforePipelineResult {
  preMessage?: string;
  initialState?: Record<string, any>;
  outputCollectionId?: number;
  subCollectionId?: number;
}

/**
 * Build a fresh RunState for a new pipeline run (no checkpoint).
 */
export function buildRunState(
  preset: PipelinePreset,
  config: PipelineConfig,
  sessionId: string,
  evidenceStore: any,
  report: (
    detail: string,
    iteration?: number,
    extra?: Record<string, any>,
  ) => void,
  onProgress: ((event: PipelineProgressEvent) => void) | undefined,
  agent: any,
  queueId: string,
  setupResult: BeforePipelineResult,
): RunState {
  return {
    sessionId,
    definition: preset.definition,
    config,
    evidenceStore,
    phaseOutputs: {},
    subTaskOutputs: {},
    actionLog: [],
    report,
    onProgress,
    queueId,
    outputCollectionId: setupResult.outputCollectionId,
    subCollectionId: setupResult.subCollectionId,
    subIndexTracker: { value: 0 },
    mutable: {
      ...(setupResult.initialState ?? {}),
      ...(setupResult.preMessage ? { preMessage: setupResult.preMessage } : {}),
    },
    runtimeAgent: agent,
  };
}

/**
 * Build RunState from a checkpoint (resume path).
 */
export function buildRunStateFromCheckpoint(
  preset: PipelinePreset,
  config: PipelineConfig,
  sessionId: string,
  evidenceStore: any,
  report: (
    detail: string,
    iteration?: number,
    extra?: Record<string, any>,
  ) => void,
  onProgress: ((event: PipelineProgressEvent) => void) | undefined,
  agent: any,
  queueId: string,
  session: PipelineSession,
  phaseState: PipelinePhaseState,
): RunState {
  return {
    sessionId,
    definition: preset.definition,
    config,
    evidenceStore,
    phaseOutputs: { ...phaseState.phaseOutputs },
    subTaskOutputs: { ...phaseState.subTaskOutputs },
    actionLog: [...(phaseState.actionLog || [])],
    report,
    onProgress,
    queueId,
    outputCollectionId: session.outputCollectionId,
    subCollectionId: session.subCollectionId,
    subIndexTracker: { value: phaseState.currentSubIndex },
    mutable: {
      ...(phaseState.metadata || {}),
      ...(phaseState.runtimeMetadata || {}),
      _evidenceSerialized: phaseState.evidenceSerialized,
    },
    runtimeAgent: agent,
  };
}

/**
 * Build a PipelinePhaseState snapshot for checkpoint persistence.
 *
 * R7: HypothesisTree serialization removed (dead code — tree was never mutated).
 */
export function buildPhaseState(
  state: RunState,
  phaseIndex: number,
  subIndex: number,
): PipelinePhaseState {
  // D-P1-1: Wrap serialize() in try/catch — evidenceStore may contain
  // entries with circular refs or toJSON() that throws on edge cases.
  // Without this, a serialize failure aborts the entire checkpoint save,
  // losing all pipeline state (phase outputs, subTask outputs, mutable).
  //
  // Prefer the TaskEvidenceAdapter's serialize() when available (afterInit/onResume
  // sync state.evidenceStore to adapter.getStore(), but going through the adapter
  // is more explicit and avoids relying on that mutable aliasing).
  let evidenceSerialized: string | undefined;
  try {
    const adapter = (state.mutable as any)?._evidence;
    evidenceSerialized = adapter?.serialize?.() ?? state.evidenceStore?.serialize?.();
  } catch (e) {
    Zotero.debug(
      "[Leadero] buildPhaseState: evidenceStore.serialize() failed: " +
        e,
    );
    // Leave evidenceSerialized undefined — checkpoint saves without evidence
    // (can be rehydrated from live store on next resume if needed)
  }

  return {
    sessionId: state.sessionId,
    pipelineType: state.definition.type,
    phaseOutputs: state.phaseOutputs,
    subTaskOutputs: state.subTaskOutputs,
    currentPhaseIndex: phaseIndex,
    currentSubIndex: subIndex,
    evidenceSerialized,
    actionLog:
      state.actionLog.length > 200
        ? state.actionLog.slice(-200)
        : state.actionLog,
    // Shallow-copy mutable and drop class *instances* from the serialized form.
    // Class instances (with private fields, Promises, Sets, Maps, circular refs)
    // break JSON.stringify or produce useless output. Drop them here; in-memory
    // instances stay on state.mutable at runtime.
    // - _evidenceChain (EvidenceChain, P1.5): serialized separately as
    //   _evidenceChainSerialized (C-A fix — previously dropped entirely,
    //   losing all P1.5 claim-evidence data on pause/resume)
    // - _evidence (TaskEvidenceAdapter): wraps EvidenceStore + Promise init
    metadata: {
      ...state.mutable,
      _evidenceChain: undefined,
      _evidence: undefined,
      _evidenceChainSerialized: (state.mutable._evidenceChain as
        | { serialize?: () => string }
        | undefined)?.serialize?.(),
    },
  };
}
