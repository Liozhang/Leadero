/**
 * TaskCard — A single task card in the Deep Research left nav list.
 * Shows status icon, question text, meta info, and a hover delete button.
 */

import React, { useState } from 'react';
import { getString } from '../../utils/locale';
import type { ResearchSessionSummary } from '../../atoms/researchWindow';
import { PHASE_ORDER } from './SubtaskList';
import { XIconSvg, CheckIconSvg } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';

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
      <div className={`research-dash-task${isSelected ? ' selected' : ''} research-dash-delete-confirm`} >
        <div className="research-dash-delete-confirm-text research-dash-delete-confirm-text-full">
          {getString('research-delete-confirm')}
        </div>
        <div className="research-dash-delete-confirm-actions">
          <button
            className="leadero-btn leadero-btn-danger research-dash-delete-confirm-btn"
            onClick={handleConfirm}
          >
            {getString('research-delete-session')}
          </button>
          <button
            className="leadero-btn research-dash-delete-confirm-btn"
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
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}
    >
      <button
        className="research-dash-task-delete"
        onClick={handleDeleteClick}
        title={getString('research-delete-session')}
      >
        <XIconSvg size={ICON.xs} />
      </button>
      <div className="research-dash-task-status">
        {isRunning && (
          <span className="research-dash-task-status-running research-dash-task-status-running-layout">
            <span className="leadero-spinner leadero-spinner-sm" />
            <span>{getString(statusLabel(status))}</span>
          </span>
        )}
        {isPaused && (
          <span className="research-dash-task-status-paused">{getString(statusLabel(status))}</span>
        )}
        {isCompleted && (
          <span className="research-dash-task-status-completed">
            <span className="research-dash-status-icon-green"><CheckIconSvg size={ICON.xs} /></span>
            <span>{getString(statusLabel(status))}</span>
          </span>
        )}
        {isFailed && (
          <span className="research-dash-task-status-failed">
            <span className="research-dash-status-icon-red"><XIconSvg size={ICON.xs} /></span>
            <span>{getString(statusLabel(status))}</span>
          </span>
        )}
        {!isRunning && !isPaused && !isCompleted && !isFailed && (
          <span>{getString(statusLabel(status))}</span>
        )}
      </div>
      <div className="research-dash-task-question">{session.question}</div>
      <div className="research-dash-task-meta">
        {isRunning && session.currentPhaseIndex != null && (() => {
          const phaseIdx = Math.max(0, Math.min(session.currentPhaseIndex! - 1, PHASE_ORDER.length - 1));
          const phaseName = getString(`research-phase-${PHASE_ORDER[phaseIdx]}`);
          return <span>{getString('research-phase-label', { index: session.currentPhaseIndex, total: PHASE_ORDER.length, name: phaseName })}</span>;
        })()}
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
