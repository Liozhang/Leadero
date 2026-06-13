/**
 * PendingAssistantView — Placeholder that bridges the gap between execution_end
 * clearing streaming/progress state and reloadMessages fetching the real message.
 * Renders the same visual structure as ModelResponseView's timeline+content branch
 * so the transition to the final message is seamless.
 */

import React from 'react';
import { useAtomValue } from 'jotai';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';
import { TimelineView } from './AgentRunView';
import { pendingAssistantAtom, activeSessionIdAtom } from '../../atoms/chat';
import type { ProgressStep } from '../../atoms/chat';

/** Convert ProgressStep[] to TimelineEntry[] format for TimelineView */
function stepsToTimeline(steps: ProgressStep[]) {
  return steps.map((step, i) => {
    if (step.type === 'thinking') {
      return { type: 'thinking' as const, content: step.content };
    }
    return {
      type: 'tool' as const,
      id: step.name ? `pending-${i}` : undefined,
      name: step.name,
      arguments: step.args,
      result: step.result,
      success: step.success,
    };
  });
}

export function PendingAssistantView() {
  const pending = useAtomValue(pendingAssistantAtom);
  const activeSessionId = useAtomValue(activeSessionIdAtom);
  if (!pending || pending.sessionId !== activeSessionId) return null;

  const hasTimeline = pending.timeline.length > 0;
  const hasContent = pending.content.trim().length > 0;
  const timeline = stepsToTimeline(pending.timeline);

  if (!hasTimeline && !hasContent) return null;

  return (
    <div className="leadero-assistant-row pending-assistant-view">
      {hasTimeline && (
        <div className="leadero-model-response">
          <TimelineView timeline={timeline} messageId="pending" />
        </div>
      )}
      {hasContent && (
        <div className="leadero-model-response">
          <div className="leadero-model-response-content">
            <MarkdownRenderer content={pending.content} />
          </div>
        </div>
      )}
    </div>
  );
}
