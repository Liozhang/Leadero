/**
 * SearchBar — Full-text search input with history dropdown.
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { searchQueryAtom, searchResultsAtom, searchMatchIndexAtom, searchHistoryAtom } from '../../atoms/search';
import { SearchIcon, CloseIcon, ArrowLeftIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { getString } from '../../utils/locale';
import { useSearchHistory } from '../../hooks/useSearchHistory';
import { useDebouncedCallback } from '../../hooks/useDebouncedCallback';

export interface SearchBarProps {
  onSearch: (query: string) => void;
  onNavigate: (index: number) => void;
  onClose?: () => void;
}

export function SearchBar({ onSearch, onNavigate, onClose }: SearchBarProps) {
  const query = useAtomValue(searchQueryAtom);
  const setQuery = useSetAtom(searchQueryAtom);
  const results = useAtomValue(searchResultsAtom);
  const matchIndex = useAtomValue(searchMatchIndexAtom);
  const { history, add, remove, clear } = useSearchHistory();
  const [showHistory, setShowHistory] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Debounced search execution — fires onSearch + records history entry.
  // Stays latest via callbackRef so props/state captures remain fresh.
  const debouncedSearch = useDebouncedCallback((val: string) => {
    onSearch(val);
    add(val, 0); // count updated after results
  }, 300);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    setQuery(val);
    setShowHistory(val.length === 0 && history.length > 0);

    if (val.trim()) {
      debouncedSearch(val.trim());
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim()) {
      onSearch(query.trim());
      setShowHistory(false);
    }
  }

  function handleHistorySelect(q: string) {
    setQuery(q);
    setShowHistory(false);
    onSearch(q);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmit(e as any);
    }
    if (e.key === 'Escape') {
      if (query) {
        setQuery('');
        setShowHistory(history.length > 0);
      } else {
        onClose?.();
      }
    }
  }

  return (
    <div className="search-bar">
      {onClose && (
        <span className="search-bar-back" onClick={onClose} title={getString('search-back-to-chat')}>
          <ArrowLeftIcon size={ICON.lg} />
        </span>
      )}
      <form onSubmit={handleSubmit}>
        <SearchIcon size={ICON.base} className="search-bar-icon" />
        <input
          ref={inputRef}
          type="text"
          className="search-bar-input"
          value={query}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (!query) setShowHistory(true);
          }}
          placeholder={getString('search-placeholder')}
        />
        {query && (
          <span className="search-bar-clear" onClick={() => { setQuery(''); setShowHistory(true); }}>
            <CloseIcon size={ICON.sm} />
          </span>
        )}
      </form>

      {showHistory && history.length > 0 && (
        <div className="search-history-dropdown">
          <div className="search-history-header">
            <span>{getString('search-recent')}</span>
            <span className="search-history-clear" onClick={clear}>{getString('search-clear')}</span>
          </div>
          {history.map((entry) => (
            <div
              key={entry.query}
              className="search-history-item"
              onClick={() => handleHistorySelect(entry.query)}
            >
              <SearchIcon size={ICON.sm} />
              <span>{entry.query}</span>
              <span className="search-history-remove" onClick={(e) => { e.stopPropagation(); remove(entry.query); }}>
                <CloseIcon size={ICON.xs} />
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
