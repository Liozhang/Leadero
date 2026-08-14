/**
 * ChangeLogView — Cross-target change log.
 *
 * Aggregates change events across all tracked targets (uses tracking.getAllEvents
 * which calls listEvents({}) without itemId filter). Each event is labeled with
 * its target title (mapped from tracking.getTargets). Click a target name to
 * jump to that target's detail view.
 *
 * @module react/components/Tracking/ChangeLogView
 */

import React, { useState, useEffect, useCallback, useRef } from "react";
import { getString } from "../../utils/locale";
import { formatDateTime } from "../../utils/format";
import { ClockIcon } from "../../utils/icons";
import { toErrorMessage } from "../../utils/error";
import { trackRequest } from "../../utils/trackingBridge";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import type {
  ItemChangeEvent,
  EnrichedTrackedItem,
} from "../../../types/tracking";
import { Spinner } from "@/components/ui/Spinner";

interface Props {
  onOpenTarget: (itemId: number) => void;
}

const PAGE_SIZE = 20;

export const ChangeLogView: React.FC<Props> = ({ onOpenTarget }) => {
  const [events, setEvents] = useState<ItemChangeEvent[]>([]);
  const [targetMap, setTargetMap] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Mounted guard — prevent setState after unmount.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Fetch target map (itemId → title) once, for labeling events with their target.
  useEffect(() => {
    (async () => {
      try {
        const list = await trackRequest<EnrichedTrackedItem[]>(
          "tracking.getTargets",
          undefined,
          8000,
        );
        if (!mountedRef.current) return;
        const map: Record<number, string> = {};
        for (const t of Array.isArray(list) ? list : []) {
          map[t.itemId] = t.title || `Item ${t.itemId}`;
        }
        setTargetMap(map);
      } catch {
        /* best-effort — events still render with fallback title */
      }
    })();
  }, []);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await trackRequest<{
        items: ItemChangeEvent[];
        total: number;
      }>("tracking.getAllEvents", { page, pageSize: PAGE_SIZE });
      if (!mountedRef.current) return;
      if (result) {
        setEvents((prev) =>
          page === 1 ? result.items : [...prev, ...result.items],
        );
        setTotal(result.total ?? 0);
      }
    } catch (e: any) {
      if (mountedRef.current)
        setError(toErrorMessage(e) || getString("tracking-load-failed"));
    }
    if (mountedRef.current) setLoading(false);
  }, [page]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const handleMarkRead = async (eventId: string) => {
    setMarkingId(eventId);
    try {
      await trackRequest("tracking.markEventRead", { eventId });
      if (!mountedRef.current) return;
      setEvents((prev) =>
        prev.map((ev) => (ev.id === eventId ? { ...ev, read: true } : ev)),
      );
    } catch (e: any) {
      // 失败：恢复 UI 状态 + 提示（原本静默，用户不知道标记失败）
      if (mountedRef.current)
        setError(toErrorMessage(e) || getString("tracking-mark-read-failed"));
    }
    if (!mountedRef.current) return;
    setMarkingId(null);
  };

  return (
    <div className="tracking-dashboard">
      <div className="tracking-header">
        <div className="tracking-header-title">
          {getString("tracking-tab-changelog")}
        </div>
      </div>

      <div className="tracking-content-area">
        {error && (
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
        )}
        {loading && events.length === 0 ? (
          <EmptyState
            icon={<Spinner size={16} />}
            busy
            title={getString("common-loading")}
          />
        ) : events.length === 0 ? (
          <EmptyState
            icon={<ClockIcon size={24} />}
            title={getString("tracking-no-changes")}
          />
        ) : (
          <>
            <div className="tracking-timeline">
              {events.map((ev) => {
                const isUnread = !ev.read;
                const targetTitle = targetMap[ev.itemId] || `Item ${ev.itemId}`;
                return (
                  <div
                    key={ev.id}
                    className={`tracking-timeline-item${isUnread ? " unread" : ""}`}
                  >
                    <span
                      className={`tracking-timeline-dot${isUnread ? " unread" : ""}`}
                    />
                    <div className="tracking-timeline-content">
                      <div className="tracking-timeline-title">
                        {!ev.read && (
                          <span className="tracking-unread-dot" aria-hidden />
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="tracking-timeline-target"
                          onClick={() => onOpenTarget(ev.itemId)}
                          tooltip={targetTitle}
                        >
                          {targetTitle}
                        </Button>
                      </div>

                      {ev.fieldChanges && ev.fieldChanges.length > 0 && (
                        <div className="tracking-timeline-desc">
                          {ev.fieldChanges
                            .map((fc) =>
                              getString("ux3-misc-tracking-field-change", {
                                args: {
                                  field: fc.field,
                                  from: fc.from,
                                  to: fc.to,
                                },
                              }),
                            )
                            .join("; ")}
                        </div>
                      )}

                      <div className="tracking-timeline-footer">
                        <span className="tracking-timeline-time">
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
          </>
        )}
      </div>
    </div>
  );
};

export default ChangeLogView;
