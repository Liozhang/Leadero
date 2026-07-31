/**
 * backgroundTasksBridge — Frontend client for the D5 background-tasks view.
 *
 * Sidebar mode has no request-response (BridgeTransport.request throws), so
 * all calls are fire-and-forget via sendToBackend, with results arriving as
 * progress-channel events. Components subscribe via onOverview / onCronList etc.
 *
 * @module react/utils/backgroundTasksBridge
 */

import { sendToBackend, onBackendEvent, getBridge } from "./bridge";
import type {
  BackgroundTaskOverview,
  CronTaskSummary,
} from "../../types/backgroundTasks";

/** Request the aggregated overview (result via onOverview callback). */
export function fetchOverview(): void {
  sendToBackend("backgroundTasks.getOverview");
}

/** Request the cron task list (result via onCronList callback). */
export function fetchCronList(): void {
  sendToBackend("cron.list");
}

/** Trigger a cron job now (result via onCronRunComplete callback). */
export function runCronNow(id: string): void {
  sendToBackend("cron.runNow", { id });
}

/** Toggle a cron job enabled state. */
export function toggleCron(id: string, enabled: boolean): void {
  sendToBackend("cron.toggle", { id, enabled });
}

/** Delete a cron job. */
export function deleteCron(id: string): void {
  sendToBackend("cron.delete", { id });
}

/** Request the feeds list (result via onFeedsList callback). */
export function fetchFeedsList(): void {
  sendToBackend("feeds.list");
}

/** Refresh a feed (result via onFeedsRefreshComplete callback). */
export function refreshFeed(key: string): void {
  sendToBackend("feeds.refresh", { key });
}

/** Mark all items in a feed as read. */
export function markFeedRead(key: string): void {
  sendToBackend("feeds.markRead", { key });
}

// ── Event subscription helpers (unsubscribe on cleanup) ──

export function onOverview(
  cb: (overview: BackgroundTaskOverview) => void,
): () => void {
  const handler = (event: any) => {
    const detail = event?.detail ?? event;
    if (detail?.type === "backgroundTasks_overview" && detail.overview) {
      cb(detail.overview as BackgroundTaskOverview);
    }
  };
  return subscribeProgress(handler);
}

export function onCronList(cb: (tasks: CronTaskSummary[]) => void): () => void {
  const handler = (event: any) => {
    const detail = event?.detail ?? event;
    if (detail?.type === "cron_listResult" && Array.isArray(detail.tasks)) {
      cb(detail.tasks as CronTaskSummary[]);
    }
  };
  return subscribeProgress(handler);
}

export function onCronRunComplete(
  cb: (id: string, success: boolean, error?: string) => void,
): () => void {
  const handler = (event: any) => {
    const detail = event?.detail ?? event;
    if (detail?.type === "cron_runComplete") {
      cb(detail.id, detail.success, detail.error);
    }
  };
  return subscribeProgress(handler);
}

export function onFeedsList(
  cb: (feeds: any[], totalUnread: number) => void,
): () => void {
  const handler = (event: any) => {
    const detail = event?.detail ?? event;
    if (detail?.type === "feeds_listResult") {
      cb(detail.feeds || [], detail.totalUnread || 0);
    }
  };
  return subscribeProgress(handler);
}

export function onFeedsRefreshComplete(
  cb: (key: string, success: boolean, newItems: number, error?: string) => void,
): () => void {
  const handler = (event: any) => {
    const detail = event?.detail ?? event;
    if (detail?.type === "feeds_refreshComplete") {
      cb(detail.key, detail.success, detail.newItems || 0, detail.error);
    }
  };
  return subscribeProgress(handler);
}

/** Subscribe to the progress channel, returning an unsubscribe function. */
function subscribeProgress(handler: (event: any) => void): () => void {
  const bridge = getBridge();
  if (bridge && typeof (bridge as any).on === "function") {
    // iframe mode: bridge.on('progress', handler)
    return (bridge as any).on("progress", handler);
  }
  // Fallback: onBackendEvent (XUL sidebar mode)
  return onBackendEvent("progress", handler);
}
