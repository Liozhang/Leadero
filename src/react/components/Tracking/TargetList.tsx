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
import EmptyState from '../ui/EmptyState';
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
function getStatusLabel(enabled: boolean): string {
  return enabled
    ? getString('tracking-status-active')
    : getString('tracking-status-paused');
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
      // Toggle current enabled state
      const enabled = !target.enabled;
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
          <EmptyState icon={<div className="leadero-spinner" />} title={getString('tracking-loading')} />
        ) : targets.length === 0 ? (
          <EmptyState
            title={getString('tracking-empty-title')}
            desc={getString('tracking-empty-desc')}
          >
            <Button variant="solid" size="md" onClick={onCreateClick}>
              {getString('tracking-create-first')}
            </Button>
          </EmptyState>
        ) : (
          <div className="tracking-target-list">
            {targets.map((t) => {
              const isPaused = !t.enabled;
              const changeCount = t.changeCount ?? 0;
              const statusClass = t.enabled ? 'active' : 'paused';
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
                      <span className={`tracking-status-badge ${statusClass}`}>
                        {getStatusLabel(t.enabled)}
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
                      {getString('tracking-frequency-label')}: {getString(`tracking-frequency-${t.frequency ?? 'manual'}`) || t.frequency}
                    </span>
                    <span>
                      {getString('tracking-changes-count')}: {changeCount}
                    </span>
                    <span>
                      {getString('tracking-last-checked')}:
                      {' '}{t.lastChecked ? formatTimeAgo(t.lastChecked) : getString('tracking-never-checked')}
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
