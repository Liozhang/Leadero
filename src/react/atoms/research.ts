/**
 * Research atoms — Deep research workflow state and progress.
 */

import { atom } from 'jotai';
import type { ResearchPhaseInfo } from '../../core/research/types';
import type { InterruptRequest, InterruptDecision } from '../../core/agent/AgentInterruptManager';
import type { AIUsage } from '../../types/ai';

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
  /** Latest token usage snapshot from phase/subtask completion (Phase 3 whitebox cost) */
  usage?: AIUsage;
  /** Live reasoning stream text (capped at 8000 chars to prevent memory leaks) */
  reasoningText?: string;
  /** Currently running tool (real-time indicator from tool_start events) */
  latestToolRunning?: { toolCallId: string; toolName: string };
  /** Most recently completed tool with duration (from tool_end events) */
  lastCompletedTool?: {
    toolCallId: string;
    toolName: string;
    success: boolean;
    duration?: number;
  };
  /** Latest alternative path evaluation (from PATH_EVALUATED events) */
  latestAlternativePath?: {
    iteration: number;
    chosen: Array<{ id: string; name: string; arguments: string }>;
    rejected: Array<{ id: string; name: string; arguments: string; reason: string }>;
    reason: string;
  };
}

/** Accumulated token usage for the entire research session (Phase 3 whitebox cost isolation) */
export interface ResearchUsageAccumulator {
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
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

/** Accumulated token usage for the active research session */
export const researchUsageAtom = atom<ResearchUsageAccumulator>({
  promptTokens: 0,
  completionTokens: 0,
  reasoningTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  totalTokens: 0,
});

/** Pending tool-call interrupt request.
 *
 * When non-null, the frontend should show an interrupt banner with Approve/Reject
 * buttons. The `interruptId` is the stable key to pass back to
 * `leaderoAPI.research.resolveInterrupt`. */
export type PendingInterrupt = InterruptRequest;

export const interruptRequestAtom = atom<PendingInterrupt | null>(null);

/** User intervention log (Phase 5 whitebox audit trail).
 *
 * Each entry records a user decision during an interrupt: approve/reject,
 * timestamp, and the tool calls it affected. Displayed in the whitebox
 * timeline so users can see "I blocked X at T". */
export interface UserIntervention {
  type: 'interrupt_approve' | 'interrupt_reject' | 'interrupt_respond';
  sessionId: string;
  timestamp: number;
  detail: string;
  toolCallIds: string[];
  interruptId: string;
  decision: InterruptDecision;
}

export const userInterventionsAtom = atom<UserIntervention[]>([]);
