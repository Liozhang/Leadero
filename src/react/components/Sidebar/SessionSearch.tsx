/**
 * SessionSearch — Search input with debounced filtering.
 */

import React, { useState } from 'react';
import { SearchIcon, CloseIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { useDebouncedCallback } from '../../hooks/useDebouncedCallback';

export interface SessionSearchProps {
  value: string;
  onChange: (query: string) => void;
  placeholder?: string;
}

export function SessionSearch({ value, onChange, placeholder = 'Search sessions...' }: SessionSearchProps) {
  const [localValue, setLocalValue] = useState(value);
  const debouncedOnChange = useDebouncedCallback(onChange, 300);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    setLocalValue(val);
    debouncedOnChange(val);
  }

  function handleClear() {
    setLocalValue('');
    onChange('');
  }

  return (
    <div className="sidebar-search">
      <SearchIcon size={ICON.base} className="sidebar-search-icon" />
      <input
        className="sidebar-search-input"
        type="text"
        value={localValue}
        onChange={handleChange}
        placeholder={placeholder}
      />
      {localValue && (
        <span className="sidebar-search-clear" onClick={handleClear}>
          <CloseIcon size={ICON.sm} />
        </span>
      )}
    </div>
  );
}
