/**
 * MessageSearch — In-conversation search bar.
 *
 * Appears at the top of the MessageList when activated.
 * Provides:
 * - Text input with debounce (300ms)
 * - Match counter (current/total)
 * - Previous/Next navigation buttons
 * - Close button (Escape key)
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import {
  inChatSearchActiveAtom,
  inChatSearchQueryAtom,
  inChatSearchIndexAtom,
  inChatSearchCountAtom,
} from '../../atoms/search';
import { SearchIcon, CloseIcon, ChevronUpIcon, ChevronDownIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { getString } from '../../utils/locale';
import { useDebouncedCallback } from '../../hooks/useDebouncedCallback';

export function MessageSearch() {
  const [active, setActive] = useAtom(inChatSearchActiveAtom);
  const [query, setQuery] = useAtom(inChatSearchQueryAtom);
  const [index, setIndex] = useAtom(inChatSearchIndexAtom);
  const count = useAtomValue(inChatSearchCountAtom);

  const [inputValue, setInputValue] = useState(query);
  const inputRef = useRef<HTMLInputElement>(null);

  // Debounced setter for query+index — empty value flushes immediately via
  // handleInputChange (no debounce on clear).
  const debouncedApplyQuery = useDebouncedCallback((val: string) => {
    setQuery(val);
    setIndex(0);
  }, 300);

  // Focus input when search becomes active
  useEffect(() => {
    if (active) {
      // Use requestAnimationFrame to ensure DOM is ready
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [active]);

  // Keyboard shortcut: Ctrl+F / Cmd+F to open search
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'f') {
        e.preventDefault();
        setActive(true);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setActive]);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputValue(val);

    if (val.trim()) {
      // Debounce query update
      debouncedApplyQuery(val.trim());
    } else {
      // Empty input — clear immediately (bypass debounce)
      setQuery('');
      setIndex(0);
    }
  }, [debouncedApplyQuery, setQuery, setIndex]);

  const handleClose = useCallback(() => {
    setActive(false);
    setQuery('');
    setInputValue('');
    setIndex(0);
  }, [setActive, setQuery, setIndex]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      handleClose();
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (count > 0) {
        // Navigate to next match on Enter, previous on Shift+Enter
        if (e.shiftKey) {
          setIndex(index > 0 ? index - 1 : count - 1);
        } else {
          setIndex(index < count - 1 ? index + 1 : 0);
        }
      }
    }
  }, [handleClose, count, index, setIndex]);

  const handlePrev = useCallback(() => {
    if (count > 0) {
      setIndex(index > 0 ? index - 1 : count - 1);
    }
  }, [count, index, setIndex]);

  const handleNext = useCallback(() => {
    if (count > 0) {
      setIndex(index < count - 1 ? index + 1 : 0);
    }
  }, [count, index, setIndex]);

  if (!active) return null;

  return (
    <div className="leadero-message-search">
      <div className="leadero-message-search-inner">
        <SearchIcon size={ICON.sm} className="leadero-message-search-icon" />
        <input
          ref={inputRef}
          type="text"
          className="leadero-message-search-input"
          value={inputValue}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          placeholder={getString('chat-search-placeholder')}
        />
        {count > 0 && (
          <span className="leadero-message-search-count">
            {index + 1}/{count}
          </span>
        )}
        {count === 0 && query && (
          <span className="leadero-message-search-count leadero-message-search-no-results">
            {getString('chat-search-no-results')}
          </span>
        )}
        <div className="leadero-message-search-nav">
          <button
            className="leadero-message-search-nav-btn"
            onClick={handlePrev}
            disabled={count === 0}
            title={getString('chat-search-prev')}
            aria-label={getString('chat-search-prev')}
            type="button"
          >
            <ChevronUpIcon size={ICON.xs} />
          </button>
          <button
            className="leadero-message-search-nav-btn"
            onClick={handleNext}
            disabled={count === 0}
            title={getString('chat-search-next')}
            aria-label={getString('chat-search-next')}
            type="button"
          >
            <ChevronDownIcon size={ICON.xs} />
          </button>
        </div>
        <button
          className="leadero-message-search-close"
          onClick={handleClose}
          title={getString('chat-search-close')}
          aria-label={getString('chat-search-close')}
          type="button"
        >
          <CloseIcon size={ICON.sm} />
        </button>
      </div>
    </div>
  );
}
