/**
 * ActivityFeed — Timeline display of domain activity events.
 *
 * Shows mining milestones, discoveries, relation findings, and other
 * significant events in the domain's lifecycle.
 *
 * @module react/components/Discovery/ActivityFeed
 */

import React, { useState, useEffect, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { discRequest } from '../../utils/discoveryBridge';
import type { DomainActivity } from '../../../types/discovery';

const IMPORTANCE_ICONS: Record<string, string> = {
  high: '◆',
  medium: '◇',
  low: '·',
};

const IMPORTANCE_COLORS: Record<string, string> = {
  high: '#dc2626',
  medium: '#f59e0b',
  low: '#9ca3af',
};

const ACTIVITY_TYPE_LABELS: Record<string, string> = {
  discovery: 'Discovery',
  milestone: 'Milestone',
  relation: 'Relation',
  insight: 'Insight',
  update: 'Update',
  error: 'Error',
};

interface Props {
  domainId: string;
  maxItems?: number;
}

export const ActivityFeed: React.FC<Props> = ({ domainId, maxItems = 20 }) => {
  const [activities, setActivities] = useState<DomainActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const fetchActivities = useCallback(async () => {
    setLoading(true);
    try {
      const result = await discRequest<{ items: DomainActivity[]; total: number }>(
        'discovery.getActivities',
        { domainId, page, pageSize: maxItems },
      );
      if (result) {
        setActivities(prev => page === 1 ? result.items : [...prev, ...result.items]);
        setHasMore(result.items.length === maxItems);
      }
    } catch { /* ignore */ }
    setLoading(false);
  }, [domainId, page, maxItems]);

  useEffect(() => { fetchActivities(); }, [fetchActivities]);

  if (loading && activities.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: 20, color: 'var(--fill-secondary)', fontSize: 13 }}>
        {getString('discovery-loading') || 'Loading...'}
      </div>
    );
  }

  if (activities.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: 20, color: 'var(--fill-secondary)', fontSize: 13 }}>
        {getString('discovery-no-activity') || 'No activity yet.'}
      </div>
    );
  }

  return (
    <div>
      <div style={{
        position: 'relative',
        paddingLeft: 20,
        marginLeft: 6,
        borderLeft: '1px solid var(--border-primary)',
      }}>
        {activities.map((a) => (
          <div key={a.id} style={{ position: 'relative', marginBottom: 12, paddingLeft: 4 }}>
            {/* Timeline dot */}
            <span style={{
              position: 'absolute',
              left: -25,
              top: 2,
              color: IMPORTANCE_COLORS[a.importance] || '#9ca3af',
              fontSize: 12,
            }}>
              {IMPORTANCE_ICONS[a.importance] || '·'}
            </span>

            {/* Content */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 1 }}>
                <span style={{
                  fontSize: 9, padding: '1px 5px', borderRadius: 4,
                  background: 'var(--fill-tertiary)',
                  color: 'var(--fill-secondary)',
                  textTransform: 'uppercase',
                }}>
                  {ACTIVITY_TYPE_LABELS[a.activity_type] || a.activity_type}
                </span>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--fill-primary)' }}>
                  {a.title}
                </span>
              </div>
              {a.description && (
                <div style={{ fontSize: 11, color: 'var(--fill-secondary)', lineHeight: 1.4, marginTop: 2 }}>
                  {a.description}
                </div>
              )}
              <div style={{ fontSize: 10, color: 'var(--fill-tertiary)', marginTop: 2 }}>
                {new Date(a.timestamp).toLocaleString()}
              </div>
            </div>
          </div>
        ))}
      </div>

      {hasMore && (
        <button
          onClick={() => setPage(p => p + 1)}
          disabled={loading}
          style={{
            display: 'block', width: '100%', padding: '6px',
            border: 'none', background: 'none',
            cursor: 'pointer', fontSize: 12,
            color: 'var(--accent-primary)',
          }}
        >
          {loading
            ? (getString('discovery-loading') || 'Loading...')
            : (getString('discovery-load-more') || 'Load more')}
        </button>
      )}
    </div>
  );
};

export default ActivityFeed;