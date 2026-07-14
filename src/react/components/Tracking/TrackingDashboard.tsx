/**
 * TrackingDashboard — Main entry component for Item Tracker.
 *
 * Manages view state: 'list' | 'detail'.
 * Communicates with TrackingWindowBridge via PostMessageBridge.
 * Shows a top notification banner when there are unread change events.
 *
 * @module react/components/Tracking/TrackingDashboard
 */

import React, { useState, useCallback, useEffect } from 'react';
import { TargetList } from './TargetList';
import { TargetDetail } from './TargetDetail';
import { ChangeLogView } from './ChangeLogView';
import { getString } from '../../utils/locale';
import { trackRequest } from '../../utils/trackingBridge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import ErrorBanner from '../ui/ErrorBanner';
import ErrorBoundary from '../ui/ErrorBoundary';
import type { EnrichedTrackedItem } from '../../../types/tracking';

export const TrackingDashboard: React.FC<{ isActive?: boolean }> = ({ isActive = true }) => {
  const [view, setView] = useState<'list' | 'changelog' | 'detail'>('list');
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [items, setItems] = useState<EnrichedTrackedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await trackRequest<EnrichedTrackedItem[]>('tracking.getTargets', undefined, 8000);
      if (Array.isArray(list)) {
        setItems(list);
        // Derive unread count from enriched items
        setUnreadCount(list.reduce((sum, it) => sum + (it.unreadCount ?? 0), 0));
      } else {
        setItems([]);
        setUnreadCount(0);
      }
    } catch (e: any) {
      setError(typeof e?.message === 'string' ? e.message : String(e?.message || e || 'Failed to load tracked items'));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  // Hub keep-alive：切回追踪功能区时刷新（独立窗口挂载时 isActive 缺省 true）
  useEffect(() => {
    if (isActive) fetchItems();
  }, [isActive]);

  const handleSelectItem = useCallback((itemId: number) => {
    setError(null);
    setSelectedItemId(itemId);
    setView('detail');
  }, []);

  const handleBackToList = useCallback(() => {
    setError(null);
    setView('list');
    setSelectedItemId(null);
    fetchItems();
  }, [fetchItems]);

  const handleDeleteItem = useCallback(async (itemId: number) => {
    if (!itemId) return;
    setError(null);
    setSuccessMessage(null);
    try {
      await trackRequest('tracking.removeTarget', { id: itemId });
      // Visible success feedback — user clicked twice (ConfirmButton) and the
      // delete succeeded; without this, the row simply disappears silently.
      setSuccessMessage(getString('tracking-delete-target-success'));
      if (view === 'detail') {
        setView('list');
        setSelectedItemId(null);
      }
      fetchItems();
    } catch (e: any) {
      setError(typeof e?.message === 'string' ? e.message : getString('tracking-delete-target-error'));
    }
  }, [view, fetchItems]);

  // Auto-dismiss success banner after a few seconds
  useEffect(() => {
    if (!successMessage) return;
    const t = window.setTimeout(() => setSuccessMessage(null), 3500);
    return () => window.clearTimeout(t);
  }, [successMessage]);

  // ── Error state ──
  if (error && view === 'list') {
    return (
      <ErrorBoundary>
        <div className="tracking-dashboard" data-window="">
          <div className="tracking-header">
            <div className="tracking-header-title">
              {getString('tracking-title')}
            </div>
          </div>
          <EmptyState>
            <ErrorBanner message={error} />
            <Button variant="outline" size="md" onClick={fetchItems}>
              {getString('btn-refresh')}
            </Button>
          </EmptyState>
        </div>
      </ErrorBoundary>
    );
  }

  // ── View routing ──

  if (view === 'detail' && selectedItemId != null) {
    return (
      <ErrorBoundary>
        <TargetDetail
          targetId={String(selectedItemId)}
          onBack={handleBackToList}
          onDeleteTarget={(id) => handleDeleteItem(Number(id))}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="tracking-dashboard">
        {successMessage && (
          <div className="tracking-success-banner" role="status">
            {successMessage}
          </div>
        )}
        {unreadCount > 0 && (
          <div className="tracking-unread-banner" role="status">
            <span className="tracking-unread-text">
              {getString('tracking-unread-changes')}: {unreadCount}
            </span>
            <Button
              variant="ghost"
              size="compact"
              onClick={fetchItems}
            >
              {getString('tracking-view-all')}
            </Button>
          </div>
        )}
        <div className="tracking-view-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'list'}
            className={`tracking-view-tab${view === 'list' ? ' active' : ''}`}
            onClick={() => setView('list')}
          >
            {getString('tracking-tab-targets')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'changelog'}
            className={`tracking-view-tab${view === 'changelog' ? ' active' : ''}`}
            onClick={() => setView('changelog')}
          >
            {getString('tracking-tab-changelog')}
          </button>
        </div>
        {view === 'changelog' ? (
          <ChangeLogView onOpenTarget={(id) => handleSelectItem(Number(id))} />
        ) : (
          <TargetList
            targets={items}
            loading={loading}
            onSelectTarget={(id) => handleSelectItem(Number(id))}
            onRefresh={fetchItems}
            onDeleteTarget={(id) => handleDeleteItem(Number(id))}
          />
        )}
      </div>
    </ErrorBoundary>
  );
};

export default TrackingDashboard;
