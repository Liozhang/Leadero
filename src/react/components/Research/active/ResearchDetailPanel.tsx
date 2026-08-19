/**
 * DetailPanel — Session metadata summary (right-aside, above ConfigCard).
 *
 * Shows created time, elapsed time, and current phase name. The elapsed label
 * is computed by the caller (ActiveResearchView already maintains an elapsedMs
 * timer + formatElapsed helper) and passed in as a pre-formatted string so this
 * component stays pure.
 *
 * Mirrors the spec at docs/archive/2026-07-13-research-active-design-alignment.md
 * Task 9, with two deviations:
 *   1. Fixed the spec's malformed collection branch (label-only, unclosed div).
 *   2. The "Current Phase" field reads session.currentPhaseIndex, which is
 *      populated by PipelineEngine.saveSession on each phase transition
 *      (Module 3 of the audit-fix plan). Index is 0-based and indexes into
 *      PHASE_ORDER directly.
 *
 * Lifecycle: created as part of the Task 4/8/9 right-aside rollout.
 */

import React from "react";
import { getString } from "../../../utils/locale";
import { PHASE_ORDER, PHASE_LABELS } from "../SubtaskList";
import { formatDateTime } from "../../../utils/format";
import type { ResearchSessionSummary } from "../../../atoms/researchWindow";

interface DetailPanelProps {
  session: ResearchSessionSummary;
  /** Pre-formatted elapsed-time label (e.g. "4m 15s"). */
  elapsedLabel: string;
}

export function ResearchDetailPanel({
  session,
  elapsedLabel,
}: DetailPanelProps): React.ReactElement {
  // Resolve the current phase's display name from its 0-based index. Guards
  // against undefined / out-of-range indices (e.g. before the first phase
  // saveSession fires, or after completion if the value is stale).
  const currentPhaseName =
    session.currentPhaseIndex != null &&
    session.currentPhaseIndex >= 0 &&
    session.currentPhaseIndex < PHASE_ORDER.length
      ? PHASE_ORDER[session.currentPhaseIndex]
      : undefined;
  const currentPhaseLabel = currentPhaseName
    ? getString(PHASE_LABELS[currentPhaseName] || currentPhaseName)
    : undefined;

  return (
    <div className="research-detail-card">
      <div className="research-flow-header">
        <div className="research-flow-title">
          {getString("research-detail-title")}
        </div>
      </div>
      <div className="research-detail-body">
        <div className="research-detail-field">
          <div className="research-detail-label">
            {getString("research-detail-created")}
          </div>
          <div className="research-detail-value research-detail-value-mono">
            {formatDateTime(session.createdAt)}
          </div>
        </div>
        <div className="research-detail-field">
          <div className="research-detail-label">
            {getString("research-detail-elapsed")}
          </div>
          <div className="research-detail-value research-detail-value-mono">
            {elapsedLabel}
          </div>
        </div>
        {currentPhaseLabel && (
          <div className="research-detail-field">
            <div className="research-detail-label">
              {getString("research-detail-current-phase")}
            </div>
            <div className="research-detail-value">{currentPhaseLabel}</div>
          </div>
        )}
        {/* The output collection is exposed as a clickable link in the action
            bar below (research-dash-collection-link), so we intentionally do
            NOT duplicate it here as a non-clickable ID — that would mislead
            users into expecting an action and clutter the metadata panel. */}
      </div>
    </div>
  );
}
