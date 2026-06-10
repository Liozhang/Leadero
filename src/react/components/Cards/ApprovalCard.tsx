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
import { Spinner } from '../ui/Spinner';

export interface ApprovalCardProps {
  skillId: string;
  argsSummary: string;
  onDecision: (decision: ApprovalDecision) => void;
}

export function ApprovalCard({ skillId, argsSummary, onDecision }: ApprovalCardProps) {
  const [submitting, setSubmitting] = useState(false);
  const [clickedBtn, setClickedBtn] = useState<ApprovalDecision | null>(null);

  const handleDecision = useCallback((decision: ApprovalDecision) => {
    if (submitting) return;
    setClickedBtn(decision);
    setSubmitting(true);
    onDecision(decision);
  }, [submitting, onDecision]);

  // 5-minute auto-timeout
  useEffect(() => {
    const timeout = setTimeout(() => {
      onDecision('block');
    }, 300000);
    if ((timeout as any).unref) (timeout as any).unref();
    return () => clearTimeout(timeout);
  }, [onDecision]);

  const buttons: Array<{ label: string; value: ApprovalDecision; cls: string; icon: React.ReactNode }> = [
    { label: getString('approval-card-block'), value: 'block', cls: 'approval-btn-block', icon: <ShieldIcon size={ICON.base} /> },
    { label: getString('approval-card-allow-once'), value: 'allow_once', cls: 'approval-btn-once', icon: <CheckCircleIcon size={ICON.base} /> },
    { label: getString('approval-card-allow-session'), value: 'allow_session', cls: 'approval-btn-session', icon: <ShieldCheckIcon size={ICON.base} /> },
  ];

  return (
    <div className="approval-card" id="approval-card-active">
      <div className="approval-card-header">{skillId}</div>
      <div className="approval-card-desc">{argsSummary}</div>
      <div className="approval-card-actions">
        {buttons.map((btn) => (
          <div
            key={btn.value}
            role="button"
            tabIndex={submitting ? -1 : 0}
            className={`approval-btn ${btn.cls}${submitting ? ' disabled' : ''}`}
            style={submitting ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
            onClick={() => handleDecision(btn.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleDecision(btn.value);
            }}
          >
            {submitting && clickedBtn === btn.value ? <Spinner size={ICON.base} /> : btn.icon}
            {btn.label}
          </div>
        ))}
      </div>
    </div>
  );
}
