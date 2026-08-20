/**
 * research handlers — start/cancel/resume/delete research sessions.
 *
 * Shared between SidebarBridge and ChatWindowBridge.
 */

import type { BridgeContext } from "./BridgeContext";
import { getString } from "../../utils/locale";
import { truncate } from "../../utils/truncate";
import { agentEvents, STREAM_EVENTS } from "../../core/agent/AgentEventBus";

/** Forward low-level agent stream events to the frontend as research_progress.
 *
 * The pipeline emits PipelineProgressEvents for phase-level state, but the
 * frontend also needs real-time tool-call logs and reasoning deltas for
 * whitebox transparency. These are emitted by AgentEventBus at the
 * AgentExecutionLoop / toolExecutor layer; this helper bridges them into
 * the same research_progress channel the pipeline already uses. */
function setupAgentEventForwarding(
  ctx: BridgeContext,
  chatSessionId: string,
): () => void {
  const notify = (info: any) => {
    ctx.notify("progress", {
      type: "research_progress",
      sessionId: chatSessionId,
      info,
    });
  };

  const handlers: Record<string, (data: any) => void> = {
    [STREAM_EVENTS.TOOL_START]: (data) => {
      if (data.sessionId !== chatSessionId) return;
      notify({
        type: "tool_start",
        toolCallId: data.toolCallId,
        toolName: data.toolName,
        arguments: data.arguments,
      });
    },
    [STREAM_EVENTS.TOOL_END]: (data) => {
      if (data.sessionId !== chatSessionId) return;
      notify({
        type: "tool_end",
        toolCallId: data.toolCallId,
        toolName: data.toolName,
        result: data.result,
        isError: data.isError,
        duration: data.duration,
      });
    },
    [STREAM_EVENTS.REASONING_DELTA]: (data) => {
      if (data.sessionId !== chatSessionId) return;
      notify({
        type: "reasoning_delta",
        messageId: data.messageId,
        delta: data.delta,
      });
    },
    [STREAM_EVENTS.INTERRUPT_REQUEST]: (data) => {
      if (data.sessionId !== chatSessionId) return;
      notify({
        type: "interrupt_request",
        interruptId: data.interruptId,
        sessionId: data.sessionId,
        iteration: data.iteration,
        toolCalls: data.toolCalls,
        reason: data.reason,
        timestamp: data.timestamp,
      });
    },
    [STREAM_EVENTS.USER_INTERVENTION]: (data) => {
      if (data.sessionId !== chatSessionId) return;
      notify({
        type: "user_intervention",
        ...data,
      });
    },
    [STREAM_EVENTS.PATH_EVALUATED]: (data) => {
      if (data.sessionId !== chatSessionId) return;
      notify({
        type: "path_evaluated",
        sessionId: data.sessionId,
        iteration: data.iteration,
        chosen: data.chosen,
        rejected: data.rejected,
        reason: data.reason,
      });
    },
  };

  for (const [event, handler] of Object.entries(handlers)) {
    agentEvents.on(event, handler);
  }

  return () => {
    for (const event of Object.keys(handlers)) {
      agentEvents.off(event, handlers[event]);
    }
  };
}

/** Handle researchStart action */
export async function handleResearchStart(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { config, sessionId: sid } = payload || {};
  const api = ctx.getApi();
  if (!api) return;

  if (sid && sid !== ctx.getState().sessionId) {
    ctx.setState({ sessionId: sid });
  }

  const sessionId = ctx.getState().sessionId;

  try {
    await ctx.ensureSessionPersisted();
    ctx.notify("progress", { type: "execution_start", sessionId });

    const cleanupAgentEvents = setupAgentEventForwarding(ctx, sessionId);

    try {
      const result = await api.research.start(config, (event: any) => {
        if (event?.sessionId && !ctx.getState().activeResearchSessionId) {
          ctx.setState({ activeResearchSessionId: event.sessionId });
        }
        ctx.notify("progress", {
          type: "research_progress",
          sessionId,
          info: event,
        });
      });

      if (result?.sessionId && !ctx.getState().activeResearchSessionId) {
        ctx.setState({ activeResearchSessionId: result.sessionId });
      }

      if (result?.rejected) {
        ctx.setState({ activeResearchSessionId: null });
        ctx.notify("progress", {
          type: "error",
          sessionId,
          error: getString("research-already-running"),
        });
        ctx.notify("progress", { type: "execution_end", sessionId });
        return;
      }

      if (result?.paused || result?.cancelled) {
        const rsid = result.sessionId;
        ctx.setState({ activeResearchSessionId: null });
        ctx.notify("progress", {
          type: "research_paused",
          sessionId,
          info: { sessionId: rsid },
        });
        return;
      }

      if (result?.report?.fullContent) {
        const summary =
          result.report.summary || truncate(result.report.fullContent, 500);
        await api.chat.addMessage(
          sessionId,
          ctx.getState().soulId,
          "assistant",
          summary,
        );
      }
      if (result?.phaseStateLost) {
        await api.chat.addSystemMessage(getString("research-phase-lost"));
      }

      ctx.setState({ activeResearchSessionId: null });
      ctx.notify("progress", { type: "execution_end", sessionId });
    } finally {
      cleanupAgentEvents();
    }
  } catch (err: any) {
    if (err?.message?.includes("abort") || err?.message?.includes("cancel")) {
      const activeRsid = ctx.getState().activeResearchSessionId;
      if (activeRsid) {
        ctx.setState({ activeResearchSessionId: null });
        ctx.notify("progress", {
          type: "research_paused",
          sessionId,
          info: { sessionId: activeRsid },
        });
      } else {
        ctx.setState({ activeResearchSessionId: null });
        ctx.notify("progress", { type: "execution_end", sessionId });
      }
      return;
    }
    // 真实错误必须透出给用户（CLAUDE.md: 失败必须有可见反馈）。
    // 之前因 activeResearchSessionId 存在就把失败伪装成 research_paused，
    // 导致 response.headers / provider 错误等被显示为"暂停"，用户毫无感知。
    ctx.notify("progress", { type: "error", sessionId, error: err.message });
    ctx.setState({ activeResearchSessionId: null });
  }
}

/** Handle researchCancel action */
export function handleResearchCancel(ctx: BridgeContext): void {
  const api = ctx.getApi();
  if (!api) return;
  const researchSessionId = ctx.getState().activeResearchSessionId;
  api.research.cancel(researchSessionId ?? undefined);
  // Do NOT clear activeResearchSessionId here. The orchestrator returns
  // { cancelled: true } which is handled by handleResearchStart's
  // result?.cancelled check below, where research_paused is emitted
  // and activeResearchSessionId is cleared after the orchestrator settles.
}

/** Handle resumeResearch action */
export async function handleResumeResearch(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { sessionId: researchSessionId, chatSessionId } = payload || {};
  const api = ctx.getApi();
  if (!api) return;

  if (chatSessionId && chatSessionId !== ctx.getState().sessionId) {
    ctx.setState({ sessionId: chatSessionId });
  }

    const sessionId = ctx.getState().sessionId;

    try {
      await ctx.ensureSessionPersisted();
      ctx.notify("progress", { type: "execution_start", sessionId });
      ctx.setState({ activeResearchSessionId: researchSessionId });

      const cleanupAgentEvents = setupAgentEventForwarding(ctx, sessionId);

      try {
        const result = await api.research.resume(
          researchSessionId,
          (event: any) => {
            ctx.notify("progress", {
              type: "research_progress",
              sessionId,
              info: event,
            });
          },
        );

        if (result?.rejected) {
          ctx.setState({ activeResearchSessionId: null });
          ctx.notify("progress", {
            type: "error",
            sessionId,
            error: getString("research-already-running"),
          });
          ctx.notify("progress", { type: "execution_end", sessionId });
          return;
        }

        if (result?.paused || result?.cancelled) {
          ctx.setState({ activeResearchSessionId: null });
          ctx.notify("progress", {
            type: "research_paused",
            sessionId,
            info: { sessionId: researchSessionId },
          });
          return;
        }

        if (result?.report?.fullContent) {
          const summary =
            result.report.summary || truncate(result.report.fullContent, 500);
          await api.chat.addMessage(
            sessionId,
            ctx.getState().soulId,
            "assistant",
            summary,
          );
        }
        if (result?.phaseStateLost) {
          await ctx.addSystemMessage(getString("research-phase-lost"));
        }

        ctx.setState({ activeResearchSessionId: null });
        ctx.notify("progress", { type: "execution_end", sessionId });
      } finally {
        cleanupAgentEvents();
      }
  } catch (err: any) {
    if (err?.message?.includes("abort") || err?.message?.includes("cancel")) {
      ctx.setState({ activeResearchSessionId: null });
      ctx.notify("progress", {
        type: "research_paused",
        sessionId,
        info: { sessionId: researchSessionId },
      });
      return;
    }
    ctx.notify("progress", {
      type: "error",
      sessionId,
      error: getString("chat-error-research-resume", {
        args: { error: err.message },
      }),
    });
    ctx.setState({ activeResearchSessionId: null });
  }
}

/** Handle deleteResearchSession action */
export async function handleDeleteResearchSession(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { sessionId } = payload || {};
  const api = ctx.getApi();
  if (!api?.research?.deleteSession) return;
  await api.research.deleteSession(sessionId);
}

/** Handle resolveInterrupt action — user responded to a tool-call interrupt. */
export function handleInterruptDecision(
  ctx: BridgeContext,
  payload: any,
): void {
  const { interruptId, decision } = payload || {};
  const api = ctx.getApi();
  api?.research?.resolveInterrupt?.(interruptId, decision);
}

/** Handle listSessionCheckpoints action — returns checkpoints for Time-Travel UI. */
export async function handleListCheckpoints(
  ctx: BridgeContext,
  payload: any,
): Promise<any> {
  const { sessionId } = payload || {};
  if (!sessionId) return [];
  const { listSessionCheckpoints } = await import("../../core/pipeline/PipelinePersistence");
  const checkpoints = await listSessionCheckpoints(sessionId);
  return checkpoints.map((cp: {
    phaseIndex: number;
    subIndex: number;
    savedAt: number;
    phaseOutputsKeys: string[];
  }) => ({
    phaseIndex: cp.phaseIndex,
    subIndex: cp.subIndex,
    savedAt: cp.savedAt,
    phaseOutputsKeys: cp.phaseOutputsKeys,
  }));
}

/** Handle loadInterventions action — returns persisted user interventions for Audit Log UI. */
export async function handleLoadInterventions(
  ctx: BridgeContext,
  payload: any,
): Promise<any> {
  const { sessionId } = payload || {};
  if (!sessionId) return [];
  const { AgentInterruptManager } = await import("../../core/agent/AgentInterruptManager");
  return AgentInterruptManager.getInstance().loadInterventions(sessionId);
}
