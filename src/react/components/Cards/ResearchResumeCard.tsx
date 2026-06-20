/**
 * ResearchResumeCard — Paused research sessions with resume/discard/new.
 */

import React from 'react';
import { getString } from '../../utils/locale';
import { formatRelativeTime } from '../../utils/locale';
import { PlayCircleIcon, TrashIcon, PlusIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import Button from '../ui/Button';
import { ConfirmButton } from '../ui/ConfirmButton';

export interface PausedSession {
  sessionId: string;
  question: string;
  timestamp: number;
  currentPhaseIndex?: number;
  error?: string;
}

export interface ResearchResumeCardProps {
  sessions: PausedSession[];
  onResume: (sessionId: string) => void;
  onDiscard: (sessionId: string) => void;
  onNewResearch: () => void;
}

export function ResearchResumeCard({
  sessions,
  onResume,
  onDiscard,
  onNewResearch,
}: ResearchResumeCardProps) {
  if (sessions.length === 0) return null;

  return (
    <div className="leadero-overlay-card">
      <div className="research-card-header">{getString('research-resume-title')}</div>
      <div className="research-resume-list">
        {sessions.map((s) => (
          <div key={s.sessionId} className="research-resume-item">
            <div className="research-resume-question">{s.question}</div>
            <div className="research-resume-meta">
              {formatRelativeTime(s.timestamp)}
              {s.currentPhaseIndex != null && s.currentPhaseIndex > 0 && (
                <span className="research-resume-phase">{getString('research-completed-phases', { phase: s.currentPhaseIndex })}</span>
              )}
            </div>
            {s.error && <div className="research-resume-error">{s.error}</div>}
            <div className="research-resume-actions">
              <Button
                variant="solid"
                size="md"
                icon={<PlayCircleIcon size={ICON.base} />}
                onClick={() => onResume(s.sessionId)}
              >
                {getString('research-resume')}
              </Button>
              <ConfirmButton
                variant="outline"
                size="md"
                icon={<TrashIcon size={ICON.base} />}
                confirmMessage={getString('research-delete-confirm')}
                confirmLabel={getString('research-discard')}
                cancelLabel={getString('research-delete-cancel')}
                onConfirm={() => onDiscard(s.sessionId)}
              >
                {getString('research-discard')}
              </ConfirmButton>
            </div>
          </div>
        ))}
      </div>
      <div className="research-card-actions">
        <Button
          variant="solid"
          size="md"
          icon={<PlusIcon size={ICON.base} />}
          onClick={onNewResearch}
        >
          {getString('research-start-new')}
        </Button>
      </div>
    </div>
  );
}
