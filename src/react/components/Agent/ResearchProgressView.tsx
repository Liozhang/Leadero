/**
 * ResearchProgressView — Real-time 5-phase research progress display.
 *
 * Consumes researchProgressAtom events to render:
 * - 5-phase progress bar (exploration → deep-dive → outline → writing → review)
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
import type { ResearchPhaseInfo, ResearchProgressEvent } from '../../../core/research/types';

const PHASE_LABELS: Record<string, string> = {
  exploration: 'research-phase-exploration',
  'deep-dive': 'research-phase-deep-dive',
  outline: 'research-phase-outline',
  writing: 'research-phase-writing',
  review: 'research-phase-review',
};

const PHASE_ORDER = ['exploration', 'deep-dive', 'outline', 'writing', 'review'];

export function ResearchProgressView() {
  const events = useAtomValue(researchProgressAtom);
  const [graphOpen, setGraphOpen] = useState(false);

  // Extract phase info from events
  const phaseState = useMemo(() => {
    const phaseEvents = events.filter((e) => e.type === 'phase' && e.phase);
    const latestPhase = phaseEvents.length > 0 ? phaseEvents[phaseEvents.length - 1]!.phase! : null;

    // Track completed phases (we've seen at least one phase event for them)
    const completedNames = new Set(phaseEvents.map((e) => e.phase!.name));

    return { latestPhase, completedNames };
  }, [events]);

  // Latest detail text
  const latestDetail = useMemo(() => {
    const details = events.filter((e) => e.detail);
    return details.length > 0 ? details[details.length - 1]!.detail : '';
  }, [events]);

  // Latest graph (keywordGraph or flowGraph)
  const latestGraph = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      if (e.keywordGraph || e.flowGraph) return e;
    }
    return null;
  }, [events]);

  const hasGraph = !!(latestGraph?.keywordGraph || latestGraph?.flowGraph);
  const graphSource = latestGraph?.keywordGraph || latestGraph?.flowGraph || '';

  // Build phase bar segments
  const phaseSegments = PHASE_ORDER.map((name) => {
    const isCompleted = phaseState.completedNames.has(name);
    const isActive = phaseState.latestPhase?.name === name;
    return { name, isCompleted, isActive };
  });

  const detailText = buildDetailText(phaseState.latestPhase, latestDetail);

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
