/**
 * LiteratureResultCard — one external-database article result card.
 *
 * Extracted from LiteratureSearchDashboard so the Hub merged search page can
 * render external hits (this card) and library hits (Semantic ResultItem) in
 * one interleaved list. Purely presentational: all per-key state (selection /
 * import / expand / translate) arrives via props keyed by the caller.
 *
 * @module react/components/LiteratureSearch/LiteratureResultCard
 */

import { Card } from "@/components/ui/card";
import React from "react";
import { getString } from "../../utils/locale";
import { Icon } from "../../utils/icons";
import Button from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";
import { ICON } from "../../utils/iconSizes";
import { highlightSegments } from "../../utils/highlight";
import type { ArticleResult, ImportResult } from "./types";

/* lit-tag 配方（原 leadero-literature-search.css 全量迁移，文件已删除）：
   基底 + 分区色阶梯（Q1 最深→Q4 最浅，蓝色 alpha 阶梯）+ 语义色 kind。 */
const TAG_BASE =
  "text-[length:var(--text-2xs)] py-px px-[var(--space-1-5)] rounded-[var(--radius-xs)] font-medium uppercase tracking-[var(--tracking-wide)]";
/* 键 = "1".."4"（jcrQuartile "Q1".slice(1) / cassQuartile 原值） */
const QUARTILE_STYLE: Record<string, string> = {
  "1": "bg-[var(--accent-blue)] text-[color:var(--text-on-accent)]",
  "2": "bg-[var(--accent-blue-strong)] text-[color:var(--accent-blue-dark)]",
  "3": "bg-[var(--accent-blue-medium)] text-[color:var(--accent-blue-dark)]",
  "4": "bg-[var(--accent-blue-soft)] text-[color:var(--accent-blue-dark)]",
};
const TAG_KIND: Record<string, string> = {
  warning: "bg-[var(--accent-red-bg)] text-[color:var(--accent-red-strong)]",
  top: "bg-[var(--accent-yellow-bg)] text-[color:var(--accent-yellow-text)]",
  pdf: "bg-[var(--accent-green-bg)] text-[color:var(--accent-green-dark)]",
  oa: "bg-[var(--accent-blue-bg)] text-[color:var(--accent-blue-dark)]",
  source: "bg-[var(--fill-quarternary)] text-[color:var(--fill-secondary)]",
};

export interface LiteratureResultCardProps {
  article: ArticleResult;
  /** Stable identity key (doi / title / positional) — computed by the caller. */
  articleKey: string;
  /** 当前检索词——标题命中片段以品牌红呈现（原型 .q 条款）。缺省不高亮。 */
  query?: string;
  isSelected: boolean;
  isImporting: boolean;
  isImported: boolean;
  importResult?: ImportResult;
  isExpanded: boolean;
  isTranslating: boolean;
  translation?: {
    status: "loading" | "success" | "error";
    translatedText?: string;
    truncated?: boolean;
    error?: string;
  };
  onToggleSelect: (key: string) => void;
  onToggleExpand: (key: string) => void;
  onTranslate: (article: ArticleResult, key: string) => void;
  onImport: (article: ArticleResult, key: string) => void;
}

export function LiteratureResultCard({
  article,
  articleKey: key,
  query,
  isSelected,
  isImporting,
  isImported,
  importResult,
  isExpanded,
  isTranslating,
  translation,
  onToggleSelect,
  onToggleExpand,
  onTranslate,
  onImport,
}: LiteratureResultCardProps): React.ReactElement {
  return (
    <Card
      className={`lit-result-card box-border bg-transparent border-[var(--hub-border-card)] border-l-[2px] border-l-transparent rounded-none px-0 py-[var(--space-2)] transition-colors duration-[var(--transition-fast)] hover:bg-[var(--hub-bg-hover)]${isSelected ? " !border-l-[var(--leadero-brand)]" : ""}${isImported ? " !border-l-[var(--accent-green-dark)]" : ""}`}
    >
      <div className="lit-result-main flex items-start gap-[var(--space-3)]">
        <Checkbox
          className={`lit-result-checkbox mt-[var(--space-1)] [accent-color:var(--leadero-brand)] cursor-pointer w-[var(--icon-md)] h-[var(--icon-md)] flex-shrink-0${isImporting || isImported ? " opacity-40 cursor-default" : ""}`}
          checked={isSelected}
          onChange={() => onToggleSelect(key)}
          disabled={isImporting || isImported}
        />
        <div className="lit-result-content flex-1 min-w-0">
          <div
            className={`lit-result-title text-[length:var(--text-base)] font-[var(--font-weight-semibold)] font-[family-name:var(--ui-family-display)] text-[color:var(--accent-blue-dark)] leading-[var(--leading-tight)] mb-[var(--space-1)] break-words${article.abstract ? " expandable cursor-pointer flex items-baseline gap-[var(--space-1)] hover:opacity-85" : ""}`}
            onClick={article.abstract ? () => onToggleExpand(key) : undefined}
            role={article.abstract ? "button" : undefined}
            tabIndex={article.abstract ? 0 : undefined}
            onKeyDown={
              article.abstract
                ? (e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onToggleExpand(key);
                    }
                  }
                : undefined
            }
          >
            {highlightSegments(article.title, query ?? "").map(
              (seg, i) =>
                seg.hit ? (
                  <span
                    key={i}
                    className="text-[color:var(--leadero-brand-text)]"
                  >
                    {seg.text}
                  </span>
                ) : (
                  <React.Fragment key={i}>{seg.text}</React.Fragment>
                ),
            )}
            {article.abstract && (
              <span className="lit-expand-icon text-[length:var(--text-xs)] text-[color:var(--fill-secondary)] flex-shrink-0">
                {isExpanded ? (
                  <Icon name="chevronDown" size={ICON.sm} />
                ) : (
                  <Icon name="chevronRight" size={ICON.sm} />
                )}
              </span>
            )}
          </div>
          <div className="lit-result-authors text-[length:var(--text-sm)] text-[color:var(--fill-secondary)] mb-[var(--space-1)] [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical] overflow-hidden">
            {article.authors || "—"}
          </div>
          <div className="lit-result-meta flex items-center gap-[var(--space-2)] text-[length:var(--text-xs)] text-[color:var(--fill-secondary)] mb-[var(--space-1)] opacity-80">
            <span className="lit-result-journal italic">
              {article.journal || "—"}
            </span>
            {article.year && (
              <span className="lit-result-year opacity-70">
                ({article.year})
              </span>
            )}
            {article.jif != null && (
              <span className="lit-result-if font-[var(--font-weight-medium)]">
                {getString("lit-if-label")}{" "}
                <strong className="text-[color:var(--fill-primary)] font-[var(--font-weight-semibold)]">
                  {article.jif.toFixed(1)}
                </strong>
              </span>
            )}
            {article.citationCount != null && (
              <span className="lit-result-citations text-[color:var(--accent-yellow-text)]">
                {getString("lit-citations", {
                  args: { count: article.citationCount },
                })}
              </span>
            )}
          </div>
          {(article.warningLevel ||
            article.jcrQuartile ||
            article.cassQuartile ||
            article.cassIsTop ||
            article.cassCategory) && (
            <div className="lit-result-metrics flex flex-wrap items-center gap-[var(--space-1-5)] mb-[var(--space-1)]">
              {article.warningLevel && (
                <span className={`${TAG_BASE} ${TAG_KIND.warning}`}>
                  ⚠ {getString("lit-warning")}
                </span>
              )}
              {article.jcrQuartile && (
                <span
                  className={`${TAG_BASE} ${QUARTILE_STYLE[article.jcrQuartile.slice(1)]}`}
                >
                  {getString(
                    `lit-quartile-jcr-q${article.jcrQuartile.slice(1)}`,
                  )}
                </span>
              )}
              {article.cassQuartile && (
                <span
                  className={`${TAG_BASE} ${QUARTILE_STYLE[article.cassQuartile]}`}
                >
                  {getString(`lit-quartile-cass-${article.cassQuartile}`)}
                </span>
              )}
              {article.cassIsTop && (
                <span className={`${TAG_BASE} ${TAG_KIND.top}`}>
                  {getString("lit-top")}
                </span>
              )}
              {article.cassCategory && (
                <span className="lit-result-category text-[length:var(--text-xs)] text-[color:var(--fill-secondary)] opacity-[var(--opacity-secondary)]">
                  {article.cassCategory}
                </span>
              )}
            </div>
          )}
          {article.doi && (
            <div className="lit-result-doi text-[length:var(--text-xs)] text-[color:var(--fill-secondary)] opacity-60 font-[var(--font-mono)] mb-[var(--space-1-5)] [overflow-wrap:anywhere]">
              {getString("common-doi")}:{" "}
              <a
                href={`https://doi.org/${article.doi}`}
                target="_blank"
                rel="noreferrer"
                className="lit-result-doi-link text-[color:var(--accent-blue-dark)] no-underline hover:underline"
              >
                {article.doi}
              </a>
            </div>
          )}
          {isExpanded && article.abstract && (
            <div className="lit-result-abstract mt-[var(--space-2)] px-[var(--space-3)] py-[var(--space-2-5)] bg-[var(--accent-blue-faint)] rounded-[var(--radius-sm)]">
              <div className="lit-abstract-label text-[length:var(--text-2xs)] text-[color:var(--fill-secondary)] uppercase tracking-[var(--tracking-wider)] font-[var(--font-weight-semibold)] mb-[var(--space-1)]">
                {getString("lit-abstract-label")}
              </div>
              <div className="lit-abstract-text font-[family-name:var(--font-serif)] text-[length:var(--text-base)] text-[color:var(--fill-secondary)] leading-[1.65] max-w-[68ch] whitespace-pre-wrap break-words">
                {article.abstract}
              </div>
              <div className="lit-abstract-actions mt-[var(--space-2)]">
                {isTranslating ? (
                  <span className="lit-translating inline-flex items-center gap-[var(--space-1)] text-[length:var(--text-xs)] text-[color:var(--fill-secondary)]">
                    <Spinner size={12} /> {getString("lit-translating")}
                  </span>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="lit-translate-btn bg-transparent border-none text-[color:var(--accent-blue-dark)] text-[length:var(--text-xs)] cursor-pointer py-[var(--space-0-5)] font-[var(--font-sans)] hover:underline"
                    onClick={() => onTranslate(article, key)}
                  >
                    {getString("lit-translate-btn")}
                  </Button>
                )}
              </div>
              {translation?.status === "success" && (
                <div className="lit-translation mt-[var(--space-3)] pt-[var(--space-2)]">
                  <div className="lit-translation-text text-[length:var(--text-sm)] text-[color:var(--fill-secondary)] leading-[var(--leading-normal)] whitespace-pre-wrap break-words">
                    {translation.translatedText}
                  </div>
                  {translation.truncated && (
                    <div className="lit-translation-truncated mt-[var(--space-1)] text-[length:var(--text-2xs)] text-[color:var(--accent-yellow-text)]">
                      {getString("lit-translate-truncated")}
                    </div>
                  )}
                </div>
              )}
              {translation?.status === "error" && (
                <div className="lit-translation-error mt-[var(--space-2)] px-[var(--space-2)] py-[var(--space-1-5)] bg-[var(--accent-red-bg)] text-[color:var(--accent-red-strong)] rounded-[var(--radius-xs)] text-[length:var(--text-xs)]">
                  {translation.error}
                </div>
              )}
            </div>
          )}
          <div className="lit-result-tags flex gap-[var(--space-1-5)]">
            {article.pdfUrl && (
              <span className={`${TAG_BASE} ${TAG_KIND.pdf}`}>
                {getString("lit-tag-pdf")}
              </span>
            )}
            {article.isOpenAccess && (
              <span className={`${TAG_BASE} ${TAG_KIND.oa}`}>
                {getString("lit-tag-oa")}
              </span>
            )}
            <span className={`${TAG_BASE} ${TAG_KIND.source}`}>
              {article.source}
            </span>
          </div>
        </div>
        <div className="lit-result-action flex items-center flex-shrink-0 ml-[var(--space-2)]">
          {isImported ? (
            <Badge tone="success">{getString("lit-imported")}</Badge>
          ) : isImporting ? (
            <Button variant="outline" size="sm" disabled>
              <Spinner size={12} />
              {getString("lit-importing")}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              disabled={!article.doi}
              onClick={() => onImport(article, key)}
            >
              {getString("lit-import-btn")}
            </Button>
          )}
        </div>
      </div>
      {importResult?.error && (
        <div className="lit-result-error mt-[var(--space-2)] p-[var(--space-2)] bg-[var(--accent-red-bg)] text-[color:var(--accent-red-strong)] rounded-[var(--radius-sm)] text-[length:var(--text-xs)]">
          {importResult.error}
        </div>
      )}
    </Card>
  );
}

export default LiteratureResultCard;
