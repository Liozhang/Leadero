/**
 * StageCard — Single phase card in the stage wall.
 *
 * Shows phase number/label/description header (with status badge + duration),
 * plus an optional body containing output metric tags and/or a subtask list
 * (dimensions for deep-dive, sections for writing).
 *
 * Uses CSS classes from Task 3 (research-stage-*). No new CSS here.
 *
 * Lifecycle: created Task 6. Rendered by StageWall for each of the 5 phases.
 */

import React from 'react';
import { getString } from '../../../utils/locale';
import { SubtaskList } from '../SubtaskList';

export interface StageTag {
  label: string;
  value: string;
}

interface StageCardProps {
  /** Phase display name — matches PHASE_ORDER entries ('exploration'/'deep-dive'/...) */
  phaseName: string;
  /** 1-based position in PHASE_ORDER */
  index: number;
  /** FTL key for the phase label, e.g. 'research-phase-exploration' */
  labelKey: string;
  /** FTL key for the phase description, e.g. 'research-phase-exploration-desc' */
  descKey: string;
  status: 'completed' | 'active' | 'pending';
  /** Per-phase wall-clock duration (ms) — from progress.phaseDurations[name] */
  durationMs?: number;
  /** Title for the embedded SubtaskList (dimensions / sections) */
  subtaskTitle?: string;
  /** Items for the embedded SubtaskList */
  subtaskItems?: string[];
  /** Currently active subtask 1-based index */
  subIndex?: number;
  /** Per-subtask durations parallel to subtaskItems */
  subtaskDurations?: (number | undefined)[];
  /** Output metric tags (e.g. "Evidence: 12", "Dimensions: 3/5") */
  tags?: StageTag[];
}

/** Format ms as compact duration: "45s" / "4m 15s". Empty string when undefined. */
function formatDuration(ms?: number): string {
  if (ms == null) return '';
  if (ms < 60000) return `${Math.floor(ms / 1000)}s`;
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${m}m ${s}s`;
}

export function StageCard(p: StageCardProps): React.ReactElement {
  const hasBody = (p.tags && p.tags.length > 0) || (p.subtaskItems && p.subtaskItems.length > 0);

  return (
    <div className="research-stage-card">
      <div className="research-stage-header">
        <div className="research-stage-left">
          <div className={`research-stage-number ${p.status}`}>
            {p.status === 'completed'
              ? '✓'
              : p.status === 'active'
                ? <span className="research-phase-spinner" />
                : p.index}
          </div>
          <div>
            <div className="research-stage-name">{p.index}. {getString(p.labelKey)}</div>
            <div className="research-stage-desc">{getString(p.descKey)}</div>
          </div>
        </div>
        <div className="research-stage-meta">
          {p.durationMs != null && (
            <span className="research-stage-duration">{formatDuration(p.durationMs)}</span>
          )}
        </div>
      </div>
      {hasBody && (
        <div className="research-stage-body">
          {p.tags && p.tags.length > 0 && (
            <div className="research-stage-tags">
              {p.tags.map(t => (
                <span key={t.label} className="research-stage-tag">{t.label}: {t.value}</span>
              ))}
            </div>
          )}
          {p.subtaskItems && p.subtaskItems.length > 0 && (
            <SubtaskList
              title={p.subtaskTitle!}
              items={p.subtaskItems}
              subIndex={p.subIndex}
              durations={p.subtaskDurations}
            />
          )}
        </div>
      )}
    </div>
  );
}
