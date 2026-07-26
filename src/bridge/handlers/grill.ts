/**
 * grill handlers — start an interview / alignment / red-team session.
 *
 * Entrypoints:
 * - `grillStart`: begin a new grill session in the current chat.
 *
 * This module is intentionally a thin skeleton: the heavy interview logic
 * lives in the question tree configs (`src/core/grill/questionTrees.ts`)
 * and will be driven by follow-up `sendMessage` routing once the session
 * state is wired up in Phase 2.
 */

import type { BridgeContext } from "./BridgeContext";
import { getString } from "../../utils/locale";
import type { FluentMessageId } from "../../../typings/i10n";
import { getTreeByMode } from "../../core/grill/questionTrees";

export interface GrillPayload {
  topic?: string;
  mode?: "plan" | "agent" | "research" | "product";
  sessionId?: string;
}

/** Current grill session shape stored in bridge state (minimal for now). */
export interface GrillSessionState {
  active: boolean;
  mode: GrillPayload["mode"] | null;
  topic: string;
  stepIndex: number;
  answers: Record<string, string>;
  startedAt: number;
}

const GRILL_STATE_KEY = "activeGrillSession";

function getGrillState(ctx: BridgeContext): GrillSessionState | null {
  return (ctx.getState() as any)?.[GRILL_STATE_KEY] ?? null;
}

function setGrillState(ctx: BridgeContext, state: GrillSessionState): void {
  ctx.setState({ ...ctx.getState(), [GRILL_STATE_KEY]: state } as any);
}

function clearGrillState(ctx: BridgeContext): void {
  const prev = { ...ctx.getState() };
  delete (prev as any)[GRILL_STATE_KEY];
  ctx.setState(prev);
}

/** Handle grillStart action */
export async function handleGrillStart(
  ctx: BridgeContext,
  payload: GrillPayload,
): Promise<void> {
  const api = ctx.getApi();
  if (!api) return;

  const sessionId = ctx.getState().sessionId;
  const mode = payload.mode ?? "plan";
  const topic = payload.topic ?? "untitled plan";

  // Basic guard: if a grill session is already running, surface it.
  const existing = getGrillState(ctx);
  if (existing?.active) {
    await api.chat.addMessage(
      sessionId,
      ctx.getState().soulId,
      "system",
      getString("grill-already-running" as FluentMessageId) || "A grill session is already running. Finish or cancel it before starting a new one.",
    );
    return;
  }

  const tree = getTreeByMode(mode);
  if (!tree) {
    await api.chat.addMessage(sessionId, ctx.getState().soulId, "system", getString("grill-no-tree" as FluentMessageId) || `No question tree found for mode: ${mode}`);
    clearGrillState(ctx);
    return;
  }

  const state: GrillSessionState = {
    active: true,
    mode,
    topic,
    stepIndex: 0,
    answers: {},
    startedAt: Date.now(),
  };
  setGrillState(ctx, state);

  await ctx.ensureSessionPersisted();

  const intro =
    mode === "agent"
      ? getString("grill-intro-agent" as FluentMessageId) || "I'll interrogate the current agent/output for weak assumptions and risks. One question at a time."
      : getString("grill-intro-plan" as FluentMessageId) || "I'll stress-test this plan. One question at a time.";

  await api.chat.addMessage(sessionId, ctx.getState().soulId, "system", `Grill mode: ${mode}\nTopic: ${topic}\n\n${intro}`);

  const first = tree.steps[0];
  if (first) {
    const questionText = `Q1: ${first.question}\n\nRecommended answer: ${first.recommendedAnswer}`;
    await api.chat.addMessage(sessionId, ctx.getState().soulId, "assistant", questionText);
    ctx.notify("progress", { type: "grill_question", sessionId, step: 1, mode, topic });
  }
}

/** End the current grill session and emit a summary placeholder. */
export async function handleGrillEnd(ctx: BridgeContext): Promise<void> {
  const api = ctx.getApi();
  if (!api) return;
  const sessionId = ctx.getState().sessionId;
  const state = getGrillState(ctx);

  if (!state?.active) {
    await api.chat.addMessage(sessionId, ctx.getState().soulId, "system", getString("grill-no-active-session" as FluentMessageId) || "No active grill session.");
    return;
  }

  await api.chat.addMessage(
    sessionId,
    ctx.getState().soulId,
    "assistant",
    getString("grill-summary-placeholder" as FluentMessageId) || "Grill session ended. Summary generation is not implemented in this skeleton.",
  );

  clearGrillState(ctx);
  ctx.notify("progress", { type: "grill_end", sessionId });
}
