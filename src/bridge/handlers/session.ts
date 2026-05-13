/**
 * session handlers — load/delete/update title/export/edit message.
 *
 * Shared between SidebarBridge and ChatWindowBridge.
 */

import AgentEngine from '../../core/agent/AgentEngine';
import PermissionManager from '../../core/security/PermissionManager';
import type { ChatMessage } from '../../types/chat';
import type { BridgeContext } from './BridgeContext';

/** Handle loadSession action */
export async function handleLoadSession(ctx: BridgeContext, payload: any): Promise<void> {
  const { sessionId: sid, soulId: newSoulId } = payload;

  // Cancel any in-flight execution before switching session
  const state = AgentEngine.getState();
  if (state.status !== 'idle') {
    AgentEngine.cancelStream();
  }

  if (sid) {
    ctx.setState({ sessionId: sid, sessionPersisted: true, activeResearchSessionId: null });
    PermissionManager.clearSessionCache();
    ctx.notify('progress', { type: 'session_changed', sessionId: sid });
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
    try {
      (Zotero as any).Utilities?.copyToClipboard?.(md);
    } catch (e) { Zotero.debug("[Leadero] clipboard copy failed: " + e); }
    await ctx.addSystemMessage('Chat exported to clipboard');
  } catch (err: any) {
    ctx.notify('progress', {
      type: 'error',
      sessionId: ctx.getState().sessionId,
      info: { message: `Export failed: ${err.message}` },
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
      info: { message: `Edit failed: ${err.message}` },
    });
  }
}
