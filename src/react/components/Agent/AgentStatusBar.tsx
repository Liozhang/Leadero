/**
 * AgentStatusBar — Status dot, text, model name, tokens, cost, tool badges.
 */

import React from 'react';
import { executionStateAtom, statusBarAtom, toolProgressAtom } from '../../atoms/agent';
import { useAtomValue } from 'jotai';
import { getString } from '../../utils/locale';

export interface AgentStatusBarProps {
  errorMessage?: string;
  /** Compact mode: hide model name, tokens, cost. Used in sidebar. */
  compact?: boolean;
}

export function AgentStatusBar({ errorMessage, compact = false }: AgentStatusBarProps) {
  const state = useAtomValue(executionStateAtom);
  const statusInfo = useAtomValue(statusBarAtom);
  const toolBadges = useAtomValue(toolProgressAtom);

  const stateText = state === 'approving'
    ? getString('chat-status-approving')
    : state === 'executing'
      ? getString('chat-status-executing')
      : state === 'thinking'
        ? getString('chat-status-thinking')
        : state === 'error'
          ? (errorMessage || getString('chat-status-error'))
          : '';

  const dotClass = state === 'approving'
    ? 'status-dot approving'
    : state === 'executing'
      ? 'status-dot executing'
      : state === 'thinking'
        ? 'status-dot thinking'
        : state === 'error'
          ? 'status-dot error'
          : 'status-dot idle';

  // Render up to 3 tool badges
  const badgeEntries = Array.from(toolBadges.entries()).slice(-3);
  const overflowCount = toolBadges.size - 3;

  // Only render when there's meaningful status to show
  const hasContent = stateText
    || (compact ? false : statusInfo.modelName)
    || (compact ? false : statusInfo.totalTokens > 0)
    || badgeEntries.length > 0
    || !!statusInfo.contextWarning;
  if (!hasContent) return null;

  return (
    <div className="chat-status">
      <div className="status-left">
        <span className={dotClass} role="status" aria-label={stateText || 'idle'} />
        {stateText && <span className="status-text">{stateText}</span>}
        {statusInfo.contextWarning && (
          <span className="status-context-warning">{getString('context-warning-compact')}</span>
        )}
      </div>
      <div className="status-right">
        {badgeEntries.map(([name, badge]) => (
          <span
            key={name}
            className={`tool-badge tool-${badge.status}`}
          >
            {name}
          </span>
        ))}
        {overflowCount > 0 && (
          <span className="tool-badge tool-overflow">+{overflowCount}</span>
        )}
        {!compact && (
          <span className="status-meta">
            {statusInfo.modelName && <span className="status-model">{statusInfo.modelName}</span>}
            {statusInfo.totalTokens > 0 && (
              <span className="status-tokens">{getString('status-tokens', { count: statusInfo.totalTokens })}</span>
            )}
          </span>
        )}
      </div>
    </div>
  );
}
