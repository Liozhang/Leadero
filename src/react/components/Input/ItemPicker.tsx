/**
 * ItemPicker — Searchable Zotero item selector overlay.
 * Opens when user clicks the "attach file" button in ChatInput.
 * Dual-mode: bridge.request (iframe) / leaderoAPI (sidebar).
 */

import React, { useState, useRef, useEffect, useCallback } from "react";
import { SearchIcon, CloseIcon, CheckIcon, BookIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ZoteroItemAttachment } from "./AttachmentPreview";

interface SearchResult {
  id: number;
  title: string;
  firstCreator: string;
  date: string;
  itemType: string;
}

interface ItemPickerProps {
  open: boolean;
  onSelect: (items: ZoteroItemAttachment[]) => void;
  onClose: () => void;
}

export function ItemPicker({ open, onSelect, onClose }: ItemPickerProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset state when opened
  useEffect(() => {
    if (open) {
      setQuery("");
      setResults([]);
      setSelected(new Set());
      setFocusedIndex(0);
      setLoading(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  // Debounced search
  const doSearch = useCallback(async (q: string) => {
    if (!q.trim()) {
      setResults([]);
      return;
    }
    setLoading(true);
    try {
      let items: SearchResult[] = [];
      // Dual-mode: bridge.request (iframe) or leaderoAPI (sidebar)
      const bridge = (window as any).__bridge;
      if (bridge?.request) {
        const res = await bridge.request("zotero.searchLibrary", {
          query: q.trim(),
        });
        items = res?.data ?? res ?? [];
      } else {
        const api = (window as any).leaderoAPI;
        if (api?.zotero?.searchLibrary) {
          items = await api.zotero.searchLibrary(q.trim());
        }
      }
      setResults(items || []);
      setFocusedIndex(0);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  function handleQueryChange(value: string) {
    setQuery(value);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => doSearch(value), 300);
  }

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function toggleItem(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleConfirm() {
    const selectedItems: ZoteroItemAttachment[] = [];
    for (const item of results) {
      if (selected.has(item.id)) {
        // Extract year from date field
        const yearMatch = (item.date || "").match(/\d{4}/);
        selectedItems.push({
          id: item.id,
          title: item.title,
          creators: item.firstCreator,
          year: yearMatch ? yearMatch[0] : "",
          itemType: item.itemType,
        });
      }
    }
    onSelect(selectedItems);
    onClose();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setFocusedIndex((prev) => Math.min(prev + 1, results.length - 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setFocusedIndex((prev) => Math.max(prev - 1, 0));
        break;
      case "Enter":
        e.preventDefault();
        if (results.length > 0 && focusedIndex < results.length) {
          toggleItem(results[focusedIndex].id);
        }
        break;
      case "Escape":
        e.preventDefault();
        onClose();
        break;
    }
  }

  // Scroll focused item into view
  useEffect(() => {
    const el = document.querySelector('[data-picker-focused="true"]');
    el?.scrollIntoView({ block: "nearest" });
  }, [focusedIndex]);

  if (!open) return null;

  return (
    <div className="item-picker-overlay">
      <div
        className="item-picker-backdrop"
        onClick={onClose}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.currentTarget.click();
          }
        }}
      />
      <div className="item-picker-panel" onKeyDown={handleKeyDown}>
        {/* Header */}
        <div className="item-picker-header">
          <span className="item-picker-title">
            {getString("item-picker-title")}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="item-picker-close"
            onClick={onClose}
            aria-label={getString("btn-cancel")}
          >
            <CloseIcon size={ICON.base} />
          </Button>
        </div>

        {/* Search input */}
        <div className="item-picker-search">
          <SearchIcon size={ICON.base} className="item-picker-search-icon" />
          <Input
            ref={inputRef}
            type="text"
            className="item-picker-search-input"
            placeholder={getString("item-picker-search-placeholder")}
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
          />
        </div>

        {/* Results list */}
        <div className="item-picker-list scrollbar">
          {loading && (
            <div className="item-picker-status">
              {getString("common-searching")}
            </div>
          )}
          {!loading && query && results.length === 0 && (
            <div className="item-picker-status">
              {getString("item-picker-no-results")}
            </div>
          )}
          {!loading &&
            results.map((item, i) => {
              const isSelected = selected.has(item.id);
              const isFocused = i === focusedIndex;
              return (
                <div
                  key={item.id}
                  className={`item-picker-item${isSelected ? " selected" : ""}${isFocused ? " focused" : ""}`}
                  data-picker-focused={isFocused}
                  onClick={() => toggleItem(item.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.currentTarget.click();
                    }
                  }}
                  onMouseEnter={() => setFocusedIndex(i)}
                >
                  <span
                    className={`item-picker-checkbox${isSelected ? " checked" : ""}`}
                  >
                    {isSelected && <CheckIcon size={ICON.xs} />}
                  </span>
                  <BookIcon
                    size={ICON.sm}
                    className="item-picker-item-type-icon"
                  />
                  <div className="item-picker-item-info">
                    <span className="item-picker-item-title">
                      {item.title || `Item ${item.id}`}
                    </span>
                    <span className="item-picker-item-meta">
                      {item.firstCreator}
                      {item.firstCreator && item.date ? ", " : ""}
                      {item.date}
                    </span>
                  </div>
                </div>
              );
            })}
        </div>

        {/* Footer */}
        <div className="item-picker-footer">
          <span className="item-picker-selected-count">
            {selected.size > 0
              ? getString("item-picker-selected-count", {
                  count: selected.size,
                })
              : ""}
          </span>
          <div className="item-picker-actions">
            <Button variant="secondary" size="default" onClick={onClose}>
              {getString("btn-cancel")}
            </Button>
            <Button
              variant="default"
              size="default"
              onClick={handleConfirm}
              disabled={selected.size === 0}
            >
              {getString("item-picker-attach", { count: selected.size })}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
