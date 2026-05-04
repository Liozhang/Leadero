/**
 * ResearchConfirmation — Refined question + scope + constraints with edit/start.
 */

import React from 'react';
import { getString } from '../../utils/locale';
import { escapeHtml } from '../../utils/escapeHtml';

export interface ResearchConfirmationProps {
  question: string;
  scope?: string;
  constraints?: string[];
  onStart: () => void;
  onEdit: () => void;
}

export function ResearchConfirmation({
  question,
  scope,
  constraints,
  onStart,
  onEdit,
}: ResearchConfirmationProps) {
  return (
    <div className="research-card confirmation-card">
      <div className="research-card-header">{getString('research-confirm-title')}</div>
      <div className="research-confirm-question">
        <strong>{getString('research-refined-question')}</strong> {escapeHtml(question)}
      </div>
      {scope && (
        <div className="research-confirm-scope">
          <strong>{getString('research-scope')}</strong> {escapeHtml(scope)}
        </div>
      )}
      {constraints && constraints.length > 0 && (
        <div className="research-confirm-constraints">
          <strong>{getString('research-constraints')}</strong>
          <ul>
            {constraints.map((c, i) => (
              <li key={i}>{escapeHtml(c)}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="research-card-actions">
        <button className="research-btn research-btn-start" onClick={onStart}>
          {getString('research-start')}
        </button>
        <button className="research-btn research-btn-cancel" onClick={onEdit}>
          {getString('research-edit')}
        </button>
      </div>
    </div>
  );
}
