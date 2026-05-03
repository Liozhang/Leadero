/**
 * LiveProgress — Real-time agent progress display during execution.
 * Uses timeline-style rendering consistent with Phase 4 inline tool calls.
 */

import React from 'react';
import { ProgressStep } from '../../atoms/chat';
import { escapeHtml } from '../../utils/escapeHtml';
import { getString } from '../../utils/locale';
import { getToolInfo } from '../AgentRun/ToolCallDisplay/ToolIconMap';
import { CheckIcon, CancelIcon } from '../../utils/icons';

export interface LiveProgressProps {
  steps: ProgressStep[];
}

export function LiveProgress({ steps }: LiveProgressProps) {
  if (steps.length === 0) return null;

  // Determine the latest active step index (last non-completed step)
  const lastStepIndex = steps.length - 1;
  const isLastStepDone = steps[lastStepIndex]?.type === 'tool'
    ? steps[lastStepIndex].success !== undefined
    : false;

  return (
    <div className="live-progress-v2">
      <div className="live-progress-v2-header">
        {!isLastStepDone && (
          <span className="live-progress-v2-spinner" />
        )}
        <span className="live-progress-v2-label">
          {isLastStepDone ? getString('live-progress-done') : getString('live-progress-running')}
        </span>
      </div>
      <div className="live-progress-v2-steps">
        {steps.map((step, i) => {
          if (step.type === 'thinking') {
            const isLast = i === lastStepIndex;
            const text = step.content.length > 60
              ? step.content.substring(0, 60) + '...'
              : step.content;
            return (
              <div key={i} className="live-progress-v2-step thinking">
                <span className="lpv2-icon thinking-icon">&#x1F9E0;</span>
                <span className="lpv2-text shimmer-text">{escapeHtml(text)}</span>
                {isLast && <span className="live-progress-v2-spinner lpv2-inline-spinner" />}
              </div>
            );
          }

          if (step.type === 'tool') {
            const { icon: ToolIcon, label } = getToolInfo(step.name || '');
            const isSuccess = step.success !== false;
            const isPending = step.success === undefined;
            return (
              <div key={i} className={`live-progress-v2-step tool${!isSuccess ? ' failed' : ''}`}>
                {isPending ? (
                  <span className="lpv2-icon">
                    <ToolIcon size={12} />
                  </span>
                ) : isSuccess ? (
                  <span className="lpv2-icon"><CheckIcon size={10} /></span>
                ) : (
                  <span className="lpv2-icon"><CancelIcon size={10} /></span>
                )}
                <span className="lpv2-text">
                  <span className="lpv2-tool-name">{escapeHtml(label)}</span>
                  {isPending && <span className="live-progress-v2-spinner lpv2-inline-spinner" />}
                </span>
              </div>
            );
          }

          // System step
          return (
            <div key={i} className="live-progress-v2-step system">
              <span className="lpv2-icon">&#x26A1;</span>
              <span className="lpv2-text">{escapeHtml(step.content)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
