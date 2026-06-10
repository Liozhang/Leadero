/**
 * PaperRecommendPanel — Sidebar panel showing related paper recommendations
 * for the currently selected Zotero item.
 *
 * Categories: Citations, Cited By, Similar, In Library.
 * Data flows via bridge notify/onBackendEvent pattern.
 */

import React, { useEffect, useState, useCallback } from 'react';
import type { RecommendationResult } from '../../../core/crosslink/PaperRecommendService';
import { RecommendCategory } from './RecommendCategory';
import { sendToBackend, onBackendEvent } from '../../utils/bridge';
import { getString } from '../../utils/locale';

interface PaperRecommendPanelProps {
  onClose: () => void;
}

export function PaperRecommendPanel({ onClose }: PaperRecommendPanelProps) {
  const [result, setResult] = useState<RecommendationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Listen for recommendation data via progress events
  useEffect(() => {
    const unsub1 = onBackendEvent('progress', (event: any) => {
      if (event?.type === 'recommendations_loaded') {
        setResult(event.data);
        setLoading(false);
      } else if (event?.type === 'recommendations_updated') {
        setResult(event.data);
      } else if (event?.type === 'recommendations_error') {
        setError(event.data?.error || 'Unknown error');
        setLoading(false);
      }
    });

    return unsub1;
  }, []);

  // Request recommendations on mount
  useEffect(() => {
    sendToBackend('getRecommendations', {});
  }, []);

  const visibleCategories = result?.categories.filter(
    c => c.error !== 'no_doi'
  ) || [];

  return (
    <div className="recommend-panel">
      <div className="recommend-panel-header">
        <span className="recommend-panel-title">{getString('recommend-panel-title')}</span>
        <button className="recommend-panel-close" onClick={onClose}>
          {'\u00D7'}
        </button>
      </div>

      <div className="recommend-panel-content">
        {loading && !result && (
          <div className="recommend-panel-loading">
            <div className="brain-spinner" />
            <div className="recommend-panel-loading-text">
              {getString('recommend-panel-loading')}
            </div>
          </div>
        )}

        {error && (
          <div className="recommend-panel-error">{error}</div>
        )}

        {!loading && result && visibleCategories.length === 0 && (
          <div className="recommend-panel-empty">
            {getString('recommend-panel-empty')}
          </div>
        )}

        {result && visibleCategories.map(cat => (
          <RecommendCategory key={cat.key} category={cat} />
        ))}
      </div>
    </div>
  );
}
