/**
 * TrackingEventsSection — unified tracking event feed (修复"断裂 1")。
 *
 * 展示统一追踪系统产生的事件流(学者新论文/网页变化/仓库发版/预印本)。
 * 这是追踪→用户可见的出口:用户配置了追踪源后,在这里看到产出。
 *
 * 数据来自 unifiedTracking.* RPC(leadero_tracking_events 表),而非旧的
 * tracking.* (leadero_item_changes)。旧 UI(TrackingDashboard)保留在
 * targets/changes tab,本组件是新的统一事件流视图。
 *
 * @module react/components/Hub/following/TrackingEventsSection
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { getString } from "../../../utils/locale";
import { unifiedTrack, type UnifiedEvent } from "../../../utils/trackingBridge";
import { toErrorMessage } from "../../../utils/error";
import { formatDate } from "../../../utils/format";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import Button from "@/components/ui/button";

const IMPORTANCE_TONE: Record<
  string,
  "neutral" | "info" | "success" | "warning" | "danger"
> = {
  high: "danger",
  medium: "info",
  low: "neutral",
};

export const TrackingEventsSection: React.FC<{
  isActive?: boolean;
  focusEntityId?: number | null;
}> = ({
  isActive = true,
  focusEntityId = null,
}) => {
  const [events, setEvents] = useState<UnifiedEvent[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const toast = useToast();

  // Only show the loading spinner on the very first mount. Keep-alive
  // re-activations silently refresh in the background when data already exists.
  const initialMountRef = useRef(true);

  const refresh = useCallback(async () => {
    if (initialMountRef.current) {
      setLoading(true);
    }
    setError(null);
    try {
      const [eventsRes, countRes] = await Promise.all([
        unifiedTrack.getEvents(focusEntityId ?? undefined, 50),
        unifiedTrack.unreadCount(),
      ]);
      const items = eventsRes?.items ?? [];
      setEvents(items);
      setUnreadCount(countRes?.count ?? 0);
      setHasMore(items.length >= 50);
    } catch (e: unknown) {
      setError(toErrorMessage(e, getString("tracking-events-load-failed")));
    } finally {
      if (initialMountRef.current) initialMountRef.current = false;
      setLoading(false);
    }
  }, [focusEntityId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // 激活时刷新(keep-alive 重入)
  useEffect(() => {
    if (isActive) refresh();
  }, [isActive, refresh]);

  const handleMarkRead = useCallback(
    async (eventId: string) => {
      try {
        await unifiedTrack.markRead(eventId);
        setEvents((prev) =>
          prev.map((e) => (e.id === eventId ? { ...e, read: true } : e)),
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch (e: unknown) {
        toast.error(toErrorMessage(e));
      }
    },
    [toast],
  );

  const handleMarkAllRead = useCallback(async () => {
    try {
      await unifiedTrack.markRead();
      setEvents((prev) => prev.map((e) => ({ ...e, read: true })));
      setUnreadCount(0);
    } catch (e: unknown) {
      toast.error(toErrorMessage(e));
    }
  }, [toast]);

  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    try {
      const res = await unifiedTrack.getEvents(
        focusEntityId ?? undefined,
        50,
        events.length,
      );
      const next = res?.items ?? [];
      setEvents((prev) => [...prev, ...next]);
      if (next.length < 50) setHasMore(false);
    } catch (e: unknown) {
      toast.error(toErrorMessage(e));
    } finally {
      setLoadingMore(false);
    }
  }, [focusEntityId, events.length, toast]);

  return (
    <div className="hub-tracking-events-section">
      <div className="hub-tracking-events-header">
        <span className="hub-tracking-events-title">
          {getString("tracking-events-title")}
          {unreadCount > 0 && (
            <Badge tone="brand" size="sm">
              {unreadCount}
            </Badge>
          )}
        </span>
        {unreadCount > 0 && (
          <Button variant="outline" size="sm" onClick={handleMarkAllRead}>
            {getString("tracking-events-mark-all-read")}
          </Button>
        )}
      </div>

      {error && (
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
      )}

      {loading ? (
        <div className="hub-settings-empty-line">
          {getString("tracking-events-loading")}
        </div>
      ) : events.length === 0 ? (
        <EmptyState
          title={getString("tracking-events-empty-title")}
          desc={getString("tracking-events-empty-desc")}
        />
      ) : (
        <ul className="hub-tracking-events-list">
          {events.map((evt) => (
            <li
              key={evt.id}
              className={`hub-tracking-event-item${evt.read ? "" : " is-unread"}`}
            >
              <div className="hub-tracking-event-main">
                {!evt.read && (
                  <span className="hub-tracking-event-dot" aria-hidden="true" />
                )}
                <div className="hub-tracking-event-content">
                  <div className="hub-tracking-event-summary">
                    {evt.summary}
                  </div>
                  <div className="hub-tracking-event-meta">
                    <Badge
                      tone={IMPORTANCE_TONE[evt.importance] ?? "neutral"}
                      size="sm"
                    >
                      {getString(`tracking-change-type-${evt.changeType}`)}
                    </Badge>
                    <span className="hub-tracking-event-time">
                      {formatDate(evt.detectedAt)}
                    </span>
                  </div>
                </div>
              </div>
              {!evt.read && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleMarkRead(evt.id)}
                  tooltip={getString("tracking-events-mark-read")}
                >
                  {getString("tracking-events-mark-read")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {hasMore && (
        <div className="hub-tracking-events-more">
          <Button
            variant="outline"
            size="sm"
            onClick={loadMore}
            loading={loadingMore}
          >
            {getString("tracking-events-load-more")}
          </Button>
        </div>
      )}
    </div>
  );
};
