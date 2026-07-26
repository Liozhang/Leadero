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
import { Badge } from "../ui/Badge";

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
      className="semantic-result-item"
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
      <span className="semantic-result-thumb" aria-hidden="true">
        <FileTextIconSvg />
      </span>
      <div className="semantic-result-content">
        <div className="semantic-result-main">
          <span className="semantic-result-title">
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
            className="semantic-result-score"
          >
            {similarityPct}%
          </Badge>
        </div>
        {/* 元数据行：类型 · 年份 · 章节（仅有数据的才显示，对齐 mockup 的 authors 行） */}
        {(result.type || year || result.sectionName) && (
          <div className="semantic-result-meta">
            {result.type && <span>{result.type}</span>}
            {year && <span>{year}</span>}
            {result.sectionName && <span>{result.sectionName}</span>}
          </div>
        )}
        {result.snippet && (
          <div
            className="semantic-result-snippet"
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
