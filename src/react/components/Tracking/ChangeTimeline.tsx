/**
 * ChangeTimeline — Timeline display of page-change events.
 *
 * Mirrors ActivityFeed from Discovery. Shows change events (detected time,
 * AI-generated diff summary, read/unread indicator) for one tracked target.
 * Includes "mark read" action per event and load-more pagination.
 *
 * @module react/components/Tracking/ChangeTimeline
 */

import React, { useState, useEffect, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { trackRequest } from '../../utils/trackingBridge';
import Button from '../ui/Button';
import type { TrackingEvent } from '../../../types/tracking';

interface Props {
  targetId: string;
  maxItems?: number;
}

export const ChangeTimeline: React.FC<Props> = ({ targetId, maxItems = 20 }) => {
  const [events, setEvents] = useState<TrackingEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const result = await trackRequest<{ items: TrackingEvent[]; total: number }>(
        'tracking.getEvents',
        { targetId, page, pageSize: maxItems },
      );
      if (result) {
        setEvents((prev) => page === 1 ? result.items : [...prev, ...result.items]);
        setHasMore(result.items.length === maxItems);
      }
    } catch { /* ignore */ }
    setLoading(false);
  }, [targetId, page, maxItems]);

  useEffect(() => { fetchEvents(); }, [fetchEvents]);

  const handleMarkRead = async (eventId: string) => {
    setMarkingId(eventId);
    try {
      await trackRequest('tracking.markEventRead', { eventId });
      // Update local state to reflect read flag without full refetch
      setEvents((prev) => prev.map((ev) =>
        ev.id === eventId ? { ...ev, read: true } : ev,
      ));
    } catch { /* best-effort */ }
    setMarkingId(null);
  };

  if (loading && events.length === 0) {
    return (
      <div className="leadero-empty">
        <div className="leadero-spinner" />
        <div className="leadero-empty-title">
          {getString('tracking-loading')}
        </div>
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className="leadero-empty">
        <div className="leadero-empty-title">
          {getString('tracking-no-changes')}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="tracking-timeline">
        {events.map((ev) => {
          const isUnread = !ev.read;
          return (
            <div
              key={ev.id}
              className={`tracking-timeline-item${isUnread ? ' unread' : ''}`}
            >
              {/* Timeline dot */}
              <span className={`tracking-timeline-dot${isUnread ? ' unread' : ''}`} />

              {/* Content */}
              <div className="tracking-timeline-content">
                <div className="tracking-timeline-title">
                  {!ev.read && <span className="tracking-unread-dot" aria-hidden />}
                </div>

                {ev.diffSummary && (
                  <div className="tracking-timeline-desc">
                    {ev.diffSummary}
                  </div>
                )}

                <div className="tracking-timeline-footer">
                  <span className="tracking-timeline-time">
                    {ev.detectedAt ? new Date(ev.detectedAt).toLocaleString() : ''}
                  </span>
                  {!ev.read && (
                    <Button
                      variant="ghost"
                      size="compact"
                      onClick={() => handleMarkRead(ev.id)}
                      disabled={markingId === ev.id}
                    >
                      {markingId === ev.id ? getString('tracking-marked-read') : getString('tracking-mark-read')}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {hasMore && (
        <Button
          size="md"
          variant="outline"
          onClick={() => setPage((p) => p + 1)}
          disabled={loading}
          className="tracking-load-more"
        >
          {loading ? getString('tracking-loading') : getString('tracking-load-more')}
        </Button>
      )}
    </div>
  );
};

export default ChangeTimeline;
