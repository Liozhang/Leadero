/**
 * Agent execution atoms — Mode, approval, review cards, status bar.
 */

import { atom } from 'jotai';

/** Chat/Agent mode toggle */
export const chatModeAtom = atom<'chat' | 'agent'>('agent');

/** Derived execution state: idle → thinking → executing → approving → error */
export const executionStateAtom = atom<'idle' | 'thinking' | 'executing' | 'approving' | 'error'>('idle');

/** Zotero item IDs attached to the current message being composed */
export const activeItemIdsAtom = atom<number[]>([]);

/** Approval card state (Promise-based modal) */
export type ApprovalDecision = 'block' | 'allow_once' | 'allow_session';

export interface ApprovalState {
  active: boolean;
  skillId: string;
  argsSummary: string;
  resolver: ((decision: ApprovalDecision) => void) | null;
  approvalId: string;
}
export const approvalStateAtom = atom<ApprovalState>({
  active: false,
  skillId: '',
  argsSummary: '',
  resolver: null,
  approvalId: '',
});

/** Default approval state — used to reset after user decision */
export const DEFAULT_APPROVAL_STATE: ApprovalState = {
  active: false,
  skillId: '',
  argsSummary: '',
  resolver: null,
  approvalId: '',
};

/** Write-only: set approval state */
export const setApprovalStateAtom = atom(
  null,
  (get, set, state: Partial<ApprovalState>) => {
    set(approvalStateAtom, { ...get(approvalStateAtom), ...state });
  },
);

/** Continuation card state (iteration limit reached) */
export interface ContinuationState {
  active: boolean;
  iterations: number;
  resolver: ((shouldContinue: boolean) => void) | null;
  continuationId: string;
}
export const continuationStateAtom = atom<ContinuationState>({
  active: false,
  iterations: 0,
  resolver: null,
  continuationId: '',
});

/** Default continuation state — used to reset after user decision */
export const DEFAULT_CONTINUATION_STATE: ContinuationState = {
  active: false,
  iterations: 0,
  resolver: null,
  continuationId: '',
};

/** Literature search review card state */
export interface ArticleResult {
  title?: string;
  authors?: string;
  year?: string;
  source?: string;
  doi?: string;
  citedBy?: number;
  abstract?: string;
  url?: string;
}

export interface ReviewCardState {
  visible: boolean;
  articles: ArticleResult[];
  selectedIndices: Set<number>;
}
export const reviewCardStateAtom = atom<ReviewCardState | null>(null);

/** Tool progress badges in status bar */
export interface ToolBadge {
  status: 'running' | 'complete' | 'failed';
  detail: string;
}
export const toolProgressAtom = atom<Map<string, ToolBadge>>(new Map());

/** Status bar display data */
export interface StatusBarInfo {
  modelName: string;
  totalTokens: number;
  costStr: string;
}
export const statusBarAtom = atom<StatusBarInfo>({
  modelName: '',
  totalTokens: 0,
  costStr: '',
});
