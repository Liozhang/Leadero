/**
 * FlowCard — Execution flow card.
 *
 * Horizontal timeline of 5 large (36px) phase nodes connected by lines,
 * with a header showing the overall completion percent. Active node pulses.
 *
 * Uses CSS classes from Task 3 (research-flow-* / research-phase-*).
 */

import React from 'react';
import { getString } from '../../../utils/locale';
import { PHASE_ORDER, PHASE_LABELS } from '../SubtaskList';

interface FlowCardProps {
  completedNames: Set<string>;
  activeName: string | undefined;
}

function formatPercent(completed: number, total: number): number {
  return total > 0 ? Math.round((completed / total) * 100) : 0;
}

export function FlowCard({ completedNames, activeName }: FlowCardProps): React.ReactElement {
  const segments = PHASE_ORDER.map((name, i) => {
    const isCompleted = completedNames.has(name);
    const isActive = activeName === name;
    return { name, isCompleted, isActive, isLast: i === PHASE_ORDER.length - 1 };
  });
  const percent = formatPercent(completedNames.size, PHASE_ORDER.length);
  return (
    <div className="research-flow-card">
      <div className="research-flow-header">
        <div className="research-flow-title">{getString('research-flow-title')}</div>
        <div className="research-flow-percent">{percent}%</div>
      </div>
      <div className="research-flow-body">
        {segments.map((seg, i) => (
          <React.Fragment key={seg.name}>
            <div className="research-phase-node">
              <div className={`research-phase-circle ${seg.isCompleted ? 'completed' : seg.isActive ? 'active' : 'pending'}`}>
                {seg.isCompleted ? '✓' : i + 1}
              </div>
              <div className="research-phase-label-sm">{getString(PHASE_LABELS[seg.name] || seg.name)}</div>
            </div>
            {!seg.isLast && (
              <div className={`research-phase-connector ${seg.isCompleted ? 'completed' : seg.isActive ? 'active' : 'pending'}`} />
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}
