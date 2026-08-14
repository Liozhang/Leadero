/**
 * ChangeTimeline — Timeline display of page-change events.
 *
 * Mirrors ActivityFeed from Discovery. Shows change events (detected time,
 * AI-generated diff summary, read/unread indicator) for one tracked target.
 * Includes "mark read" action per event and load-more pagination.
 *
 * @module react/components/Tracking/ChangeTimeline
 */

import React, { useState, useEffect, useCallback, useRef } from "react";
import { getString } from "../../utils/locale";
import { formatDateTime } from "../../utils/format";
import { trackRequest } from "../../utils/trackingBridge";
import Button from "@/components/ui/button";
import EmptyState from "@/components/ui/EmptyState";
import ErrorBanner from "@/components/ui/ErrorBanner";
import type { ItemChangeEvent } from "../../../types/tracking";
import { Spinner } from "@/components/ui/Spinner";

interface Props {
  targetId: string;
  maxItems?: number;
}

export const ChangeTimeline: React.FC<Props> = ({
  targetId,
  maxItems = 20,
}) => {
  const [events, setEvents] = useState<ItemChangeEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // T-I1: mounted guard — prevent setState after unmount (e.g. user hits Back
  // immediately after entering the detail view).
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await trackRequest<{
        items: ItemChangeEvent[];
        total: number;
      }>("tracking.getEvents", { itemId: targetId, page, pageSize: maxItems });
      if (!mountedRef.current) return;
      if (result) {
        setEvents((prev) =>
          page === 1 ? result.items : [...prev, ...result.items],
        );
        setTotal(result.total ?? 0);
      }
    } catch (e: any) {
      if (!mountedRef.current) return;
      setError(
        typeof e?.message === "string"
          ? e.message
          : getString("tracking-load-failed"),
      );
    }
    if (mountedRef.current) setLoading(false);
  }, [targetId, page, maxItems]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const handleMarkRead = async (eventId: string) => {
    setMarkingId(eventId);
    try {
      await trackRequest("tracking.markEventRead", { eventId });
      if (!mountedRef.current) return;
      // Update local state to reflect read flag without full refetch
      setEvents((prev) =>
        prev.map((ev) => (ev.id === eventId ? { ...ev, read: true } : ev)),
      );
    } catch {
      /* best-effort */
    }
    if (!mountedRef.current) return;
    setMarkingId(null);
  };

  if (loading && events.length === 0) {
    return (
      <EmptyState
        icon={<Spinner size={16} />}
        busy
        title={getString("common-loading")}
      />
    );
  }

  if (error && events.length === 0) {
    return (
      <EmptyState>
        <ErrorBanner message={error} />
        <Button
          variant="outline"
          size="default"
          onClick={() => {
            setPage(1);
            fetchEvents();
          }}
        >
          {getString("btn-retry")}
        </Button>
      </EmptyState>
    );
  }

  if (events.length === 0) {
    return <EmptyState title={getString("tracking-no-changes")} />;
  }

  return (
    <div>
      {error && (
        <ErrorBanner message={error} className="tracking-timeline-error" />
      )}
      <div className="tracking-timeline">
        {events.map((ev) => {
          const isUnread = !ev.read;
          return (
            <div
              key={ev.id}
              className={`tracking-timeline-item${isUnread ? " unread" : ""}`}
            >
              {/* Timeline dot */}
              <span
                className={`tracking-timeline-dot${isUnread ? " unread" : ""}`}
              />

              {/* Content */}
              <div className="tracking-timeline-content">
                {ev.fieldChanges && ev.fieldChanges.length > 0 && (
                  <div className="tracking-timeline-desc">
                    {ev.fieldChanges
                      .map((fc) =>
                        getString("ux3-misc-tracking-field-change", {
                          args: { field: fc.field, from: fc.from, to: fc.to },
                        }),
                      )
                      .join("; ")}
                  </div>
                )}

                <div className="tracking-timeline-footer">
                  <span className="tracking-timeline-time">
                    {isUnread && (
                      <span className="tracking-unread-dot" aria-hidden />
                    )}
                    {ev.detectedAt ? formatDateTime(ev.detectedAt) : ""}
                  </span>
                  {!ev.read && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleMarkRead(ev.id)}
                      disabled={markingId === ev.id}
                    >
                      {markingId === ev.id
                        ? getString("tracking-marked-read")
                        : getString("tracking-mark-read")}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {events.length < total && (
        <Button
          size="default"
          variant="outline"
          onClick={() => setPage((p) => p + 1)}
          disabled={loading}
          className="common-load-more"
        >
          {loading
            ? getString("common-loading")
            : getString("common-load-more")}
        </Button>
      )}
    </div>
  );
};

export default ChangeTimeline;
