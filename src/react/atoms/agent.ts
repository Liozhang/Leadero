/**
 * Agent execution atoms — Mode, approval, review cards, status bar.
 */

import { atom } from 'jotai';

/** Derived execution state: idle → thinking → executing → approving → error */
export const executionStateAtom = atom<'idle' | 'thinking' | 'executing' | 'approving' | 'error'>('idle');

/**
 * Bypass mode active flag — set on execution_start by reading
 * security.bypassMode pref, cleared on execution_end.
 * Drives the warning chip near the chat input.
 */
export const bypassModeActiveAtom = atom<boolean>(false);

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

/** Literature search review card state.
 *
 * `authors` may arrive as either a pre-split array (`["Liao, Z.", "Smith"]`)
 * or a delimiter-joined string (`"Liao, Z.; Smith"`) depending on the upstream
 * tool — `EvidenceStore.ts:864-866` already defends against both shapes, and
 * `formatAuthors` accepts `unknown`. Consumers that need a string[] should
 * normalize via `Array.isArray(a) ? a : String(a).split(/[,;]/)`. */
export interface ArticleResult {
  title?: string;
  authors?: string | string[];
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
  /** Context usage warning (e.g. "context nearly full, consider /compact") */
  contextWarning?: string;
}
export const statusBarAtom = atom<StatusBarInfo>({
  modelName: '',
  totalTokens: 0,
});

/** Undo stack state — depth and latest description, updated by progress events */
export interface UndoState {
  depth: number;
  description: string | null; // null = no undo available
}
export const undoStateAtom = atom<UndoState>({
  depth: 0,
  description: null,
});
