/**
 * ResultItem — single semantic search / find-similar result row.
 *
 * Shared between search and similar modes (both render `SearchResult[]`).
 * Extracted from the former SearchTab / SimilarTab to eliminate duplication;
 * the optional `query` enables snippet keyword highlighting (full-text only).
 *
 * @module react/components/Semantic/ResultItem
 */

import React from "react";
import { highlightText } from "../../utils/highlight";
import { escapeHtml } from "../../../utils/escapeHtml";
import { SearchResult } from "./types";
import { FileTextIconSvg } from "../../utils/icons";
import { Badge } from "@/components/ui/Badge";

interface ResultItemProps {
  result: SearchResult;
  /** Search query used for snippet highlighting (full-text search only). */
  query?: string;
  onOpenItem: (itemID: number) => void;
}

/** 格式化 dateAdded 为年份（学术文献惯例显示年份） */
function formatYear(dateAdded?: string): string {
  if (!dateAdded) return "";
  const m = dateAdded.match(/\d{4}/);
  return m ? m[0] : "";
}

export function ResultItem({
  result,
  query,
  onOpenItem,
}: ResultItemProps): React.ReactElement {
  const open = () => onOpenItem(result.itemID);
  const year = formatYear(result.dateAdded);
  // similarity 可能缺失（某些搜索模式不带相似度），防 NaN%
  const similarity =
    typeof result.similarity === "number" ? result.similarity : 0;
  const similarityPct = (similarity * 100).toFixed(0);
  return (
    <div
      className="semantic-result-item flex flex-row items-start gap-[var(--space-3)] px-[var(--space-3)] py-[var(--space-2-5)] border border-[var(--hub-border-card)] rounded-[var(--radius-md)] cursor-pointer bg-[var(--hub-bg-elev)] transition-[background-color,box-shadow,transform] duration-[var(--transition-fast)] hover:bg-[var(--hub-bg-hover)] hover:shadow-[var(--shadow-sm)] hover:-translate-y-px"
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      }}
    >
      {/* 论文图标缩略图（对齐 mockup 的 result-thumb） */}
      <span
        className="semantic-result-thumb w-[var(--space-8)] h-[var(--space-8)] rounded-[var(--radius-sm)] bg-[var(--hub-bg-hover)] text-[color:var(--fill-tertiary)] grid place-items-center flex-shrink-0 [&_svg]:w-[var(--icon-base)] [&_svg]:h-[var(--icon-base)]"
        aria-hidden="true"
      >
        <FileTextIconSvg />
      </span>
      <div className="semantic-result-content flex-1 min-w-0 flex flex-col gap-[var(--space-1)]">
        <div className="semantic-result-main flex items-center gap-[var(--space-2)]">
          <span className="semantic-result-title flex-1 font-[var(--font-display)] font-[var(--font-weight-semibold)] text-[length:var(--text-base)] text-[color:var(--fill-primary)] overflow-hidden text-ellipsis whitespace-nowrap">
            {result.title || `Item ${result.itemID}`}
          </span>
          {/* 匹配分数 badge（对齐 mockup 的 match-score） */}
          <Badge
            tone={
              similarity >= 0.85
                ? "success"
                : similarity >= 0.7
                  ? "info"
                  : "neutral"
            }
            className="semantic-result-score flex-shrink-0"
          >
            {similarityPct}%
          </Badge>
        </div>
        {/* 元数据行：类型 · 年份 · 章节（仅有数据的才显示，对齐 mockup 的 authors 行） */}
        {(result.type || year || result.sectionName) && (
          <div className="semantic-result-meta flex flex-wrap gap-[var(--space-1-5)] text-[length:var(--text-2xs)] text-[color:var(--fill-tertiary)]">
            {result.type && <span>{result.type}</span>}
            {year && <span>{year}</span>}
            {result.sectionName && <span>{result.sectionName}</span>}
          </div>
        )}
        {result.snippet && (
          <div
            className="semantic-result-snippet text-[length:var(--text-xs)] text-[color:var(--fill-secondary)] leading-[var(--leading-normal)] [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical] overflow-hidden"
            dangerouslySetInnerHTML={{
              __html: highlightText(escapeHtml(result.snippet), query ?? ""),
            }}
          />
        )}
      </div>
    </div>
  );
}

export default ResultItem;
