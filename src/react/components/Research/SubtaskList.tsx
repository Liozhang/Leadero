/**
 * SubtaskList — Shared component for rendering dimension/section subtask lists.
 *
 * Extracted from ActiveResearchView and ResearchProgressView (Agent) to avoid duplication.
 * Renders a list of subtasks with completed/active/pending states.
 */

import React from 'react';

export const PHASE_ORDER = ['exploration', 'deep-dive', 'outline', 'writing', 'review'];

export const PHASE_LABELS: Record<string, string> = {
  exploration: 'research-phase-exploration',
  'deep-dive': 'research-phase-deep-dive',
  outline: 'research-phase-outline',
  writing: 'research-phase-writing',
  review: 'research-phase-review',
};

// Research Project (Domain Discovery mining) uses a distinct 4-phase pipeline:
// exploration → investigation → relation-building → domain-synthesis.
// See src/core/pipeline/presets/research-project.ts.
export const PROJECT_PHASE_ORDER = ['exploration', 'investigation', 'relation-building', 'domain-synthesis'];

export const PROJECT_PHASE_LABELS: Record<string, string> = {
  exploration: 'research-project-phase-exploration',
  investigation: 'research-project-phase-investigation',
  'relation-building': 'research-project-phase-relation-building',
  'domain-synthesis': 'research-project-phase-domain-synthesis',
};

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(0)}s`;
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${m}m ${s}s`;
}

export function SubtaskList({ title, items, subIndex, durations }: {
  title: string;
  items: string[];
  subIndex?: number;
  durations?: (number | undefined)[];
}): React.ReactElement {
  return (
    <div className="research-subtask-list">
      <div className="research-subtask-header">{title}</div>
      {items.map((item, i) => {
        const allDone = subIndex !== undefined && subIndex >= items.length;
        const isCompleted = allDone || (subIndex !== undefined && subIndex > i + 1);
        const isActive = !allDone && subIndex === i + 1;
        const duration = durations?.[i];
        return (
          <div
            key={i}
            className={`research-subtask-item${isCompleted ? ' completed' : ''}${isActive ? ' active' : ''}`}
          >
            <span className="research-subtask-icon">
              {isCompleted ? '\u2713' : isActive ? <span className="research-phase-spinner" /> : '\u25CB'}
            </span>
            <span className="research-subtask-label">{item}</span>
            {duration != null && (
              <span className="research-subtask-duration">{formatDuration(duration)}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
