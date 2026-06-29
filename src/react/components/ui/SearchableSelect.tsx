/**
 * SearchableSelect — Lightweight combo-box for large option lists.
 *
 * Renders as an input that opens a filtered dropdown on focus.
 * Supports keyboard navigation (ArrowUp/Down/Enter/Escape).
 * Uses onMouseDown on options to prevent input blur race condition.
 *
 * @module react/components/ui/SearchableSelect
 */

import React, { useState, useRef, useMemo, useEffect, useCallback, useId } from 'react';
import { getString } from '../../utils/locale';

interface SearchableSelectProps {
  options: Array<{ id: number | string; label: string }>;
  value?: number | string;
  onChange: (value: number | string | undefined) => void;
  placeholder?: string;
  className?: string;
}

export function SearchableSelect({ options, value, onChange, placeholder, className }: SearchableSelectProps): React.ReactElement {
  const [isOpen, setIsOpen] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Stable ARIA id roots; option ids derived from index.
  const listboxId = useId();
  const optionIdPrefix = useId();

  // Sync display text with selected value
  const displayLabel = useMemo(() => {
    if (value == null) return '';
    const opt = options.find(o => o.id === value);
    return opt?.label || String(value);
  }, [value, options]);

  // Filtered options
  const filteredOptions = useMemo(() => {
    const q = inputValue.trim().toLowerCase();
    if (!q) return options;
    return options.filter(o => o.label.toLowerCase().includes(q));
  }, [options, inputValue]);

  // Reset highlight when filtered list changes
  useEffect(() => {
    setHighlightIndex(-1);
  }, [filteredOptions]);

  // Outside click close
  useEffect(() => {
    if (!isOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setInputValue('');
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Scroll highlighted option into view
  useEffect(() => {
    if (highlightIndex < 0 || !scrollRef.current) return;
    const items = scrollRef.current.children;
    if (highlightIndex < items.length) {
      (items[highlightIndex] as HTMLElement).scrollIntoView({ block: 'nearest' });
    }
  }, [highlightIndex]);

  const open = useCallback(() => {
    setIsOpen(true);
    setInputValue('');
    // Delay focus to prevent Safari from selecting all text
    setTimeout(() => inputRef.current?.focus(), 0);
  }, []);

  const selectOption = useCallback((id: number | string | undefined) => {
    onChange(id);
    setIsOpen(false);
    setInputValue('');
    setHighlightIndex(-1);
  }, [onChange]);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setInputValue(e.target.value);
    setHighlightIndex(-1);
    if (!isOpen) setIsOpen(true);
  }, [isOpen]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        open();
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setHighlightIndex(prev => Math.min(prev + 1, filteredOptions.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlightIndex(prev => Math.max(prev - 1, 0));
        break;
      case 'Enter':
        e.preventDefault();
        if (highlightIndex >= 0 && highlightIndex < filteredOptions.length) {
          selectOption(filteredOptions[highlightIndex].id);
        } else if (filteredOptions.length > 0) {
          selectOption(filteredOptions[0].id);
        }
        break;
      case 'Escape':
        e.preventDefault();
        setIsOpen(false);
        setInputValue('');
        setHighlightIndex(-1);
        inputRef.current?.blur();
        break;
      case 'Tab':
        setIsOpen(false);
        setInputValue('');
        break;
    }
  }, [isOpen, filteredOptions, highlightIndex, selectOption, open]);

  const handleOptionMouseDown = useCallback((e: React.MouseEvent, id: number | string) => {
    e.preventDefault(); // Prevent input blur before onClick fires
    selectOption(id);
  }, [selectOption]);

  const handleClear = useCallback(() => {
    selectOption(undefined);
  }, [selectOption]);

  const handleInputFocus = useCallback(() => {
    if (!isOpen) open();
  }, [isOpen, open]);

  // Active descendant id: only set when highlight is valid
  const activeOptionId = highlightIndex >= 0 && highlightIndex < filteredOptions.length
    ? `${optionIdPrefix}-${highlightIndex}`
    : undefined;

  return (
    <div
      className={`searchable-select${className ? ` ${className}` : ''}`}
      ref={containerRef}
      role="combobox"
      aria-expanded={isOpen}
      aria-haspopup="listbox"
      aria-controls={listboxId}
      aria-owns={listboxId}
    >
      <div className="searchable-select-input-row">
        <input
          ref={inputRef}
          className="searchable-select-input"
          type="text"
          placeholder={placeholder || ''}
          value={isOpen ? inputValue : displayLabel}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onFocus={handleInputFocus}
          onBlur={() => { /* blur is handled by mousedown preventDefault + outside click */ }}
          role="combobox"
          aria-autocomplete="list"
          aria-controls={listboxId}
          aria-activedescendant={activeOptionId}
          aria-expanded={isOpen}
        />
        {value != null && (
          <button
            className="searchable-select-clear"
            onMouseDown={e => { e.preventDefault(); handleClear(); }}
            tabIndex={-1}
            title={String.fromCharCode(215)} // ×
          >
            &times;
          </button>
        )}
      </div>
      {isOpen && filteredOptions.length > 0 && (
        <div
          className="searchable-select-dropdown"
          ref={scrollRef}
          id={listboxId}
          role="listbox"
        >
          {filteredOptions.map((opt, i) => (
            <div
              key={String(opt.id)}
              id={`${optionIdPrefix}-${i}`}
              className={`searchable-select-option${i === highlightIndex ? ' highlighted' : ''}`}
              role="option"
              aria-selected={opt.id === value}
              onMouseDown={e => handleOptionMouseDown(e, opt.id)}
            >
              <span className="searchable-select-option-label">{opt.label}</span>
            </div>
          ))}
        </div>
      )}
      {isOpen && filteredOptions.length === 0 && inputValue.trim() && (
        <div className="searchable-select-dropdown searchable-select-empty">
          <div className="searchable-select-option">
            <span className="searchable-select-option-label">{getString('searchable-select-no-match')}</span>
          </div>
        </div>
      )}
    </div>
  );
}
