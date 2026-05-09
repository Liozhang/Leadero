/**
 * QuoteChip — Compact single-line chip for a PDF text selection quote.
 * Used in both the input area (with remove button) and sent message bubbles (read-only).
 *
 * Replaces the previous two-line QuoteBadges card with a compact horizontal chip
 * that fits in the same attachment row as images, files, and Zotero items.
 */

import React from 'react';
import { CloseIcon, QuoteIcon } from '../../utils/icons';
import { getString } from '../../utils/locale';
import type { QuoteData } from '../../hooks/useReaderTextSelection';

export interface QuoteChipProps {
  quote: QuoteData;
  /** If provided, show a remove button (input area). If omitted, chip is read-only (sent message). */
  onRemove?: (id: string) => void;
}

export function QuoteChip({ quote, onRemove }: QuoteChipProps) {
  const pageLabel = getString('quote-page-label', { page: quote.page });
  const titleSuffix = quote.title ? `\u2014 ${quote.title}, ${pageLabel}` : pageLabel;

  return (
    <div
      className="attachment-chip quote-chip"
      title={`${quote.text}\n${titleSuffix}`}
    >
      <span className="quote-chip-icon"><QuoteIcon size={11} /></span>
      <span className="quote-chip-text">{quote.text}</span>
      <span className="quote-chip-meta">{pageLabel}</span>
      {onRemove && (
        <span className="attachment-remove" onClick={() => onRemove(quote.id)}>
          <CloseIcon size={10} />
        </span>
      )}
    </div>
  );
}
