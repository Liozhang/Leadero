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

import React, { useState, useRef, useCallback, useEffect } from "react";
import { useAtom, useAtomValue } from "jotai";
import {
  inChatSearchActiveAtom,
  inChatSearchQueryAtom,
  inChatSearchIndexAtom,
  inChatSearchCountAtom,
} from "../../atoms/search";
import {
  SearchIcon,
  CloseIcon,
  ChevronUpIcon,
  ChevronDownIcon,
} from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";
import { useDebouncedCallback } from "../../hooks/useDebouncedCallback";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";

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
      if ((e.metaKey || e.ctrlKey) && e.key === "f") {
        e.preventDefault();
        setActive(true);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [setActive]);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const val = e.target.value;
      setInputValue(val);

      if (val.trim()) {
        // Debounce query update
        debouncedApplyQuery(val.trim());
      } else {
        // Empty input — clear immediately (bypass debounce)
        setQuery("");
        setIndex(0);
      }
    },
    [debouncedApplyQuery, setQuery, setIndex],
  );

  const handleClose = useCallback(() => {
    setActive(false);
    setQuery("");
    setInputValue("");
    setIndex(0);
  }, [setActive, setQuery, setIndex]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
      }
      if (e.key === "Enter") {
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
    },
    [handleClose, count, index, setIndex],
  );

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
    <div className="shrink-0 py-[var(--space-1)] px-[var(--space-3)] border-b border-[var(--fill-quarternary)] bg-background">
      <div className="relative flex items-center gap-[var(--space-1)]">
        <SearchIcon
          size={ICON.sm}
          className="shrink-0 pointer-events-none text-[color:var(--fill-tertiary)]"
        />
        <Input
          ref={inputRef}
          type="text"
          className="flex-1 min-w-0 box-border py-[var(--space-1)] px-[var(--space-2)] border border-[var(--fill-quarternary)] rounded-[var(--radius-md)] bg-background text-foreground text-[length:var(--text-base)] outline-none focus:border-[var(--accent-blue)] focus:shadow-[var(--focus-ring-subtle)]"
          value={inputValue}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          placeholder={getString("chat-search-placeholder")}
        />
        {count > 0 && (
          <span className="shrink-0 text-center text-xs text-muted-foreground whitespace-nowrap px-[var(--space-1)] min-w-[3em]">
            {index + 1}/{count}
          </span>
        )}
        {count === 0 && query && (
          <span className="shrink-0 text-center text-xs text-[color:var(--fill-tertiary)] whitespace-nowrap px-[var(--space-1)] min-w-[3em]">
            {getString("common-no-results")}
          </span>
        )}
        <div className="shrink-0 flex flex-col">
          <Button
            variant="ghost"
            size="icon"
            className="flex items-center justify-center p-0 border-none bg-transparent text-muted-foreground cursor-pointer rounded-[var(--radius-xs)] w-[var(--space-7)] h-[var(--space-7)] hover:enabled:bg-[var(--fill-quinary)] hover:enabled:text-foreground disabled:opacity-30 disabled:cursor-default"
            onClick={handlePrev}
            disabled={count === 0}
            tooltip={getString("chat-search-prev")}
            ariaLabel={getString("chat-search-prev")}
          >
            <ChevronUpIcon size={ICON.xs} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="flex items-center justify-center p-0 border-none bg-transparent text-muted-foreground cursor-pointer rounded-[var(--radius-xs)] w-[var(--space-7)] h-[var(--space-7)] hover:enabled:bg-[var(--fill-quinary)] hover:enabled:text-foreground disabled:opacity-30 disabled:cursor-default"
            onClick={handleNext}
            disabled={count === 0}
            tooltip={getString("chat-search-next")}
            ariaLabel={getString("chat-search-next")}
          >
            <ChevronDownIcon size={ICON.xs} />
          </Button>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="flex items-center justify-center p-0 border-none bg-transparent text-[color:var(--fill-tertiary)] cursor-pointer rounded-[var(--radius-sm)] shrink-0 w-[var(--icon-xl)] h-[var(--icon-xl)] hover:bg-[var(--fill-quinary)] hover:text-foreground"
          onClick={handleClose}
          tooltip={getString("chat-search-close")}
          ariaLabel={getString("chat-search-close")}
        >
          <CloseIcon size={ICON.sm} />
        </Button>
      </div>
    </div>
  );
}
