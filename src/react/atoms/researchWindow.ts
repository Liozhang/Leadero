/**
 * researchWindow.ts — Atoms for the Deep Research standalone window.
 * Separate from chat's research atoms to avoid polluting chat state.
 */

import { atom } from 'jotai';
import type { ResearchProgressSummary } from './research';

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

/** Current dashboard view */
export const researchDashViewAtom = atom<ResearchDashView>('empty');

/** Filter tab */
export const researchDashFilterAtom = atom<ResearchDashFilter>('all');

/** Selected session ID */
export const researchDashSelectedAtom = atom<string | null>(null);

/** All sessions */
export const researchDashSessionsAtom = atom<ResearchSessionSummary[]>([]);

/** Active research progress (separate from chat's) */
export const researchDashProgressAtom = atom<ResearchProgressSummary>({
  version: 0,
  phaseEvents: [],
  latestDetail: '',
  stage: '',
  dimensions: [],
  sections: [],
  toolCallCount: 0,
});

/** Completed report data */
export const researchDashReportAtom = atom<{ sessionId: string; report: any } | null>(null);

/** Loading state */
export const researchDashLoadingAtom = atom<boolean>(false);
