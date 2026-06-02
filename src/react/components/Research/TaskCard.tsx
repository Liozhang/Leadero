/**
 * TaskCard — A single task card in the Deep Research left nav list.
 * Shows status icon, question text, meta info, and a hover delete button.
 */

import React, { useState } from 'react';
import { getString } from '../../utils/locale';
import type { ResearchSessionSummary } from '../../atoms/researchWindow';

interface TaskCardProps {
  session: ResearchSessionSummary;
  isSelected: boolean;
  onClick: () => void;
  onDelete: () => void;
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

export function TaskCard({ session, isSelected, onClick, onDelete }: TaskCardProps): React.ReactElement {
  const [confirming, setConfirming] = useState(false);
  const status = session.status;
  const isRunning = status === 'executing';
  const isPaused = status === 'paused';
  const isCompleted = status === 'completed';
  const isFailed = status === 'failed';

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirming(true);
  };

  const handleConfirm = (e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirming(false);
    onDelete();
  };

  const handleCancelConfirm = (e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirming(false);
  };

  if (confirming) {
    return (
      <div className={`research-dash-task${isSelected ? ' selected' : ''}`} style={{ padding: 'var(--space-2)' }}>
        <div style={{
          fontSize: 'var(--text-xs)', color: 'var(--accent-red, #cf222e)',
          marginBottom: 'var(--space-1)',
        }}>
          {getString('research-delete-confirm')}
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-1)' }}>
          <button
            className="brain-btn brain-btn-danger"
            style={{ padding: '1px 8px', fontSize: 'var(--text-xs)' }}
            onClick={handleConfirm}
          >
            {getString('research-delete-session')}
          </button>
          <button
            className="brain-btn"
            style={{ padding: '1px 8px', fontSize: 'var(--text-xs)' }}
            onClick={handleCancelConfirm}
          >
            {getString('research-delete-cancel')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`research-dash-task${isSelected ? ' selected' : ''}`}
      onClick={onClick}
    >
      <button
        className="research-dash-task-delete"
        onClick={handleDeleteClick}
        title={getString('research-delete-session')}
      >
        {'\u2715'}
      </button>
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
