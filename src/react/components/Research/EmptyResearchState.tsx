/**
 * EmptyResearchState — Centered empty state for the Deep Research dashboard.
 * Shown when no sessions exist or no session is selected.
 */

import React from 'react';
import { getString } from '../../utils/locale';
import Button from '../ui/Button';

interface EmptyResearchStateProps {
  onStartNew: () => void;
}

export function EmptyResearchState({ onStartNew }: EmptyResearchStateProps): React.ReactElement {
  return (
    <div className="leadero-empty">
      <div className="leadero-empty-icon">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.4 }}>
          <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
          <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
          <circle cx="18" cy="18" r="3" />
          <line x1="20.5" x2="22" y1="20.5" y2="22" />
        </svg>
      </div>
      <div className="leadero-empty-title">{getString('research-empty-title')}</div>
      <div className="leadero-empty-desc research-dash-empty-desc">{getString('research-empty-desc')}</div>
      <div className="research-dash-empty-tip">
        {getString('research-empty-tip')}
      </div>
      <Button variant="solid" size="md" className="research-dash-empty-start-btn" onClick={onStartNew}>
        {getString('research-empty-start')}
      </Button>
    </div>
  );
}
