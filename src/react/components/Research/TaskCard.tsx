/**
 * TaskCard — A single task card in the Deep Research left nav list.
 * Shows status icon, question text, and meta info.
 */

import React from 'react';
import { getString } from '../../utils/locale';
import type { ResearchSessionSummary } from '../../atoms/researchWindow';

interface TaskCardProps {
  session: ResearchSessionSummary;
  isSelected: boolean;
  onClick: () => void;
}

/** Map session status to display label key */
function statusLabel(status: string): string {
  switch (status) {
    case 'executing': return 'research-status-running';
    case 'paused': return 'research-status-paused';
    case 'completed': return 'research-status-completed';
    case 'failed': return 'research-status-failed';
    case 'cancelled': return 'research-status-cancelled';
    default: return 'research-status-' + status;
  }
}

export function TaskCard({ session, isSelected, onClick }: TaskCardProps): React.ReactElement {
  const status = session.status;
  const isRunning = status === 'executing';
  const isPaused = status === 'paused';
  const isCompleted = status === 'completed';
  const isFailed = status === 'failed';

  return (
    <div
      className={`research-dash-task${isSelected ? ' selected' : ''}`}
      onClick={onClick}
    >
      <div className="research-dash-task-status">
        {isRunning && (
          <span className="research-dash-task-status-running" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span className="brain-spinner" style={{ width: 12, height: 12, borderWidth: 2 }} />
            <span>{getString(statusLabel(status))}</span>
          </span>
        )}
        {isPaused && (
          <span className="research-dash-task-status-paused">{getString(statusLabel(status))}</span>
        )}
        {isCompleted && (
          <span className="research-dash-task-status-completed">
            <span style={{ color: 'var(--accent-green, #2da44e)' }}>{'\u2713'}</span>
            <span>{getString(statusLabel(status))}</span>
          </span>
        )}
        {isFailed && (
          <span className="research-dash-task-status-failed">
            <span style={{ color: 'var(--accent-red, #cf222e)' }}>{'\u2717'}</span>
            <span>{getString(statusLabel(status))}</span>
          </span>
        )}
        {!isRunning && !isPaused && !isCompleted && !isFailed && (
          <span>{getString(statusLabel(status))}</span>
        )}
      </div>
      <div className="research-dash-task-question">{session.question}</div>
      <div className="research-dash-task-meta">
        {isRunning && session.currentPhaseIndex != null && (
          <span>{getString('research-phase-label', { index: session.currentPhaseIndex, total: 5, name: '' })}</span>
        )}
        <span>{formatTimeAgo(session.updatedAt || session.createdAt)}</span>
      </div>
    </div>
  );
}

function formatTimeAgo(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (minutes < 1) return getString('time-just-now');
  if (minutes < 60) return getString('time-minutes-ago', { count: minutes });
  if (hours < 24) return getString('time-hours-ago', { count: hours });
  if (days < 7) return getString('time-days-ago', { count: days });
  return new Date(timestamp).toLocaleDateString();
}
