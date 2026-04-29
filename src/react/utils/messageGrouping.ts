/**
 * Message grouping — Groups flat messages into "runs" for AgentRunView rendering.
 * Each user message starts a new run. Following assistant messages belong to that run.
 * System/error messages that don't follow a user message become standalone runs.
 */

import type { ChatMessage } from '../../types/chat';

export interface AgentRun {
  id: string;
  userMessage: ChatMessage | null;
  assistantMessages: ChatMessage[];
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
      // Start a new run
      currentRun = {
        id: `run-${msg.id}`,
        userMessage: msg,
        assistantMessages: [],
      };
      runs.push(currentRun);
    } else if (msg.role === 'assistant') {
      if (currentRun) {
        currentRun.assistantMessages.push(msg);
      } else {
        // Orphaned assistant message — create standalone run
        currentRun = {
          id: `run-${msg.id}`,
          userMessage: null,
          assistantMessages: [msg],
        };
        runs.push(currentRun);
      }
    } else {
      // System/error messages — standalone run
      currentRun = {
        id: `run-${msg.id}`,
        userMessage: msg.role === 'system' || msg.role === 'error' ? msg : null,
        assistantMessages: msg.role !== 'user' && msg.role !== 'system' && msg.role !== 'error' ? [msg] : [],
      };
      runs.push(currentRun);
      currentRun = null;
    }
  }

  return runs;
}
