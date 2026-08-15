/**
 * TagInput — Inline tag chip input with Enter-to-add and Backspace-to-remove.
 *
 * Replaces the duplicated keyword input pattern from NewResearchForm.
 * Uses .leadero-tag-input-* CSS classes from leadero-shared.css.
 *
 * @module react/components/ui/TagInput
 */

import React, { useState, useCallback, useRef } from "react";
import { getString } from "../../utils/locale";

interface TagInputProps {
  /** Current tag values */
  values: string[];
  /** Called when a new tag should be added */
  onAdd: (tag: string) => void;
  /** Called when a tag should be removed */
  onRemove: (tag: string) => void;
  /** Placeholder text for the text input */
  placeholder?: string;
  /** Deduplication mode — default case-insensitive */
  dedupe?: "case-insensitive" | "case-sensitive";
  /** Optional label above the input */
  label?: React.ReactNode;
  /** Whether the input is required */
  required?: boolean;
  /** Additional className for the wrapper */
  className?: string;
}

export const TagInput: React.FC<TagInputProps> = ({
  values,
  onAdd,
  onRemove,
  placeholder = "",
  dedupe = "case-insensitive",
  label,
  required,
  className,
}) => {
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleAdd = useCallback(() => {
    const trimmed = input.trim();
    if (!trimmed) return;
    if (dedupe === "case-insensitive") {
      if (values.some((v) => v.toLowerCase() === trimmed.toLowerCase())) {
        setInput("");
        return;
      }
    } else {
      if (values.includes(trimmed)) {
        setInput("");
        return;
      }
    }
    onAdd(trimmed);
    setInput("");
  }, [input, values, onAdd, dedupe]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleAdd();
      } else if (e.key === "Backspace" && !input && values.length > 0) {
        onRemove(values[values.length - 1]);
      }
    },
    [handleAdd, input, values, onRemove],
  );

  return (
    <div className={className || undefined}>
      {label && (
        <div className="leadero-form-label">
          {label}
          {required && <span className="leadero-form-required"> *</span>}
        </div>
      )}
      <div className="leadero-tag-input">
        {values.map((v) => (
          <span key={v} className="leadero-tag-input-chip">
            {v}
            <button
              type="button"
              data-slot="tag-input-remove"
              className="leadero-tag-input-remove"
              onClick={() => onRemove(v)}
              aria-label={getString("tag-input-remove", { args: { value: v } })}
            >
              &times;
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          type="text"
          data-slot="tag-input-field"
          className="leadero-tag-input-field"
          placeholder={placeholder}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
        />
      </div>
    </div>
  );
};

export default TagInput;
