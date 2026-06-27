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
import { getString } from '../../utils/locale';
import { trackRequest } from '../../utils/trackingBridge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import ErrorBanner from '../ui/ErrorBanner';
import type { EnrichedTrackedItem, ListTrackedItemsResult } from '../../../types/tracking';

export const TrackingDashboard: React.FC = () => {
  const [view, setView] = useState<'list' | 'detail'>('list');
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [items, setItems] = useState<EnrichedTrackedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await trackRequest<ListTrackedItemsResult>('list-tracked-items', { limit: 50 }, 8000);
      if (result && Array.isArray(result.items)) {
        setItems(result.items);
        // Derive unread count from enriched items
        setUnreadCount(result.items.reduce((sum, it) => sum + (it.unreadCount ?? 0), 0));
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
    try {
      await trackRequest('untrack-item', { itemId });
      if (view === 'detail') {
        setView('list');
        setSelectedItemId(null);
      }
      fetchItems();
    } catch (e: any) {
      setError(typeof e?.message === 'string' ? e.message : String(e?.message || e || getString('tracking-delete-target-error') || 'Failed to delete target'));
    }
  }, [view, fetchItems]);

  // ── Error state ──
  if (error && view === 'list') {
    return (
      <div className="tracking-dashboard" data-window="">
        <div className="tracking-header">
          <div className="tracking-header-title">
            {getString('tracking-title')}
          </div>
        </div>
        <EmptyState>
          <ErrorBanner message={error} />
          <Button variant="outline" size="md" onClick={fetchItems}>
            {getString('tracking-refresh')}
          </Button>
        </EmptyState>
      </div>
    );
  }

  // ── View routing ──

  if (view === 'detail' && selectedItemId != null) {
    return (
      <TargetDetail
        targetId={String(selectedItemId)}
        onBack={handleBackToList}
        onDeleteTarget={(id) => handleDeleteItem(Number(id))}
      />
    );
  }

  return (
    <>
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
      <TargetList
        targets={items}
        loading={loading}
        onSelectTarget={(id) => handleSelectItem(Number(id))}
        onRefresh={fetchItems}
        onDeleteTarget={(id) => handleDeleteItem(Number(id))}
      />
    </>
  );
};

export default TrackingDashboard;
