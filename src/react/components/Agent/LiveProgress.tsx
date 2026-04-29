/**
 * LiveProgress — Real-time agent progress display during execution.
 * Shows thinking, tool, and system steps with shimmer animation.
 */

import React from 'react';
import { ProgressStep } from '../../atoms/chat';
import { escapeHtml } from '../../utils/escapeHtml';
import { BotIcon } from '../../utils/icons';
import { getString } from '../../utils/locale';

export interface LiveProgressProps {
  steps: ProgressStep[];
}

export function LiveProgress({ steps }: LiveProgressProps) {
  if (steps.length === 0) return null;

  return (
    <div className="chat-message message-assistant live-progress" id="live-tool-progress">
      <div className="message-avatar">
        <BotIcon size={16} />
      </div>
      <div className="message-body">
        <div className="message-header">
          <span className="message-role">{getString('chat-msg-role-assistant')}</span>
          <span className="live-progress-indicator live-progress-label">
            ...
          </span>
        </div>
        <div className="live-progress-content">
          {steps.map((step, i) => {
            if (step.type === 'thinking') {
              return (
                <div key={i} className="live-step thinking-step">
                  <div className="step-icon thinking-icon">&#x1F9E0;</div>
                  <div className="step-content shimmer-text">
                    {escapeHtml(step.content.length > 60 ? step.content.substring(0, 60) + '...' : step.content)}
                  </div>
                </div>
              );
            }

            if (step.type === 'tool') {
              const isSuccess = step.success !== false;
              return (
                <div key={i} className={`live-step tool-step ${isSuccess ? '' : 'tool-failed'}`}>
                  <div className="step-icon">{isSuccess ? '\u2713' : '\u2717'}</div>
                  <div className="step-content">
                    <span className="step-name">{escapeHtml(step.name || step.content)}</span>
                    {step.result !== undefined && !isSuccess && (
                      <span className="step-error">{escapeHtml(String(step.result).substring(0, 200))}</span>
                    )}
                  </div>
                </div>
              );
            }

            // System step (e.g., context compaction)
            return (
              <div key={i} className="live-step system-step">
                <div className="step-icon system-icon">&#x26A1;</div>
                <div className="step-content">{escapeHtml(step.content)}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
