/**
 * ResearchDashboard — Root component for Deep Research standalone window.
 *
 * Two-column layout: nav panel (280px) + content panel (flex:1).
 * Nav: header + "+" button, filter tabs, task list.
 * Content: switches between EmptyResearchState / NewResearchForm / ActiveResearchView / CompletedResearchView.
 *
 * Uses PostMessageBridge for all communication, same pattern as BrainDashboard.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { PostMessageBridge } from '../../bridge/PostMessageBridge';
import { getString } from '../../utils/locale';
import {
  type ResearchDashView,
  type ResearchDashFilter,
  type ResearchSessionSummary,
} from '../../atoms/researchWindow';
import type { ResearchConfig } from '../../../core/research/types';

import { EmptyResearchState } from './EmptyResearchState';
import { TaskCard } from './TaskCard';
import { NewResearchForm } from './NewResearchForm';
import { ActiveResearchView } from './ActiveResearchView';
import { CompletedResearchView } from './CompletedResearchView';

const bridge = (): PostMessageBridge => (window as any).__bridge;

/** Unwrap bridge response: { success, data } → data, or null on failure. */
async function researchRequest<T = any>(method: string, payload?: any): Promise<T | null> {
  const b = (window as any).__bridge;
  if (!b) return null;
  const res = await b.request<{ success?: boolean; data?: T; error?: string }>(method, payload);
  if (res?.success && res.data != null) return res.data;
  if (res?.error) throw new Error(res.error);
  return null;
}

/* ── Filter tab definitions ── */
const FILTER_TABS: { id: ResearchDashFilter; labelKey: string }[] = [
  { id: 'all', labelKey: 'research-filter-all' },
  { id: 'running', labelKey: 'research-filter-running' },
  { id: 'paused', labelKey: 'research-filter-paused' },
  { id: 'completed', labelKey: 'research-filter-completed' },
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

/* ── Main Component ── */

export function ResearchDashboard(): React.ReactElement {
  const [view, setView] = useState<ResearchDashView>('empty');
  const [filter, setFilter] = useState<ResearchDashFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ResearchSessionSummary[]>([]);
  const [progress, setProgress] = useState({
    version: 0, phaseEvents: [] as any[], latestDetail: '', stage: '',
    dimensions: [] as string[], sections: [] as string[], toolCallCount: 0,
  });
  const [loading, setLoading] = useState(true);

  const progressRef = useRef(progress);
  progressRef.current = progress;

  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;

  /* ── Load sessions on mount ── */
  const loadSessions = useCallback(async () => {
    try {
      const result = await researchRequest<ResearchSessionSummary[]>('research.listSessions');
      if (Array.isArray(result)) {
        setSessions(result);
      }
    } catch { /* bridge error */ }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  /* ── Subscribe to notifications ── */
  useEffect(() => {
    const unsubProgress = bridge().on('research.progress', (payload: any) => {
      setProgress(prev => {
        // Merge progress data from notification
        const next = { ...prev, version: prev.version + 1 };
        if (payload.phaseEvents) next.phaseEvents = payload.phaseEvents;
        if (payload.latestDetail != null) next.latestDetail = payload.latestDetail;
        if (payload.stage) next.stage = payload.stage;
        if (payload.dimensions) next.dimensions = payload.dimensions;
        if (payload.sections) next.sections = payload.sections;
        if (payload.toolCallCount != null) next.toolCallCount = payload.toolCallCount;
        return next;
      });
    });

    const unsubCompleted = bridge().on('research.completed', async (payload: any) => {
      // Refresh sessions list, switch selected session to completed view
      await loadSessions();
      if (payload?.sessionId) {
        setSelectedId(payload.sessionId);
        setView('completed');
      }
    });

    const unsubPaused = bridge().on('research.paused', async () => {
      await loadSessions();
    });

    const unsubError = bridge().on('research.error', async (payload: any) => {
      await loadSessions();
      if (payload?.sessionId) {
        setSelectedId(payload.sessionId);
        setView('completed');
      }
    });

    return () => {
      unsubProgress();
      unsubCompleted();
      unsubPaused();
      unsubError();
    };
  }, [loadSessions]);

  /* ── Filtered sessions ── */
  const filteredSessions = sessions.filter(s => sessionMatchesFilter(s, filter));

  /* ── Selected session ── */
  const selectedSession = sessions.find(s => s.id === selectedId) ?? null;

  /* ── Handlers ── */

  const handleFilterChange = (newFilter: ResearchDashFilter) => {
    setFilter(newFilter);
  };

  const handleTaskClick = (session: ResearchSessionSummary) => {
    setSelectedId(session.id);
    setView(statusToView(session.status));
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
        // Refresh sessions list
        await loadSessions();
      }
    } catch (e: any) {
      // Error handling — the bridge will surface errors
      // For now just stay on the form
    }
  };

  const handleCancel = async () => {
    if (!selectedId) return;
    try {
      await researchRequest('research.cancel', { sessionId: selectedId });
    } catch { /* silent */ }
  };

  const handleResume = async () => {
    if (!selectedId) return;
    try {
      await researchRequest('research.resume', { sessionId: selectedId });
    } catch { /* silent */ }
  };

  const handleCopy = async () => {
    const report = selectedSession?.report;
    const content = report?.fullContent || report?.summary || '';
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
    } catch { /* silent */ }
  };

  const handleExport = () => {
    const report = selectedSession?.report;
    const content = report?.fullContent || report?.summary || '';
    if (!content) return;
    try {
      const blob = new Blob([content], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `research-${selectedSession?.id || Date.now()}.md`;
      a.click();
      URL.revokeObjectURL(url);
    } catch { /* silent */ }
  };

  /* ── Render ── */

  return (
    <div className="research-dash">
      {/* Left nav panel */}
      <nav className="research-dash-nav">
        <div className="research-dash-nav-header">
          <span>{getString('research-dash-title')}</span>
          <button className="brain-btn brain-btn-primary" style={{ padding: '2px 8px', fontSize: 'var(--text-sm)' }} onClick={handleNewResearch}>
            +
          </button>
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
            <div className="brain-spinner" style={{ margin: 'var(--space-4) auto' }} />
          ) : filteredSessions.length === 0 ? (
            <div className="research-dash-empty-list">
              {getString('research-no-sessions')}
            </div>
          ) : (
            filteredSessions.map(session => (
              <TaskCard
                key={session.id}
                session={session}
                isSelected={selectedId === session.id}
                onClick={() => handleTaskClick(session)}
              />
            ))
          )}
        </div>
      </nav>

      {/* Right content panel */}
      <main className="research-dash-content">
        {loading ? (
          <div className="brain-spinner" style={{ margin: 'auto' }} />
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
        ) : view === 'active' && selectedSession ? (
          <ActiveResearchView
            session={selectedSession}
            isPaused={selectedSession.status === 'paused'}
            progress={progress}
            onCancel={handleCancel}
            onResume={handleResume}
          />
        ) : view === 'completed' && selectedSession ? (
          <CompletedResearchView
            session={selectedSession}
            onCopy={handleCopy}
            onExport={handleExport}
          />
        ) : (
          <EmptyResearchState onStartNew={handleNewResearch} />
        )}
      </main>
    </div>
  );
}
