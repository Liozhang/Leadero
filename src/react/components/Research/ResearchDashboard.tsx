/**
 * ResearchDashboard — Root component for Deep Research standalone window.
 *
 * Two-column layout: nav panel (220px) + content panel (flex:1).
 * Nav: header + "+" button, filter tabs, task list.
 * Content: switches between EmptyResearchState / NewResearchForm / ActiveResearchView / CompletedResearchView.
 *
 * Uses PostMessageBridge for all communication, same pattern as BrainDashboard.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { getString } from '../../utils/locale';
import {
  type ResearchDashView,
  type ResearchDashFilter,
  type ResearchSessionSummary,
} from '../../atoms/researchWindow';
import type { ResearchConfig, ResearchReport } from '../../../core/research/types';

import { EmptyResearchState } from './EmptyResearchState';
import { TaskCard } from './TaskCard';
import { NewResearchForm } from './NewResearchForm';
import { ActiveResearchView } from './ActiveResearchView';
import { CompletedResearchView } from './CompletedResearchView';

import { researchRequest } from './researchRequest';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import ErrorBoundary from '../ui/ErrorBoundary';

const bridge = (): any => (window as any).__bridge;

/* ── Filter tab definitions ── */
const FILTER_TABS: { id: ResearchDashFilter; labelKey: string }[] = [
  { id: 'all', labelKey: 'common-all' },
  { id: 'running', labelKey: 'research-filter-running' },
  { id: 'paused', labelKey: 'status-paused' },
  { id: 'completed', labelKey: 'status-completed' },
];

/* ── Helpers ── */

function sessionMatchesFilter(session: ResearchSessionSummary, filter: ResearchDashFilter): boolean {
  switch (filter) {
    case 'running': return session.status === 'executing';
    case 'paused': return session.status === 'paused';
    case 'completed': return session.status === 'completed' || session.status === 'failed' || session.status === 'cancelled';
    default: return true;
  }
}

function statusToView(status: string): ResearchDashView {
  switch (status) {
    case 'executing': return 'active';
    case 'paused': return 'active';
    case 'completed': return 'completed';
    default: return 'completed';
  }
}

type Notification = { type: 'success' | 'error'; message: string } | null;

/* ── Main Component ── */

export function ResearchDashboard(): React.ReactElement {
  const [view, setView] = useState<ResearchDashView>('empty');
  const [filter, setFilter] = useState<ResearchDashFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ResearchSessionSummary[]>([]);
  // Track sessions that have already triggered a refresh on their first
  // progress event. Without this, a freshly started session doesn't appear
  // in the task list / active view because handleStartResearch's loadSessions
  // races ahead of the backend's saveSession (bridge responds immediately,
  // startPipeline is fire-and-forget). The first 'research.progress' event
  // is emitted only after saveSession completes — a reliable readiness signal.
  const sessionFirstLoadDoneRef = useRef<Set<string>>(new Set());
  const [progress, setProgress] = useState<{
    version: number;
    phaseEvents: any[];
    latestDetail: string;
    stage: string;
    dimensions: string[];
    sections: string[];
    toolCallCount: number;
    warnings: string[];
    semanticProgress?: {
      evidenceCount: number;
      dimensionsDiscovered: number;
      dimensionsInvestigated: number;
      learningsCount: number;
      warningsCount: number;
      sectionsCompleted: number;
      sectionsTotal: number;
    };
    directionHint?: 'on_track' | 'exploring' | 'narrowing' | 'stuck' | 'pivoting';
    directionDescription?: string;
  }>({
    version: 0, phaseEvents: [] as unknown[], latestDetail: '', stage: '',
    dimensions: [] as string[], sections: [] as string[], toolCallCount: 0,
    warnings: [] as string[],
  });
  const [loading, setLoading] = useState(true);
  const [notification, setNotification] = useState<Notification>(null);

  const progressRef = useRef(progress);
  progressRef.current = progress;

  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;

  /* ── Notification with auto-dismiss ── */
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
    if (timerRef.current) clearTimeout(timerRef.current);
    if (type === 'success') {
      timerRef.current = setTimeout(() => setNotification(null), 3000);
    }
  }, []);

  const dismissNotification = useCallback(() => {
    setNotification(null);
  }, []);

  /* ── Load sessions on mount ── */
  const loadSessions = useCallback(async () => {
    try {
      const result = await researchRequest<ResearchSessionSummary[]>('research.listSessions');
      if (Array.isArray(result)) {
        setSessions(result);
      }
    } catch (e: any) {
      notify('error', e?.message || 'Failed to load sessions');
    }
    setLoading(false);
  }, [notify]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  /* ── Subscribe to notifications ── */
  useEffect(() => {
    // cancelled flag: async 订阅回调在 await 后须检查，防止卸载后 setState
    let cancelled = false;

    const mergeProgress = (info: any) => {
      if (cancelled) return;
      // First progress event for a session implies the backend has finished
      // saveSession (PipelineEngine emits 'Starting pipeline...' right after).
      // Refresh once so the new session shows up in the task list and the
      // active view's selectedSession resolves, ending the bare-spinner state.
      const sid = info?.sessionId;
      if (sid && typeof sid === 'string' && !sessionFirstLoadDoneRef.current.has(sid)) {
        sessionFirstLoadDoneRef.current.add(sid);
        loadSessions();
      }

      setProgress(prev => {
        const next = { ...prev, version: prev.version + 1 };

        // Phase event: backend sends { type: 'phase', phase: { name, index, total, subIndex?, subTotal? }, detail }
        if (info?.type === 'phase' && info?.phase) {
          const existing = [...next.phaseEvents];
          const idx = existing.findIndex(e => e.phase.name === info.phase.name);
          const entry = { phase: info.phase, detail: info.detail };
          if (idx >= 0) {
            existing[idx] = entry;
          } else {
            existing.push(entry);
          }
          next.phaseEvents = existing;
        }

        if (info?.dimensions) next.dimensions = info.dimensions;
        if (info?.sections) next.sections = info.sections;
        if (info?.toolCallCount != null) next.toolCallCount = info.toolCallCount;
        if (info?.detail) next.latestDetail = info.detail;
        if (info?.stage) next.stage = info.stage;
        if (info?.warnings?.length) {
          next.warnings = [...new Set([...next.warnings, ...info.warnings])];
        }
        // Semantic progress snapshot (P2-11) — overwrite with latest from engine
        if (info?.semanticProgress) next.semanticProgress = info.semanticProgress;
        if (info?.directionHint) next.directionHint = info.directionHint;
        if (info?.directionDescription != null) next.directionDescription = info.directionDescription;

        return next;
      });
    };

    // Dedicated channel from ResearchWindowBridge (standalone research window)
    const unsubDedicated = bridge().on('research.progress', mergeProgress);
    // Generic progress channel from ChatWindowBridge (chat-initiated research)
    const unsubGeneric = bridge().on('progress', (event: any) => {
      if (cancelled) return;
      if (event?.type === 'research_progress' && event?.info) {
        mergeProgress(event.info);
      }
      // State-transition events from ChatWindowBridge refresh the session list
      if (event?.type === 'research_paused' || event?.type === 'error') {
        loadSessions();
      }
    });

    const unsubCompleted = bridge().on('research.completed', async (payload: any) => {
      // Refresh sessions list, switch selected session to completed view
      await loadSessions();
      if (cancelled) return;
      if (payload?.sessionId) {
        setSelectedId(payload.sessionId);
        setView('completed');
      }
    });

    const unsubPaused = bridge().on('research.paused', async (payload: any) => {
      await loadSessions();
      if (cancelled) return;
      // I2 UI side: surface pause visibly. Previously only refreshed sessions
      // silently — user saw spinner and thought pipeline was still running.
      notify('success', 'Research paused — review results and click Resume to continue');
      if (payload?.sessionId) {
        setSelectedId(payload.sessionId);
        setView('active');
      }
    });

    const unsubError = bridge().on('research.error', async (payload: any) => {
      await loadSessions();
      if (cancelled) return;
      // C1: surface error visibly to user. Previously only switched view silently —
      // user saw empty completed page with no indication of failure.
      notify('error', payload?.error || 'Research failed');
      if (payload?.sessionId) {
        setSelectedId(payload.sessionId);
        setView('completed');
      }
    });

    return () => {
      cancelled = true;
      unsubDedicated();
      unsubGeneric();
      unsubCompleted();
      unsubPaused();
      unsubError();
    };
  }, [loadSessions]);

  /* ── Filtered sessions ── */
  const filteredSessions = sessions.filter(s => sessionMatchesFilter(s, filter));

  /* ── Selected session ── */
  const selectedSession = sessions.find(s => s.sessionId === selectedId) ?? null;

  /* ── Handlers ── */

  const handleFilterChange = (newFilter: ResearchDashFilter) => {
    setFilter(newFilter);
  };

  const handleTaskClick = (session: ResearchSessionSummary) => {
    setSelectedId(session.sessionId);
    setView(statusToView(session.status));
    setProgress(prev => ({
      ...prev,
      version: 0, phaseEvents: [], latestDetail: '', stage: '',
      dimensions: [], sections: [], toolCallCount: 0,
      warnings: [],
      semanticProgress: undefined,
      directionHint: undefined,
      directionDescription: undefined,
    }));
  };

  const handleNewResearch = () => {
    setSelectedId(null);
    setView('new');
  };

  const handleStartResearch = async (config: ResearchConfig) => {
    try {
      const result = await researchRequest<{ sessionId: string }>('research.start', config);
      if (result?.sessionId) {
        setSelectedId(result.sessionId);
        setView('active');
        await loadSessions();
      }
    } catch (e: any) {
      notify('error', e?.message || 'Failed to start research');
    }
  };

  const handleCancel = async () => {
    if (!selectedId) return;
    try {
      await researchRequest('research.cancel', { sessionId: selectedId });
    } catch (e: any) {
      notify('error', e?.message || 'Failed to cancel research');
    }
  };

  const handleResume = async () => {
    if (!selectedId) return;
    try {
      await researchRequest('research.resume', { sessionId: selectedId });
    } catch (e: any) {
      notify('error', e?.message || 'Failed to resume research');
    }
  };

  const handleDelete = async (sessionId: string) => {
    try {
      await researchRequest('research.deleteSession', { sessionId });
      setSessions(prev => prev.filter(s => s.sessionId !== sessionId));
      if (selectedId === sessionId) {
        setSelectedId(null);
        setView('empty');
      }
      notify('success', getString('research-delete-success'));
    } catch (e: any) {
      notify('error', e?.message || 'Failed to delete research');
    }
  };

  const handleRetry = async () => {
    if (!selectedSession) return;
    // Clear stale progress data from the previous failed run
    setProgress({
      version: 0, phaseEvents: [], latestDetail: '', stage: '',
      dimensions: [], sections: [], toolCallCount: 0, warnings: [],
      semanticProgress: undefined,
      directionHint: undefined,
      directionDescription: undefined,
    });
    try {
      await researchRequest('research.resume', { sessionId: selectedSession.sessionId });
      setView('active');
      await loadSessions();
    } catch (e: any) {
      notify('error', e?.message || 'Failed to retry research');
    }
  };

  const handleCopy = async () => {
    const report = selectedSession?.report as ResearchReport | undefined | null;
    const content = report?.fullContent || report?.summary || '';
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      notify('success', getString('copy-success'));
    } catch {
      notify('error', getString('copy-failed'));
    }
  };

  const handleExport = () => {
    const report = selectedSession?.report;
    const content = report?.fullContent || report?.summary || '';
    if (!content) {
      notify('error', getString('research-export-empty'));
      return;
    }
    try {
      const blob = new Blob([content], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `research-${selectedSession?.sessionId || Date.now()}.md`;
      a.click();
      URL.revokeObjectURL(url);
      notify('success', getString('research-export-success'));
    } catch {
      notify('error', getString('research-export-failed'));
    }
  };

  /* ── Render ── */

  return (
    <ErrorBoundary>
      <div className="research-dash">
        {/* Notification banner (success / error) */}
        {notification && (
          <div className={`research-dash-notification research-dash-notification-${notification.type}`}>
            <span>{notification.message}</span>
            <button
              className="research-dash-notification-close"
              onClick={dismissNotification}
              title={getString('research-dash-notification-close')}
              aria-label={getString('research-dash-notification-close')}
            >
              {'\u2715'}
            </button>
          </div>
        )}

        {/* Left nav panel */}
        <nav className="research-dash-nav">
          <div className="research-dash-nav-header">
            <span>{getString('research-dash-title')}</span>
            <Button variant="solid" size="md" onClick={handleNewResearch} title={getString('research-start-new')}>
              +
            </Button>
          </div>

          {/* Filter tabs */}
          <div className="research-dash-filters">
            {FILTER_TABS.map(tab => (
              <button
                key={tab.id}
                className={`research-dash-filter${filter === tab.id ? ' active' : ''}`}
                onClick={() => handleFilterChange(tab.id)}
              >
                {getString(tab.labelKey)}
              </button>
            ))}
          </div>

          {/* Task list */}
          <div className="research-dash-tasks">
            {loading ? (
              <div className="leadero-spinner" style={{ margin: 'var(--space-4) auto' }} />
            ) : filteredSessions.length === 0 ? (
              <EmptyState desc={getString('research-no-sessions')} />
            ) : (
              filteredSessions.map(session => (
                <TaskCard
                  key={session.sessionId}
                  session={session}
                  isSelected={selectedId === session.sessionId}
                  onClick={() => handleTaskClick(session)}
                  onDelete={() => handleDelete(session.sessionId)}
                />
              ))
            )}
          </div>
        </nav>

        {/* Right content panel */}
        <main className="research-dash-content">
          {loading ? (
            <div className="leadero-spinner" style={{ margin: 'auto' }} />
          ) : view === 'empty' ? (
            <EmptyResearchState onStartNew={handleNewResearch} />
          ) : view === 'new' ? (
            <NewResearchForm
              onStart={handleStartResearch}
              onCancel={() => {
                if (sessions.length > 0) {
                  setView('empty');
                }
              }}
            />
          ) : view === 'active' ? (
            selectedSession ? (
              <ActiveResearchView
                key={selectedSession.sessionId}
                session={selectedSession}
                isPaused={selectedSession.status === 'paused'}
                progress={progress}
                warnings={progress.warnings}
                onCancel={handleCancel}
                onResume={handleResume}
              />
            ) : (
              <div className="leadero-spinner" style={{ margin: 'auto' }} />
            )
          ) : view === 'completed' && selectedSession ? (
            <CompletedResearchView
              session={selectedSession}
              onCopy={handleCopy}
              onExport={handleExport}
              onDelete={() => handleDelete(selectedSession.sessionId)}
              onRetry={handleRetry}
            />
          ) : (
            <EmptyResearchState onStartNew={handleNewResearch} />
          )}
        </main>
      </div>
    </ErrorBoundary>
  );
}
