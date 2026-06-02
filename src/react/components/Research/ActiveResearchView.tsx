/**
 * ActiveResearchView — Shows real-time progress for an active research session.
 * Inline simplified progress display (does not import ResearchProgressView which uses sendToBackend).
 */

import React, { useMemo } from 'react';
import { getString } from '../../utils/locale';
import type { ResearchSessionSummary } from '../../atoms/researchWindow';
import { researchRequest } from './researchRequest';
import { SubtaskList, PHASE_ORDER, PHASE_LABELS } from './SubtaskList';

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
  };
  onCancel: () => void;
  onResume: () => void;
}

export function ActiveResearchView({ session, isPaused, progress, onCancel, onResume }: ActiveResearchViewProps): React.ReactElement {

  const phaseState = useMemo(() => {
    const phaseEvents = progress.phaseEvents;
    const latestPhase = phaseEvents.length > 0
      ? phaseEvents[phaseEvents.length - 1]!.phase
      : null;
    const completedNames = new Set(phaseEvents.map((e) => e.phase.name));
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
      <div className="research-dash-active-question">{session.question}</div>

      {/* Collection link */}
      {session.researchCollectionId && (
        <div className="research-dash-collection-link-wrap">
          <span
            className="research-dash-collection-link research-dash-collection-link-inline"
            onClick={() => researchRequest('research.openCollection', { collectionId: session.researchCollectionId })}
          >
            {getString('research-open-collection')}
          </span>
        </div>
      )}

      {/* 5-phase progress bar */}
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

      {/* Detail text */}
      {progress.latestDetail && (
        <div className="research-detail">
          <span className="research-detail-text">{progress.latestDetail}</span>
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

      {/* Tool call count */}
      {progress.toolCallCount > 0 && (
        <div className="research-progress-meta research-dash-tool-meta">
          {getString('research-tool-calls', { count: progress.toolCallCount })}
        </div>
      )}

      {/* Actions */}
      <div className="research-dash-active-actions">
        {isPaused ? (
          <button className="brain-btn brain-btn-primary" onClick={onResume}>
            {getString('research-resume')}
          </button>
        ) : (
          <button className="brain-btn brain-btn-danger" onClick={onCancel}>
            {getString('research-cancel')}
          </button>
        )}
      </div>
    </div>
  );
}
