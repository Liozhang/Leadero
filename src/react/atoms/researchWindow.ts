/**
 * researchWindow.ts — Atoms for the Deep Research standalone window.
 * Separate from chat's research atoms to avoid polluting chat state.
 */

/** Dashboard view modes */
export type ResearchDashView = 'empty' | 'new' | 'active' | 'completed';

/** Filter tabs for task list */
export type ResearchDashFilter = 'all' | 'running' | 'paused' | 'completed';

/** Research session summary (from orchestrator.listSessions) */
export interface ResearchSessionSummary {
  id: string;
  question: string;
  status: string;
  createdAt: number;
  updatedAt?: number;
  currentPhaseIndex?: number;
  report?: any;
  error?: string;
}

