/**
 * ChangeTimeline — Timeline display of page-change events.
 *
 * Mirrors ActivityFeed from Discovery. Shows change events (detected time,
 * AI-generated diff summary, read/unread indicator) for one tracked target.
 * Includes "mark read" action per event and load-more pagination.
 *
 * @module react/components/Tracking/ChangeTimeline
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { getString } from '../../utils/locale';
import { trackRequest } from '../../utils/trackingBridge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import type { ItemChangeEvent } from '../../../types/tracking';

interface Props {
  targetId: string;
  maxItems?: number;
}

export const ChangeTimeline: React.FC<Props> = ({ targetId, maxItems = 20 }) => {
  const [events, setEvents] = useState<ItemChangeEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [markingId, setMarkingId] = useState<string | null>(null);

  // T-I1: mounted guard — prevent setState after unmount (e.g. user hits Back
  // immediately after entering the detail view).
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const result = await trackRequest<{ events: ItemChangeEvent[]; total: number }>(
        'tracking.getEvents',
        { itemId: targetId, page, pageSize: maxItems },
      );
      if (!mountedRef.current) return;
      if (result) {
        setEvents((prev) => page === 1 ? result.events : [...prev, ...result.events]);
        setTotal(result.total ?? 0);
      }
    } catch { /* ignore */ }
    if (mountedRef.current) setLoading(false);
  }, [targetId, page, maxItems]);

  useEffect(() => { fetchEvents(); }, [fetchEvents]);

  const handleMarkRead = async (eventId: string) => {
    setMarkingId(eventId);
    try {
      await trackRequest('tracking.markEventRead', { eventId });
      if (!mountedRef.current) return;
      // Update local state to reflect read flag without full refetch
      setEvents((prev) => prev.map((ev) =>
        ev.id === eventId ? { ...ev, read: true } : ev,
      ));
    } catch { /* best-effort */ }
    if (!mountedRef.current) return;
    setMarkingId(null);
  };

  if (loading && events.length === 0) {
    return (
      <EmptyState icon={<div className="leadero-spinner" />} title={getString('tracking-loading')} />
    );
  }

  if (events.length === 0) {
    return (
      <EmptyState title={getString('tracking-no-changes')} />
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

                {ev.fieldChanges && ev.fieldChanges.length > 0 && (
                  <div className="tracking-timeline-desc">
                    {ev.fieldChanges.map((fc) => `${fc.field}: ${fc.from} -> ${fc.to}`).join('; ')}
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

      {events.length < total && (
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
