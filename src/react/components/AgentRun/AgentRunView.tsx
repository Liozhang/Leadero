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
 * NOTE: Sub-components live in split files.
 */

import React from "react";
import type { ChatMessage } from "../../../types/chat";
import { formatRelativeTime } from "../../utils/locale";
import { RunStatusIndicator } from "./RunStatusIndicator";
import { RunErrorDisplay } from "./RunErrorDisplay";
import { UserRequestView, UserRequestActions } from "./UserRequest";
import { ModelResponseView, ModelResponseActions } from "./ModelResponse";

export interface AgentRunViewProps {
  userMessage: ChatMessage;
  assistantMessages: ChatMessage[];
  sessionId: string;
  isRunning?: boolean;
  /** True when this is the last run in the view (retry affordance context) */
  isLastRun?: boolean;
  compact?: boolean;
  onAction: (messageId: string, action: string) => void;
  /** In-conversation search query for highlighting matches */
  searchQuery?: string;
}

/* ==================== TimestampGap ==================== */

export function TimestampGap({ timestamp }: { timestamp: number }) {
  const text = formatRelativeTime(timestamp);

  return (
    <div className="text-center text-[length:var(--timestamp-font-size)] text-[color:var(--timestamp-color)] pt-[var(--space-3)] pb-[var(--space-1)] select-none">
      {text}
    </div>
  );
}

/* ==================== Main Component ==================== */

export const AgentRunView = React.memo(function AgentRunView({
  userMessage,
  assistantMessages,
  sessionId,
  isRunning,
  isLastRun,
  compact,
  onAction,
  searchQuery,
}: AgentRunViewProps) {
  // Error runs carry no user bubble — the raw error must not render as if the
  // user said it. RunErrorDisplay below shows the friendly message + retry.
  const isErrorRun = userMessage.role === "error";
  return (
    <div
      className={`leadero-agent-run min-w-0 animate-[leadero-fade-in_0.2s_var(--ease-decelerate)]${compact ? " pt-[var(--space-1)]" : " pt-[var(--space-4)]"} pb-[var(--space-4)]`}
    >
      {/* User Request — right-aligned bubble */}
      {!isErrorRun && (
        <div className="leadero-user-row flex flex-col items-end mb-[var(--space-2)] min-w-0">
          <UserRequestView message={userMessage} searchQuery={searchQuery} />
          <UserRequestActions message={userMessage} onAction={onAction} />
        </div>
      )}
      {/* Error display — retry regenerates the user message preceding the error */}
      {isErrorRun && (
        <RunErrorDisplay
          messageId={userMessage.id}
          message={userMessage.content}
          isLastRun={!!isLastRun || !!isRunning}
          onRetry={() => onAction(userMessage.id, "regenerate")}
        />
      )}
      {/* Model Response(s) — left-aligned */}
      {assistantMessages.map((msg) => (
        <div
          key={msg.id}
          className="leadero-assistant-row flex flex-col gap-0 mb-[var(--space-2)] min-w-0"
        >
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
      {isRunning && assistantMessages.length === 0 && <RunStatusIndicator />}
    </div>
  );
});
