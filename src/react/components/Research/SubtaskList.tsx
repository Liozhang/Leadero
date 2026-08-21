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
    <div className="my-[var(--space-1-5)]">
      <div className="[font:var(--ui-font-caption)] font-semibold text-[color:var(--fill-tertiary)] uppercase tracking-[var(--tracking-wide)] mb-[var(--space-1)]">{title}</div>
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
              <span className="ml-auto font-[var(--font-mono)] [font:var(--ui-font-caption)] text-[color:var(--fill-tertiary)] shrink-0">{formatDuration(duration)}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
