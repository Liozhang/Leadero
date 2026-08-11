/**
 * SessionSearch — Search input with debounced filtering.
 */

import React, { useState } from "react";
import { SearchIcon, CloseIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";
import { useDebouncedCallback } from "../../hooks/useDebouncedCallback";
import { Input } from "@/components/ui/input";

export interface SessionSearchProps {
  value: string;
  onChange: (query: string) => void;
  placeholder?: string;
}

export function SessionSearch({
  value,
  onChange,
  placeholder,
}: SessionSearchProps) {
  // Resolve placeholder lazily so getString() reads the populated locale cache
  // (module-top evaluation would run before the iframe locale cache is filled).
  const resolvedPlaceholder =
    placeholder ?? getString("chat-sidebar-search-placeholder");
  const [localValue, setLocalValue] = useState(value);
  const debouncedOnChange = useDebouncedCallback(onChange, 300);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    setLocalValue(val);
    debouncedOnChange(val);
  }

  function handleClear() {
    setLocalValue("");
    onChange("");
  }

  return (
    <div className="sidebar-search">
      <SearchIcon size={ICON.base} className="sidebar-search-icon" />
      <Input
        className="sidebar-search-input"
        type="text"
        value={localValue}
        onChange={handleChange}
        placeholder={resolvedPlaceholder}
      />
      {localValue && (
        <span
          className="sidebar-search-clear"
          onClick={handleClear}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              handleClear();
            }
          }}
        >
          <CloseIcon size={ICON.sm} />
        </span>
      )}
    </div>
  );
}
