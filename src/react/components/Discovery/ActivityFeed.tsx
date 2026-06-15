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
import Button from '../ui/Button';
import type { DomainActivity } from '../../../types/discovery';

function getActivityTypeLabels(): Record<string, string> {
  return {
    discovery: getString('discovery-activity-discovery'),
    milestone: getString('discovery-activity-milestone'),
    relation: getString('discovery-activity-relation'),
    insight: getString('discovery-activity-insight'),
    update: getString('discovery-activity-update'),
    error: getString('discovery-activity-error'),
  };
}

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
      <div className="leadero-empty">
        <div className="leadero-spinner" />
        <div className="leadero-empty-title">
          {getString('discovery-loading') || 'Loading...'}
        </div>
      </div>
    );
  }

  if (activities.length === 0) {
    return (
      <div className="leadero-empty">
        <div className="leadero-empty-title">
          {getString('discovery-no-activity') || 'No activity yet.'}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="discovery-timeline">
        {activities.map((a) => (
          <div key={a.id} className="discovery-timeline-item">
            {/* Timeline dot */}
            <span className={`discovery-timeline-dot ${a.activity_type || 'update'}`} />

            {/* Content */}
            <div className="discovery-timeline-content">
              <div className="discovery-timeline-title">
                <span className="discovery-timeline-type-badge">
                  {getActivityTypeLabels()[a.activity_type] || a.activity_type}
                </span>
                <span>{a.title}</span>
              </div>
              {a.description && (
                <div className="discovery-timeline-desc">
                  {a.description}
                </div>
              )}
              <div className="discovery-timeline-time">
                {new Date(a.timestamp).toLocaleString()}
              </div>
            </div>
          </div>
        ))}
      </div>

      {hasMore && (
        <Button
          size="md"
          variant="outline"
          onClick={() => setPage(p => p + 1)}
          disabled={loading}
          style={{ display: 'block', width: '100%', marginTop: 'var(--space-2, 8px)' }}
        >
          {loading
            ? (getString('discovery-loading') || 'Loading...')
            : (getString('discovery-load-more') || 'Load more')}
        </Button>
      )}
    </div>
  );
};

export default ActivityFeed;
