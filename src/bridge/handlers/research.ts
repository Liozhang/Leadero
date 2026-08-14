/**
 * research handlers — start/cancel/resume/delete research sessions.
 *
 * Shared between SidebarBridge and ChatWindowBridge.
 */

import type { BridgeContext } from "./BridgeContext";
import { getString } from "../../utils/locale";
import { truncate } from "../../utils/truncate";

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
      await ctx.addSystemMessage(getString("research-phase-lost"));
    }

    ctx.setState({ activeResearchSessionId: null });
    ctx.notify("progress", { type: "execution_end", sessionId });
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
