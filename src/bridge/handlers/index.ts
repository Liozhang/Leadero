/**
 * Shared bridge handler registration.
 *
 * Provides a single `registerHandlers()` function that installs all
 * action handlers onto a BridgeTransport instance using a BridgeContext
 * for state access and notification.
 *
 * Both SidebarBridge and ChatWindowBridge construct their own BridgeContext
 * (adapting their closure/class state to the interface) and call this
 * function to register the shared handler logic.
 */

import type { BridgeTransport } from "../BridgeTransport";
import type { BridgeContext } from "./BridgeContext";
import { toErrorMessage } from "../../utils/error";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";

import {
  handleSendMessage,
  handleRegenerateMessage,
  handleSteeringMessage,
} from "./sendMessage";
import {
  handleResearchStart,
  handleResearchCancel,
  handleResumeResearch,
  handleDeleteResearchSession,
  handleInterruptDecision,
  handleListCheckpoints,
  handleLoadInterventions,
} from "./research";
import {
  handleCancelExecution,
  handleApproval,
  handleContinuation,
} from "./approval";
import {
  handleLoadSession,
  handleDeleteSession,
  handleUpdateTitle,
  handleExportChat,
  handleEditMessage,
  handleCompactSession,
} from "./session";
import {
  handleSwitchSoul,
  handleAttachItems,
  handleSaveAsNote,
  handleImportArticles,
  handleCancelReview,
  handleExecuteUndo,
  handleGetUndoState,
  handleNavigateToPdf,
  handleNavigateToChat,
  handleSelectItem,
  handleAddPaperToLibrary,
  handleListNoteVersions,
  handleRestoreNoteVersion,
} from "./sharedActions";
import { handleGrillStart, handleGrillAnswer, handleGrillEnd } from "./grill";
import {
  handleProtocolList,
  handleProtocolGet,
  handleProtocolCreate,
  handleProtocolUpdate,
  handleProtocolDelete,
} from "./protocols";
import {
  handlePipelineList,
  handlePipelineGet,
  handlePipelineCreate,
  handlePipelineUpdate,
  handlePipelineDelete,
  handlePipelineParseMarkdown,
} from "./pipelines";
import {
  handleCrossDomainCreateSession,
  handleCrossDomainStartAnalysis,
  handleCrossDomainSendMessage,
  handleCrossDomainGetSessions,
  handleCrossDomainGetSessionHistory,
  handleCrossDomainDeleteSession,
  handleCrossDomainSaveEntity,
} from "./crossDomain";
import {
  handleCronList,
  handleCronRunNow,
  handleCronToggle,
  handleCronDelete,
} from "./cronRpc";
import {
  handleFeedsList,
  handleFeedsRefresh,
  handleFeedsMarkRead,
} from "./feedsRpc";
import { handleBackgroundTasksOverview } from "./backgroundTasksRpc";
import { handleSessionOutput } from "./sessionOutputRpc";

/** Handler map type matching the ChatWindowBridge actionHandlers pattern */
export type HandlerMap = Record<string, (payload: any) => Promise<void> | void>;

/** Recommendation panel handler — fetches related papers for selected item */
async function handleGetRecommendations(
  ctx: BridgeContext,
  _payload: any,
): Promise<void> {
  // M-10: cancel any previous polling chain synchronously, and register OUR
  // cancelFn BEFORE the first await. Previously it was only assigned after
  // the dynamic import + fetch, so two concurrent triggers left the first
  // chain running with its cancelFn overwritten by the second — an orphan
  // poll loop nothing could stop.
  if (ctx.recommendCancelFn) {
    try {
      ctx.recommendCancelFn();
    } catch {
      // Zotero integration: previous chain cancellation is best-effort
    }
    ctx.recommendCancelFn = null;
  }

  let cancelled = false;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  ctx.recommendCancelFn = () => {
    cancelled = true;
    if (pollTimer) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  };

  try {
    const { PaperRecommendService } =
      await import("../../core/crosslink/PaperRecommendService");
    const itemId = PaperRecommendService.getSelectedItemId();
    if (!itemId) {
      ctx.notify("progress", {
        type: "recommendations_loaded",
        data: { itemId: null, doi: undefined, categories: [] },
      });
      return;
    }
    const result = await PaperRecommendService.getRecommendations(itemId);
    if (cancelled) return;
    ctx.notify("progress", {
      type: "recommendations_loaded",
      data: { ...result, itemId },
    });

    // Poll for async category updates with cancellation and timeout.
    // Each step re-checks the `cancelled` flag set by a newer call's
    // entry-time cancellation (M-10).
    let pollCount = 0;
    const MAX_POLLS = 30; // 30 × 2s = 60s safety timeout
    const pollUpdates = async () => {
      if (cancelled) return;
      if (++pollCount > MAX_POLLS) return;
      try {
        const updated = await PaperRecommendService.getRecommendations(itemId);
        if (cancelled) return;
        ctx.notify("progress", {
          type: "recommendations_updated",
          data: { ...updated, itemId },
        });
        if (!updated.categories.some((c) => c.loading)) return;
      } catch {
        // Zotero integration: non-blocking
      }
      await new Promise((r) => setTimeout(r, 2000));
      if (cancelled) return;
      return pollUpdates();
    };
    pollTimer = setTimeout(pollUpdates, 3000);
  } catch (e: any) {
    ctx.notify("progress", {
      type: "recommendations_error",
      data: { error: toErrorMessage(e) },
    });
  }
}

/** Cancel active recommendation polling (called on panel unmount) */
function handleCancelRecommendations(ctx: BridgeContext, _payload: any): void {
  if (ctx.recommendCancelFn) {
    ctx.recommendCancelFn();
    ctx.recommendCancelFn = null;
  }
}

/**
 * Handle deleteMessage action — delete a single chat message (UX-M4).
 *
 * The React side removes the message optimistically; this handler broadcasts
 * `message_deleted` on success (no-op for the UI) and `message_delete_failed`
 * on DB errors, which triggers a message reload + error toast in
 * useSessionManager so the view is restored.
 */
async function handleDeleteMessage(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const messageId = payload?.messageId || payload?.id;
  if (!messageId) return;
  const sessionId = payload?.sessionId || ctx.getState().sessionId;
  try {
    await chatHistoryStore.initialize();
    await chatHistoryStore.deleteMessage(messageId);
    ctx.notify("progress", { type: "message_deleted", sessionId, messageId });
  } catch (e: any) {
    Zotero.debug("[Leadero] deleteMessage failed: " + e);
    ctx.notify("progress", {
      type: "message_delete_failed",
      sessionId,
      messageId,
      error: toErrorMessage(e),
    });
  }
}

/**
 * Build the standard handler map from a BridgeContext.
 * This can be used by ChatWindowBridge to populate its actionHandlers
 * (which also serve iframe postMessage routing).
 */
export function buildHandlerMap(ctx: BridgeContext): HandlerMap {
  return {
    sendMessage: (p) => handleSendMessage(ctx, p),
    loadSession: (p) => handleLoadSession(ctx, p),
    deleteSession: (p) => handleDeleteSession(ctx, p),
    switchSoul: (p) => handleSwitchSoul(ctx, p),
    updateTitle: (p) => handleUpdateTitle(ctx, p),
    cancelExecution: () => handleCancelExecution(ctx),
    approval: (p) => handleApproval(ctx, p),
    continuation: (p) => handleContinuation(ctx, p),
    exportChat: (p) => handleExportChat(ctx, p),
    editMessage: (p) => handleEditMessage(ctx, p),
    deleteMessage: (p) => handleDeleteMessage(ctx, p),
    compactSession: (p) => handleCompactSession(ctx, p),
    regenerateMessage: (p) => handleRegenerateMessage(ctx, p),
    saveAsNote: (p) => handleSaveAsNote(ctx, p),
    attachItems: () => handleAttachItems(ctx),
    researchStart: (p) => handleResearchStart(ctx, p),
    researchCancel: () => handleResearchCancel(ctx),
    importArticles: (p) => handleImportArticles(ctx, p),
    cancelReview: () => handleCancelReview(ctx),
    resumeResearch: (p) => handleResumeResearch(ctx, p),
    deleteResearchSession: (p) => handleDeleteResearchSession(ctx, p),
    researchInterruptDecision: (p) => handleInterruptDecision(ctx, p),
    listSessionCheckpoints: (p) => handleListCheckpoints(ctx, p),
    loadInterventions: (p) => handleLoadInterventions(ctx, p),
    grillStart: (p) => handleGrillStart(ctx, p),
    grillAnswer: (p) => handleGrillAnswer(ctx, p),
    grillEnd: () => handleGrillEnd(ctx),
    executeUndo: (p) => handleExecuteUndo(ctx, p),
    getUndoState: (p) => handleGetUndoState(ctx, p),
    steeringMessage: (p) => handleSteeringMessage(ctx, p),
    navigateToPdf: (p) => handleNavigateToPdf(ctx, p),
    navigateToChat: (p) => handleNavigateToChat(ctx, p),
    selectItem: (p) => handleSelectItem(ctx, p),
    addPaperToLibrary: (p) => handleAddPaperToLibrary(ctx, p),
    listNoteVersions: (p) => handleListNoteVersions(ctx, p),
    restoreNoteVersion: (p) => handleRestoreNoteVersion(ctx, p),
    getRecommendations: (p) => handleGetRecommendations(ctx, p),
    cancelRecommendations: () => handleCancelRecommendations(ctx, {}),
    // Protocol handlers
    protocolList: (p) => handleProtocolList(ctx, p),
    protocolGet: (p) => handleProtocolGet(ctx, p),
    protocolCreate: (p) => handleProtocolCreate(ctx, p),
    protocolUpdate: (p) => handleProtocolUpdate(ctx, p),
    protocolDelete: (p) => handleProtocolDelete(ctx, p),
    // Pipeline handlers
    pipelineList: (p) => handlePipelineList(ctx, p),
    pipelineGet: (p) => handlePipelineGet(ctx, p),
    pipelineCreate: (p) => handlePipelineCreate(ctx, p),
    pipelineUpdate: (p) => handlePipelineUpdate(ctx, p),
    pipelineDelete: (p) => handlePipelineDelete(ctx, p),
    pipelineParseMarkdown: (p) => handlePipelineParseMarkdown(ctx, p),
    // Cross-domain discovery handlers
    crossDomainCreateSession: (p) => handleCrossDomainCreateSession(ctx, p),
    crossDomainStartAnalysis: (p) => handleCrossDomainStartAnalysis(ctx, p),
    crossDomainSendMessage: (p) => handleCrossDomainSendMessage(ctx, p),
    crossDomainGetSessions: (p) => handleCrossDomainGetSessions(ctx, p),
    crossDomainGetSessionHistory: (p) =>
      handleCrossDomainGetSessionHistory(ctx, p),
    crossDomainDeleteSession: (p) => handleCrossDomainDeleteSession(ctx, p),
    crossDomainSaveEntity: (p) => handleCrossDomainSaveEntity(ctx, p),
    // Background task handlers (D5) — cron / feeds
    "cron.list": (p) => handleCronList(ctx, p),
    "cron.runNow": (p) => handleCronRunNow(ctx, p),
    "cron.toggle": (p) => handleCronToggle(ctx, p),
    "cron.delete": (p) => handleCronDelete(ctx, p),
    "feeds.list": () => handleFeedsList(ctx),
    "feeds.refresh": (p) => handleFeedsRefresh(ctx, p),
    "feeds.markRead": (p) => handleFeedsMarkRead(ctx, p),
    "backgroundTasks.getOverview": () => handleBackgroundTasksOverview(ctx),
    // Session output tracking — aggregate write operations per session
    "session.getOutput": (p) => handleSessionOutput(ctx, p),
  };
}

/**
 * Register all shared action handlers on a BridgeTransport instance.
 * Used by SidebarBridge for direct transport registration.
 */
export function registerHandlers(
  transport: BridgeTransport,
  ctx: BridgeContext,
): void {
  const handlers = buildHandlerMap(ctx);
  for (const [method, handler] of Object.entries(handlers)) {
    transport.on(method, handler);
  }
}
