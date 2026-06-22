/**
 * TrackingDashboard — Main entry component for Page Monitor.
 *
 * Manages view state: 'list' | 'detail' | 'add'
 * Communicates with TrackingWindowBridge via PostMessageBridge.
 * Shows a top notification banner when there are unread change events.
 *
 * @module react/components/Tracking/TrackingDashboard
 */

import React, { useState, useCallback, useEffect } from 'react';
import { TargetList } from './TargetList';
import { TargetDetail } from './TargetDetail';
import { AddTargetForm } from './AddTargetForm';
import { getString } from '../../utils/locale';
import { trackRequest } from '../../utils/trackingBridge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import ErrorBanner from '../ui/ErrorBanner';
import type { TrackingTarget } from '../../../types/tracking';
import './TrackingDashboard.css';

export const TrackingDashboard: React.FC = () => {
  const [view, setView] = useState<'list' | 'detail' | 'add'>('list');
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [targets, setTargets] = useState<TrackingTarget[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchTargets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await trackRequest<TrackingTarget[]>('tracking.getTargets', undefined, 8000);
      if (result && Array.isArray(result)) {
        setTargets(result);
      } else {
        setTargets([]);
      }
    } catch (e: any) {
      setError(typeof e?.message === 'string' ? e.message : String(e?.message || e || 'Failed to load targets'));
    }
    setLoading(false);
  }, []);

  const fetchUnreadCount = useCallback(async () => {
    try {
      const count = await trackRequest<number>('tracking.getUnreadCount', null);
      // Numeric guard: use ?? not ||
      setUnreadCount(typeof count === 'number' ? count : 0);
    } catch { /* best-effort */ }
  }, []);

  useEffect(() => {
    fetchTargets();
    fetchUnreadCount();
  }, [fetchTargets, fetchUnreadCount]);

  const handleAddTarget = useCallback(async (payload: {
    url: string;
    name?: string;
    frequency: string;
  }) => {
    setError(null);
    try {
      const target = await trackRequest<TrackingTarget>('tracking.addTarget', payload);
      if (target) {
        await fetchTargets();
        setSelectedTargetId(target.id);
        setView('detail');
      }
      return target;
    } catch (e: any) {
      // Re-throw: form's handleSubmit catch displays the specific error
      throw e;
    }
  }, [fetchTargets]);

  const handleSelectTarget = useCallback((targetId: string) => {
    setError(null);
    setSelectedTargetId(targetId);
    setView('detail');
  }, []);

  const handleBackToList = useCallback(() => {
    setError(null);
    setView('list');
    setSelectedTargetId(null);
    fetchTargets();
    fetchUnreadCount();
  }, [fetchTargets, fetchUnreadCount]);

  const handleDeleteTarget = useCallback(async (targetId: string) => {
    if (!targetId) return;
    setError(null);
    try {
      await trackRequest('tracking.removeTarget', { id: targetId });
      setView('list');
      setSelectedTargetId(null);
      fetchTargets();
      fetchUnreadCount();
    } catch (e: any) {
      setError(typeof e?.message === 'string' ? e.message : String(e?.message || e || getString('tracking-delete-target-error') || 'Failed to delete target'));
    }
  }, [fetchTargets, fetchUnreadCount]);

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
          <Button variant="outline" size="md" onClick={fetchTargets}>
            {getString('tracking-refresh')}
          </Button>
        </EmptyState>
      </div>
    );
  }

  // ── View routing ──

  if (view === 'add') {
    return (
      <AddTargetForm
        onAdd={handleAddTarget}
        onCancel={() => setView('list')}
      />
    );
  }

  if (view === 'detail' && selectedTargetId) {
    return (
      <TargetDetail
        targetId={selectedTargetId}
        onBack={handleBackToList}
        onDeleteTarget={handleDeleteTarget}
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
            onClick={() => { fetchTargets(); fetchUnreadCount(); }}
          >
            {getString('tracking-view-all')}
          </Button>
        </div>
      )}
      <TargetList
        targets={targets}
        loading={loading}
        onCreateClick={() => setView('add')}
        onSelectTarget={handleSelectTarget}
        onRefresh={() => { fetchTargets(); fetchUnreadCount(); }}
        onDeleteTarget={handleDeleteTarget}
      />
    </>
  );
};

export default TrackingDashboard;
