/**
 * UnifiedSearchPanel — single search box with a 3-way mode switcher.
 *
 * Consolidates the former SearchTab / SimilarTab / DuplicatesTab into one
 * surface. The three modes share one input row and one results area; only the
 * relevant controls and result renderer change per mode:
 *
 *   - search     : editable input, full-text toggle, sortable SearchResult list
 *   - similar    : disabled input (uses the currently selected Zotero item),
 *                  plain SearchResult list
 *   - duplicates : disabled input, whole-library scan with progress + DuplicateGroup list
 *
 * All async logic (bridge requests, race guards, progress notify, watchdog)
 * lives in useSemanticSearchState; this component is purely presentational on
 * top of that state.
 *
 * @module react/components/Semantic/UnifiedSearchPanel
 */

import React, { useMemo, useState } from "react";
import { getString } from "../../utils/locale";
import { SearchIcon } from "../../utils/icons";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ConfirmButton from "@/components/ui/ConfirmButton";
import EmptyState from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { TabBar } from "@/components/ui/tabs";
import { SemanticSearchState } from "./useSemanticSearchState";
import ResultItem from "./ResultItem";
import DuplicateGroupItem from "./DuplicateGroupItem";
import { SECTION_OPTIONS } from "./types";
import { Spinner } from "@/components/ui/Spinner";
import { ICON } from "../../utils/iconSizes";

type SearchMode = "search" | "similar" | "duplicates";

const MODE_OPTIONS: { id: SearchMode; labelKey: string }[] = [
  { id: "search", labelKey: "semantic-tab-search" },
  { id: "similar", labelKey: "semantic-tab-similar" },
  { id: "duplicates", labelKey: "semantic-tab-duplicates" },
];

interface UnifiedSearchPanelProps {
  /** Shared semantic-search state, owned by the parent (SearchPane). The same
   *  instance backs the onboarding card / error banner so a build triggered
   *  from either surface is reflected everywhere. */
  state: SemanticSearchState;
}

export function UnifiedSearchPanel({
  state: s,
}: UnifiedSearchPanelProps): React.ReactElement {
  const [mode, setMode] = useState<SearchMode>("search");
  const [sortBy, setSortBy] = useState<"relevance" | "date" | "title">(
    "relevance",
  );

  // Which mode currently has in-flight results — drives the results area.
  const isSearchMode = mode === "search";
  const isSimilarMode = mode === "similar";
  const isDuplicatesMode = mode === "duplicates";

  // Loading flag per mode (so each mode shows its own spinner).
  const isLoading = isSearchMode
    ? s.isSearching
    : isSimilarMode
      ? s.isFindingSimilar
      : s.isScanning;

  // Primary action + input config per mode.
  const onSubmit = isSearchMode
    ? s.handleSearch
    : isSimilarMode
      ? s.handleFindSimilar
      : s.handleScanDuplicates;

  // search mode: editable with the normal placeholder.
  // similar / duplicates: disabled with an anchor hint explaining why.
  const placeholderKey = isSearchMode
    ? "semantic-placeholder"
    : isSimilarMode
      ? "semantic-similar-anchor-hint"
      : "semantic-duplicate-anchor-hint";

  // search-mode sort over its own result set.
  const sortedSearchResults = useMemo(() => {
    if (!isSearchMode) return s.searchResults;
    const arr = [...s.searchResults];
    if (sortBy === "relevance") {
      arr.sort((a, b) => b.similarity - a.similarity);
    } else if (sortBy === "date") {
      arr.sort((a, b) => (b.dateAdded ?? "").localeCompare(a.dateAdded ?? ""));
    } else {
      arr.sort((a, b) => (a.title ?? "").localeCompare(b.title ?? ""));
    }
    return arr;
  }, [isSearchMode, s.searchResults, sortBy]);

  // search mode can only submit when there is a query; the anchor modes have
  // no text input and can always be triggered.
  const submitDisabled = isSearchMode
    ? s.isSearching || !s.searchQuery.trim()
    : isLoading;

  const hasIndex = !!(
    s.indexStatus &&
    (s.indexStatus.metadataCount > 0 || s.indexStatus.chunkCount > 0)
  );

  // search-mode full-text scope controls are only meaningful in search mode.
  const showSearchScope = isSearchMode;

  return (
    <div className="semantic-search-section flex flex-col gap-[var(--space-2-5)]">
      {/* Mode switcher — 共享 TabBar (pill variant) 提供完整 WAI-ARIA：
          roving tabindex + 方向键/Home/End 导航 + aria-selected */}
      <TabBar
        variant="pill"
        activeId={mode}
        onChange={(id) => setMode(id as SearchMode)}
        tabs={MODE_OPTIONS.map((opt) => ({
          id: opt.id,
          label: getString(opt.labelKey),
        }))}
        ariaLabel={getString("semantic-tab-search")}
        className="semantic-mode-segmented self-start"
      />

      {/* Unified input row */}
      <div className="semantic-search-row flex gap-[var(--space-2)] items-center flex-wrap">
        <Input
          className={`leadero-form-input semantic-search-input flex-1 min-w-[200px]${isSearchMode ? "" : " cursor-default opacity-70"}`}
          type="text"
          placeholder={getString(placeholderKey)}
          value={isSearchMode ? s.searchQuery : ""}
          disabled={!isSearchMode}
          onChange={(e) => s.setSearchQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !s.isSearching && isSearchMode)
              s.handleSearch();
          }}
        />
        {/* search mode: while a query is in flight, swap the primary action to a
         * Cancel button (mirrors Literature's stop-search). Semantic has no
         * backend searchCancel RPC, so cancel is client-side only: bumping the
         * race-guard id drops the pending response and clears the loading flag. */}
        {isSearchMode && s.isSearching ? (
          <Button variant="outline" size="default" onClick={s.handleCancelSearch}>
            {getString("btn-cancel")}
          </Button>
        ) : (
          <Button
            variant="default"
            size="default"
            disabled={submitDisabled}
            onClick={onSubmit}
          >
            {isLoading
              ? getString("common-searching")
              : isDuplicatesMode
                ? getString("semantic-scan-btn")
                : getString("common-search")}
          </Button>
        )}
        {isSearchMode && (
          <Button variant="outline" size="default" onClick={s.handleClear}>
            {getString("semantic-btn-clear")}
          </Button>
        )}
      </div>

      {/* search-mode full-text scope */}
      {showSearchScope && (
        <div className="semantic-scope-row flex items-center gap-[var(--space-2-5)]">
          <label className="semantic-scope-label flex items-center gap-[var(--space-1-5)] text-[length:var(--text-base)] text-[color:var(--fill-secondary)] cursor-pointer [&_input]:m-0">
            <Checkbox
              checked={s.useFullText}
              onChange={(v) => s.setUseFullText(v)}
            />
            {getString("semantic-scope-fulltext")}
          </label>
          {s.useFullText && (
            <Select
              className="leadero-form-select semantic-section-select w-auto! min-w-[120px]"
              value={s.sectionCategory ?? ""}
              onChange={(v) => s.setSectionCategory(v || undefined)}
              options={SECTION_OPTIONS.map((o) => ({
                value: o.value ?? "",
                label: getString(o.labelKey),
              }))}
            />
          )}
        </div>
      )}

      {/* search-mode build-index controls (hidden when no index — onboarding card handles CTA) */}
      {isSearchMode && hasIndex && (
        <div className="semantic-build-row flex items-center gap-[var(--space-2-5)] flex-wrap">
          <ConfirmButton
            variant="outline"
            size="md"
            disabled={s.isBuilding}
            confirmMessage={getString("semantic-build-confirm")}
            confirmLabel={getString("semantic-build-confirm-label")}
            cancelLabel={getString("btn-cancel")}
            onConfirm={s.handleBuildIndex}
          >
            {getString("semantic-build-index")}
          </ConfirmButton>
          {s.buildProgress && (
            <span className="semantic-build-progress text-[length:var(--text-xs)] text-[color:var(--accent-blue-dark)]">
              {getString("semantic-building", { args: s.buildProgress })}
            </span>
          )}
          {s.isBuilding && (
            <Button
              variant="outline"
              size="default"
              onClick={s.handleCancelBuild}
            >
              {getString("btn-cancel")}
            </Button>
          )}
        </div>
      )}

      {/* Model stale warning — search mode only (build controls live here) */}
      {isSearchMode && s.modelInfo?.hasStaleChunks && (
        <div className="semantic-model-warning flex items-center gap-[var(--space-2-5)] px-[var(--space-3)] py-[var(--space-2)] bg-[var(--fill-quinary)] rounded-[var(--radius-md)] text-[length:var(--text-base)] text-[color:var(--accent-yellow-text)] [&_span]:flex-1">
          <span>{getString("semantic-model-changed-warning")}</span>
          <ConfirmButton
            variant="outline"
            size="md"
            disabled={s.isBuilding}
            confirmMessage={getString("semantic-build-confirm")}
            confirmLabel={getString("semantic-rebuild-confirm-label")}
            cancelLabel={getString("btn-cancel")}
            onConfirm={s.handleRebuildIndex}
          >
            {getString("semantic-rebuild")}
          </ConfirmButton>
        </div>
      )}

      {s.buildResult && (
        <div className="semantic-build-result rounded-[var(--radius-md)] px-[var(--space-3)] py-[var(--space-2-5)] overflow-x-auto [&_pre]:m-0 [&_pre]:text-[length:var(--text-xs)] [&_pre]:whitespace-pre-wrap [&_pre]:break-words">
          <pre>{s.buildResult}</pre>
        </div>
      )}

      {/* Results header — per mode */}
      {isSearchMode && s.resultsHeader && (
        <div className="semantic-results-header flex items-center justify-between gap-[var(--space-2)] font-[var(--font-weight-semibold)] font-[var(--font-display)] text-[length:var(--text-base)] mt-[var(--space-1)]">
          <span>{s.resultsHeader}</span>
          {s.searchResults.length > 1 && (
            <Select
              className="leadero-form-select semantic-sort-select font-[var(--font-body)] text-[length:var(--text-xs)] font-[var(--font-weight-medium)] px-[var(--space-1-5)] py-[var(--space-0-5)] w-auto! h-auto"
              value={sortBy}
              onChange={(v) => setSortBy(v as "relevance" | "date" | "title")}
              ariaLabel={getString("semantic-sort-label")}
              options={[
                {
                  value: "relevance",
                  label: getString("semantic-sort-relevance"),
                },
                { value: "date", label: getString("semantic-sort-date") },
                { value: "title", label: getString("semantic-sort-title") },
              ]}
            />
          )}
        </div>
      )}
      {isSimilarMode && (
        <div className="semantic-results-header flex items-center justify-between gap-[var(--space-2)] font-[var(--font-weight-semibold)] font-[var(--font-display)] text-[length:var(--text-base)] mt-[var(--space-1)]">
          {getString("semantic-results-header-similar")}
        </div>
      )}
      {isDuplicatesMode && (
        <div className="semantic-results-header flex items-center justify-between gap-[var(--space-2)] font-[var(--font-weight-semibold)] font-[var(--font-display)] text-[length:var(--text-base)] mt-[var(--space-1)]">
          {getString("semantic-results-header-duplicates")}
        </div>
      )}

      {/* Results body — per mode */}
      {isDuplicatesMode ? (
        <DuplicatesBody
          isScanning={s.isScanning}
          scanProgress={s.scanProgress}
          duplicateResults={s.duplicateResults}
          hasScanned={s.hasScanned}
          onOpenItem={s.handleOpenItem}
        />
      ) : (
        <SearchResultsBody
          isLoading={isLoading}
          results={isSearchMode ? sortedSearchResults : s.similarResults}
          hasSearched={
            isSearchMode ? !!s.resultsHeader : s.similarResults.length > 0
          }
          mode={mode}
          query={s.searchQuery}
          onOpenItem={s.handleOpenItem}
        />
      )}
    </div>
  );
}

/** Search / similar results list with loading + empty states. */
function SearchResultsBody({
  isLoading,
  results,
  hasSearched,
  mode,
  query,
  onOpenItem,
}: {
  isLoading: boolean;
  results: React.ComponentProps<typeof ResultItem>["result"][];
  hasSearched: boolean;
  mode: SearchMode;
  query: string;
  onOpenItem: (itemID: number) => void;
}): React.ReactElement | null {
  if (isLoading) {
    return <EmptyState icon={<Spinner size={ICON.md} />} busy />;
  }
  if (results.length === 0) {
    // search mode: distinguish "not yet searched" (hint) from "searched, no hits" (no-results).
    // similar mode: there's no input, so any empty state just means "select an item first".
    const emptyKey =
      mode === "search"
        ? hasSearched
          ? "semantic-no-results"
          : "semantic-empty-hint"
        : "common-no-selection";
    return (
      <EmptyState icon={<SearchIcon size={ICON.xl} />} desc={getString(emptyKey)} />
    );
  }
  return (
    <div className="semantic-results-list flex flex-col gap-[var(--space-2)]">
      {results.map((r) => (
        <ResultItem
          key={r.itemID}
          result={r}
          query={mode === "search" ? query : undefined}
          onOpenItem={onOpenItem}
        />
      ))}
    </div>
  );
}

/** Duplicates results list with progress + empty states. */
function DuplicatesBody({
  isScanning,
  scanProgress,
  duplicateResults,
  hasScanned,
  onOpenItem,
}: {
  isScanning: boolean;
  scanProgress: { current: number; total: number } | null;
  duplicateResults: React.ComponentProps<typeof DuplicateGroupItem>["group"][];
  hasScanned: boolean;
  onOpenItem: (itemID: number) => void;
}): React.ReactElement | null {
  if (isScanning && scanProgress) {
    return (
      <div className="semantic-scan-progress flex items-center gap-[var(--space-2-5)] p-[var(--space-3)] text-[length:var(--text-base)] text-[color:var(--accent-blue-dark)]">
        <Spinner size={16} />
        <span>
          {getString("semantic-scanning", {
            args: {
              current: scanProgress.current,
              total: scanProgress.total,
              percent:
                scanProgress.total > 0
                  ? ((scanProgress.current / scanProgress.total) * 100).toFixed(
                      0,
                    )
                  : "0",
            },
          })}
        </span>
      </div>
    );
  }
  if (!isScanning && duplicateResults.length === 0 && !hasScanned) {
    return <EmptyState desc={getString("semantic-scan-desc")} />;
  }
  if (!isScanning && duplicateResults.length === 0 && hasScanned) {
    return <EmptyState desc={getString("semantic-no-duplicates")} />;
  }
  return (
    <div className="semantic-duplicate-list flex flex-col gap-[var(--space-2)]">
      <div className="semantic-duplicate-count font-[var(--font-weight-semibold)] text-[length:var(--text-base)]">
        {getString("semantic-duplicate-groups", {
          args: { count: duplicateResults.length },
        })}
      </div>
      {duplicateResults.map((group) => (
        <DuplicateGroupItem
          key={group.itemID}
          group={group}
          onOpenItem={onOpenItem}
        />
      ))}
    </div>
  );
}

export default UnifiedSearchPanel;
