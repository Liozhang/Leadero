/**
 * session handlers — load/delete/update title/export/edit message.
 *
 * Shared between SidebarBridge and ChatWindowBridge.
 */

import agentEngineFactory from "../../core/agent/AgentEngineFactory";
import PermissionManager from "../../core/security/PermissionManager";
import type { ChatMessage } from "../../types/chat";
import type { BridgeContext } from "./BridgeContext";
import { compactSession } from "../../core/agent/ConversationCompactor";
import { getString } from "../../utils/locale";

/** Handle loadSession action */
export async function handleLoadSession(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { sessionId: sid, soulId: newSoulId } = payload || {};

  // Cancel any in-flight execution on the CURRENT session before switching.
  // Use the current ctx sessionId (the one being switched away from), not the
  // incoming `sid`. The singleton AgentEngine.getState() was always idle because
  // execution runs on factory instances — route to the per-session engine instead.
  const currentSid = ctx.getState().sessionId;
  if (currentSid) {
    const engine = agentEngineFactory.get(currentSid);
    if (engine && engine.getState().status !== "idle") {
      engine.cancelExecution();
      engine.clearAllPending();
    }
  }

  if (sid) {
    ctx.setState({
      sessionId: sid,
      sessionPersisted: true,
      activeResearchSessionId: null,
    });
    PermissionManager.clearSessionCache(sid);
    ctx.notify("progress", { type: "session_changed", sessionId: sid });

    // Clear PDF section tree cache — new session may target a different paper
    try {
      const { default: sectionTreeCache } =
        await import("../../core/pdf/SectionTreeCache");
      sectionTreeCache.clear();
    } catch {
      // Zotero integration: cache clear is best-effort
    }
  }
  if (newSoulId) {
    ctx.setState({ soulId: newSoulId });
  }
}

/** Handle deleteSession action */
export async function handleDeleteSession(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const sessionId = payload?.sessionId;

  // Trigger a final session summary before the data is removed.
  if (sessionId) {
    try {
      const { default: profileManager } =
        await import("../../core/memory/ProfileManager");
      await profileManager.onSessionEnd(sessionId);
    } catch {
      // Zotero integration: summary extraction is best-effort; deletion must still proceed.
    }
  }

  const api = ctx.getApi();
  if (!api) return;
  await api.chat.deleteSession(sessionId);
}

/** Handle updateTitle action */
export async function handleUpdateTitle(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const api = ctx.getApi();
  if (!api) return;
  await api.chat.updateSessionTitle(payload?.sessionId, payload?.title);
}

/** Handle exportChat action */
export async function handleExportChat(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { sessionId: sid } = payload || {};
  const api = ctx.getApi();
  if (!api) return;

  try {
    const activeSid = sid || ctx.getState().sessionId;
    const msgs: ChatMessage[] = await api.chat.getMessages(activeSid);
    const md = msgs
      .map((m: ChatMessage) => `[${m.role}] ${m.content}`)
      .join("\n\n");
    let copied = false;
    try {
      (Zotero as any).Utilities?.Internal?.copyTextToClipboard?.(md);
      copied = true;
    } catch (e) {
      Zotero.debug("[Leadero] clipboard copy failed: " + e);
    }
    await ctx.addSystemMessage(
      copied
        ? getString("chat-export-success")
        : getString("chat-export-clipboard-failed"),
    );
  } catch (err: any) {
    ctx.notify("progress", {
      type: "error",
      sessionId: ctx.getState().sessionId,
      error: getString("chat-error-export", { args: { error: err.message } }),
    });
  }
}

/** Handle editMessage action */
export async function handleEditMessage(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { messageId, newContent } = payload || {};
  const api = ctx.getApi();
  if (!api) return;

  try {
    await api.chat.updateMessage(messageId, newContent);
    ctx.notify("progress", {
      type: "messages_updated",
      sessionId: ctx.getState().sessionId,
    });
  } catch (_err: any) {
    ctx.notify("progress", {
      type: "error",
      sessionId: ctx.getState().sessionId,
      error: getString("chat-error-edit-message"),
    });
  }
}

/** Handle compactSession action — AI-summarize old messages */
export async function handleCompactSession(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const sessionId = payload?.sessionId || ctx.getState().sessionId;
  const { getString } = await import("../../utils/locale");

  // Reject if agent is executing (check the per-session factory instance)
  const engine = agentEngineFactory.get(sessionId);
  if (engine && engine.getState().status === "executing") {
    ctx.notify("progress", {
      type: "error",
      sessionId,
      error: getString("chat-compact-busy"),
    });
    return;
  }

  try {
    ctx.notify("progress", { type: "compact_start", sessionId });

    const result = await compactSession(sessionId);

    if (result.compacted === 0) {
      ctx.notify("progress", { type: "compact_too_short", sessionId });
      return;
    }

    ctx.notify("progress", {
      type: "compact_done",
      sessionId,
      count: result.compacted,
    });
  } catch (err: any) {
    ctx.notify("progress", {
      type: "compact_failed",
      sessionId,
      error: err.message || "Unknown error",
    });
  }
}
