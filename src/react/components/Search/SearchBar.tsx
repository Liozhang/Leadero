/**
 * SearchBar — Full-text search input with history dropdown.
 */

import React, { useState, useRef } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { searchQueryAtom } from "../../atoms/search";
import { SearchIcon, CloseIcon, ArrowLeftIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";
import { useSearchHistory } from "../../hooks/useSearchHistory";
import { useDebouncedCallback } from "../../hooks/useDebouncedCallback";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface SearchBarProps {
  onSearch: (query: string) => void;
  onClose?: () => void;
}

export function SearchBar({ onSearch, onClose }: SearchBarProps) {
  const query = useAtomValue(searchQueryAtom);
  const setQuery = useSetAtom(searchQueryAtom);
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
    if (e.key === "Enter") {
      e.preventDefault();
      handleSubmit(e as any);
    }
    if (e.key === "Escape") {
      if (query) {
        setQuery("");
        setShowHistory(history.length > 0);
      } else {
        onClose?.();
      }
    }
  }

  return (
    <div className="relative py-[var(--space-2)] px-[var(--space-3)] shrink-0">
      {onClose && (
        <Button
          variant="ghost"
          size="icon"
          className="search-bar-back"
          onClick={onClose}
          tooltip={getString("search-back-to-chat")}
          ariaLabel={getString("search-back-to-chat")}
        >
          <ArrowLeftIcon size={ICON.lg} />
        </Button>
      )}
      <form onSubmit={handleSubmit}>
        <SearchIcon
          size={ICON.base}
          className="absolute left-[calc(var(--space-3)+var(--space-2))] top-1/2 -translate-y-1/2 text-[color:var(--fill-tertiary)] flex pointer-events-none"
        />
        <Input
          ref={inputRef}
          type="text"
          className="search-bar-input"
          value={query}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (!query) setShowHistory(true);
          }}
          placeholder={getString("search-placeholder")}
        />
        {query && (
          <Button
            variant="ghost"
            size="icon"
            className="search-bar-clear"
            onClick={() => {
              setQuery("");
              setShowHistory(true);
              inputRef.current?.focus();
            }}
            ariaLabel={getString("search-clear")}
          >
            <CloseIcon size={ICON.sm} />
          </Button>
        )}
      </form>

      {showHistory && history.length > 0 && (
        <div className="search-history-dropdown">
          <div className="search-history-header">
            <span>{getString("search-recent")}</span>
            <Button
              variant="ghost"
              size="sm"
              className="search-history-clear"
              onClick={clear}
            >
              {getString("search-clear")}
            </Button>
          </div>
          {history.map((entry) => (
            <div
              key={entry.query}
              className="search-history-item"
              role="button"
              tabIndex={0}
              onClick={() => handleHistorySelect(entry.query)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  handleHistorySelect(entry.query);
                }
              }}
            >
              <SearchIcon size={ICON.sm} />
              <span>{entry.query}</span>
              <Button
                variant="ghost"
                size="icon"
                className="search-history-remove"
                ariaLabel={getString("search-clear")}
                onClick={(e) => {
                  e.stopPropagation();
                  remove(entry.query);
                }}
              >
                <CloseIcon size={ICON.xs} />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
