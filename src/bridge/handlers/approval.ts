/**
 * approval handlers — approval/continuation/steering resolution.
 *
 * Shared between SidebarBridge and ChatWindowBridge.
 */

import agentEngineFactory from "../../core/agent/AgentEngineFactory";
import type { BridgeContext } from "./BridgeContext";

/** Handle cancelExecution action */
export function handleCancelExecution(ctx: BridgeContext): void {
  const sid = ctx.getState().sessionId;
  // Route to the per-session factory instance that is actually executing.
  // The old code called AgentEngine (singleton default export), whose
  // cancelToken/streamingProvider are unrelated to the running factory instance.
  const cancelled = agentEngineFactory.cancelSession(sid);
  if (!cancelled) {
    // Fallback: sid has no engine instance — cancel everything to be safe.
    agentEngineFactory.cancelAll();
  }
  ctx.setState({ steeringQueue: [] });
  ctx.notify("progress", { type: "approval_resolved", sessionId: sid });
  ctx.notify("progress", { type: "continuation_resolved", sessionId: sid });

  // Safety net: force-reset engine + UI if execution doesn't end naturally
  setTimeout(() => {
    const engine = agentEngineFactory.get(sid);
    if (engine && engine.getState().status !== "idle") {
      // Force-reset the engine state so subsequent messages aren't blocked
      engine.forceReset();
      const bridgeState = ctx.getState();
      if (bridgeState.activeResearchSessionId) {
        const rsid = bridgeState.activeResearchSessionId;
        ctx.setState({ activeResearchSessionId: null });
        ctx.notify("progress", {
          type: "research_paused",
          sessionId: bridgeState.sessionId,
          info: { sessionId: rsid },
        });
      } else {
        ctx.notify("progress", {
          type: "execution_end",
          sessionId: ctx.getState().sessionId,
        });
      }
    }
  }, 200);
}

/** Handle approval action */
export async function handleApproval(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { approvalId, decision, sessionId } = payload || {};
  // Delegate to the per-session engine that owns the pending approval.
  // Prefer the sessionId carried in the payload so cross-session / sub-agent
  // approvals resolve against the correct engine instance.
  const targetSessionId = sessionId || ctx.getState().sessionId;
  const engine = agentEngineFactory.get(targetSessionId);
  engine?.resolveApproval(approvalId, decision || "allow_once");
  ctx.notify("progress", {
    type: "approval_resolved",
    sessionId: targetSessionId,
  });
}

/** Handle continuation action */
export async function handleContinuation(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { continuationId, shouldContinue } = payload || {};
  // Delegate to the per-session engine that owns the pending continuation
  const engine = agentEngineFactory.get(ctx.getState().sessionId);
  engine?.resolveContinuation(continuationId, !!shouldContinue);
  ctx.notify("progress", {
    type: "continuation_resolved",
    sessionId: ctx.getState().sessionId,
  });
}
