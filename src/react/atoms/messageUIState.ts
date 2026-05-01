/**
 * Global UI state for message components (thinking/tool expansion, etc.)
 *
 * Mirrors beaver-zotero's messageUIState.ts pattern:
 * - BooleanMap atoms for expand/collapse state (keyed by message/tool ID)
 * - Centralized reset when switching sessions
 * - State persists across re-renders but clears on session change
 */

import { atom } from 'jotai';

type BooleanMap = Record<string, boolean>;

/**
 * Thinking block expand/collapse state.
 * Key: message ID of the assistant message containing thinking.
 */
export const thinkingExpandedAtom = atom<BooleanMap>({});

/**
 * Tool call expand/collapse state.
 * Key: `${toolCallId}` (unique ID from timeline entry).
 */
export const toolExpandedAtom = atom<BooleanMap>({});

/**
 * Error display expand/collapse state.
 * Key: `error-${messageId}`.
 */
export const errorExpandedAtom = atom<BooleanMap>({});

/**
 * Reset all UI state — called when switching sessions.
 */
export const resetMessageUIStateAtom = atom(null, (_get, set) => {
  set(thinkingExpandedAtom, {});
  set(toolExpandedAtom, {});
  set(errorExpandedAtom, {});
});
