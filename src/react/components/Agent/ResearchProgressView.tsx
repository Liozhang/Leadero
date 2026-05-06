/**
 * ResearchProgressView — Real-time 5-phase research progress display.
 *
 * Consumes researchProgressAtom events to render:
 * - 5-phase progress bar (exploration → deep-dive → outline → writing → review)
 * - Dimension/section subtask lists (Phase 2 / Phase 4)
 * - Current phase detail text
 * - Collapsible mermaid graph (keyword network / flow)
 * - Cancel button
 */

import React, { useMemo, useState } from 'react';
import { useAtomValue } from 'jotai';
import { researchProgressAtom } from '../../atoms/research';
import { sendToBackend } from '../../utils/bridge';
import { getString } from '../../utils/locale';
import { MermaidBlock } from '../Markdown/MarkdownRenderer';
import type { ResearchPhaseInfo } from '../../../core/research/types';

const PHASE_LABELS: Record<string, string> = {
  exploration: 'research-phase-exploration',
  'deep-dive': 'research-phase-deep-dive',
  outline: 'research-phase-outline',
  writing: 'research-phase-writing',
  review: 'research-phase-review',
};

const PHASE_ORDER = ['exploration', 'deep-dive', 'outline', 'writing', 'review'];

export function ResearchProgressView() {
  const summary = useAtomValue(researchProgressAtom);
  const [graphOpen, setGraphOpen] = useState(false);

  // Extract phase info from compacted summary (bounded: max ~15 entries)
  const phaseState = useMemo(() => {
    const phaseEvents = summary.phaseEvents;
    const latestPhase = phaseEvents.length > 0
      ? phaseEvents[phaseEvents.length - 1]!.phase
      : null;
    const completedNames = new Set(phaseEvents.map((e) => e.phase.name));
    return { latestPhase, completedNames };
  }, [summary.phaseEvents]);

  // Latest detail text (already extracted in summary)
  const latestDetail = summary.latestDetail;

  // Latest graph (already extracted, single object)
  const latestGraph = summary.latestGraph;

  const hasGraph = !!(latestGraph?.keywordGraph || latestGraph?.flowGraph);
  const graphSource = latestGraph?.keywordGraph || latestGraph?.flowGraph || '';

  // Build phase bar segments
  const phaseSegments = PHASE_ORDER.map((name) => {
    const isCompleted = phaseState.completedNames.has(name);
    const isActive = phaseState.latestPhase?.name === name;
    return { name, isCompleted, isActive };
  });

  const detailText = buildDetailText(phaseState.latestPhase, latestDetail);

  // Subtask state for dimension/section lists
  const subIndex = phaseState.latestPhase?.subIndex;
  const activePhaseName = phaseState.latestPhase?.name;

  return (
    <div className="research-progress">
      <div className="research-progress-header">
        <span className="research-progress-icon">&#x1F52C;</span>
        <span className="research-progress-title">{getString('research-progress-title')}</span>
      </div>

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
                  <span className="research-phase-check">&#x2713;</span>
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
      {detailText && (
        <div className="research-detail">
          <span className="research-detail-text">{detailText}</span>
        </div>
      )}

      {/* Dimension progress list (Phase 2) */}
      {activePhaseName === 'deep-dive' && summary.dimensions.length > 0 && (
        <SubtaskList
          title={getString('research-dimensions-title')}
          items={summary.dimensions}
          subIndex={subIndex}
        />
      )}

      {/* Section progress list (Phase 4) */}
      {activePhaseName === 'writing' && summary.sections.length > 0 && (
        <SubtaskList
          title={getString('research-sections-title')}
          items={summary.sections}
          subIndex={subIndex}
        />
      )}

      {/* Collapsible graph */}
      {hasGraph && (
        <div className="research-graph-section">
          <button className="research-graph-toggle" onClick={() => setGraphOpen(!graphOpen)}>
            <span className={`research-graph-arrow${graphOpen ? ' open' : ''}`}>&#x25B6;</span>
            <span>{latestGraph?.keywordGraph ? getString('research-keyword-graph') : getString('research-flow-graph')}</span>
          </button>
          {graphOpen && (
            <div className="leadero-markdown">
              <MermaidBlock code={graphSource} />
            </div>
          )}
        </div>
      )}

      {/* Cancel button */}
      <div className="research-progress-actions">
        <button
          className="research-btn research-btn-cancel"
          onClick={() => sendToBackend('researchCancel')}
        >
          {getString('research-cancel')}
        </button>
      </div>
    </div>
  );
}

/** Render a list of subtasks with completed/active/pending states */
function SubtaskList({ title, items, subIndex }: {
  title: string;
  items: string[];
  subIndex?: number;
}) {
  return (
    <div className="research-subtask-list">
      <div className="research-subtask-header">{title}</div>
      {items.map((item, i) => {
        const isCompleted = subIndex !== undefined && subIndex > i + 1;
        const isActive = subIndex === i + 1;
        return (
          <div
            key={i}
            className={`research-subtask-item${isCompleted ? ' completed' : ''}${isActive ? ' active' : ''}`}
          >
            <span className="research-subtask-icon">
              {isCompleted ? '\u2713' : isActive ? <span className="research-phase-spinner" /> : '\u25CB'}
            </span>
            <span className="research-subtask-label">{item}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Build human-readable detail text from phase + detail */
function buildDetailText(
  phase: ResearchPhaseInfo | null,
  detail: string,
): string {
  if (!phase && !detail) return '';

  const parts: string[] = [];
  if (phase) {
    const phaseName = getString(PHASE_LABELS[phase.name] || phase.name);
    parts.push(getString('research-phase-label', { index: phase.index + 1, total: phase.total, name: phaseName }));
    if (phase.subTotal && phase.subTotal > 1 && phase.subIndex !== undefined) {
      parts.push(getString('research-dimension-label', { index: phase.subIndex + 1, total: phase.subTotal }));
    }
  }
  if (detail) {
    parts.push(parts.length > 0 ? ` — ${detail}` : detail);
  }
  return parts.join('');
}
