/**
 * Message grouping — Groups flat messages into "runs" for AgentRunView rendering.
 * Each user message starts a new run. Following assistant messages belong to that run.
 * System/error messages that don't follow a user message become standalone runs.
 *
 * Each run carries a `compact` flag (true when <5 min gap from previous run)
 * and a `showTimestamp` flag (true when >5 min gap from previous run).
 */

import type { ChatMessage } from '../../types/chat';

export interface AgentRun {
  id: string;
  userMessage: ChatMessage | null;
  assistantMessages: ChatMessage[];
  /** True when this run follows the previous within 5 minutes */
  compact: boolean;
  /** True when >5 min gap since the previous run — render a timestamp separator */
  showTimestamp: boolean;
}

const TIMESTAMP_GAP_MS = 5 * 60 * 1000; // 5 minutes

/** Get a timestamp from a run (user message preferred, first assistant fallback) */
function runTimestamp(run: AgentRun): number {
  if (run.userMessage) return run.userMessage.timestamp || 0;
  if (run.assistantMessages.length > 0) return run.assistantMessages[0].timestamp || 0;
  return 0;
}

/**
 * Group messages into agent runs.
 * Pattern: each user message starts a new run.
 * Consecutive assistant messages (without an intervening user message) are grouped together.
 * Standalone messages (no preceding user) get their own run.
 */
export function groupMessagesIntoRuns(messages: ChatMessage[]): AgentRun[] {
  const runs: AgentRun[] = [];
  let currentRun: AgentRun | null = null;

  for (const msg of messages) {
    if (msg.role === 'user') {
      const ts = msg.timestamp || 0;
      const prevTs = runs.length > 0 ? runTimestamp(runs[runs.length - 1]) : 0;
      const gap = ts - prevTs;

      // Start a new run
      currentRun = {
        id: `run-${msg.id}`,
        userMessage: msg,
        assistantMessages: [],
        compact: gap < TIMESTAMP_GAP_MS && gap >= 0,
        showTimestamp: gap >= TIMESTAMP_GAP_MS && runs.length > 0,
      };
      runs.push(currentRun);
    } else if (msg.role === 'assistant') {
      if (currentRun) {
        currentRun.assistantMessages.push(msg);
      } else {
        // Orphaned assistant message — create standalone run
        const prevTs = runs.length > 0 ? runTimestamp(runs[runs.length - 1]) : 0;
        const currTs = msg.timestamp || 0;
        currentRun = {
          id: `run-${msg.id}`,
          userMessage: null,
          assistantMessages: [msg],
          compact: false,
          showTimestamp: (currTs - prevTs) >= TIMESTAMP_GAP_MS && runs.length > 0,
        };
        runs.push(currentRun);
      }
    } else {
      // System/error messages — standalone run
      currentRun = {
        id: `run-${msg.id}`,
        userMessage: msg,
        assistantMessages: [],
        compact: false,
        showTimestamp: false,
      };
      runs.push(currentRun);
      currentRun = null;
    }
  }

  return runs;
}
