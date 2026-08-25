/**
 * QuoteChip — Compact single-line chip for a PDF text selection quote.
 * Used in both the input area (with remove button) and sent message bubbles (read-only).
 *
 * Compact horizontal chip that fits in the same attachment row as images, files, and Zotero items.
 */

import React, { useEffect, useRef } from "react";
import { CloseIcon, QuoteIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";
import type { QuoteData } from "../../types/quote";
import Button from "@/components/ui/button";

export interface QuoteChipProps {
  quote: QuoteData;
  /** If true, play arrival pulse animation (auto-arrived from PDF selection) */
  isNew?: boolean;
  /** If provided, show a remove button (input area). If omitted, chip is read-only (sent message). */
  onRemove?: (id: string) => void;
  /** If provided, clicking the chip navigates to the PDF page. */
  onNavigate?: (quote: QuoteData) => void;
}

export function QuoteChip({
  quote,
  isNew,
  onRemove,
  onNavigate,
  className,
}: QuoteChipProps & { className?: string }) {
  const chipRef = useRef<HTMLButtonElement>(null);
  const pageLabel = getString("quote-page-label", { page: quote.page });
  const titleSuffix = quote.title
    ? `\u2014 ${quote.title}, ${pageLabel}`
    : pageLabel;

  // Auto-remove the pulse animation class after it plays
  useEffect(() => {
    if (!isNew || !chipRef.current) return;
    const el = chipRef.current;
    const handler = () => el.classList.remove("quote-arrived");
    el.addEventListener("animationend", handler);
    return () => el.removeEventListener("animationend", handler);
  }, [isNew]);

  const chipContent = (
    <>
      <span className="quote-chip-icon">
        <QuoteIcon size={ICON.xs} />
      </span>
      <span className="quote-chip-text">{quote.text}</span>
      <span className="quote-chip-meta">{pageLabel}</span>
      {onRemove && (
        /* 外层是 Button（导航），HTML 不允许 button 嵌套 button，故用
           span role=button；补键盘路径 Enter/Space（2026-08-25 审计批 C）。 */
        <span
          className="attachment-remove"
          role="button"
          tabIndex={0}
          aria-label={getString("ux3-aria-remove-attachment")}
          onClick={(e) => {
            e.stopPropagation();
            onRemove(quote.id);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              onRemove(quote.id);
            }
          }}
        >
          <CloseIcon size={ICON.xs} />
        </span>
      )}
    </>
  );

  if (onNavigate) {
    return (
      <Button
        variant="ghost"
        className={`attachment-chip quote-chip clickable${isNew ? " quote-arrived" : ""}`}
        title={`${quote.text}\n${titleSuffix}\n(Click to navigate)`}
        onClick={() => onNavigate(quote)}
      >
        {chipContent}
      </Button>
    );
  }

  return (
    <Button
      variant="ghost"
      className={`attachment-chip quote-chip${isNew ? " quote-arrived" : ""}${className ? " " + className : ""}`}
      title={`${quote.text}\n${titleSuffix}`}
    >
      {chipContent}
    </Button>
  );
}
