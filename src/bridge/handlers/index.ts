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
  // Cancel any previous polling
  if (ctx.recommendCancelFn) {
    ctx.recommendCancelFn();
    ctx.recommendCancelFn = null;
  }

  let cancelled = false;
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

    // Poll for async category updates with cancellation and timeout
    let pollCount = 0;
    const MAX_POLLS = 30; // 30 × 2s = 60s safety timeout
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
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
        /* non-blocking */
      }
      await new Promise((r) => setTimeout(r, 2000));
      if (cancelled) return;
      return pollUpdates();
    };
    pollTimer = setTimeout(pollUpdates, 3000);

    ctx.recommendCancelFn = () => {
      cancelled = true;
      if (pollTimer) {
        clearTimeout(pollTimer);
        pollTimer = null;
      }
    };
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
