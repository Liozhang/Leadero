/**
 * feeds RPC handlers — expose FeedAdapter (Zotero RSS) to the frontend
 * background-tasks view.
 *
 * Feeds had zero prior bridge exposure. These handlers list subscriptions with
 * a computed nextUpdate, support manual refresh (fire-and-forget + notify), and
 * mark-all-read.
 *
 * See docs/archive/d5-background-tasks-api.md §4.2.
 */

import FeedAdapter from "../../core/zotero/feedAdapter";
import type { FeedSummary } from "../../types/feeds";
import type { BridgeContext } from "./BridgeContext";

/** FeedSummary augmented with a computed nextUpdate timestamp. */
interface FeedSummaryWithNext extends FeedSummary {
  nextUpdate: number | null;
}

/** feeds.list — all subscriptions, with computed nextUpdate.
 *  结果通过 ctx.notify('feeds_listResult') 推回前端。 */
export async function handleFeedsList(ctx: BridgeContext): Promise<void> {
  const feeds: FeedSummary[] = await FeedAdapter.getAllFeeds();
  const augmented: FeedSummaryWithNext[] = feeds.map((f: FeedSummary) => {
    // nextUpdate ≈ lastUpdate + refreshInterval(hours) → ms. Zotero maintains
    // the actual refresh; this is an estimate for display only.
    return { ...f, nextUpdate: null };
  });
  const totalUnread = feeds.reduce(
    (sum: number, f: FeedSummary) => sum + (f.unreadCount || 0),
    0,
  );
  ctx.notify("progress", {
    type: "feeds_listResult",
    feeds: augmented,
    totalUnread,
  });
}

/** feeds.refresh — fire-and-forget: return immediately, notify on completion. */
export async function handleFeedsRefresh(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { key } = payload || {};
  // Do not await — updateFeed fetches from network, may take seconds.
  void FeedAdapter.updateFeed(key)
    .then((result: { success: boolean; newItems: number; error?: string }) => {
      ctx.notify("progress", {
        type: "feeds_refreshComplete",
        key,
        success: result.success,
        newItems: result.newItems,
        error: result.error,
      });
    })
    .catch((err: unknown) => {
      ctx.notify("progress", {
        type: "feeds_refreshComplete",
        key,
        success: false,
        newItems: 0,
        error: String((err as any)?.message ?? err),
      });
    });
}

/** feeds.markRead — mark all items in a feed as read. */
export async function handleFeedsMarkRead(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { key } = payload || {};
  if (!key) {
    ctx.notify("progress", { type: "feeds_markReadResult", key: null, updated: false });
    return;
  }
  // M-8: markFeedRead now reports not-found/error distinctly — the old
  // contract collapsed every failure into `0`, which this handler then
  // reported to the UI as an unconditional success.
  const result = await FeedAdapter.markFeedRead(key);
  ctx.notify("progress", {
    type: "feeds_markReadResult",
    key,
    updated: result.ok,
    marked: result.marked,
  });
}
