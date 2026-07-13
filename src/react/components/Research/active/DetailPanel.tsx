/**
 * DetailPanel — Session meta card (created time / elapsed / current phase).
 * Uses CSS classes from Task 3 (research-detail-* / research-flow-*).
 *
 * Rendered in ActiveResearchView aside above ConfigCard.
 */
import React from 'react';
import { getString } from '../../../utils/locale';
import { PHASE_ORDER, PHASE_LABELS } from '../SubtaskList';
import type { ResearchSessionSummary } from '../../../atoms/researchWindow';

export function DetailPanel({ session, elapsedLabel }: { session: ResearchSessionSummary; elapsedLabel: string }): React.ReactElement {
  // session.currentPhaseIndex is 1-based (see TaskCard.tsx); convert to 0-based array index
  // with bounds guard to defend against off-by-one / out-of-range values.
  const currentPhaseName = session.currentPhaseIndex != null && session.currentPhaseIndex >= 1 && session.currentPhaseIndex <= PHASE_ORDER.length
    ? PHASE_ORDER[session.currentPhaseIndex - 1]
    : undefined;
  const created = new Date(session.createdAt).toLocaleString();
  return (
    <div className="research-detail-card">
      <div className="research-flow-header"><div className="research-flow-title">{getString('research-detail-title')}</div></div>
      <div className="research-detail-card-body">
        <div className="research-detail-field">
          <div className="research-detail-label">{getString('research-detail-created')}</div>
          <div className="research-detail-value research-detail-value-mono">{created}</div>
        </div>
        <div className="research-detail-field">
          <div className="research-detail-label">{getString('research-detail-elapsed')}</div>
          <div className="research-detail-value research-detail-value-mono">{elapsedLabel}</div>
        </div>
        {currentPhaseName && (
          <div className="research-detail-field">
            <div className="research-detail-label">{getString('research-detail-current-phase')}</div>
            <div className="research-detail-value">{getString(PHASE_LABELS[currentPhaseName] || currentPhaseName)}</div>
          </div>
        )}
      </div>
    </div>
  );
}
