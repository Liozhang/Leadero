/**
 * TargetList — Displays the list of tracked pages.
 *
 * Shows target name, URL, status badge, change count, and last-checked time.
 * Per-card actions: pause/resume, check-now, delete (two-tap confirm).
 * Empty state guides users to add their first tracked page.
 *
 * @module react/components/Tracking/TargetList
 */

import React, { useState } from 'react';
import { getString } from '../../utils/locale';
import { formatTimeAgo } from '../../utils/formatTime';
import { trackRequest } from '../../utils/trackingBridge';
import Button from '../ui/Button';
import type { TrackingTarget } from '../../../types/tracking';

interface Props {
  targets: TrackingTarget[];
  loading: boolean;
  onCreateClick: () => void;
  onSelectTarget: (id: string) => void;
  onRefresh: () => void;
  onDeleteTarget?: (id: string) => void;
}

/** Get localized status label without module-top getString. */
function getStatusLabel(status: string): string {
  switch (status) {
    case 'active': return getString('tracking-status-active');
    case 'paused': return getString('tracking-status-paused');
    case 'error': return getString('tracking-status-error');
    case 'checking': return getString('tracking-status-checking');
    default: return status;
  }
}

/** Parse frequency out of target.config JSON (best-effort). */
function parseFrequency(config: string | null | undefined): string {
  try {
    const c = JSON.parse(config || '{}');
    return c?.frequency ?? 'manual';
  } catch {
    return 'manual';
  }
}

export const TargetList: React.FC<Props> = ({
  targets, loading, onCreateClick, onSelectTarget, onRefresh, onDeleteTarget,
}) => {
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const handleDeleteClick = (e: React.MouseEvent, targetId: string) => {
    e.stopPropagation();
    if (pendingDeleteId === targetId) {
      setPendingDeleteId(null);
      onDeleteTarget?.(targetId);
    } else {
      setPendingDeleteId(targetId);
      setTimeout(() => setPendingDeleteId(null), 3000);
    }
  };

  const handleToggle = async (e: React.MouseEvent, target: TrackingTarget) => {
    e.stopPropagation();
    setTogglingId(target.id);
    try {
      // `?? false` — paused → enabled=true, active → enabled=false
      const enabled = target.status === 'paused';
      await trackRequest('tracking.toggleTarget', { id: target.id, enabled });
      onRefresh();
    } catch { /* best-effort; refresh will reset visual state */ }
    setTogglingId(null);
  };

  const handleCheckNow = async (e: React.MouseEvent, target: TrackingTarget) => {
    e.stopPropagation();
    try {
      await trackRequest('tracking.checkNow', { targetId: target.id });
      onRefresh();
    } catch { /* best-effort */ }
  };

  return (
    <div className="tracking-dashboard" data-window="">
      <div className="tracking-header">
        <div className="tracking-header-title">
          {getString('tracking-title')}
        </div>
        <div className="tracking-header-actions">
          <Button
            variant="outline"
            size="md"
            onClick={onRefresh}
            title={getString('tracking-refresh')}
          >
            ↻
          </Button>
          <Button variant="solid" size="md" onClick={onCreateClick}>
            + {getString('tracking-add-btn')}
          </Button>
        </div>
      </div>

      <div className="tracking-content-area">
        {loading ? (
          <div className="leadero-empty">
            <div className="leadero-spinner" />
            <div className="leadero-empty-title">
              {getString('tracking-loading')}
            </div>
          </div>
        ) : targets.length === 0 ? (
          <div className="leadero-empty">
            <div className="leadero-empty-title">
              {getString('tracking-empty-title')}
            </div>
            <div className="leadero-empty-desc">
              {getString('tracking-empty-desc')}
            </div>
            <Button variant="solid" size="md" onClick={onCreateClick}>
              {getString('tracking-create-first')}
            </Button>
          </div>
        ) : (
          <div className="tracking-target-list">
            {targets.map((t) => {
              const isPaused = t.status === 'paused';
              const changeCount = typeof t.change_count === 'number' ? t.change_count : 0;
              return (
                <div
                  key={t.id}
                  className="tracking-target-card"
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectTarget(t.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectTarget(t.id);
                    }
                  }}
                >
                  <div className="tracking-target-card-header">
                    <span className="tracking-target-name">
                      {t.name || t.url}
                    </span>
                    <div className="tracking-target-card-actions">
                      <span className={`tracking-status-badge ${t.status || 'active'}`}>
                        {getStatusLabel(t.status || 'active')}
                      </span>
                      <button
                        className="tracking-card-action-btn"
                        title={isPaused ? getString('tracking-resume') : getString('tracking-pause')}
                        onClick={(e) => handleToggle(e, t)}
                        disabled={togglingId === t.id}
                      >
                        {isPaused ? '▶' : '❚❚'}
                      </button>
                      <button
                        className="tracking-card-action-btn"
                        title={getString('tracking-check-now')}
                        onClick={(e) => handleCheckNow(e, t)}
                      >
                        ⟳
                      </button>
                      {onDeleteTarget && (
                        <button
                          className={`tracking-card-delete-btn${pendingDeleteId === t.id ? ' confirming' : ''}`}
                          title={pendingDeleteId === t.id
                            ? getString('tracking-delete-target-confirm')
                            : getString('tracking-delete-target')}
                          onClick={(e) => handleDeleteClick(e, t.id)}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                  {t.url && (
                    <div className="tracking-target-url" title={t.url}>
                      {t.url}
                    </div>
                  )}
                  <div className="tracking-target-meta">
                    <span>
                      {getString('tracking-frequency-label')}: {getString(`tracking-frequency-${parseFrequency(t.config)}`) || parseFrequency(t.config)}
                    </span>
                    <span>
                      {getString('tracking-changes-count')}: {changeCount}
                    </span>
                    <span>
                      {getString('tracking-last-checked')}:
                      {' '}{t.last_checked_at ? formatTimeAgo(t.last_checked_at) : getString('tracking-never-checked')}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default TargetList;
