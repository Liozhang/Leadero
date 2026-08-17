/**
 * SessionSearch — Search input with debounced filtering.
 */

import React, { useState } from "react";
import { SearchIcon, CloseIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";
import { useDebouncedCallback } from "../../hooks/useDebouncedCallback";
import Button from "@/components/ui/button";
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
        onKeyDown={(e) => {
          // Escape 先清空搜索词；仅当已为空时才放行给 DismissibleLayer 关闭面板。
          // stopPropagation 可拦住 document 级监听（React 根容器在 document 之内）。
          if (e.key === "Escape" && localValue) {
            e.stopPropagation();
            handleClear();
          }
        }}
      />
      {localValue && (
        <Button
          variant="ghost"
          size="icon"
          className="sidebar-search-clear"
          ariaLabel={getString("search-clear")}
          onClick={handleClear}
        >
          <CloseIcon size={ICON.sm} />
        </Button>
      )}
    </div>
  );
}
