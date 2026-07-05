/**
 * session handlers — load/delete/update title/export/edit message.
 *
 * Shared between SidebarBridge and ChatWindowBridge.
 */

import AgentEngine from '../../core/agent/AgentEngine';
import PermissionManager from '../../core/security/PermissionManager';
import type { ChatMessage } from '../../types/chat';
import type { BridgeContext } from './BridgeContext';
import { compactSession } from '../../core/agent/ConversationCompactor';
import { getString } from '../../utils/locale';

/** Handle loadSession action */
export async function handleLoadSession(ctx: BridgeContext, payload: any): Promise<void> {
  const { sessionId: sid, soulId: newSoulId } = payload;

  // Cancel any in-flight execution before switching session
  const state = AgentEngine.getState();
  if (state.status !== 'idle') {
    AgentEngine.cancelExecution();
  }

  if (sid) {
    ctx.setState({ sessionId: sid, sessionPersisted: true, activeResearchSessionId: null });
    PermissionManager.clearSessionCache(sid);
    ctx.notify('progress', { type: 'session_changed', sessionId: sid });

    // Clear PDF section tree cache — new session may target a different paper
    try {
      const { default: sectionTreeCache } = await import('../../core/pdf/SectionTreeCache');
      sectionTreeCache.clear();
    } catch { /* cache clear is best-effort */ }
  }
  if (newSoulId) {
    ctx.setState({ soulId: newSoulId });
  }
}

/** Handle deleteSession action */
export async function handleDeleteSession(ctx: BridgeContext, payload: any): Promise<void> {
  const api = ctx.getApi();
  if (!api) return;
  await api.chat.deleteSession(payload?.sessionId);
}

/** Handle updateTitle action */
export async function handleUpdateTitle(ctx: BridgeContext, payload: any): Promise<void> {
  const api = ctx.getApi();
  if (!api) return;
  await api.chat.updateSessionTitle(payload?.sessionId, payload?.title);
}

/** Handle exportChat action */
export async function handleExportChat(ctx: BridgeContext, payload: any): Promise<void> {
  const { sessionId: sid } = payload;
  const api = ctx.getApi();
  if (!api) return;

  try {
    const activeSid = sid || ctx.getState().sessionId;
    const msgs: ChatMessage[] = await api.chat.getMessages(activeSid);
    const md = msgs.map((m: ChatMessage) => `[${m.role}] ${m.content}`).join('\n\n');
    let copied = false;
    try {
      (Zotero as any).Utilities?.Internal?.copyTextToClipboard?.(md);
      copied = true;
    } catch (e) { Zotero.debug("[Leadero] clipboard copy failed: " + e); }
    await ctx.addSystemMessage(copied ? getString('chat-export-success') : getString('chat-export-clipboard-failed'));
  } catch (err: any) {
    ctx.notify('progress', {
      type: 'error',
      sessionId: ctx.getState().sessionId,
      error: `Export failed: ${err.message}`,
    });
  }
}

/** Handle editMessage action */
export async function handleEditMessage(ctx: BridgeContext, payload: any): Promise<void> {
  const { messageId, newContent } = payload;
  const api = ctx.getApi();
  if (!api) return;

  try {
    await api.chat.updateMessage(messageId, newContent);
    ctx.notify('progress', { type: 'messages_updated', sessionId: ctx.getState().sessionId });
  } catch (err: any) {
    ctx.notify('progress', {
      type: 'error',
      sessionId: ctx.getState().sessionId,
      error: `Edit failed: ${err.message}`,
    });
  }
}

/** Handle compactSession action — AI-summarize old messages */
export async function handleCompactSession(ctx: BridgeContext, payload: any): Promise<void> {
  const sessionId = payload?.sessionId || ctx.getState().sessionId;
  const { getString } = await import("../../utils/locale");

  // Reject if agent is executing
  if (AgentEngine.getState().status === "executing") {
    ctx.notify('progress', {
      type: 'error',
      sessionId,
      error: 'Cannot compact while agent is running.',
    });
    return;
  }

  try {
    ctx.notify('progress', { type: 'compact_start', sessionId });

    const result = await compactSession(sessionId);

    if (result.compacted === 0) {
      ctx.notify('progress', { type: 'compact_too_short', sessionId });
      return;
    }

    ctx.notify('progress', {
      type: 'compact_done',
      sessionId,
      count: result.compacted,
    });
  } catch (err: any) {
    ctx.notify('progress', {
      type: 'compact_failed',
      sessionId,
      error: err.message || 'Unknown error',
    });
  }
}
