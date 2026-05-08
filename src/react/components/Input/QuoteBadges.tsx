/**
 * QuoteBadges — Displays PDF text selection badges above the chat input.
 * Each badge shows text preview + metadata (page, item title).
 * Badges are visual-only; quote data is automatically attached when the user sends.
 */

import React from 'react';
import { CloseIcon, QuoteIcon } from '../../utils/icons';
import { getString } from '../../utils/locale';
import type { QuoteData } from '../../hooks/useReaderTextSelection';

export interface QuoteBadgesProps {
  quotes: QuoteData[];
  onRemove: (id: string) => void;
}

export function QuoteBadges({ quotes, onRemove }: QuoteBadgesProps) {
  if (quotes.length === 0) return null;

  return (
    <div className="quote-badges-area">
      {quotes.map((q) => (
        <div key={q.id} className="quote-badge">
          <span className="quote-badge-icon">
            <QuoteIcon size={12} />
          </span>
          <div className="quote-badge-content">
            <span className="quote-badge-text">
              {q.text.length > 80 ? q.text.slice(0, 80) + '…' : q.text}
            </span>
            <span className="quote-badge-meta">
              {q.title && <span className="quote-badge-title">{q.title}</span>}
              <span className="quote-badge-page">{getString('quote-page-label', { page: q.page })}</span>
              {q.chapter && <span className="quote-badge-chapter">{q.chapter}</span>}
            </span>
          </div>
          <span
            className="quote-badge-remove"
            onClick={() => onRemove(q.id)}
          >
            <CloseIcon size={10} />
          </span>
        </div>
      ))}
    </div>
  );
}
