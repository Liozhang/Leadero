import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getString } from '../../utils/locale';
import { formatCount } from '../../utils/format';
import { toErrorMessage } from '../../utils/error';
import { bridgeRequest } from '../../utils/bridge';
import {
  NAV_ITEMS,
  bridge,
  type ViewType,
  type BrainStats,
  type ExtractionProgress,
  type ExtractionResult,
  type ExtractionStatus,
} from '../Brain/shared';
import { BrainOverview } from '../Brain/tabs/BrainOverview';
import { BrainConceptsTab } from '../Brain/tabs/BrainConceptsTab';
import { BrainInsightsTab } from '../Brain/tabs/BrainInsightsTab';
import { BrainLensTab } from '../Brain/tabs/BrainLensTab';
import EmptyState from '../ui/EmptyState';
import ErrorBoundary from '../ui/ErrorBoundary';
import ErrorBanner from '../ui/ErrorBanner';

/** Hub-specific Brain container: horizontal sub-tabs (Hub style) instead of sidebar navigation.
 *
 * Lifts the same state as BrainDashboard (stats + extraction lifecycle) and reuses the
 * same 4 tab components. Uses bridge() from ../Brain/shared for event subscription. */
export function BrainPane({ isActive }: { isActive?: boolean }): React.ReactElement {
  const [view, setView] = useState<ViewType>('overview');
  const [stats, setStats] = useState<BrainStats | null>(null);
  const [loading, setLoading] = useState(true);
  // keep-alive：子 tab lazy mount + display 切换，保留 concepts/insights/lens 内部 state
  const [mounted, setMounted] = useState<Set<ViewType>>(() => new Set<ViewType>([view]));
  useEffect(() => {
    setMounted(prev => (prev.has(view) ? prev : new Set(prev).add(view)));
  }, [view]);

  // Lifted extraction state — survives tab switches
  const [extractionStatus, setExtractionStatus] = useState<ExtractionStatus>('idle');
  const [extractionProgress, setExtractionProgress] = useState<ExtractionProgress>({ done: 0, total: 0 });
  const [extractionResult, setExtractionResult] = useState<ExtractionResult | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);

  const fetchStats = useCallback(async () => {
    setStatsError(null);
    try {
      const result = await bridgeRequest<BrainStats>('brain.getStats');
      if (result) setStats(result);
    } catch (e: any) {
      setStatsError(toErrorMessage(e) || getString('brain-stats-load-failed'));
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchStats(); }, [fetchStats]);

  // Refresh stats when pane becomes active again (keep-alive: data may be stale)
  const prevActiveRef = useRef(false);
  useEffect(() => {
    if (isActive && !prevActiveRef.current) {
      fetchStats();
    }
    prevActiveRef.current = isActive ?? false;
  }, [isActive, fetchStats]);

  // Subscribe to extraction progress at pane level (survives tab switches)
  useEffect(() => {
    const br = bridge();
    if (!br) return;

    const unsubProgress = br.on('brain.extractionProgress', (payload: any) => {
      setExtractionProgress({ done: payload.done, total: payload.total });
    });
    const unsubComplete = br.on('brain.extractionComplete', (payload: any) => {
      setExtractionStatus('complete');
      setExtractionResult(payload);
      fetchStats();
    });

    return () => { unsubProgress(); unsubComplete(); };
  }, [fetchStats]);

  // Keyboard navigation for sub-tabs (ArrowLeft/Right/Home/End + roving tabindex + focus-follow).
  const brainTabsRef = useRef<HTMLDivElement>(null);
  const handleTabKeyDown = useCallback((e: React.KeyboardEvent) => {
    const ids = NAV_ITEMS.map(i => i.id);
    const idx = ids.indexOf(view);
    if (idx === -1) return;
    let nextIdx = -1;
    switch (e.key) {
      case 'ArrowRight': nextIdx = (idx + 1) % ids.length; break;
      case 'ArrowLeft':  nextIdx = (idx - 1 + ids.length) % ids.length; break;
      case 'Home':       nextIdx = 0; break;
      case 'End':        nextIdx = ids.length - 1; break;
      default: return;
    }
    e.preventDefault();
    setView(ids[nextIdx]);
    // Focus-follow: move focus to the newly active tab button
    requestAnimationFrame(() => {
      const btns = brainTabsRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
      btns?.[nextIdx]?.focus();
    });
  }, [view]);

  return (
    <ErrorBoundary>
      <div className="hub-brain-pane">
        <div className="hub-brain-tabs" role="tablist" ref={brainTabsRef} onKeyDown={handleTabKeyDown}>
          {NAV_ITEMS.map(item => (
            <button
              type="button"
              key={item.id}
              className={`hub-brain-tab${view === item.id ? ' active' : ''}`}
              role="tab"
              aria-selected={view === item.id}
              tabIndex={view === item.id ? 0 : -1}
              onClick={() => setView(item.id)}
            >
              <item.icon />
              {getString(item.labelKey)}
            </button>
          ))}
          <div className="hub-brain-tabs-spacer" />
          {stats && (
            <span className="hub-brain-tabs-stats">
              {formatCount(stats.totalKnowledge)} {getString('brain-stats-concepts')} · {formatCount(stats.totalRelations)} {getString('brain-stats-relations')} · {formatCount(Object.keys(stats.byDomain).length)} {getString('brain-stats-domains')}
            </span>
          )}
          {extractionStatus === 'running' && (
            <span className="hub-brain-tabs-extraction-badge">
              <div className="leadero-spinner leadero-spinner-sm" />
              {extractionProgress.total > 0
                ? `${extractionProgress.done}/${extractionProgress.total}`
                : getString('common-loading')}
            </span>
          )}
        </div>

        {statsError && (
          <ErrorBanner message={statsError} onDismiss={() => setStatsError(null)} />
        )}

        <div className="hub-brain-content">
          {loading ? (
            <EmptyState icon={<div className="leadero-spinner" />}>
              <div>{getString('common-loading')}</div>
            </EmptyState>
          ) : (
            <>
              {/* overview 不 keep-alive（依赖 stats/extraction state，每次切回都需最新） */}
              {view === 'overview' && (
                <BrainOverview
                  stats={stats}
                  onNavigate={setView}
                  extractionStatus={extractionStatus}
                  extractionProgress={extractionProgress}
                  extractionResult={extractionResult}
                  onSetExtractionStatus={setExtractionStatus}
                  onSetExtractionProgress={setExtractionProgress}
                  onSetExtractionResult={setExtractionResult}
                />
              )}
              {/* concepts/insights/lens：keep-alive（保留搜索/分页/展开等内部 state） */}
              {mounted.has('concepts') && (
                <div style={{ display: view === 'concepts' ? 'block' : 'none' }}>
                  <BrainConceptsTab />
                </div>
              )}
              {mounted.has('insights') && (
                <div style={{ display: view === 'insights' ? 'block' : 'none' }}>
                  <BrainInsightsTab />
                </div>
              )}
              {mounted.has('lens') && (
                <div style={{ display: view === 'lens' ? 'block' : 'none' }}>
                  <BrainLensTab />
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </ErrorBoundary>
  );
}
