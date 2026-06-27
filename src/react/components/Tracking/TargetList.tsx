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
import ConfirmButton from '../ui/ConfirmButton';
import EmptyState from '../ui/EmptyState';
import type { EnrichedTrackedItem } from '../../../types/tracking';

interface Props {
  targets: EnrichedTrackedItem[];
  loading: boolean;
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
  targets, loading, onSelectTarget, onRefresh, onDeleteTarget,
}) => {
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const handleToggle = async (e: React.MouseEvent, target: EnrichedTrackedItem) => {
    e.stopPropagation();
    setTogglingId(String(target.itemId));
    try {
      const enabled = target.mode !== 'active';
      await trackRequest('tracking.toggleTarget', { id: target.itemId, enabled });
      onRefresh();
    } catch { /* best-effort; refresh will reset visual state */ }
    setTogglingId(null);
  };

  const handleCheckNow = async (e: React.MouseEvent, target: EnrichedTrackedItem) => {
    e.stopPropagation();
    try {
      await trackRequest('tracking.checkNow', { targetId: target.itemId });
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
        </div>
      </div>

      <div className="tracking-content-area">
        {loading ? (
          <EmptyState icon={<div className="leadero-spinner" />} title={getString('tracking-loading')} />
        ) : targets.length === 0 ? (
          <EmptyState
            title={getString('tracking-empty-title')}
            desc={getString('tracking-empty-desc')}
          />
        ) : (
          <div className="tracking-target-list">
            {targets.map((t) => {
              const isActive = t.mode === 'active';
              const changeCount = t.changeCount ?? 0;
              const statusClass = isActive ? 'active' : 'paused';
              return (
                <div
                  key={t.itemId}
                  className="tracking-target-card"
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectTarget(String(t.itemId))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectTarget(String(t.itemId));
                    }
                  }}
                >
                  <div className="tracking-target-card-header">
                    <span className="tracking-target-name">
                      {t.title || t.url}
                    </span>
                    <div className="tracking-target-card-actions">
                      <span className={`tracking-status-badge ${statusClass}`}>
                        {getStatusLabel(isActive)}
                      </span>
                      <button
                        className="tracking-card-action-btn"
                        title={!isActive ? getString('tracking-resume') : getString('tracking-pause')}
                        onClick={(e) => handleToggle(e, t)}
                        disabled={togglingId === String(t.itemId)}
                      >
                        {!isActive ? '▶' : '❚❚'}
                      </button>
                      <button
                        className="tracking-card-action-btn"
                        title={getString('tracking-check-now')}
                        onClick={(e) => handleCheckNow(e, t)}
                      >
                        ⟳
                      </button>
                      {onDeleteTarget && (
                        <ConfirmButton
                          variant="ghost"
                          size="compact"
                          className="tracking-card-delete-btn"
                          title={getString('tracking-delete-target')}
                          confirmMessage={getString('tracking-delete-target-confirm')}
                          confirmLabel={getString('tracking-delete-target-confirm')}
                          cancelLabel={getString('tracking-cancel')}
                          onConfirm={() => onDeleteTarget(String(t.itemId))}
                        >
                          {'×'}
                        </ConfirmButton>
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
                      {getString('tracking-frequency-label')}: {getString(`tracking-frequency-${t.frequency ?? 'daily'}`) || t.frequency}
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
