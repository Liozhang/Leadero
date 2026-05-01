/**
 * Research atoms — Deep research workflow state and progress.
 */

import { atom } from 'jotai';
import type { ResearchProgressEvent } from '../../core/research/types';

/** Research workflow phases */
export type ResearchPhase = 'idle' | 'awaiting-answer' | 'confirming' | 'executing' | 'paused';

export interface ResearchState {
  phase: ResearchPhase;
  question?: string;
  sessionId?: string;
}

/** Current research workflow state */
export const researchStateAtom = atom<ResearchState | null>(null);

/** Research progress events for display */
export const researchProgressAtom = atom<ResearchProgressEvent[]>([]);

/** Version counter to discard stale mermaid renders */
export const graphRenderVersionAtom = atom<number>(0);
