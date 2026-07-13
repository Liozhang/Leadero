/**
 * ActiveResearchView — Shows real-time progress for an active research session.
 * Inline simplified progress display (does not import ResearchProgressView which uses sendToBackend).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { getString } from '../../utils/locale';
import type { ResearchSessionSummary } from '../../atoms/researchWindow';
import { researchRequest } from './researchRequest';
import { SubtaskList, PHASE_ORDER, PHASE_LABELS } from './SubtaskList';
import Button from '../ui/Button';

interface PhaseEventData {
  phase: { name: string; index?: number; total?: number; subIndex?: number; subTotal?: number };
  detail: string;
}

interface ActiveResearchViewProps {
  session: ResearchSessionSummary;
  isPaused: boolean;
  progress: {
    version: number;
    phaseEvents: PhaseEventData[];
    latestDetail: string;
    stage: string;
    dimensions: string[];
    sections: string[];
    toolCallCount: number;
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
  };
  warnings?: string[];
  onCancel: () => void;
  onResume: () => void;
}

export function ActiveResearchView({ session, isPaused, progress, warnings, onCancel, onResume }: ActiveResearchViewProps): React.ReactElement {

  const [warningsExpanded, setWarningsExpanded] = useState(false);

  // 执行已用时间(每秒更新)— session.createdAt 来自 ResearchSessionSummary
  const [elapsedMs, setElapsedMs] = useState(() => Date.now() - session.createdAt);
  useEffect(() => {
    const timer = setInterval(() => setElapsedMs(Date.now() - session.createdAt), 1000);
    return () => clearInterval(timer);
  }, [session.createdAt]);

  const phaseState = useMemo(() => {
    const phaseEvents = progress.phaseEvents;
    const latestPhase = phaseEvents.length > 0
      ? phaseEvents[phaseEvents.length - 1]!.phase
      : null;
    // A phase is completed only if a later phase has started (index > its index).
    // The latest phase is active, not completed — even though it exists in phaseEvents.
    const completedNames = new Set<string>();
    if (latestPhase && latestPhase.index != null) {
      for (const e of phaseEvents) {
        if (e.phase.index != null && e.phase.index < latestPhase.index) {
          completedNames.add(e.phase.name);
        }
      }
    }
    return { latestPhase, completedNames };
  }, [progress.phaseEvents]);

  const phaseSegments = PHASE_ORDER.map((name) => {
    const isCompleted = phaseState.completedNames.has(name);
    const isActive = phaseState.latestPhase?.name === name;
    return { name, isCompleted, isActive };
  });

  const subIndex = phaseState.latestPhase?.subIndex;
  const activePhaseName = phaseState.latestPhase?.name;

  return (
    <div className="research-dash-active">
      <div className="research-dash-active-main">
        {/* 现有：question / subtitle / elapsed */}
        <div className="research-dash-active-question">{session.topicName || session.question}</div>
        {session.topicName && session.question !== session.topicName && (
          <div className="research-dash-active-subtitle">{session.question}</div>
        )}
        <div className="research-dash-elapsed" role="timer">
          <span aria-hidden="true">{'⏱'}</span> {formatElapsed(elapsedMs)}
        </div>

        {/* Task 5 将替换此 phase-bar 为 <FlowCard /> */}
        {/* 现有 phase-bar 暂留，Task 5 删除并替换 */}
        <div className="research-phase-bar">
        {phaseSegments.map((seg, i) => (
          <React.Fragment key={seg.name}>
            {i > 0 && (
              <div className={`research-phase-connector${seg.isCompleted ? ' completed' : ''}`} />
            )}
            <div
              className={`research-phase-step${seg.isCompleted ? ' completed' : ''}${seg.isActive ? ' active' : ''}`}
              title={getString(PHASE_LABELS[seg.name] || seg.name)}
            >
              <span className="research-phase-dot">
                {seg.isCompleted ? (
                  <span className="research-phase-check">{'\u2713'}</span>
                ) : seg.isActive ? (
                  <span className="research-phase-spinner" />
                ) : null}
              </span>
              <span className="research-phase-label">{getString(PHASE_LABELS[seg.name] || seg.name)}</span>
            </div>
          </React.Fragment>
        ))}
      </div>

      {/* Task 6 将在此插入 <StageWall /> */}

      {/* Pause banner — shown when pipeline is waiting for user confirmation.
          Explains *why* the pipeline stopped so users don't read it as "stuck". */}
      {isPaused && (
        <div className="research-dash-paused-banner" role="status">
          <span className="research-dash-paused-banner-icon" aria-hidden="true">{'\u23F8'}</span>
          <span className="research-dash-paused-banner-text">
            {getString('research-paused-can-resume')}
          </span>
        </div>
      )}

      {/* Detail text */}
      {progress.latestDetail && (
        <div className="research-detail">
          <span className="research-detail-text">{progress.latestDetail}</span>
        </div>
      )}

      {/* Semantic progress (P2-11) — direction hint + key metrics */}
      {progress.directionHint && (
        <SemanticProgressBar
          hint={progress.directionHint}
          description={progress.directionDescription}
          semantic={progress.semanticProgress}
        />
      )}

      {/* Warnings panel */}
      {warnings && warnings.length > 0 && (
        <div className="research-dash-warnings">
          <button
            className="research-dash-warnings-toggle"
            onClick={() => setWarningsExpanded(e => !e)}
            aria-expanded={warningsExpanded}
          >
            <span className="research-dash-warnings-icon" aria-hidden="true">{'\u26A0'}</span>
            {getString('research-warnings-title', { count: warnings.length })}
            <span className="research-dash-warnings-chevron">{warningsExpanded ? '\u25B2' : '\u25BC'}</span>
          </button>
          {warningsExpanded && (
            <ul className="research-dash-warnings-list">
              {warnings.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
          )}
        </div>
      )}

      {/* Dimension progress list (Phase 2) */}
      {activePhaseName === 'deep-dive' && progress.dimensions.length > 0 && (
        <SubtaskList
          title={getString('research-dimensions-title')}
          items={progress.dimensions}
          subIndex={subIndex}
        />
      )}

      {/* Section progress list (Phase 4) */}
      {activePhaseName === 'writing' && progress.sections.length > 0 && (
        <SubtaskList
          title={getString('research-sections-title')}
          items={progress.sections}
          subIndex={subIndex}
        />
      )}

      {/* Actions */}
      <div className="research-dash-active-actions">
        <div className="research-dash-active-actions-left">
          {session.researchCollectionId && (
            <span
              className="research-dash-collection-link research-dash-collection-link-inline"
              onClick={() => researchRequest('research.openCollection', { collectionId: session.researchCollectionId })}
            >
              {getString('research-open-collection')}
            </span>
          )}
        </div>
        <div className="research-dash-active-actions-right">
          {isPaused ? (
            <Button variant="solid" size="md" onClick={onResume}>
              {getString('research-resume')}
            </Button>
          ) : (
            <Button variant="outline" size="md" className="danger" onClick={onCancel}>
              {getString('research-cancel')}
            </Button>
          )}
        </div>
      </div>

      {/* Hint about window close behavior */}
      <div className="research-dash-close-hint">
        {getString('research-close-hint')}
      </div>
      </div>

      <aside className="research-dash-active-aside">
        {/* Task 9 将插入 <DetailPanel /> */}
        {/* Task 8 将插入 <ConfigCard /> */}
      </aside>
    </div>
  );
}

// ── SemanticProgressBar (P2-11) ──
//
// Displays a one-line directional hint plus key research metrics
// (evidence count, dimensions investigated, learnings). Styled inline
// with existing research-* tokens; uses direction-specific accent colors
// to signal research health at a glance.
//
// Direction hint → locale key map. getString() must not be called at
// module top level (locale cache is async-loaded); resolved inside the
// component body instead.

const DIRECTION_LABEL_KEYS: Record<string, string> = {
  on_track: 'research-direction-on_track',
  exploring: 'research-direction-exploring',
  narrowing: 'research-direction-narrowing',
  stuck: 'research-direction-stuck',
  pivoting: 'research-direction-pivoting',
};

function SemanticProgressBar({ hint, description, semantic }: {
  hint: 'on_track' | 'exploring' | 'narrowing' | 'stuck' | 'pivoting';
  description?: string;
  semantic?: {
    evidenceCount: number;
    dimensionsDiscovered: number;
    dimensionsInvestigated: number;
    learningsCount: number;
    warningsCount: number;
    sectionsCompleted: number;
    sectionsTotal: number;
  };
}): React.ReactElement | null {
  // Don't render until we have at least a direction; empty metrics are fine to show.
  if (!hint) return null;

  const labelKey = DIRECTION_LABEL_KEYS[hint];
  const label = labelKey ? getString(labelKey) : hint;
  const hasMetrics = semantic && (semantic.evidenceCount > 0 || semantic.dimensionsInvestigated > 0);

  return (
    <div className={`research-semantic research-semantic-${hint}`}>
      <div className="research-semantic-header">
        <span className="research-semantic-badge" aria-label={label}>{label}</span>
        {description && (
          <span className="research-semantic-desc">{description}</span>
        )}
      </div>
      {hasMetrics && (
        <div className="research-semantic-metrics">
          <MetricChip
            label={getString('common-evidence')}
            value={semantic!.evidenceCount}
            show={semantic!.evidenceCount > 0}
          />
          <MetricChip
            label={getString('research-metric-dimensions')}
            value={`${semantic!.dimensionsInvestigated}/${semantic!.dimensionsDiscovered}`}
            show={semantic!.dimensionsDiscovered > 0}
          />
          <MetricChip
            label={getString('research-metric-learnings')}
            value={semantic!.learningsCount}
            show={semantic!.learningsCount > 0}
          />
        </div>
      )}
    </div>
  );
}

function MetricChip({ label, value, show }: {
  label: string;
  value: number | string;
  show: boolean;
}): React.ReactElement | null {
  if (!show) return null;
  return (
    <span className="research-semantic-metric">
      <span className="research-semantic-metric-label">{label}</span>
      <span className="research-semantic-metric-value">{value}</span>
    </span>
  );
}

/** Format elapsed ms as compact duration: "45s" / "4m 15s" / "1h 23m". */
function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return `${h}h ${rm}m`;
}
