/**
 * LiteratureSearchDashboard — React UI for literature search and import.
 *
 * Search across academic databases, browse results, and import into Zotero.
 *
 * Stateful logic lives in useLiteratureSearch; the per-article card is
 * LiteratureResultCard. This component is the layout shell: search row,
 * advanced filters, results header/actions, loading & empty states, and the
 * windowed results list.
 *
 * @module react/components/LiteratureSearch/LiteratureSearchDashboard
 */

import React, { useState } from "react";
import { getString } from "../../utils/locale";
import { SearchIcon } from "../../utils/icons";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { NumberField } from "@/components/ui/number-field";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import { Chip } from "@/components/ui/Chip";
import { Spinner } from "@/components/ui/Spinner";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ICON } from "../../utils/iconSizes";
import {
  AVAILABLE_SOURCES,
  SORT_OPTIONS,
} from "./types";
import {
  useLiteratureSearch,
  getArticleKey,
  VISIBLE_STEP,
} from "./useLiteratureSearch";
import { LiteratureResultCard } from "./LiteratureResultCard";

export function LiteratureSearchDashboard(): React.ReactElement {
  const s = useLiteratureSearch();

  // Advanced-filters collapse is pure UI state — stays local.
  const [showAdvanced, setShowAdvanced] = useState(false);

  return (
    <div className="literature-search-dashboard flex flex-col h-full p-[var(--page-content-padding)] gap-[var(--space-3)] overflow-hidden">
      {/* Search bar */}
      <div className="lit-search-row flex gap-[var(--space-2)] items-center">
        <Input
          className="leadero-form-input lit-search-input flex-1 min-w-0"
          type="text"
          placeholder={getString("lit-search-placeholder")}
          value={s.query}
          onChange={(e) => s.setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !s.isSearching) s.handleSearch();
          }}
        />
        {s.isSearching ? (
          <Button variant="outline" size="default" onClick={s.handleStopSearch}>
            {getString("btn-cancel")}
          </Button>
        ) : (
          <Button
            variant="default"
            size="default"
            disabled={!s.query.trim()}
            onClick={s.handleSearch}
          >
            {getString("common-search")}
          </Button>
        )}
        <Button variant="outline" size="default" onClick={s.handleClear}>
          {getString("btn-clear")}
        </Button>
      </div>

      {/* Advanced filters toggle */}
      <Button
        variant="ghost"
        size="sm"
        className="lit-advanced-toggle bg-transparent border-none text-[color:var(--accent-blue-dark)] text-[length:var(--text-sm)] cursor-pointer py-[var(--space-1)] text-left font-[var(--font-sans)] hover:underline"
        aria-expanded={showAdvanced}
        onClick={() => setShowAdvanced((v) => !v)}
      >
        {showAdvanced
          ? getString("lit-advanced-hide")
          : getString("lit-advanced-show")}
      </Button>

      {showAdvanced && (
        <div className="lit-advanced-filters flex flex-col gap-[var(--space-3)] px-[var(--space-4)] py-[var(--space-3)] bg-[var(--hub-bg-elev)] rounded-[var(--radius-md)] border border-[var(--fill-quarternary)]">
          <div className="lit-filter-group flex flex-col gap-[var(--space-1)]">
            <label className="leadero-form-label">
              {getString("lit-year-range")}
            </label>
            <Input
              className="leadero-form-input"
              type="text"
              placeholder={getString("ux3-lit-year-range-example")}
              value={s.yearRange}
              onChange={(e) => s.setYearRange(e.target.value)}
            />
          </div>
          <div className="lit-filter-group flex flex-col gap-[var(--space-1)]">
            <label className="leadero-form-label">
              {getString("lit-filter-sources")}
            </label>
            <div className="lit-source-chips flex flex-wrap gap-[var(--space-1-5)]">
              {AVAILABLE_SOURCES.map((src) => (
                <Chip
                  key={src.value}
                  selected={s.selectedSources.includes(src.value)}
                  onClick={() => s.toggleSource(src.value)}
                >
                  {getString(src.labelKey)}
                </Chip>
              ))}
            </div>
          </div>
          <div className="lit-filter-row flex gap-[var(--space-3)]">
            <div className="lit-filter-group flex flex-col gap-[var(--space-1)] flex-1 min-w-[120px]">
              <label className="leadero-form-label">
                {getString("lit-sort")}
              </label>
              <Select
                className="leadero-form-select"
                value={s.sortBy}
                onChange={s.setSortBy}
                options={SORT_OPTIONS.map((o) => ({
                  value: o.value,
                  label: getString(o.labelKey),
                }))}
              />
            </div>
            <div className="lit-filter-group flex flex-col gap-[var(--space-1)] flex-1 min-w-[120px]">
              <label className="leadero-form-label">
                {getString("lit-max-results")}
              </label>
              <NumberField
                className="leadero-form-input"
                min={1}
                max={50}
                value={s.maxResults}
                onChange={(v) =>
                  s.setMaxResults(Math.max(1, Math.min(50, v ?? 20)))
                }
              />
            </div>
            <div className="lit-filter-group flex flex-col gap-[var(--space-1)] flex-1 min-w-[120px]">
              <label className="leadero-form-label">
                {getString("lit-filter-author")}
              </label>
              <Input
                className="leadero-form-input"
                type="text"
                placeholder={getString("lit-filter-author-placeholder")}
                value={s.authorFilter}
                onChange={(e) => s.setAuthorFilter(e.target.value)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Error banner */}
      {s.searchError && (
        <ErrorBanner
          message={s.searchError}
          onDismiss={() => s.setSearchError(null)}
          onRetry={s.handleSearch}
        />
      )}

      {/* Results header + actions */}
      {s.searchPerformed && s.results.length > 0 && (
        <div className="lit-results-header flex justify-between items-center py-[var(--space-3)] mt-[var(--space-2)]">
          <span className="lit-results-count flex items-center gap-[var(--space-2)] text-[length:var(--text-sm)] text-[color:var(--fill-secondary)] font-[var(--font-weight-medium)]">
            {getString("lit-results-count", {
              args: { count: s.results.length },
            })}
            {/* UX-M32: the backend truncates at maxResults (≤50), so there is
                no page 2 to fetch — tell the user this is the cap instead of
                silently dropping the rest. */}
            {s.results.length >= s.maxResults && (
              <span className="lit-results-capped text-[length:var(--text-xs)] opacity-80 font-[var(--font-weight-normal)]">
                {getString("ux3-lit-results-capped", {
                  args: { count: s.results.length },
                })}
              </span>
            )}
          </span>
          <div className="lit-results-actions flex gap-[var(--space-2)] items-center">
            <Button variant="ghost" size="sm" onClick={s.handleCopyList}>
              {getString("ux3-lit-copy-list")}
            </Button>
            <Button variant="ghost" size="sm" onClick={s.handleExportCsv}>
              {getString("ux3-lit-export-csv")}
            </Button>
            <Button variant="ghost" size="sm" onClick={s.selectAll}>
              {getString("lit-select-all")}
            </Button>
            <Button variant="ghost" size="sm" onClick={s.clearSelection}>
              {getString("lit-clear-selection")}
            </Button>
            <Button
              variant="default"
              size="default"
              disabled={s.selectedCount === 0 || s.importingIds.size > 0}
              onClick={s.handleBatchImport}
            >
              {getString("lit-import-selected", {
                args: { count: s.selectedCount },
              })}
            </Button>
          </div>
        </div>
      )}

      {/* Import status footer */}
      {s.importCount > 0 && (
        <div className="lit-import-status text-[length:var(--text-sm)] text-[color:var(--accent-green-dark)] py-[var(--space-1)]">
          {getString("lit-imported-count", { args: { count: s.importCount } })}
        </div>
      )}

      {/* Search results */}
      {s.isSearching && s.results.length === 0 ? (
        <EmptyState
          icon={<Spinner size={16} />}
          busy
          title={getString("ux3-lit-searching", {
            args: { count: s.searchSourceCount },
          })}
          desc={getString("progress-duration-seconds", {
            args: { seconds: s.searchElapsed },
          })}
        >
          {/* Indeterminate bar — the backend reports no per-source progress,
              so we don't fake a percentage. */}
          <div
            className="w-48 h-[3px] rounded-full bg-[var(--fill-quinary)] overflow-hidden"
            aria-hidden="true"
          >
            <div className="h-full w-1/2 rounded-full bg-[var(--leadero-brand)] animate-pulse motion-reduce:animate-none" />
          </div>
        </EmptyState>
      ) : s.results.length === 0 && s.searchPerformed ? (
        <EmptyState
          icon={<SearchIcon size={ICON.xl} />}
          desc={getString("lit-no-results")}
        />
      ) : s.results.length > 0 ? (
        <div className="relative flex flex-col flex-1 min-h-0 gap-[var(--space-2)]">
          {/* UX-M25: refresh overlay — previous results stay visible, greyed
              and inert, until the new ones land. */}
          {s.isSearching && (
            <div className="lit-refresh-strip flex items-center justify-center gap-[var(--space-1-5)] py-[var(--space-1)] px-[var(--space-2)] text-[length:var(--text-xs)] text-[color:var(--fill-secondary)] bg-[var(--hub-bg-elev)] border border-[var(--fill-quarternary)] rounded-[var(--radius-sm)]">
              <Spinner size={12} />
              {getString("ux3-lit-refreshing")}
            </div>
          )}
          <ScrollArea
            className={`lit-results-list leadero-scroll flex flex-col gap-[var(--space-2)] flex-1 pr-[var(--space-1)]${s.isSearching ? " opacity-50 pointer-events-none" : ""}`}
          >
            {s.results.slice(0, s.visibleCount).map((article, index) => {
              const key = getArticleKey(article, index);
              return (
                <LiteratureResultCard
                  key={key}
                  article={article}
                  articleKey={key}
                  isSelected={s.selectedIds.has(key)}
                  isImporting={s.importingIds.has(key)}
                  isImported={!!s.importResults.get(key)?.imported}
                  importResult={s.importResults.get(key)}
                  isExpanded={s.expandedKeys.has(key)}
                  isTranslating={s.translatingKeys.has(key)}
                  translation={s.translationResults.get(key)}
                  onToggleSelect={s.toggleSelect}
                  onToggleExpand={s.toggleExpand}
                  onTranslate={s.handleTranslate}
                  onImport={s.handleImport}
                />
              );
            })}
            {/* UX-M41: windowing — reveal the next slice on demand. */}
            {s.visibleCount < s.results.length && (
              <Button
                variant="outline"
                size="sm"
                className="self-center mt-[var(--space-1)]"
                onClick={() => s.setVisibleCount((v) => v + VISIBLE_STEP)}
              >
                {getString("ux3-lit-load-more-remaining", {
                  args: { count: s.results.length - s.visibleCount },
                })}
              </Button>
            )}
          </ScrollArea>
        </div>
      ) : !s.searchPerformed ? (
        <EmptyState desc={getString("lit-initial-hint")} />
      ) : null}
    </div>
  );
}

export default LiteratureSearchDashboard;
