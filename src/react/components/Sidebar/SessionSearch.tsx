/**
 * SessionSearch — Search input with debounced filtering.
 */

import React, { useState, useCallback, useRef } from 'react';
import { SearchIcon, CloseIcon } from '../../utils/icons';

export interface SessionSearchProps {
  value: string;
  onChange: (query: string) => void;
  placeholder?: string;
}

export function SessionSearch({ value, onChange, placeholder = 'Search sessions...' }: SessionSearchProps) {
  const [localValue, setLocalValue] = useState(value);
  const timerRef = useRef<any>(null);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    setLocalValue(val);
    // Debounce: 300ms
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => onChange(val), 300);
  }

  function handleClear() {
    setLocalValue('');
    onChange('');
  }

  return (
    <div className="sidebar-search">
      <SearchIcon size={14} className="sidebar-search-icon" />
      <input
        className="sidebar-search-input"
        type="text"
        value={localValue}
        onChange={handleChange}
        placeholder={placeholder}
      />
      {localValue && (
        <span className="sidebar-search-clear" onClick={handleClear}>
          <CloseIcon size={12} />
        </span>
      )}
    </div>
  );
}
