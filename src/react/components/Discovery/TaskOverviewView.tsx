/**
 * TaskOverviewView — Research task execution progress and completed report,
 * embedded within DomainDetail's Overview area.
 *
 * Combines ActiveResearchView (progress phases) and CompletedResearchView
 * (report + bibliography) into a single component that renders based on
 * the task session state.
 *
 * @module react/components/Discovery/TaskOverviewView
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';
import { getString } from '../../utils/locale';
import { discRequest } from '../../utils/discoveryBridge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import { SubtaskList, PHASE_ORDER, PHASE_LABELS, PROJECT_PHASE_ORDER, PROJECT_PHASE_LABELS } from '../Research/SubtaskList';

// ── Types ──

interface PhaseEventData {
  phase: { name: string; index?: number; total?: number; subIndex?: number; subTotal?: number };
  detail: string;
}

interface TaskSession {
  sessionId: string;
  question: string;
  status: string;
  createdAt: number;
  updatedAt: number;
  report?: {
    fullContent?: string;
    summary?: string;
    confidence?: number;
    bibliography?: Array<{
      citation: string;
      type: string;
      excerpt?: string;
      itemId?: number;
      noteId?: number;
    }>;
  };
  error?: string;
  researchCollectionId?: number;
}

interface Props {
  domainId: string;
  sessionId: string;
  onCancel: () => void;
  /**
   * When true, use the Research Project (Domain Discovery mining) 4-phase
   * pipeline labels instead of the default Research 5-phase labels.
   * See src/core/pipeline/presets/research-project.ts.
   */
  isMining?: boolean;
}

// ── Component ──

export const TaskOverviewView: React.FC<Props> = ({ domainId, sessionId, onCancel, isMining }) => {
  const [cancelError, setCancelError] = useState<string | null>(null);

  const handleCancel = useCallback(async () => {
    setCancelError(null);
    try {
      await discRequest('discovery.cancelTask', { domainId, sessionId });
      onCancel();
    } catch (e: any) {
      // Cancel failed — surface error locally without unmounting the view
      setCancelError(typeof e?.message === 'string' ? e.message : String(e?.message || e));
    }
  }, [domainId, sessionId, onCancel]);
  const [session, setSession] = useState<TaskSession | null>(null);
  const [progress, setProgress] = useState<{
    version: number;
    phaseEvents: PhaseEventData[];
    latestDetail: string;
    stage: string;
    dimensions: string[];
    sections: string[];
    toolCallCount: number;
  }>({
    version: 0,
    phaseEvents: [],
    latestDetail: '',
    stage: '',
    dimensions: [],
    sections: [],
    toolCallCount: 0,
  });

  // Fetch session state
  const fetchIdRef = useRef(0);
  const fetchSession = useCallback(async () => {
    const thisId = ++fetchIdRef.current;
    try {
      const data = await discRequest<TaskSession>('discovery.getTaskSession', { domainId, sessionId });
      if (thisId !== fetchIdRef.current) return;
      if (data) setSession(data);
    } catch { /* non-blocking */ }
  }, [domainId, sessionId]);

  useEffect(() => { fetchSession(); }, [fetchSession]);

  // Listen for progress events via bridge
  // ResearchOrchestrator sends individual events (type:'phase' with single phase object),
  // not pre-assembled phaseEvents arrays. We accumulate locally like useProgressEvents.ts.
  useEffect(() => {
    const b = (window as any).__bridge;
    if (!b) return;
    const unsub = b.on('discovery.taskProgress', (payload: any) => {
      if (payload?.sessionId !== sessionId) return;

      // Synthesis events from bridge (stage:'paused', 'done', 'error')
      if (payload.stage === 'paused' || payload.stage === 'done' || payload.stage === 'error') {
        fetchSession(); // Refresh status/report before rendering paused or completed state
        return;
      }

      // Accumulate phase events from individual ResearchProgressEvent objects
      setProgress(prev => {
        const next = {
          version: prev.version + 1,
          phaseEvents: [...prev.phaseEvents],
          latestDetail: prev.latestDetail,
          stage: payload.stage || prev.stage,
          dimensions: [...prev.dimensions],
          sections: [...prev.sections],
          toolCallCount: payload.toolCallCount ?? prev.toolCallCount,
        };

        if (payload.type === 'phase' && payload.phase) {
          const existIdx = next.phaseEvents.findIndex(
            (e) => e.phase.name === payload.phase.name,
          );
          if (existIdx >= 0) {
            next.phaseEvents[existIdx] = { phase: payload.phase, detail: payload.detail };
          } else {
            next.phaseEvents.push({ phase: payload.phase, detail: payload.detail });
          }
          next.latestDetail = ''; // phase events carry structured label
        }

        if (payload.dimensions?.length > 0) {
          next.dimensions = payload.dimensions;
        }
        if (payload.sections?.length > 0) {
          next.sections = payload.sections;
        }
        if (payload.detail && payload.type !== 'phase') {
          next.latestDetail = payload.detail;
        }

        return next;
      });
    });
    return () => { unsub(); };
  }, [sessionId, fetchSession]);

  if (!session) {
    return (
      <EmptyState icon={<div className="leadero-spinner" />} title={getString('common-loading')} />
    );
  }

  const isActive = ['executing', 'paused'].includes(session.status);
  const isCompleted = session.status === 'completed' || session.status === 'failed';
  const isPaused = session.status === 'paused';

  async function onResume() {
    try {
      await discRequest('discovery.resumeTask', { domainId, sessionId });
      fetchSession(); // Refresh — orchestrator will send progress events
    } catch {
      fetchSession(); // Refresh to show updated state
    }
  }

  return (
    <div className="research-dash-task-overview">
      {/* Task header */}
      <div className="research-dash-task-header">
        <div className="research-dash-task-question">{session.question}</div>
        <div className="research-dash-task-meta">
          <TaskStatusBadge
            status={session.status}
            label={getString(`research-status-${session.status}`) || session.status}
          />
          {getString('research-report-date', { date: new Date(session.updatedAt || session.createdAt).toLocaleString() })}
          {isCompleted && (
            <Button
              size="md"
              variant="outline"
              className="discovery-task-back"
              onClick={onCancel}
            >
              {getString('btn-back')}
            </Button>
          )}
        </div>
      </div>

      {/* Cancel error banner (kept local; does not unmount the view) */}
      {cancelError && (
        <div className="discovery-error-banner">
          <span>{cancelError}</span>
          <button onClick={() => setCancelError(null)} className="discovery-error-banner-close" title={getString('discovery-error-close')}>x</button>
        </div>
      )}

      {/* Active: progress view */}
      {isActive && (
        <TaskProgressView
          progress={progress}
          isPaused={isPaused}
          onCancel={handleCancel}
          onResume={onResume}
          isMining={isMining}
        />
      )}

      {/* Completed: report + bibliography */}
      {isCompleted && (
        <TaskReportView session={session} />
      )}
    </div>
  );
};

// ── Progress View (from ActiveResearchView) ──

function TaskProgressView({
  progress,
  isPaused,
  onCancel,
  onResume,
  isMining,
}: {
  progress: {
    version: number;
    phaseEvents: PhaseEventData[];
    latestDetail: string;
    stage: string;
    dimensions: string[];
    sections: string[];
    toolCallCount: number;
  };
  isPaused: boolean;
  onCancel: () => void;
  onResume: () => void;
  isMining?: boolean;
}) {
  const { phaseEvents, latestDetail, dimensions, sections, toolCallCount } = progress;

  // Mining uses the 4-phase Research Project pipeline; default uses the 5-phase
  // Research task pipeline. See src/core/pipeline/presets/research-project.ts.
  const phaseOrder = isMining ? PROJECT_PHASE_ORDER : PHASE_ORDER;
  const phaseLabels = isMining ? PROJECT_PHASE_LABELS : PHASE_LABELS;

  const latestPhase = phaseEvents.length > 0 ? phaseEvents[phaseEvents.length - 1]!.phase : null;
  const completedNames = new Set<string>();
  if (latestPhase && latestPhase.index != null) {
    for (const e of phaseEvents) {
      if (e.phase.index != null && e.phase.index < latestPhase.index) {
        completedNames.add(e.phase.name);
      }
    }
  }

  const phaseSegments = phaseOrder.map(name => ({
    name,
    isCompleted: completedNames.has(name),
    isActive: latestPhase?.name === name,
  }));

  const subIndex = latestPhase?.subIndex;
  const activePhaseName = latestPhase?.name;

  // Map active phase to the subtask list trigger.
  // - Default Research: dimensions on 'deep-dive', sections on 'writing'
  // - Mining Project: dimensions on 'investigation', sections on 'domain-synthesis'
  const dimensionsPhase = isMining ? 'investigation' : 'deep-dive';
  const sectionsPhase = isMining ? 'domain-synthesis' : 'writing';

  return (
    <div className="research-dash-task-progress">
      {/* Phase bar */}
      <div className="research-phase-bar">
        {phaseSegments.map((seg, i) => (
          <React.Fragment key={seg.name}>
            {i > 0 && (
              <div className={`research-phase-connector${seg.isCompleted ? ' completed' : ''}`} />
            )}
            <div
              className={`research-phase-step${seg.isCompleted ? ' completed' : ''}${seg.isActive ? ' active' : ''}`}
              title={getString(phaseLabels[seg.name] || seg.name)}
            >
              <span className="research-phase-dot">
                {seg.isCompleted ? (
                  <span className="research-phase-check">{'\u2713'}</span>
                ) : seg.isActive ? (
                  <span className="research-phase-spinner" />
                ) : null}
              </span>
              <span className="research-phase-label">{getString(phaseLabels[seg.name] || seg.name)}</span>
            </div>
          </React.Fragment>
        ))}
      </div>

      {/* Detail text */}
      {latestDetail && (
        <div className="research-detail">
          <span className="research-detail-text">{latestDetail}</span>
        </div>
      )}

      {/* Sub-task lists */}
      {activePhaseName === dimensionsPhase && dimensions.length > 0 && (
        <SubtaskList title={getString('research-dimensions-title')} items={dimensions} subIndex={subIndex} />
      )}
      {activePhaseName === sectionsPhase && sections.length > 0 && (
        <SubtaskList title={getString('research-sections-title')} items={sections} subIndex={subIndex} />
      )}

      {/* Tool call count */}
      <div className="research-detail research-detail-offset">
        <span className="research-detail-text">
          {getString('research-tool-calls')}: {toolCallCount}
        </span>
      </div>

      {/* Actions */}
      <div className="research-dash-active-actions">
        {isPaused ? (
          <Button size="md" variant="solid" onClick={onResume}>
            {getString('research-resume')}
          </Button>
        ) : (
          <Button size="md" variant="outline" className="danger" onClick={onCancel}>
            {getString('research-cancel')}
          </Button>
        )}
      </div>
    </div>
  );
}

// ── Report View (from CompletedResearchView) ──

function TaskReportView({ session }: { session: TaskSession }) {
  const [activeTab, setActiveTab] = useState<'report' | 'bibliography'>('report');
  const report = session.report;

  const handleOpenItem = async (itemId: number) => {
    await discRequest('discovery.openItem', { itemId });
  };

  const TABS = [
    { id: 'report' as const, labelKey: 'research-report-tab-report' },
    { id: 'bibliography' as const, labelKey: 'research-report-tab-bibliography' },
  ];

  return (
    <div className="research-dash-report">
      {/* Error */}
      {session.error && session.status !== 'completed' && (
        <div className="research-dash-report-error">{session.error}</div>
      )}

      {/* Tab bar */}
      <div className="research-dash-report-tabs">
        {TABS.map(tab => (
          <button
            key={tab.id}
            className={`research-dash-report-tab${activeTab === tab.id ? ' active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {getString(tab.labelKey)}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="research-dash-report-content">
        {activeTab === 'report' && renderReportTab(report)}
        {activeTab === 'bibliography' && renderBibliographyTab(report, handleOpenItem)}
      </div>
    </div>
  );
}

function renderReportTab(report: TaskSession['report']): React.ReactNode {
  if (!report) {
    return <div className="research-dash-report-empty">{getString('research-report-empty')}</div>;
  }
  const content = report.fullContent || report.summary || '';
  if (!content) {
    return <div className="research-dash-report-empty">{getString('research-report-empty')}</div>;
  }
  return <MarkdownRenderer content={content} />;
}

function BibliographyLink({ entry, onOpenItem }: {
  entry: TaskSession['report'] extends { bibliography?: any[] } ? { citation: string; type: string; excerpt?: string; itemId?: number } : any;
  onOpenItem: (itemId: number) => void;
}): React.ReactElement {
  const md = entry.citation;
  const match = md?.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  if (match && match[2]?.startsWith('zotero://select?itemId=') && entry.itemId) {
    return (
      <span className="research-dash-bib-link" onClick={() => onOpenItem(entry.itemId)} title={`itemId: ${entry.itemId}`}>
        {match[1]}
      </span>
    );
  }
  if (match) {
    return <a href={match[2]} target="_blank" rel="noopener noreferrer" className="research-dash-bib-link">{match[1]}</a>;
  }
  return <>{md}</>;
}

function renderBibliographyTab(report: TaskSession['report'], onOpenItem: (itemId: number) => void): React.ReactNode {
  if (!report?.bibliography?.length) {
    return <div className="research-dash-report-empty">{getString('research-bibliography-empty')}</div>;
  }
  return (
    <ol className="research-dash-bibliography-list">
      {report.bibliography.map((entry, i) => (
        <li key={i} className="research-dash-bibliography-item">
          <BibliographyLink entry={entry} onOpenItem={onOpenItem} />
          {entry.type && entry.type !== 'pdf-text' && (
            <span className="research-dash-evidence-type-badge">{entry.type}</span>
          )}
          {entry.excerpt && <div className="research-dash-bib-excerpt">{entry.excerpt}</div>}
        </li>
      ))}
    </ol>
  );
}

// ── Task-local StatusBadge (uses research-dash-status-badge class) ──

function TaskStatusBadge({ status, label }: { status: string; label: string }) {
  const cls = status === 'completed' ? 'completed'
    : status === 'failed' ? 'failed'
    : status === 'mining' || status === 'executing' ? 'mining'
    : 'other';
  return <span className={`research-dash-status-badge research-dash-status-badge-${cls}`}>{label}</span>;
}
