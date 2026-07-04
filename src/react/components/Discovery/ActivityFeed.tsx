/**
 * ActivityFeed — Timeline display of domain activity events.
 *
 * Shows mining milestones, discoveries, relation findings, and other
 * significant events in the domain's lifecycle.
 *
 * @module react/components/Discovery/ActivityFeed
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { getString } from '../../utils/locale';
import { discRequest } from '../../utils/discoveryBridge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import type { DomainActivity } from '../../../types/discovery';

function getActivityTypeLabels(): Record<string, string> {
  return {
    discovery: getString('discovery-activity-discovery'),
    milestone: getString('discovery-activity-milestone'),
    relation: getString('discovery-activity-relation'),
    insight: getString('discovery-activity-insight'),
    update: getString('discovery-activity-update'),
    error: getString('discovery-activity-error'),
    new_publication: getString('discovery-activity-new-publication'),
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

  // Hold latest activities.length in a ref so fetchActivities doesn't depend
  // on it. Without this, page>1 fetches change activities.length → refetch →
  // length changes again → infinite loop.
  const activitiesLengthRef = useRef(0);
  useEffect(() => {
    activitiesLengthRef.current = activities.length;
  }, [activities.length]);

  const fetchActivities = useCallback(async () => {
    setLoading(true);
    try {
      const result = await discRequest<{ items: DomainActivity[]; total: number }>(
        'discovery.getActivities',
        { domainId, page, pageSize: maxItems },
      );
      if (result) {
        const cumulativeLen = (page === 1 ? 0 : activitiesLengthRef.current) + result.items.length;
        setActivities(prev => page === 1 ? result.items : [...prev, ...result.items]);
        setHasMore(cumulativeLen < result.total);
      }
    } catch { /* ignore */ }
    setLoading(false);
  }, [domainId, page, maxItems]);

  useEffect(() => { fetchActivities(); }, [fetchActivities]);

  if (loading && activities.length === 0) {
    return (
      <EmptyState icon={<div className="leadero-spinner" />} title={getString('common-loading')} />
    );
  }

  if (activities.length === 0) {
    return (
      <EmptyState title={getString('discovery-no-activity')} />
    );
  }

  return (
    <div>
      <div className="discovery-timeline">
        {activities.map((a) => {
          const isNewPublication = a.activity_type === 'new_publication';
          const hasDoi = a.description?.startsWith('DOI:');

          return (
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
                {isNewPublication && hasDoi ? (
                  <button
                    className="discovery-activity-import-btn"
                    onClick={() => {
                      const doi = a.description!.replace('DOI: ', '');
                      discRequest('discovery.importArticle', {
                        article: { title: a.title, doi },
                      }).then((result) => {
                        if (result?.imported) {
                          window.dispatchEvent(new CustomEvent('leadero:toast', {
                            detail: { message: 'Imported to Zotero', severity: 'success' },
                          }));
                        }
                      }).catch(() => {
                        window.dispatchEvent(new CustomEvent('leadero:toast', {
                          detail: { message: 'Import failed', severity: 'error' },
                        }));
                      });
                    }}
                  >
                    导入 Zotero
                  </button>
                ) : a.description && !hasDoi ? (
                  <div className="discovery-timeline-desc">
                    {a.description}
                  </div>
                ) : null}
                <div className="discovery-timeline-time">
                  {new Date(a.timestamp).toLocaleString()}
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
          onClick={() => setPage(p => p + 1)}
          disabled={loading}
          className="discovery-activity-load-more"
        >
          {loading
            ? getString('common-loading')
            : getString('common-load-more')}
        </Button>
      )}
    </div>
  );
};

export default ActivityFeed;
