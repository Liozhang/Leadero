/**
 * approval handlers — approval/continuation/steering resolution.
 *
 * Shared between SidebarBridge and ChatWindowBridge.
 */

import AgentEngine from '../../core/agent/AgentEngine';
import type { BridgeContext } from './BridgeContext';

/** Handle cancelExecution action */
export function handleCancelExecution(ctx: BridgeContext): void {
  AgentEngine.cancelExecution();
  // Centralized clear: resolves all pending approvals/continuations in AgentEngine
  AgentEngine.clearAllPending();
  ctx.setState({ steeringQueue: [] });
  ctx.notify('progress', { type: 'approval_resolved', sessionId: ctx.getState().sessionId });
  ctx.notify('progress', { type: 'continuation_resolved', sessionId: ctx.getState().sessionId });

  // Safety net: force-reset engine + UI if execution doesn't end naturally
  setTimeout(() => {
    const state = AgentEngine.getState();
    if (state.status !== 'idle') {
      // Force-reset the engine state so subsequent messages aren't blocked
      AgentEngine.forceReset();
      const bridgeState = ctx.getState();
      if (bridgeState.activeResearchSessionId) {
        const rsid = bridgeState.activeResearchSessionId;
        ctx.setState({ activeResearchSessionId: null });
        ctx.notify('progress', {
          type: 'research_paused',
          sessionId: bridgeState.sessionId,
          info: { sessionId: rsid },
        });
      } else {
        ctx.notify('progress', {
          type: 'execution_end',
          sessionId: ctx.getState().sessionId,
        });
      }
    }
  }, 200);
}

/** Handle approval action */
export async function handleApproval(ctx: BridgeContext, payload: any): Promise<void> {
  const { approvalId, decision } = payload;
  // Delegate to centralized AgentEngine state
  AgentEngine.resolveApproval(approvalId, decision || 'allow_once');
  ctx.notify('progress', { type: 'approval_resolved', sessionId: ctx.getState().sessionId });
}

/** Handle continuation action */
export async function handleContinuation(ctx: BridgeContext, payload: any): Promise<void> {
  const { continuationId, shouldContinue } = payload;
  // Delegate to centralized AgentEngine state
  AgentEngine.resolveContinuation(continuationId, !!shouldContinue);
  ctx.notify('progress', { type: 'continuation_resolved', sessionId: ctx.getState().sessionId });
}
