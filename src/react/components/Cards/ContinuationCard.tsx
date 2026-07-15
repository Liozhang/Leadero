/**
 * ContinuationCard — Agent iteration limit reached, let user choose.
 * 2 buttons: Continue (green), Stop & Summarize (red).
 */

import React, { useState, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { PlayCircleIcon, StopIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import Button from '../ui/Button';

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
        <Button
          variant="solid" tone="success"
          size="base"
          icon={<PlayCircleIcon size={ICON.base} />}
          loading={submitting && clickedContinue === true}
          disabled={submitting}
          onClick={() => handleDecision(true)}
        >
          {getString('continuation-card-continue')}
        </Button>
        <Button
          variant="solid" tone="danger"
          size="base"
          icon={<StopIcon size={ICON.base} />}
          loading={submitting && clickedContinue === false}
          disabled={submitting}
          onClick={() => handleDecision(false)}
        >
          {getString('continuation-card-stop')}
        </Button>
      </div>
    </div>
  );
}
