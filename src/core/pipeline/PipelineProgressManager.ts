/**
 * PipelineProgressManager — Semantic progress indicators for PipelineEngine.
 *
 * PipelineEngine emits PipelineProgressEvent with phase/subtask/warnings info,
 * but lacks semantic indicators: evidence sufficiency, dimension coverage,
 * and directional hints (on_track / exploring / narrowing / stuck / pivoting).
 *
 * This module is PURE COMPUTATION — it reads RunState and returns a report.
 * It never mutates state. All calls are wrapped in try/catch by the caller
 * (PipelineEngine) to ensure pipeline execution is never blocked.
 *
 * Mutable fields read (set by presets):
 *   - _evidence           : TaskEvidenceAdapter | ProjectEvidenceAdapter (has getEntries())
 *   - _discoveredDimensions: string[]  (exploration phase output)
 *   - learnings           : any[]      (search-tool extracted insights)
 *   - _stagnationWarnings : string[]   (subtask-level stagnation detector)
 *   - _qualityWarnings    : string[]   (phase quality gates)
 *   - _evidenceErrors     : string[]   (adapter archive failures)
 *
 * SubTaskOutputs keys used:
 *   - 'investigation'     : per-dimension deep-dive outputs
 *   - 'section-writing'   : per-section draft outputs
 */

import type { RunState } from './types';

// ── Public Types ──

export interface SemanticProgress {
  /** Total entries in the evidence store (cumulative archive count). */
  evidenceCount: number;
  /** Dimensions discovered during exploration. */
  dimensionsDiscovered: number;
  /** Dimensions that have completed investigation. */
  dimensionsInvestigated: number;
  /** Structured learnings extracted from tool results. */
  learningsCount: number;
  /** Total quality/stagnation/evidence warnings. */
  warningsCount: number;
  /** Sections fully drafted. */
  sectionsCompleted: number;
  /** Total sections expected (equals discovered dimensions when known). */
  sectionsTotal: number;
}

export type DirectionHint =
  | 'on_track'
  | 'exploring'
  | 'narrowing'
  | 'stuck'
  | 'pivoting';

export interface ProgressReport {
  semantic: SemanticProgress;
  directionHint: DirectionHint;
  /** Human-readable explanation of the direction (English; UI is responsible for i18n). */
  directionDescription: string;
}

// ── Public API ──

/**
 * Analyze RunState to produce semantic progress indicators.
 * Pure computation — no side effects. Returns a safe default on any error.
 */
export function getProgressReport(state: RunState): ProgressReport {
  try {
    const semantic = buildSemanticProgress(state);
    const { hint, description } = inferDirection(state, semantic);
    return { semantic, directionHint: hint, directionDescription: description };
  } catch (e) {
    Zotero.debug("[Leadero] PipelineProgressManager: " + e);
    // Never block pipeline — return a neutral default.
    return {
      semantic: EMPTY_SEMANTIC,
      directionHint: 'on_track',
      directionDescription: '',
    };
  }
}

// ── Internals ──

const EMPTY_SEMANTIC: SemanticProgress = {
  evidenceCount: 0,
  dimensionsDiscovered: 0,
  dimensionsInvestigated: 0,
  learningsCount: 0,
  warningsCount: 0,
  sectionsCompleted: 0,
  sectionsTotal: 0,
};

function buildSemanticProgress(state: RunState): SemanticProgress {
  // Evidence count — adapter may be absent during early phases or project preset.
  const adapter = state.mutable._evidence as { getEntries?: () => any[] } | undefined;
  let evidenceCount: number;
  try {
    evidenceCount = adapter?.getEntries?.()?.length ?? 0;
  } catch (e) {
    Zotero.debug("[Leadero] PipelineProgressManager: " + e);
    evidenceCount = 0;
  }

  // Dimensions discovered (exploration phase output) — string[] of labels.
  const dims = state.mutable._discoveredDimensions;
  const dimensionsDiscovered = Array.isArray(dims) ? dims.length : 0;

  // Dimensions investigated — count of completed investigation subtask outputs.
  // subTaskOutputs['investigation'] is Record<subIndex, string>.
  const investigationOutputs = state.subTaskOutputs['investigation'] ?? {};
  const dimensionsInvestigated = Object.keys(investigationOutputs).length;

  // Learnings — search tools append structured insights here.
  const learnings = state.mutable.learnings;
  const learningsCount = Array.isArray(learnings) ? learnings.length : 0;

  // Warnings — three sources combined (matches buildResult warning aggregation).
  const stagnationWarnings = state.mutable._stagnationWarnings;
  const qualityWarnings = state.mutable._qualityWarnings;
  const evidenceErrors = state.mutable._evidenceErrors;
  const warningsCount =
    (Array.isArray(stagnationWarnings) ? stagnationWarnings.length : 0) +
    (Array.isArray(qualityWarnings) ? qualityWarnings.length : 0) +
    (Array.isArray(evidenceErrors) ? evidenceErrors.length : 0);

  // Sections — completed drafts vs total expected.
  // section-writing subtask outputs are keyed by sub-index (number → string).
  const writingOutputs = state.subTaskOutputs['section-writing'] ?? {};
  const sectionsCompleted = Object.keys(writingOutputs).length;
  // When dimensions are known, sections usually mirror them; fall back to 0 if unknown.
  const sectionsTotal = dimensionsDiscovered;

  return {
    evidenceCount,
    dimensionsDiscovered,
    dimensionsInvestigated,
    learningsCount,
    warningsCount,
    sectionsCompleted,
    sectionsTotal,
  };
}

function inferDirection(
  state: RunState,
  semantic: SemanticProgress,
): { hint: DirectionHint; description: string } {
  const stagnationWarnings = state.mutable._stagnationWarnings;
  const stagnationCount = Array.isArray(stagnationWarnings) ? stagnationWarnings.length : 0;

  // Stuck: stagnation detected — agent is repeating searches without finding new evidence.
  if (stagnationCount > 0) {
    return {
      hint: 'stuck',
      description:
        'Progress has stalled — the agent may be repeating similar searches without finding new evidence.',
    };
  }

  // Pivoting: many warnings suggest the direction may need adjustment.
  // Checked before exploring/narrowing so a warning-heavy early phase still flags pivot.
  if (semantic.warningsCount > 3) {
    return {
      hint: 'pivoting',
      description:
        'Several issues detected — the research direction may need adjustment.',
    };
  }

  // Exploring: evidence is being gathered but no dimension has been deep-dived yet.
  if (semantic.dimensionsInvestigated === 0 && semantic.evidenceCount > 0) {
    return {
      hint: 'exploring',
      description: 'Gathering initial evidence across the research landscape.',
    };
  }

  // Narrowing: investigation underway, some dimensions complete but not all.
  if (
    semantic.dimensionsInvestigated > 0 &&
    semantic.dimensionsInvestigated < semantic.dimensionsDiscovered
  ) {
    return {
      hint: 'narrowing',
      description: `Deep-diving into dimensions (${semantic.dimensionsInvestigated}/${semantic.dimensionsDiscovered}).`,
    };
  }

  // On track: default — investigation complete or no warning signs.
  return {
    hint: 'on_track',
    description: 'Research is progressing normally.',
  };
}
