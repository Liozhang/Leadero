/**
 * Grill card atoms — drives the overlay card with per-question textareas.
 *
 * Lifecycle:
 *   1. Backend pushes a batch via `notify("progress", { type: "grill_batch", questions })`.
 *   2. `useSessionManager` sets `grillCardStateAtom.active = true`.
 *   3. `<GrillCard>` renders one textarea per question.
 *   4. User fills answers and clicks "Submit" → `sendToBackend("grillAnswer", { answers })`.
 *   5. Backend either pushes the next batch (repeat) or ends (→ `grill_end` clears the card).
 */

import { atom } from "jotai";

/** A single question shown in the grill card. */
export interface GrillCardQuestion {
  /** Step ID from the question tree (e.g. "plan-q1"). */
  id: string;
  /** Display label (e.g. "Q1"). */
  label: string;
  /** The question text. */
  question: string;
  /** AI's recommended answer / attack direction. */
  recommendedAnswer: string;
}

/** State consumed by `<GrillCard>`. */
export interface GrillCardState {
  active: boolean;
  questions: GrillCardQuestion[];
  /** Zero-based batch index (0 = first batch, 1 = second, …). */
  batchIndex: number;
  sessionId: string;
}

/** Default (inactive) state. */
export const DEFAULT_GRILL_CARD_STATE: GrillCardState = {
  active: false,
  questions: [],
  batchIndex: 0,
  sessionId: "",
};

export const grillCardStateAtom = atom<GrillCardState>(DEFAULT_GRILL_CARD_STATE);

/** Write-only setter that merges partial updates. */
export const setGrillCardStateAtom = atom(
  null,
  (get, set, partial: Partial<GrillCardState>) => {
    set(grillCardStateAtom, { ...get(grillCardStateAtom), ...partial });
  },
);
