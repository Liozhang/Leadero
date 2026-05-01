/**
 * RunStatusIndicator — Shows spinner + "Generating..." during agent execution.
 * Matches beaver-zotero's RunStatusIndicator pattern:
 * - Structured to visually transition into ThinkingPartView
 * - Disabled button with shimmer text animation
 */

import React from 'react';
import Spinner from '../ui/Spinner';

export const RunStatusIndicator: React.FC = () => (
  <div className="run-status-indicator">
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
