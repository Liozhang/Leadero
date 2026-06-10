/**
 * ResearchResumeCard — Paused research sessions with resume/discard/new.
 */

import React from 'react';
import { getString } from '../../utils/locale';
import { formatRelativeTime } from '../../utils/locale';
import { PlayCircleIcon, TrashIcon, PlusIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';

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

  function handleDiscard(sessionId: string) {
    if (!window.confirm(getString('research-delete-confirm'))) return;
    onDiscard(sessionId);
  }

  return (
    <div className="research-card">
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
              <button
                className="research-btn research-btn-start"
                onClick={() => onResume(s.sessionId)}
              >
                <PlayCircleIcon size={ICON.base} />
                {getString('research-resume')}
              </button>
              <button
                className="research-btn research-btn-cancel"
                onClick={() => handleDiscard(s.sessionId)}
              >
                <TrashIcon size={ICON.base} />
                {getString('research-discard')}
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="research-card-actions">
        <button className="research-btn research-btn-start" onClick={onNewResearch}>
          <PlusIcon size={ICON.base} />
          {getString('research-start-new')}
        </button>
      </div>
    </div>
  );
}
