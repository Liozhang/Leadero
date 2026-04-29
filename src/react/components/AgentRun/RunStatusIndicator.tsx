/**
 * RunStatusIndicator — Shows spinner + "Generating..." during agent execution.
 * Matches beaver-zotero's RunStatusIndicator pattern:
 * - Structured to visually transition into ThinkingPartView
 * - Disabled button with shimmer text animation
 */

import React from 'react';
import Spinner from '../ui/Spinner';

interface RunStatusIndicatorProps {
  hasToolCall?: boolean;
}

export const RunStatusIndicator: React.FC<RunStatusIndicatorProps> = ({
  hasToolCall = false,
}) => (
  <div
    className={`run-status-indicator${hasToolCall ? ' has-tool-call' : ''}`}
  >
    <button
      className="variant-ghost-secondary disabled-but-styled"
      disabled
      aria-busy="true"
      aria-live="polite"
    >
      <Spinner size={16} />
      <span className="shimmer-text">Generating</span>
    </button>
  </div>
);
