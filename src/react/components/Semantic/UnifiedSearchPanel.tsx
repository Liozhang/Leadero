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
import Button from "../ui/Button";
import ConfirmButton from "../ui/ConfirmButton";
import EmptyState from "../ui/EmptyState";
import { TabBar } from "../ui/Tab";
import { SemanticSearchState } from "./useSemanticSearchState";
import ResultItem from "./ResultItem";
import DuplicateGroupItem from "./DuplicateGroupItem";
import { SECTION_OPTIONS } from "./types";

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
    <div className="semantic-search-section">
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
        className="semantic-mode-segmented"
      />

      {/* Unified input row */}
      <div className="semantic-search-row">
        <input
          className={`leadero-form-input semantic-search-input${isSearchMode ? "" : " is-anchor-mode"}`}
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
        <Button
          variant="solid"
          size="md"
          disabled={submitDisabled}
          onClick={onSubmit}
        >
          {isLoading
            ? getString("common-searching")
            : isDuplicatesMode
              ? getString("semantic-scan-btn")
              : getString("common-search")}
        </Button>
        {isSearchMode && (
          <Button variant="outline" size="md" onClick={s.handleClear}>
            {getString("semantic-btn-clear")}
          </Button>
        )}
      </div>

      {/* search-mode full-text scope */}
      {showSearchScope && (
        <div className="semantic-scope-row">
          <label className="semantic-scope-label">
            <input
              type="checkbox"
              checked={s.useFullText}
              onChange={(e) => s.setUseFullText(e.target.checked)}
            />
            {getString("semantic-scope-fulltext")}
          </label>
          {s.useFullText && (
            <select
              className="leadero-form-select semantic-section-select"
              value={s.sectionCategory ?? ""}
              onChange={(e) =>
                s.setSectionCategory(e.target.value || undefined)
              }
            >
              {SECTION_OPTIONS.map((o) => (
                <option key={o.value ?? "any"} value={o.value ?? ""}>
                  {getString(o.labelKey)}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* search-mode build-index controls (hidden when no index — onboarding card handles CTA) */}
      {isSearchMode && hasIndex && (
        <div className="semantic-build-row">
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
            <span className="semantic-build-progress">
              {getString("semantic-building", { args: s.buildProgress })}
            </span>
          )}
          {s.isBuilding && (
            <Button variant="outline" size="md" onClick={s.handleCancelBuild}>
              {getString("btn-cancel")}
            </Button>
          )}
        </div>
      )}

      {/* Model stale warning — search mode only (build controls live here) */}
      {isSearchMode && s.modelInfo?.hasStaleChunks && (
        <div className="semantic-model-warning">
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
        <div className="semantic-build-result">
          <pre>{s.buildResult}</pre>
        </div>
      )}

      {/* Results header — per mode */}
      {isSearchMode && s.resultsHeader && (
        <div className="semantic-results-header">
          <span>{s.resultsHeader}</span>
          {s.searchResults.length > 1 && (
            <select
              className="leadero-form-select semantic-sort-select"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as "relevance" | "date" | "title")
              }
              aria-label={getString("semantic-sort-label")}
            >
              <option value="relevance">
                {getString("semantic-sort-relevance")}
              </option>
              <option value="date">{getString("semantic-sort-date")}</option>
              <option value="title">{getString("semantic-sort-title")}</option>
            </select>
          )}
        </div>
      )}
      {isSimilarMode && (
        <div className="semantic-results-header">
          {getString("semantic-results-header-similar")}
        </div>
      )}
      {isDuplicatesMode && (
        <div className="semantic-results-header">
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
    return <EmptyState icon={<div className="leadero-spinner" />} busy />;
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
    return <EmptyState desc={getString(emptyKey)} />;
  }
  return (
    <div className="semantic-results-list">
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
      <div className="semantic-scan-progress">
        <div className="leadero-spinner" />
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
    <div className="semantic-duplicate-list">
      <div className="semantic-duplicate-count">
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
