/**
 * backgroundTasks RPC handler — aggregated overview of cron / feeds / tracking.
 *
 * Reads from each subsystem's store directly (no per-subsystem RPC round-trip),
 * producing a BackgroundTaskOverview DTO for the frontend "background tasks" view.
 * Results are pushed via ctx.notify (sidebar mode has no request-response).
 *
 * See docs/archive/d5-background-tasks-api.md §4.4.
 */

import cronScheduler from "../../core/cron/CronScheduler";
import FeedAdapter from "../../core/zotero/feedAdapter";
import entityStore from "../../core/tracking/EntityStore";
import eventStore from "../../core/tracking/EventStore";
import * as LegacyTrackingStore from "../../core/tracking/TrackingStore";
import appStateManager from "../../core/state/AppStateManager";
import { getPref } from "../../utils/prefs";
import type { BackgroundTaskOverview } from "../../types/backgroundTasks";
import type { BridgeContext } from "./BridgeContext";

/** Whether a cron job is an internal anchor (not a user task). */
function isInternalAnchor(job: any): boolean {
  return job?.payload?.kind === "systemEvent";
}

/** backgroundTasks.getOverview — aggregate status across all three subsystems. */
export async function handleBackgroundTasksOverview(
  ctx: BridgeContext,
): Promise<void> {
  // Parallel fetch — each catches independently so one subsystem failure
  // doesn't blank the whole overview.
  const [cronJobs, feedsData, trackableEntities, unreadEvents, legacyTracks] =
    await Promise.all([
      cronScheduler.listJobs().catch(() => []),
      FeedAdapter.getAllFeeds().catch(() => []),
      entityStore.listTrackable().catch(() => []),
      eventStore.unreadCount().catch(() => 0),
      LegacyTrackingStore.listAllTracks().catch(() => []),
    ]);

  // Cron: filter internal anchors, count enabled / failing / next run
  const userCronJobs = (cronJobs as any[]).filter((j) => !isInternalAnchor(j));
  const cronEnabled = userCronJobs.filter((j) => j.enabled).length;
  const cronFailing = userCronJobs.filter(
    (j) => j.state?.lastStatus === "error",
  ).length;
  const cronNextRuns = userCronJobs
    .map((j) => j.state?.nextRunAt)
    .filter((v): v is number => typeof v === "number");
  const cronNextRunAt = cronNextRuns.length ? Math.min(...cronNextRuns) : null;

  // Feeds: total / unread / errors
  const feeds = feedsData as any[];
  const feedsUnread = feeds.reduce((sum, f) => sum + (f.unreadCount || 0), 0);
  const feedsErrors = feeds.filter((f) => f.lastError).length;

  // Services health
  const failed = appStateManager.getFailedServices();
  const cronPrefEnabled = getPref("cron.enabled") as boolean;

  const overview: BackgroundTaskOverview = {
    cron: {
      total: userCronJobs.length,
      enabled: cronEnabled,
      failing: cronFailing,
      nextRunAt: cronNextRunAt,
    },
    feeds: {
      total: feeds.length,
      unread: feedsUnread,
      errors: feedsErrors,
      nextUpdate: null,
    },
    tracking: {
      totalEntities: (trackableEntities as any[]).length,
      unread: unreadEvents as number,
      failing: 0, // T-1: entity error status never written; see API doc
      legacyItems: (legacyTracks as any[]).length,
    },
    services: {
      cron: cronPrefEnabled
        ? failed.includes("CronScheduler")
          ? "failed"
          : "healthy"
        : "disabled",
      tracking: failed.includes("TrackingScheduler") ? "failed" : "healthy",
      feeds: "healthy", // feeds are Zotero-native; no leadero service to fail
    },
  };

  ctx.notify("progress", { type: "backgroundTasks_overview", overview });
}
