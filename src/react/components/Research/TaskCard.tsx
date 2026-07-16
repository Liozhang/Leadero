/**
 * TaskCard — A single task card in the Deep Research left nav list.
 * Shows status icon, question text, meta info, and a hover delete button.
 */

import React from 'react';
import { getString } from '../../utils/locale';
import { formatTimeAgo } from '../../utils/formatTime';
import type { ResearchSessionSummary } from '../../atoms/researchWindow';
import { PHASE_ORDER } from './SubtaskList';
import { XIconSvg, CheckIconSvg, Icon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { TintedIcon } from '../ui/TintedIcon';
import ConfirmButton from '../ui/ConfirmButton';
import { methodBadgeClass, methodLabelKey } from '../Hub/research/methodBadge';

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
    case 'paused': return 'status-paused';
    case 'completed': return 'status-completed';
    case 'failed': return 'research-status-failed';
    case 'cancelled': return 'status-cancelled';
    default: return 'research-status-' + status;
  }
}

export function TaskCard({ session, isSelected, onClick, onDelete }: TaskCardProps): React.ReactElement {
  const status = session.status;
  const isRunning = status === 'executing';
  const isPaused = status === 'paused';
  const isCompleted = status === 'completed';
  const isFailed = status === 'failed';
  const isCancelled = status === 'cancelled';

  return (
    <div
      className={`research-dash-task${isSelected ? ' selected' : ''}`}
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}
    >
      <ConfirmButton
        variant="ghost"
        size="compact"
        className="research-dash-task-delete"
        title={getString('research-delete-session')}
        confirmMessage={getString(isRunning ? 'research-delete-running-confirm' : 'research-delete-confirm')}
        confirmLabel={getString('research-delete-session')}
        cancelLabel={getString('btn-cancel')}
        onConfirm={onDelete}
      >
        <XIconSvg size={ICON.xs} />
      </ConfirmButton>
      <div className="research-dash-task-status">
        {isRunning && (
          <span className="research-dash-task-status-running research-dash-task-status-running-layout">
            <TintedIcon variant="running" size={28}><span className="leadero-spinner leadero-spinner-sm" /></TintedIcon>
            <span>{getString(statusLabel(status))}</span>
          </span>
        )}
        {isCompleted && (
          <span className="research-dash-task-status-completed">
            <TintedIcon variant="completed" size={28}><CheckIconSvg size={ICON.sm} /></TintedIcon>
          </span>
        )}
        {isFailed && (
          <span className="research-dash-task-status-failed">
            <TintedIcon variant="failed" size={28}><XIconSvg size={ICON.sm} /></TintedIcon>
            <span>{getString(statusLabel(status))}</span>
          </span>
        )}
        {isPaused && (
          <span className="research-dash-task-status-paused">
            <TintedIcon variant="paused" size={28}>⏸</TintedIcon>
            <span>{getString(statusLabel(status))}</span>
          </span>
        )}
        {isCancelled && (
          <span className="research-dash-task-status-cancelled">
            <TintedIcon variant="failed" size={28}><XIconSvg size={ICON.sm} /></TintedIcon>
            <span>{getString(statusLabel(status))}</span>
          </span>
        )}
        {!isRunning && !isPaused && !isCompleted && !isFailed && !isCancelled && (
          <span className="research-dash-task-status-pending">
            <TintedIcon variant="pending" size={28}><Icon name="clock" size={16} /></TintedIcon>
          </span>
        )}
      </div>
      <div className="research-dash-task-question">
        {session.pipelineType && (
          <span className={`leadero-badge ${methodBadgeClass(session.pipelineType)}`}>
            {getString(methodLabelKey(session.pipelineType))}
          </span>
        )}
        {session.topicName || session.question}
      </div>
      <div className="research-dash-task-meta">
        {isRunning && session.currentPhaseIndex != null && (() => {
          const phaseIdx = Math.max(0, Math.min(session.currentPhaseIndex! - 1, PHASE_ORDER.length - 1));
          const phaseName = getString(`research-phase-${PHASE_ORDER[phaseIdx]}`);
          return <span>{getString('research-phase-label', { index: session.currentPhaseIndex, total: PHASE_ORDER.length, name: phaseName })}</span>;
        })()}
        <span>{formatTimeAgo(session.updatedAt || session.createdAt)}</span>
        {isCompleted && (
          <span className="research-dash-task-check"><CheckIconSvg size={ICON.xs} /></span>
        )}
      </div>
    </div>
  );
}
