/**
 * SearchBar — Full-text search input with history dropdown.
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { searchQueryAtom, searchResultsAtom, searchMatchIndexAtom, searchHistoryAtom } from '../../atoms/search';
import { SearchIcon, CloseIcon, ArrowLeftIcon } from '../../utils/icons';
import { getString } from '../../utils/locale';
import { useSearchHistory } from '../../hooks/useSearchHistory';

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
  const timerRef = useRef<any>(null);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    setQuery(val);
    setShowHistory(val.length === 0 && history.length > 0);

    // Debounce search
    if (timerRef.current) clearTimeout(timerRef.current);
    if (val.trim()) {
      timerRef.current = setTimeout(() => {
        onSearch(val.trim());
        add(val.trim(), 0); // count updated after results
      }, 300);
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
          <ArrowLeftIcon size={16} />
        </span>
      )}
      <form onSubmit={handleSubmit}>
        <SearchIcon size={14} className="search-bar-icon" />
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
            <CloseIcon size={12} />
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
              <SearchIcon size={12} />
              <span>{entry.query}</span>
              <span className="search-history-remove" onClick={(e) => { e.stopPropagation(); remove(entry.query); }}>
                <CloseIcon size={10} />
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
