/**
 * grill handlers — start an interview / alignment / red-team session.
 *
 * Entrypoints:
 * - `grillStart`: begin a new grill session — pushes the first batch of
 *   questions (default 3 per batch).
 * - `grillAnswer`: parse the user's reply into multiple answers, record them,
 *   and push the next batch (or auto-generate a summary if done).
 * - `grillEnd`: end the session and emit a structured Q&A summary.
 *
 * The heavy question-tree configs live in `src/core/grill/questionTrees.ts`.
 */

import type { BridgeContext } from "./BridgeContext";
import { getString } from "../../utils/locale";
import type { FluentMessageId } from "../../../typings/i10n";
import { getTreeByMode, GRILL_BATCH_SIZE } from "../../core/grill/questionTrees";

export interface GrillPayload {
  topic?: string;
  mode?: "plan" | "agent" | "research" | "product";
  sessionId?: string;
}

/** Current grill session shape stored in bridge state. */
export interface GrillSessionState {
  active: boolean;
  mode: GrillPayload["mode"] | null;
  topic: string;
  stepIndex: number;
  answers: Record<string, string>;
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

/** Format a Q&A summary from the completed grill session. */
function buildSummary(state: GrillSessionState, tree: ReturnType<typeof getTreeByMode>): string {
  if (!tree) return `Grill session complete.\nTopic: ${state.topic}\nMode: ${state.mode}`;

  const lines: string[] = [
    `## Grill session summary`,
    ``,
    `**Topic:** ${state.topic}`,
    `**Mode:** ${state.mode}`,
    ``,
    `---`,
    ``,
  ];

  for (const step of tree.steps) {
    const answer = state.answers[step.id] ?? "(no answer)";
    lines.push(`**Q:** ${step.question}`);
    lines.push(`**A:** ${answer}`);
    if (step.recommendedAnswer) {
      lines.push(`*Recommended:* ${step.recommendedAnswer}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

/** Handle grillStart action */
export async function handleGrillStart(
  ctx: BridgeContext,
  payload: GrillPayload,
): Promise<void> {
  const api = ctx.getApi();
  if (!api) return;

  const sessionId = ctx.getState().sessionId ?? '';
  const mode = payload.mode ?? "plan";
  const topic = payload.topic ?? "untitled plan";

  // Basic guard: if a grill session is already running, surface it.
  const existing = getGrillState(ctx);
  if (existing?.active) {
    await api.chat.addMessage(
      sessionId,
      ctx.getState().soulId ?? '',
      "system",
      getString("grill-already-running" as FluentMessageId) || "A grill session is already running. Finish or cancel it before starting a new one.",
    );
    return;
  }

  const tree = getTreeByMode(mode);
  if (!tree) {
    await api.chat.addMessage(sessionId, ctx.getState().soulId ?? '', "system", getString("grill-no-tree" as FluentMessageId) || `No question tree found for mode: ${mode}`);
    clearGrillState(ctx);
    return;
  }

  const state: GrillSessionState = {
    active: true,
    mode,
    topic,
    stepIndex: 0,
    answers: {},
  };
  setGrillState(ctx, state);

  await ctx.ensureSessionPersisted();

  const intro =
    mode === "agent"
      ? getString("grill-intro-agent" as FluentMessageId) || `I'll interrogate the current agent/output for weak assumptions and risks. Questions arrive in batches — answer them all in one card.`
      : getString("grill-intro-plan" as FluentMessageId) || `I'll stress-test this plan. Questions arrive in batches — answer them all in one card.`;

  await api.chat.addMessage(sessionId, ctx.getState().soulId ?? '', "system", `Grill mode: ${mode}\nTopic: ${topic}\n\n${intro}`);

  // Push the first batch of questions via structured progress event.
  pushBatch(ctx, tree, 0, sessionId, state.mode ?? mode, topic);
}

/**
 * Notify the frontend to render a batch of questions in the overlay card.
 * Extracted to avoid duplicating the slice/map logic between start and answer.
 */
function pushBatch(
  ctx: BridgeContext,
  tree: ReturnType<typeof getTreeByMode>,
  startIndex: number,
  sessionId: string,
  mode: string,
  topic: string,
): void {
  if (!tree) return;
  const batchSize = Math.min(GRILL_BATCH_SIZE, tree.steps.length - startIndex);
  if (batchSize <= 0) return;

  const questions = tree.steps
    .slice(startIndex, startIndex + batchSize)
    .map((step, i) => ({
      id: step.id,
      label: `Q${startIndex + i + 1}`,
      question: step.question,
      recommendedAnswer: step.recommendedAnswer,
    }));

  const batchIndex = Math.floor(startIndex / GRILL_BATCH_SIZE);
  ctx.notify("progress", {
    type: "grill_batch",
    sessionId,
    questions,
    batchIndex,
    mode,
    topic,
  });
}

/** Record the user's batch answers and push the next batch (or end). */
export async function handleGrillAnswer(
  ctx: BridgeContext,
  payload: { answers: string[] },
): Promise<void> {
  const api = ctx.getApi();
  if (!api) return;

  const sessionId = ctx.getState().sessionId ?? '';
  const state = getGrillState(ctx);
  if (!state?.active) {
    ctx.notify("progress", { type: "grill_end", sessionId });
    await api.chat.addMessage(sessionId, ctx.getState().soulId ?? '', "system", getString("grill-no-active-session" as FluentMessageId) || "No active grill session.");
    return;
  }

  const tree = state.mode ? getTreeByMode(state.mode) : undefined;
  if (!tree) {
    clearGrillState(ctx);
    ctx.notify("progress", { type: "grill_end", sessionId });
    await api.chat.addMessage(sessionId, ctx.getState().soulId ?? '', "system", getString("grill-no-tree" as FluentMessageId) || `No question tree found for mode: ${state.mode}`);
    return;
  }

  // Determine how many questions are in the current batch.
  const remaining = tree.steps.length - state.stepIndex;
  if (remaining <= 0) {
    await handleGrillEnd(ctx);
    return;
  }
  const batchSize = Math.min(GRILL_BATCH_SIZE, remaining);

  // Persist answers — each array index maps directly to its question (no parsing).
  const updatedAnswers = { ...state.answers };
  for (let i = 0; i < batchSize; i++) {
    const step = tree.steps[state.stepIndex + i];
    if (step) {
      updatedAnswers[step.id] = payload.answers?.[i]?.trim() ?? "";
    }
  }
  const nextIndex = state.stepIndex + batchSize;
  setGrillState(ctx, { ...state, answers: updatedAnswers, stepIndex: nextIndex });

  // If no questions remain, auto-generate summary and end.
  if (nextIndex >= tree.steps.length) {
    await handleGrillEnd(ctx);
    return;
  }

  // Push the next batch of questions.
  pushBatch(ctx, tree, nextIndex, sessionId, state.mode ?? '', state.topic);
}

/** End the current grill session and emit a structured Q&A summary. */
export async function handleGrillEnd(ctx: BridgeContext): Promise<void> {
  const api = ctx.getApi();
  if (!api) return;
  const sessionId = ctx.getState().sessionId ?? '';
  const state = getGrillState(ctx);

  if (!state?.active) {
    await api.chat.addMessage(sessionId, ctx.getState().soulId ?? '', "system", getString("grill-no-active-session" as FluentMessageId) || "No active grill session.");
    return;
  }

  const tree = state.mode ? getTreeByMode(state.mode) : undefined;
  if (!tree) {
    await api.chat.addMessage(sessionId, ctx.getState().soulId ?? '', "system", getString("grill-no-tree" as FluentMessageId) || `No question tree found for mode: ${state.mode}`);
    clearGrillState(ctx);
    return;
  }

  const summary = buildSummary(state, tree);
  await api.chat.addMessage(sessionId, ctx.getState().soulId ?? '', "assistant", summary);

  clearGrillState(ctx);
  ctx.notify("progress", { type: "grill_end", sessionId });
}
