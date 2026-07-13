/**
 * Research atoms — Deep research workflow state and progress.
 */

import { atom } from 'jotai';
import type { ResearchProgressEvent, ResearchPhaseInfo } from '../../core/research/types';

/** Research workflow phases */
export type ResearchPhase = 'idle' | 'executing' | 'paused';

export interface ResearchState {
  phase: ResearchPhase;
  question?: string;
  sessionId?: string;
}

/** Bounded research progress summary — constant size regardless of event count */
export interface ResearchProgressSummary {
  /** Incremented on every event to trigger re-renders */
  version: number;
  /** Phase events seen so far (bounded: max ~15, deduplicated by name) */
  phaseEvents: Array<{ phase: ResearchPhaseInfo; detail: string }>;
  /** Latest detail text from non-phase events */
  latestDetail: string;
  /** Stage from last event: 'researching' | 'done' | 'error' */
  stage: string;
  /** Dimension titles from Phase 1 (available after Phase 1 completes) */
  dimensions: string[];
  /** Section titles from Phase 3 outline (available after Phase 3 completes) */
  sections: string[];
  /** Per-subtask durations (ms) — undefined if not yet completed */
  dimensionsDurations?: (number | undefined)[];
  sectionsDurations?: (number | undefined)[];
  /** Per-phase durations (ms), keyed by phase id — accumulated from
   *  'phase-complete' events. Used by phase cards to show "this phase
   *  took X". Last write wins (a re-run phase overwrites the prior value). */
  phaseDurations?: Record<string, number>;
  /** Approximate tool call count for current phase */
  toolCallCount: number;
}

/** Current research workflow state */
export const researchStateAtom = atom<ResearchState | null>(null);

/** Compacted research progress summary for display */
export const researchProgressAtom = atom<ResearchProgressSummary>({
  version: 0,
  phaseEvents: [],
  latestDetail: '',
  stage: '',
  dimensions: [],
  sections: [],
  toolCallCount: 0,
});
