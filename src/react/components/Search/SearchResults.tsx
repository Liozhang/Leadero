/**
 * SearchResults — Search results with <mark> highlighting and next/prev navigation.
 */

import React from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { searchResultsAtom, searchMatchIndexAtom } from '../../atoms/search';
import { formatRelativeTime } from '../../utils/locale';
import { CloseIcon } from '../../utils/icons';
import { ICON } from '../../utils/constants';

export interface SearchResultsProps {
  onNavigate: (messageId: string) => void;
  onClose: () => void;
}

export function SearchResults({ onNavigate, onClose }: SearchResultsProps) {
  const results = useAtomValue(searchResultsAtom);
  const matchIndex = useAtomValue(searchMatchIndexAtom);

  if (results.length === 0) return null;

  return (
    <div className="search-results">
      <div className="search-results-header">
        <span>
          {matchIndex >= 0 ? `${matchIndex + 1}/${results.length}` : `${results.length} results`}
        </span>
        <span className="search-results-close" onClick={onClose}><CloseIcon size={ICON.sm} /></span>
      </div>
      <div className="search-results-list">
        {results.map((r, i) => (
          <div
            key={`${r.sessionId}-${r.messageId}`}
            className={`search-result-item${i === matchIndex ? ' active' : ''}`}
            onClick={() => onNavigate(r.messageId)}
          >
            <div className="search-result-snippet">{r.matchSnippet}</div>
            <div className="search-result-meta">
              <span className="search-result-session">{r.sessionTitle}</span>
              <span className="search-result-role">{r.matchRole}</span>
              <span className="search-result-time">{formatRelativeTime(r.matchTimestamp)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
