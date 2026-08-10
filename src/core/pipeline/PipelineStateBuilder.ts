/**
 * PipelineStateBuilder — RunState / PhaseState construction
 *
 * Extracted from PipelineEngine to keep file under 1000 lines.
 * Pure functions: take inputs, return RunState / PipelinePhaseState.
 * No MemoryStore access, no side effects beyond HypothesisTree serialization
 * (which mutates state.mutable._hypothesisTreeSerialized in-place, matching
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

/**
 * Partition state.mutable into JSON-serializable `metadata` (written to
 * MemoryStore) and runtime-only `runtimeMetadata` (kept in-memory, restored
 * on resume). Any key NOT in this set is treated as runtime-only so new
 * class-instance fields cannot silently break checkpoint serialization.
 */
const SERIALIZABLE_MUTABLE_KEYS = new Set([
  // Checkpoint control
  '_phaseLoopIteration',
  '_resumeReExecCount',
  '_qualityGateLoggedPhases',
  '_metadataMismatchLoggedPhases',
  '_preMessageConsumed',
  '_evidenceInjected',
  '_cognitiveResumeInjected',
  // Pipeline outputs
  '_qualityWarnings',
  '_stagnationWarnings',
  '_evidenceErrors',
  '_metadataMismatches',
  '_revisionPlan',
  '_revisionInstructions',
  '_revisionContext',
  '_crossSoulReview',
  '_beliefConflicts',
  '_claimEvidenceLinkedCount',
  '_revisionApplied',
  // Structure
  '_discoveredDimensions',
  '_outlineSections',
  '_outlinePrevHash',
  '_validationStandards',
  '_sectionDraftNoteIds',
  '_readNoteIds',
  '_readItemIds',
  '_currentDimensionIndex',
  '_collectionError',
  // Stagnation / iteration tracking
  '_stagnation',
  '_dimStartLearningsCount',
  '_dimStartEntitiesCount',
  '_iterationSummaries',
  '_miningRunId',
  '_miningStats',
  '_recentEntityIds',
  '_seenEntityNames',
  // Cognitive resume
  '_cognitiveResumeSummary',
  // Adapter config
  '_adapterConfig',
  // Serialized class instances (JSON strings)
  '_hypothesisTreeSerialized',
  '_evidenceChainSerialized',
  '_evidenceSerialized',
  // Dimension coverage snapshot
  'dimensionCoverage',
]);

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
 * Serializes HypothesisTree instance into a JSON string under
 * mutable._hypothesisTreeSerialized so preset.onResume can rebuild the tree.
 * Mutation of state.mutable matches original in-class behavior.
 */
export function buildPhaseState(
  state: RunState,
  phaseIndex: number,
  subIndex: number,
): PipelinePhaseState {
  const tree = state.mutable._hypothesisTree as
    | { serialize?: () => string }
    | undefined;
  if (tree && typeof tree.serialize === "function") {
    try {
      state.mutable._hypothesisTreeSerialized = tree.serialize();
    } catch {
      /* keep prior serialized blob if present; never block checkpoint */
    }
  }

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
    // - _hypothesisTree: serialized separately as _hypothesisTreeSerialized
    // - _evidenceChain (EvidenceChain, P1.5): serialized separately as
    //   _evidenceChainSerialized (C-A fix — previously dropped entirely,
    //   losing all P1.5 claim-evidence data on pause/resume)
    // - _evidence (TaskEvidenceAdapter): wraps EvidenceStore + Promise init
    metadata: {
      ...state.mutable,
      _hypothesisTree: undefined,
      _evidenceChain: undefined,
      _evidence: undefined,
      _evidenceChainSerialized: (state.mutable._evidenceChain as
        | { serialize?: () => string }
        | undefined)?.serialize?.(),
    },
  };
}
