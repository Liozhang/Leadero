/**
 * ReviewCard — Literature search results with checkboxes and batch import.
 */

import React, { useState } from "react";
import { useSetAtom } from "jotai";
import type { ArticleResult } from "../../atoms/agent";
import { addToastAtom } from "../../atoms/chat";
import { getString } from "../../utils/locale";
import { formatAuthors } from "../../utils/formatAuthors";
import { ImportIcon, NoteIcon, CloseIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import Button from "@/components/ui/button";

export interface ReviewCardProps {
  articles: ArticleResult[];
  onImport: (selected: ArticleResult[]) => Promise<void>;
  onSaveAsNote: (selected: ArticleResult[]) => void;
  onCancel: () => void;
}

export function ReviewCard({
  articles,
  onImport,
  onSaveAsNote,
  onCancel,
}: ReviewCardProps) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState("");
  const [failedItems, setFailedItems] = useState<string[]>([]);
  const addToast = useSetAtom(addToastAtom);

  function toggleSelect(index: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  function toggleAll() {
    if (selected.size === articles.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(articles.map((_, i) => i)));
    }
  }

  async function handleImport() {
    const items = Array.from(selected).map((i) => articles[i]);
    if (items.length === 0) return;
    setImporting(true);
    setFailedItems([]);
    const failed: string[] = [];
    for (let i = 0; i < items.length; i++) {
      setImportProgress(
        `${getString("review-card-importing")} ${i + 1}/${items.length}`,
      );
      try {
        await onImport([items[i]]);
      } catch (e) {
        Zotero.debug("[Leadero] src\react\components\Cards\ReviewCard: " + e);
        failed.push(items[i].title || getString("common-untitled"));
      }
    }
    setFailedItems(failed);
    setImporting(false);
    if (failed.length === items.length) {
      setImportProgress(getString("review-card-import-failed"));
      addToast({
        message: getString("review-card-import-failed"),
        severity: "error",
      });
    } else {
      const successCount = items.length - failed.length;
      setImportProgress(
        getString("review-card-import-summary", {
          args: { success: successCount, total: items.length },
        }),
      );
      if (failed.length > 0) {
        addToast({
          message: getString("review-card-import-summary", {
            args: { success: successCount, total: items.length },
          }),
          severity: "warning",
        });
      } else {
        addToast({
          message: getString("review-card-import-summary", {
            args: { success: successCount, total: items.length },
          }),
          severity: "success",
        });
      }
    }
  }

  function handleSaveAsNote() {
    const items = Array.from(selected).map((i) => articles[i]);
    if (items.length === 0) return;
    onSaveAsNote(items);
  }

  return (
    <div className="leadero-overlay-card">
      <div className="flex items-center justify-between mb-[var(--space-3)] text-[length:var(--text-base)] font-semibold text-[color:var(--fill-primary)]">
        {getString("review-card-title")} ({articles.length})
        <Button
          variant="ghost"
          size="sm"
          className="review-card-select-all"
          onClick={toggleAll}
        >
          {selected.size === articles.length
            ? getString("review-card-deselect-all")
            : getString("review-card-select-all")}
        </Button>
      </div>

      <div className="flex flex-col gap-[var(--space-0-5)] max-h-[300px] overflow-y-auto">
        {articles.map((article, index) => (
          <div
            key={index}
            className="review-card-row"
            onClick={(e) => {
              // 行内 review-checkbox（role=checkbox，tabIndex=0，Enter/Space 可
              // toggle）已提供与行点击等价的键盘路径，行本身不抢 role=button。
              // 仅忽略来自内层交互控件冒泡的点击，防止误触。
              if (
                (e.target as HTMLElement).closest(
                  "button,input,[role='menuitem'],a,select,textarea",
                )
              )
                return;
              toggleSelect(index);
            }}
          >
            <div
              className="review-checkbox"
              role="checkbox"
              tabIndex={0}
              aria-checked={selected.has(index)}
              onClick={(e) => {
                e.stopPropagation();
                toggleSelect(index);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  toggleSelect(index);
                }
              }}
            />
            <div className="flex-1 min-w-0">
              <div className="text-[length:var(--text-base)] text-[color:var(--fill-primary)] leading-[var(--leading-tight)] overflow-hidden text-ellipsis whitespace-nowrap min-w-0 flex-1">
                {article.title || getString("common-untitled")}
              </div>
              <div className="text-[length:var(--text-xs)] text-[color:var(--fill-tertiary)] mt-[var(--space-0-5)] overflow-hidden text-ellipsis whitespace-nowrap">
                {[formatAuthors(article.authors), article.year, article.source]
                  .filter(Boolean)
                  .join(" \u00B7 ")}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-[var(--space-2)] justify-end mt-[var(--space-3)]">
        <Button
          variant="default"
          size="default"
          className={importing ? "importing" : ""}
          icon={<ImportIcon size={ICON.base} />}
          disabled={importing}
          loading={importing}
          onClick={importing ? undefined : handleImport}
        >
          {importProgress || getString("review-card-import")}
        </Button>
        {failedItems.length > 0 && !importing && (
          <div className="mt-[var(--space-2)] text-[length:var(--text-xs)] text-destructive">
            {getString("review-card-import-failed-items", {
              args: { count: failedItems.length },
            })}
          </div>
        )}
        <Button
          variant="outline"
          size="default"
          icon={<NoteIcon size={ICON.base} />}
          onClick={handleSaveAsNote}
        >
          {getString("review-card-save-note")}
        </Button>
        <Button
          variant="ghost"
          icon={<CloseIcon size={ICON.base} />}
          onClick={() => {
            onCancel();
          }}
        >
          {getString("btn-cancel")}
        </Button>
      </div>
    </div>
  );
}
