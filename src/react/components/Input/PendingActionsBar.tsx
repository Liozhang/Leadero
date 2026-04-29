/**
 * PendingActionsBar — Approval buttons above the input area.
 * Matches beaver-zotero's PendingActionsBar pattern:
 * Shows block / allow_once / allow_session buttons when a tool call awaits approval.
 */

import React from 'react';
import { useAtomValue } from 'jotai';
import { approvalStateAtom } from '../../atoms/agent';
import type { ApprovalDecision } from '../../atoms/agent';

export interface PendingActionsBarProps {
  onDecision: (decision: ApprovalDecision) => void;
}

export function PendingActionsBar({ onDecision }: PendingActionsBarProps) {
  const approval = useAtomValue(approvalStateAtom);

  if (!approval.active) return null;

  return (
    <div className="leadero-pending-actions-bar">
      <span className="leadero-pending-actions-label">
        {approval.argsSummary || 'Allow this action?'}
      </span>
      <div className="leadero-pending-actions-buttons">
        <button
          className="variant-ghost has-text pending-action-btn"
          onClick={() => onDecision('block')}
        >
          Block
        </button>
        <button
          className="variant-outline has-text pending-action-btn"
          onClick={() => onDecision('allow_once')}
        >
          Allow Once
        </button>
        <button
          className="variant-surface has-text pending-action-btn"
          onClick={() => onDecision('allow_session')}
        >
          Allow Session
        </button>
      </div>
    </div>
  );
}
