/**
 * AgentRunView — Groups a user message + assistant response into a visual "run".
 *
 * Layout:
 *   ┌─ TimestampGap (if >5min gap) ────────────────┐
 *   │  ┌─ leadero-user-row (column, flex-end) ────┐ │
 *   │  │  ┌─ user-request (bubble) ─────────────┐ │ │
 *   │  │  │  content                            │ │ │
 *   │  │  └─────────────────────────────────────┘ │ │
 *   │  │  copy + edit actions (below bubble)      │ │
 *   │  └──────────────────────────────────────────┘ │
 *   │  ┌─ leadero-assistant-row (column) ─────────┐ │
 *   │  │  ┌─ model-response (bubble) ───────────┐ │ │
 *   │  │  │  timeline + markdown content        │ │ │
 *   │  │  └─────────────────────────────────────┘ │ │
 *   │  │  copy/source/regenerate/note actions     │ │
 *   │  └──────────────────────────────────────────┘ │
 *   └──────────────────────────────────────────────┘
 *
 * NOTE: Sub-components live in split files. This file re-exports
 * TimelineView so existing imports (PendingAssistantView) keep working.
 */

import React from 'react';
import type { ChatMessage } from '../../../types/chat';
import { formatRelativeTime } from '../../utils/locale';
import { RunStatusIndicator } from './RunStatusIndicator';
import { RunErrorDisplay } from './RunErrorDisplay';
import { UserRequestView, UserRequestActions } from './UserRequest';
import { ModelResponseView, ModelResponseActions } from './ModelResponse';

// Re-export for backwards compatibility (PendingAssistantView imports from here).
export { TimelineView } from './Timeline';
export type { TimelineEntry } from './Timeline';

export interface AgentRunViewProps {
  userMessage: ChatMessage;
  assistantMessages: ChatMessage[];
  sessionId: string;
  isRunning?: boolean;
  compact?: boolean;
  onAction: (messageId: string, action: string) => void;
  /** In-conversation search query for highlighting matches */
  searchQuery?: string;
}

/* ==================== TimestampGap ==================== */

export function TimestampGap({ timestamp }: { timestamp: number }) {
  const text = formatRelativeTime(timestamp);

  return (
    <div className="leadero-timestamp-gap">{text}</div>
  );
}

/* ==================== Main Component ==================== */

export const AgentRunView = React.memo(function AgentRunView({
  userMessage,
  assistantMessages,
  sessionId,
  isRunning,
  compact,
  onAction,
  searchQuery,
}: AgentRunViewProps) {
  return (
    <div className={`leadero-agent-run${compact ? ' compact' : ''}${isRunning ? ' running' : ''}`}>
      {/* User Request — right-aligned bubble */}
      <div className="leadero-user-row">
        <UserRequestView message={userMessage} searchQuery={searchQuery} />
        <UserRequestActions message={userMessage} onAction={onAction} />
      </div>
      {/* Error display */}
      {userMessage.role === 'error' && (
        <RunErrorDisplay
          messageId={userMessage.id}
          message={userMessage.content}
          isLastRun={!!isRunning}
          onRetry={() => onAction(userMessage.id, 'regenerate')}
        />
      )}
      {/* Model Response(s) — left-aligned */}
      {assistantMessages.map((msg) => (
        <div key={msg.id} className="leadero-assistant-row">
          <ModelResponseView
            message={msg}
            sessionId={sessionId}
            onAction={onAction}
            searchQuery={searchQuery}
          />
          <ModelResponseActions message={msg} onAction={onAction} />
        </div>
      ))}
      {/* Shimmer placeholder when running with no assistant messages yet */}
      {isRunning && assistantMessages.length === 0 && (
        <RunStatusIndicator />
      )}
    </div>
  );
});
