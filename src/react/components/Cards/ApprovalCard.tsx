/**
 * ApprovalCard — Tool permission approval UI.
 * 3 buttons: Block (red), Allow Once (blue), Allow Session (green).
 * Auto-resolves as "block" after 5 minutes.
 */

import React, { useState, useEffect, useCallback } from 'react';
import type { ApprovalDecision } from '../../atoms/agent';
import { getString } from '../../utils/locale';
import { ShieldIcon, CheckCircleIcon, ShieldCheckIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import Button from '../ui/Button';

export interface ApprovalCardProps {
  skillId: string;
  argsSummary: string;
  onDecision: (decision: ApprovalDecision) => void;
}

export function ApprovalCard({ skillId, argsSummary, onDecision }: ApprovalCardProps) {
  const [submitting, setSubmitting] = useState(false);
  const [clickedBtn, setClickedBtn] = useState<ApprovalDecision | null>(null);
  const [remaining, setRemaining] = useState(300);

  const handleDecision = useCallback((decision: ApprovalDecision) => {
    if (submitting) return;
    setClickedBtn(decision);
    setSubmitting(true);
    onDecision(decision);
  }, [submitting, onDecision]);

  // 5-minute auto-timeout with live countdown
  useEffect(() => {
    const interval = setInterval(() => {
      setRemaining((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    if ((interval as any).unref) (interval as any).unref();
    const timeout = setTimeout(() => {
      onDecision('block');
    }, 300000);
    if ((timeout as any).unref) (timeout as any).unref();
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [onDecision]);

  const buttons: Array<{ label: string; value: ApprovalDecision; variant: 'solid'; tone?: 'danger' | 'success'; icon: React.ReactElement }> = [
    { label: getString('approval-card-block'), value: 'block', variant: 'solid', tone: 'danger', icon: <ShieldIcon size={ICON.base} /> },
    { label: getString('approval-card-allow-once'), value: 'allow_once', variant: 'solid', icon: <CheckCircleIcon size={ICON.base} /> },
    { label: getString('approval-card-allow-session'), value: 'allow_session', variant: 'solid', tone: 'success', icon: <ShieldCheckIcon size={ICON.base} /> },
  ];

  const mm = Math.floor(remaining / 60);
  const ss = String(remaining % 60).padStart(2, '0');
  const countdown = `${mm}:${ss}`;

  return (
    <div className="approval-card" id="approval-card-active">
      <div className="approval-card-header">{skillId}</div>
      <div className="approval-card-desc">{argsSummary}</div>
      <div className="approval-card-actions">
        {buttons.map((btn) => (
          <Button
            key={btn.value}
            variant={btn.variant}
            tone={btn.tone}
            size="base"
            icon={btn.icon}
            loading={submitting && clickedBtn === btn.value}
            disabled={submitting}
            onClick={() => handleDecision(btn.value)}
          >
            {btn.label}
          </Button>
        ))}
      </div>
      <div className="approval-card-auto-hint">
        {getString('approval-card-auto-reject-hint')} ({countdown})
      </div>
    </div>
  );
}
