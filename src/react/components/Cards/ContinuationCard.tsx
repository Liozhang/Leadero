/**
 * ContinuationCard — Agent iteration limit reached, let user choose.
 * 2 buttons: Continue (green), Stop & Summarize (red).
 */

import React, { useState, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { PlayCircleIcon, StopIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { Spinner } from '../ui/Spinner';

export interface ContinuationCardProps {
  iterations: number;
  onDecision: (shouldContinue: boolean) => void;
}

export function ContinuationCard({ iterations, onDecision }: ContinuationCardProps) {
  const [submitting, setSubmitting] = useState(false);
  const [clickedContinue, setClickedContinue] = useState<boolean | null>(null);

  const handleDecision = useCallback((shouldContinue: boolean) => {
    if (submitting) return;
    setClickedContinue(shouldContinue);
    setSubmitting(true);
    onDecision(shouldContinue);
  }, [submitting, onDecision]);

  return (
    <div className="approval-card" id="continuation-card-active">
      <div className="approval-card-header">{getString('continuation-card-title')}</div>
      <div className="approval-card-desc">{getString('continuation-card-desc', { args: { iterations } })}</div>
      <div className="approval-card-actions">
        <div
          role="button"
          tabIndex={submitting ? -1 : 0}
          className={`approval-btn approval-btn-session${submitting ? ' disabled' : ''}`}
          style={submitting ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
          onClick={() => handleDecision(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleDecision(true);
          }}
        >
          {submitting && clickedContinue === true ? <Spinner size={ICON.base} /> : <PlayCircleIcon size={ICON.base} />}
          {getString('continuation-card-continue')}
        </div>
        <div
          role="button"
          tabIndex={submitting ? -1 : 0}
          className={`approval-btn approval-btn-block${submitting ? ' disabled' : ''}`}
          style={submitting ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
          onClick={() => handleDecision(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleDecision(false);
          }}
        >
          {submitting && clickedContinue === false ? <Spinner size={ICON.base} /> : <StopIcon size={ICON.base} />}
          {getString('continuation-card-stop')}
        </div>
      </div>
    </div>
  );
}
