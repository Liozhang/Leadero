/**
 * TargetDetail — Detail view for a single tracked page.
 *
 * Overview section shows URL (openable), frequency, last-checked time, status.
 * Below the overview, a ChangeTimeline renders change events with diff summaries.
 *
 * @module react/components/Tracking/TargetDetail
 */

import React, { useState, useEffect, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { formatTimeAgo } from '../../utils/formatTime';
import { trackRequest } from '../../utils/trackingBridge';
import { ChangeTimeline } from './ChangeTimeline';
import Button from '../ui/Button';
import type { TrackingTarget } from '../../../types/tracking';

interface Props {
  targetId: string;
  onBack: () => void;
  onDeleteTarget?: (targetId: string) => void;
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

export const TargetDetail: React.FC<Props> = ({ targetId, onBack, onDeleteTarget }) => {
  const [target, setTarget] = useState<TrackingTarget | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);

  const fetchTarget = useCallback(async () => {
    setError(null);
    try {
      const list = await trackRequest<TrackingTarget[]>('tracking.getTargets', undefined, 8000);
      if (list && Array.isArray(list)) {
        const found = list.find((t) => t.id === targetId) ?? null;
        setTarget(found);
        if (!found) {
          setError(getString('tracking-target-error') || 'Target not found');
        }
      } else {
        setError(getString('tracking-target-error') || 'Target not found');
      }
    } catch (e: any) {
      setError(typeof e?.message === 'string' ? e.message : String(e?.message || e || 'Failed to load target'));
    }
    setLoading(false);
  }, [targetId]);

  useEffect(() => { fetchTarget(); }, [fetchTarget]);

  const handleToggle = useCallback(async () => {
    if (!target) return;
    setToggling(true);
    try {
      const enabled = target.status === 'paused';
      await trackRequest('tracking.toggleTarget', { id: target.id, enabled });
      await fetchTarget();
    } catch (e: any) {
      setError(typeof e?.message === 'string' ? e.message : String(e?.message || e || 'Toggle failed'));
    }
    setToggling(false);
  }, [target, fetchTarget]);

  const handleCheckNow = useCallback(async () => {
    if (!target) return;
    try {
      await trackRequest('tracking.checkNow', { targetId: target.id });
      await fetchTarget();
    } catch { /* best-effort */ }
  }, [target, fetchTarget]);

  const handleOpenUrl = useCallback(() => {
    if (!target?.url) return;
    try {
      const url = target.url;
      // Open external via Zotero (same pattern as discovery.openItem in bridge)
      const zp = (Zotero as any).getActiveZoteroPane?.();
      if (zp && zp.launchURL) {
        zp.launchURL(url);
      } else if ((Zotero as any).launchURL) {
        (Zotero as any).launchURL(url);
      }
    } catch { /* best-effort */ }
  }, [target]);

  if (loading) {
    return (
      <div className="tracking-dashboard" data-window="">
        <div className="tracking-header">
          <Button variant="ghost" size="compact" onClick={onBack}>
            ← {getString('tracking-back')}
          </Button>
        </div>
        <div className="leadero-empty">
          <div className="leadero-spinner" />
          <div className="leadero-empty-title">{getString('tracking-loading')}</div>
        </div>
      </div>
    );
  }

  if (error && !target) {
    return (
      <div className="tracking-dashboard" data-window="">
        <div className="tracking-header">
          <Button variant="ghost" size="compact" onClick={onBack}>
            ← {getString('tracking-back')}
          </Button>
        </div>
        <div className="leadero-empty">
          <div className="leadero-error-banner">{error}</div>
          <Button variant="outline" size="md" onClick={fetchTarget}>
            {getString('tracking-refresh')}
          </Button>
        </div>
      </div>
    );
  }

  if (!target) return null;

  const isPaused = target.status === 'paused';
  const frequency = parseFrequency(target.config);
  const changeCount = typeof target.change_count === 'number' ? target.change_count : 0;

  return (
    <div className="tracking-dashboard tracking-detail" data-window="">
      <div className="tracking-header">
        <Button variant="ghost" size="compact" onClick={onBack}>
          ← {getString('tracking-back')}
        </Button>
        <div className="tracking-header-title">
          {target.name || target.url}
        </div>
        <div className="tracking-header-actions">
          <Button
            variant="outline"
            size="compact"
            onClick={handleCheckNow}
            title={getString('tracking-check-now')}
          >
            ⟳
          </Button>
          <Button
            variant="outline"
            size="compact"
            onClick={handleToggle}
            disabled={toggling}
          >
            {isPaused ? getString('tracking-resume-target') : getString('tracking-pause-target')}
          </Button>
          {onDeleteTarget && (
            <Button
              variant="ghost"
              size="compact"
              onClick={() => onDeleteTarget(target.id)}
            >
              {getString('tracking-delete-target')}
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="leadero-error-banner tracking-detail-error">{error}</div>
      )}

      {/* ── Overview section ── */}
      <section className="tracking-overview">
        <h3 className="tracking-section-title">
          {getString('tracking-overview')}
        </h3>
        <dl className="tracking-overview-grid">
          <dt>{getString('tracking-url-label')}</dt>
          <dd>
            <button
              type="button"
              className="tracking-url-link"
              onClick={handleOpenUrl}
              title={target.url || ''}
            >
              {target.url || '—'}
            </button>
          </dd>

          <dt>
            {getString(
              target.status === 'paused'
                ? 'tracking-status-paused'
                : target.status === 'error'
                  ? 'tracking-status-error'
                  : target.status === 'checking'
                    ? 'tracking-status-checking'
                    : 'tracking-status-active',
            )}
          </dt>
          <dd>
            <span className={`tracking-status-badge ${target.status || 'active'}`}>
              {target.status || 'active'}
            </span>
          </dd>

          <dt>{getString('tracking-frequency-label')}</dt>
          <dd>{getString(`tracking-frequency-${frequency}`) || frequency}</dd>

          <dt>{getString('tracking-changes-count')}</dt>
          <dd>{changeCount}</dd>

          <dt>{getString('tracking-last-checked')}</dt>
          <dd>
            {target.last_checked_at
              ? formatTimeAgo(target.last_checked_at)
              : getString('tracking-never-checked')}
          </dd>
        </dl>
      </section>

      {/* ── Change timeline ── */}
      <section className="tracking-changes-section">
        <h3 className="tracking-section-title">
          {getString('tracking-recent-changes')}
        </h3>
        <ChangeTimeline targetId={target.id} />
      </section>
    </div>
  );
};

export default TargetDetail;
