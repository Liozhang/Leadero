/**
 * ActiveResearchView — Shows real-time progress for an active research session.
 * Inline simplified progress display (does not import ResearchProgressView which uses sendToBackend).
 */

import React, { useMemo, useState } from 'react';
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
  };
  warnings?: string[];
  onCancel: () => void;
  onResume: () => void;
}

export function ActiveResearchView({ session, isPaused, progress, warnings, onCancel, onResume }: ActiveResearchViewProps): React.ReactElement {

  const [warningsExpanded, setWarningsExpanded] = useState(false);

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
      <div className="research-dash-active-question">{session.topicName || session.question}</div>
      {session.topicName && session.question !== session.topicName && (
        <div className="research-dash-active-subtitle">{session.question}</div>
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
  );
}
