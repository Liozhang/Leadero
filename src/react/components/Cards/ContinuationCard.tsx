/**
 * ContinuationCard — Agent iteration limit reached, let user choose.
 * 2 buttons: Continue (green), Stop & Summarize (red).
 */

import React from 'react';
import { getString } from '../../utils/locale';
import { PlayCircleIcon, StopIcon } from '../../utils/icons';
import { ICON } from '../../utils/tokens';

export interface ContinuationCardProps {
  iterations: number;
  onDecision: (shouldContinue: boolean) => void;
}

export function ContinuationCard({ iterations, onDecision }: ContinuationCardProps) {
  return (
    <div className="approval-card" id="continuation-card-active">
      <div className="approval-card-header">{getString('continuation-card-title')}</div>
      <div className="approval-card-desc">{getString('continuation-card-desc', { args: { iterations } })}</div>
      <div className="approval-card-actions">
        <div
          role="button"
          tabIndex={0}
          className="approval-btn approval-btn-session"
          onClick={() => onDecision(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onDecision(true);
          }}
        >
          <PlayCircleIcon size={ICON.base} />
          {getString('continuation-card-continue')}
        </div>
        <div
          role="button"
          tabIndex={0}
          className="approval-btn approval-btn-block"
          onClick={() => onDecision(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onDecision(false);
          }}
        >
          <StopIcon size={ICON.base} />
          {getString('continuation-card-stop')}
        </div>
      </div>
    </div>
  );
}
