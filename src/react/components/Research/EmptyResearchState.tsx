/**
 * EmptyResearchState — Centered empty state for the Deep Research dashboard.
 * Shown when no sessions exist or no session is selected.
 */

import React from 'react';
import { getString } from '../../utils/locale';

interface EmptyResearchStateProps {
  onStartNew: () => void;
}

export function EmptyResearchState({ onStartNew }: EmptyResearchStateProps): React.ReactElement {
  return (
    <div className="research-dash-empty">
      <div className="research-dash-empty-icon">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.4 }}>
          <circle cx="11" cy="11" r="8" />
          <line x1="21" x2="16.65" y1="21" y2="16.65" />
        </svg>
      </div>
      <div className="research-dash-empty-title">{getString('research-empty-title')}</div>
      <div className="research-dash-empty-desc">{getString('research-empty-desc')}</div>
      <div className="research-dash-empty-tip" style={{ fontSize: 'var(--text-xs)', color: 'var(--fill-tertiary)', marginTop: 'var(--space-2)' }}>
        {getString('research-empty-tip')}
      </div>
      <button className="brain-btn brain-btn-primary" style={{ marginTop: 'var(--space-4)' }} onClick={onStartNew}>
        {getString('research-empty-start')}
      </button>
    </div>
  );
}
