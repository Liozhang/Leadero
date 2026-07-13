import React, { useCallback, useEffect, useState } from 'react';
import { getString } from '../../utils/locale';
import {
  brainRequest,
  bridge,
  NAV_ITEMS,
  type BrainStats,
  type ExtractionProgress,
  type ExtractionResult,
  type ExtractionStatus,
  type ViewType,
} from './shared';
import { BrainOverview } from './tabs/BrainOverview';
import { BrainConceptsTab } from './tabs/BrainConceptsTab';
import { BrainInsightsTab } from './tabs/BrainInsightsTab';
import { BrainLensTab } from './tabs/BrainLensTab';
import EmptyState from '../ui/EmptyState';
import ErrorBoundary from '../ui/ErrorBoundary';

/** Brain Dashboard: navigation shell + view switcher.
 *
 *  Owns dashboard-level state (stats + lifted extraction state that must
 *  survive tab switches). Tab content is rendered by dedicated components
 *  under ./tabs and ./panels. */
export function BrainDashboard(): React.ReactElement {
  const [view, setView] = useState<ViewType>('overview');
  const [stats, setStats] = useState<BrainStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  // Lifted extraction state — survives tab switches
  const [extractionStatus, setExtractionStatus] = useState<ExtractionStatus>('idle');
  const [extractionProgress, setExtractionProgress] = useState<ExtractionProgress>({ done: 0, total: 0 });
  const [extractionResult, setExtractionResult] = useState<ExtractionResult | null>(null);

  const fetchStats = useCallback(async () => {
    setStatsError(null);
    try {
      const result = await brainRequest<BrainStats>('brain.getStats');
      if (result) setStats(result);
    } catch (e: any) {
      setStatsError(e?.message || getString('brain-stats-load-failed'));
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchStats(); }, [fetchStats]);

  // Subscribe to extraction progress at dashboard level (survives tab switches)
  useEffect(() => {
    const unsubProgress = bridge().on('brain.extractionProgress', (payload: any) => {
      setExtractionProgress({ done: payload.done, total: payload.total });
    });

    const unsubComplete = bridge().on('brain.extractionComplete', (payload: any) => {
      setExtractionStatus('complete');
      setExtractionResult(payload);
      fetchStats();
    });

    return () => { unsubProgress(); unsubComplete(); };
  }, [fetchStats]);

  return (
    <ErrorBoundary>
      <div className="leadero-brain-dashboard">
        <nav className="leadero-brain-nav">
          <div className="leadero-brain-nav-header">{getString('brain-dash-title')}</div>
          {NAV_ITEMS.map(item => (
            <button
              key={item.id}
              className={`leadero-brain-nav-item ${view === item.id ? 'active' : ''}`}
              onClick={() => setView(item.id)}
            >
              <item.icon />
              <span>{getString(item.labelKey)}</span>
            </button>
          ))}
          <div className="leadero-brain-nav-spacer" />
          {stats && (
            <div className="leadero-brain-nav-stats">
              {stats.totalKnowledge} {getString('brain-stats-concepts')} · {stats.totalRelations} {getString('brain-stats-relations')} · {Object.keys(stats.byDomain).length} {getString('brain-stats-domains')}
            </div>
          )}
          {extractionStatus === 'running' && (
            <div className="leadero-brain-nav-extraction-badge">
              <div className="leadero-spinner leadero-spinner-sm" />
              {extractionProgress.done}/{extractionProgress.total}
            </div>
          )}
        </nav>

        <main className="leadero-brain-content">
          {loading ? (
            <EmptyState icon={<div className="leadero-spinner" />}>
              <div className="leadero-brain-loading-text">{getString('common-loading')}</div>
            </EmptyState>
          ) : statsError ? (
            <EmptyState title={getString('brain-stats-load-failed')} desc={statsError}>
              <button
                type="button"
                className="leadero-brain-retry-btn"
                onClick={() => { setLoading(true); void fetchStats(); }}
              >
                {getString('btn-retry')}
              </button>
            </EmptyState>
          ) : (
            <>
              {view === 'overview' && (
                <BrainOverview
                  stats={stats}
                  onNavigate={setView}
                  onRefresh={fetchStats}
                  extractionStatus={extractionStatus}
                  extractionProgress={extractionProgress}
                  extractionResult={extractionResult}
                  onSetExtractionStatus={setExtractionStatus}
                  onSetExtractionProgress={setExtractionProgress}
                  onSetExtractionResult={setExtractionResult}
                />
              )}
              {view === 'concepts' && <BrainConceptsTab />}
              {view === 'insights' && <BrainInsightsTab />}
              {view === 'lens' && <BrainLensTab />}
            </>
          )}
        </main>
      </div>
    </ErrorBoundary>
  );
}
