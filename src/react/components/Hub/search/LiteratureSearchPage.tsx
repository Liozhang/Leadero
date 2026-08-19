/**
 * LiteratureSearchPage — the 文献 half of the Hub merged search page.
 *
 * One input box fans out to BOTH engines in parallel (library semantic search
 * + external databases); results land in ONE merged, DOI-deduped list with
 * library hits (Semantic ResultItem) first and external articles
 * (LiteratureResultCard) after (hub-redesign baseline: 全域并联).
 *
 * Layout: input row → source chips (库内 = semantic engine toggle) + advanced
 * filters → semantic scope/tools row (visible when 库内 selected) → engine
 * status strip (per-engine settle; one leg failing never swallows the other)
 * → results header + merged windowed list. The anchor tools 找相似 / 查重
 * switch the results area to their own view with a ✕ back banner.
 *
 * @module react/components/Hub/search/LiteratureSearchPage
 */

import React, { useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import { SearchIconSvg } from "../../../utils/icons";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Toggle } from "@/components/ui/switch";
import { NumberField } from "@/components/ui/number-field";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import ConfirmButton from "@/components/ui/ConfirmButton";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Spinner } from "@/components/ui/Spinner";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ICON } from "../../../utils/iconSizes";
import { useSemanticSearchState } from "../../Semantic/useSemanticSearchState";
import { SECTION_OPTIONS } from "../../Semantic/types";
import ResultItem from "../../Semantic/ResultItem";
import DuplicateGroupItem from "../../Semantic/DuplicateGroupItem";
import { AVAILABLE_SOURCES, SORT_OPTIONS } from "../../LiteratureSearch/types";
import {
  useLiteratureSearch,
  getArticleKey,
} from "../../LiteratureSearch/useLiteratureSearch";
import { LiteratureResultCard } from "../../LiteratureSearch/LiteratureResultCard";
import { useMixedSearch } from "./useMixedSearch";

/** Results-area view: query-mixed list (default) or an anchor tool's output. */
type ResultsView = "search" | "similar" | "duplicates";

export function LiteratureSearchPage({
  isActive = true,
}: {
  isActive?: boolean;
}): React.ReactElement {
  const sem = useSemanticSearchState(isActive);
  const lit = useLiteratureSearch();

  // 库内 chip: whether the semantic engine participates in the fan-out.
  const [includeLibrary, setIncludeLibrary] = useState(true);
  // Advanced-filters collapse is pure UI state.
  const [showAdvanced, setShowAdvanced] = useState(false);
  // Which tool owns the results area (search results vs 找相似 / 查重 output).
  const [resultsView, setResultsView] = useState<ResultsView>("search");

  const mixed = useMixedSearch(sem, lit, { includeLibrary });

  // Keep the semantic leg's result cap in sync with the external leg's
  // maxResults so both halves of the merged list have comparable density.
  useEffect(() => {
    sem.setLimit(lit.maxResults);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lit.maxResults]);

  const isAnySearching = mixed.isAnySearching;
  const hasSearched = lit.searchPerformed || !!sem.resultsHeader;

  // ── anchor tools ─────────────────────────────────────────────────────────
  const runFindSimilar = () => {
    setResultsView("similar");
    void sem.handleFindSimilar();
  };
  const runScanDuplicates = () => {
    setResultsView("duplicates");
    void sem.handleScanDuplicates();
  };
  const backToSearch = () => setResultsView("search");

  const handleClearAll = () => {
    mixed.handleClear();
    setResultsView("search");
  };

  const hasIndex = !!(
    sem.indexStatus &&
    (sem.indexStatus.metadataCount > 0 || sem.indexStatus.chunkCount > 0)
  );

  // ── engine status strip fragments ────────────────────────────────────────
  const libStatus = !includeLibrary
    ? null
    : sem.isSearching
      ? { tone: "busy", text: getString("hub-search-engine-searching") }
      : sem.error
        ? { tone: "error", text: getString("hub-search-engine-error") }
        : !hasIndex
          ? { tone: "warn", text: getString("hub-search-empty-index") }
          : sem.searchResults.length > 0
            ? {
                tone: "ok",
                text: getString("hub-search-engine-done", {
                  args: { count: sem.searchResults.length },
                }),
              }
            : { tone: "idle", text: getString("hub-search-engine-idle") };

  const extStatus = lit.isSearching
    ? {
        tone: "busy",
        text: getString("hub-search-engine-searching-elapsed", {
          args: { seconds: lit.searchElapsed },
        }),
      }
    : lit.searchError
      ? { tone: "error", text: getString("hub-search-engine-error") }
      : lit.results.length > 0
        ? {
            tone: "ok",
            text: getString("hub-search-engine-done", {
              args: { count: lit.results.length },
            }),
          }
        : { tone: "idle", text: getString("hub-search-engine-idle") };

  const showEngineStrip =
    includeLibrary || extStatus.tone !== "idle" || lit.searchPerformed;

  return (
    <div className="hub-lit-page flex flex-col h-full py-[var(--space-4)] px-[var(--page-content-padding)] gap-[var(--space-3)] overflow-hidden">
      {/* ── Input row ─────────────────────────────────────────────────── */}
      <div className="lit-search-row flex gap-[var(--space-2)] items-center relative">
        <SearchIconSvg
          size={ICON.base}
          className="absolute left-[var(--space-3)] top-1/2 -translate-y-1/2 text-[color:var(--fill-tertiary)] pointer-events-none flex z-10"
        />
        <Input
          className="leadero-form-input hub-search-input flex-1 min-w-0 !pl-[var(--space-8)]"
          type="text"
          placeholder={getString("hub-search-placeholder")}
          value={lit.query}
          onChange={(e) => lit.setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !isAnySearching) void mixed.handleSearch();
          }}
        />
        {isAnySearching ? (
          <Button variant="outline" size="default" onClick={mixed.handleCancel}>
            {getString("btn-cancel")}
          </Button>
        ) : (
          <Button
            variant="default"
            size="default"
            disabled={!lit.query.trim()}
            onClick={() => void mixed.handleSearch()}
          >
            {getString("common-search")}
          </Button>
        )}
        <Button variant="outline" size="default" onClick={handleClearAll}>
          {getString("btn-clear")}
        </Button>
      </div>

      {/* ── Source chips + advanced toggle ────────────────────────────── */}
      <div className="hub-search-chip-row flex flex-wrap items-center gap-[var(--space-1-5)]">
        {/* 库内来源开关收编为单项 ToggleGroup filter——与右侧外部来源组
            同一视觉语言（原散排 Chip 与 ToggleGroup 同行两形态并存）。 */}
        <ToggleGroup
          variant="filter"
          multiple
          value={includeLibrary ? ["library"] : []}
          onValueChange={() => setIncludeLibrary((v) => !v)}
        >
          <ToggleGroupItem value="library">
            {getString("hub-search-source-library")}
          </ToggleGroupItem>
        </ToggleGroup>
        <ToggleGroup
          variant="filter"
          multiple
          value={lit.selectedSources}
          onValueChange={(v) => lit.setSelectedSources(v)}
        >
          {AVAILABLE_SOURCES.map((src) => (
            <ToggleGroupItem key={src.value} value={src.value}>
              {getString(src.labelKey)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button
          variant="ghost"
          size="sm"
          className="lit-advanced-toggle bg-transparent border-none text-[color:var(--accent-blue-dark)] text-[length:var(--text-sm)] cursor-pointer py-[var(--space-0-5)] font-[var(--font-sans)] hover:underline"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced((v) => !v)}
        >
          {showAdvanced
            ? getString("lit-advanced-hide")
            : getString("lit-advanced-show")}
        </Button>
      </div>

      {/* ── Semantic engine controls (only when 库内 participates) ────── */}
      {includeLibrary && (
        <div className="hub-search-semantic-controls flex flex-col gap-[var(--space-2)]">
          <div className="flex flex-wrap items-center gap-[var(--space-2-5)]">
            {/* scope: fulltext + section */}
            <label className="semantic-scope-label flex items-center gap-[var(--space-1-5)] text-[length:var(--text-base)] text-[color:var(--fill-secondary)] cursor-pointer">
              <Toggle
                checked={sem.useFullText}
                onChange={(v) => sem.setUseFullText(v)}
                ariaLabel={getString("semantic-scope-fulltext")}
              />
              {getString("semantic-scope-fulltext")}
            </label>
            {sem.useFullText && (
              <ToggleGroup
                variant="filter"
                multiple={false}
                value={[sem.sectionCategory ?? ""]}
                onValueChange={(v) => {
                  if (v.length) sem.setSectionCategory(v[0] || undefined);
                }}
                className="semantic-section-select"
              >
                {SECTION_OPTIONS.map((o) => (
                  <ToggleGroupItem key={o.labelKey} value={o.value ?? ""}>
                    {getString(o.labelKey)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}
            {/* anchor tools */}
            <Button
              variant="outline"
              size="sm"
              disabled={sem.isFindingSimilar}
              onClick={runFindSimilar}
            >
              {getString("semantic-tab-similar")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={sem.isScanning}
              onClick={runScanDuplicates}
            >
              {getString("semantic-tab-duplicates")}
            </Button>
            {/* build index (hidden when no index — status strip handles CTA) */}
            {hasIndex && (
              <>
                <ConfirmButton
                  variant="outline"
                  size="md"
                  disabled={sem.isBuilding}
                  confirmMessage={getString("semantic-build-confirm")}
                  confirmLabel={getString("semantic-build-confirm-label")}
                  cancelLabel={getString("btn-cancel")}
                  onConfirm={sem.handleBuildIndex}
                >
                  {getString("semantic-build-index")}
                </ConfirmButton>
                {sem.isBuilding && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={sem.handleCancelBuild}
                  >
                    {getString("btn-cancel")}
                  </Button>
                )}
              </>
            )}
          </div>
          {sem.buildProgress && (
            <span className="semantic-build-progress text-[length:var(--text-xs)] text-[color:var(--accent-blue-dark)]">
              {getString("semantic-building", { args: sem.buildProgress })}
            </span>
          )}
          {/* Model stale warning */}
          {sem.modelInfo?.hasStaleChunks && (
            <div className="semantic-model-warning flex items-center gap-[var(--space-2-5)] px-[var(--space-3)] py-[var(--space-2)] bg-[var(--fill-quinary)] rounded-[var(--radius-md)] text-[length:var(--text-base)] text-[color:var(--accent-yellow-text)] [&_span]:flex-1">
              <span>{getString("semantic-model-changed-warning")}</span>
              <ConfirmButton
                variant="outline"
                size="md"
                disabled={sem.isBuilding}
                confirmMessage={getString("semantic-build-confirm")}
                confirmLabel={getString("semantic-rebuild-confirm-label")}
                cancelLabel={getString("btn-cancel")}
                onConfirm={sem.handleRebuildIndex}
              >
                {getString("semantic-rebuild")}
              </ConfirmButton>
            </div>
          )}
          {sem.buildResult && (
            <div className="semantic-build-result rounded-[var(--radius-md)] px-[var(--space-3)] py-[var(--space-2-5)] overflow-x-auto [&_pre]:m-0 [&_pre]:text-[length:var(--text-xs)] [&_pre]:whitespace-pre-wrap [&_pre]:break-words">
              <pre>{sem.buildResult}</pre>
            </div>
          )}
        </div>
      )}

      {/* ── Advanced filters ──────────────────────────────────────────── */}
      {showAdvanced && (
        <div className="lit-advanced-filters flex flex-col gap-[var(--space-3)] px-[var(--space-4)] py-[var(--space-3)] bg-[var(--hub-bg-elev)] rounded-[var(--radius-lg)] border border-[var(--hub-border-card)]">
          <div className="lit-filter-group flex flex-col gap-[var(--space-1)]">
            <label className="leadero-form-label">
              {getString("lit-year-range")}
            </label>
            <Input
              className="leadero-form-input"
              type="text"
              placeholder={getString("ux3-lit-year-range-example")}
              value={lit.yearRange}
              onChange={(e) => lit.setYearRange(e.target.value)}
            />
          </div>
          <div className="lit-filter-row flex gap-[var(--space-3)]">
            <div className="lit-filter-group flex flex-col gap-[var(--space-1)] flex-1 min-w-[120px]">
              <label className="leadero-form-label">
                {getString("lit-sort")}
              </label>
              <ToggleGroup
                variant="filter"
                multiple={false}
                value={[lit.sortBy]}
                onValueChange={(v) => {
                  if (v.length) lit.setSortBy(v[0]);
                }}
              >
                {SORT_OPTIONS.map((o) => (
                  <ToggleGroupItem key={o.value} value={o.value}>
                    {getString(o.labelKey)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            <div className="lit-filter-group flex flex-col gap-[var(--space-1)] flex-1 min-w-[120px]">
              <label className="leadero-form-label">
                {getString("lit-max-results")}
              </label>
              <NumberField
                className="leadero-form-input"
                min={1}
                max={50}
                value={lit.maxResults}
                onChange={(v) =>
                  lit.setMaxResults(Math.max(1, Math.min(50, v ?? 20)))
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
                value={lit.authorFilter}
                onChange={(e) => lit.setAuthorFilter(e.target.value)}
              />
            </div>
          </div>
        </div>
      )}

      {/* ── Engine status strip (per-engine settle) ───────────────────── */}
      {showEngineStrip && (
        <div className="hub-search-engine-strip flex flex-wrap items-center gap-[var(--space-2)] text-[length:var(--text-xs)] text-[color:var(--fill-secondary)]">
          {libStatus && (
            <span
              className={`hub-search-engine-pill inline-flex items-center gap-[var(--space-1)] px-[var(--space-2)] py-[var(--space-0-5)] rounded-full border${libStatus.tone === "error" ? " border-[var(--accent-red-strong)] text-[color:var(--accent-red-strong)]" : libStatus.tone === "warn" ? " border-[var(--accent-yellow-text)] text-[color:var(--accent-yellow-text)]" : " border-[var(--fill-quinary)]"}`}
            >
              {libStatus.tone === "busy" && <Spinner size={10} />}
              <span className="font-[var(--font-weight-medium)]">
                {getString("hub-search-source-library")}
              </span>
              <span>·</span>
              <span>{libStatus.text}</span>
              {libStatus.tone === "warn" && !sem.isBuilding && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-auto! py-[var(--space-0-5)] px-[var(--space-1-5)] text-[length:var(--text-2xs)]"
                  onClick={() => void sem.handleBuildIndex()}
                >
                  {getString("semantic-build-index")}
                </Button>
              )}
            </span>
          )}
          <span
            className={`hub-search-engine-pill inline-flex items-center gap-[var(--space-1)] px-[var(--space-2)] py-[var(--space-0-5)] rounded-full border${extStatus.tone === "error" ? " border-[var(--accent-red-strong)] text-[color:var(--accent-red-strong)]" : " border-[var(--fill-quinary)]"}`}
          >
            {extStatus.tone === "busy" && <Spinner size={10} />}
            <span className="font-[var(--font-weight-medium)]">
              {getString("hub-search-engine-external")}
            </span>
            <span>·</span>
            <span>{extStatus.text}</span>
          </span>
        </div>
      )}

      {/* ── Error banners (section-level: one leg failing never blocks the other) ── */}
      {lit.searchError && (
        <ErrorBanner
          message={lit.searchError}
          onDismiss={() => lit.setSearchError(null)}
          onRetry={() => void mixed.handleSearch()}
        />
      )}
      {includeLibrary && sem.error && (
        <ErrorBanner
          message={sem.error}
          onDismiss={() => sem.setError(null)}
          onRetry={() => void mixed.handleSearch()}
        />
      )}

      {/* ── Results area ──────────────────────────────────────────────── */}
      {resultsView === "similar" || resultsView === "duplicates" ? (
        <ToolResultsView view={resultsView} sem={sem} onBack={backToSearch} />
      ) : isAnySearching && mixed.merged.length === 0 ? (
        <EmptyState
          icon={<Spinner size={16} />}
          busy
          title={getString("hub-search-searching-title", {
            args: { count: lit.searchSourceCount },
          })}
          desc={getString("progress-duration-seconds", {
            args: { seconds: lit.searchElapsed },
          })}
        >
          {/* Indeterminate bar — neither engine reports per-source progress. */}
          <div
            className="w-48 h-[3px] rounded-full bg-[var(--fill-quinary)] overflow-hidden"
            aria-hidden="true"
          >
            <div className="h-full w-1/2 rounded-full bg-[var(--leadero-brand)] animate-pulse motion-reduce:animate-none" />
          </div>
        </EmptyState>
      ) : mixed.merged.length === 0 ? (
        hasSearched ? (
          <EmptyState
            icon={<SearchIconSvg size={ICON.xl} />}
            desc={getString("semantic-no-results")}
          />
        ) : (
          <EmptyState desc={getString("lit-initial-hint")} />
        )
      ) : (
        <div className="relative flex flex-col flex-1 min-h-0 gap-[var(--space-2)]">
          {/* UX-M25: refresh overlay — previous results stay visible, greyed
              and inert, until the new ones land. */}
          {isAnySearching && (
            <div className="lit-refresh-strip flex items-center justify-center gap-[var(--space-1-5)] py-[var(--space-1)] px-[var(--space-2)] text-[length:var(--text-xs)] text-[color:var(--fill-secondary)] bg-[var(--hub-bg-elev)] border border-[var(--fill-quarternary)] rounded-[var(--radius-sm)]">
              <Spinner size={12} />
              {getString("ux3-lit-refreshing")}
            </div>
          )}
          {/* Results header: counts + display sort + list actions */}
          <div className="lit-results-header flex flex-wrap justify-between items-center gap-[var(--space-2)] py-[var(--space-1)]">
            <span className="lit-results-count flex items-center gap-[var(--space-2)] text-[length:var(--text-sm)] text-[color:var(--fill-secondary)] font-[var(--font-weight-medium)]">
              {getString("hub-search-results-count", {
                args: {
                  count: mixed.merged.length,
                  library: mixed.counts.library,
                  external: mixed.counts.article,
                },
              })}
              {lit.results.length >= lit.maxResults && (
                <span className="lit-results-capped text-[length:var(--text-xs)] opacity-80 font-[var(--font-weight-normal)]">
                  {getString("ux3-lit-results-capped", {
                    args: { count: lit.results.length },
                  })}
                </span>
              )}
            </span>
            <div className="lit-results-actions flex flex-wrap gap-[var(--space-2)] items-center">
              <ToggleGroup
                variant="filter"
                multiple={false}
                value={[mixed.displaySort]}
                onValueChange={(v) => {
                  if (v.length) mixed.setDisplaySort(v[0] as never);
                }}
                aria-label={getString("semantic-sort-label")}
                className="font-[var(--font-body)] text-[length:var(--text-xs)] font-[var(--font-weight-medium)]"
              >
                <ToggleGroupItem value="relevance">
                  {getString("semantic-sort-relevance")}
                </ToggleGroupItem>
                <ToggleGroupItem value="date">
                  {getString("semantic-sort-date")}
                </ToggleGroupItem>
                <ToggleGroupItem value="title">
                  {getString("semantic-sort-title")}
                </ToggleGroupItem>
              </ToggleGroup>
              <Button variant="ghost" size="sm" onClick={lit.handleCopyList}>
                {getString("ux3-lit-copy-list")}
              </Button>
              <Button variant="ghost" size="sm" onClick={lit.handleExportCsv}>
                {getString("ux3-lit-export-csv")}
              </Button>
              <Button variant="ghost" size="sm" onClick={lit.selectAll}>
                {getString("lit-select-all")}
              </Button>
              <Button variant="ghost" size="sm" onClick={lit.clearSelection}>
                {getString("lit-clear-selection")}
              </Button>
              <Button
                variant="default"
                size="default"
                disabled={lit.selectedCount === 0 || lit.importingIds.size > 0}
                onClick={lit.handleBatchImport}
              >
                {getString("lit-import-selected", {
                  args: { count: lit.selectedCount },
                })}
              </Button>
            </div>
          </div>
          {/* Import status footer */}
          {lit.importCount > 0 && (
            <div className="lit-import-status text-[length:var(--text-sm)] text-[color:var(--accent-green-dark)] py-[var(--space-1)]">
              {getString("lit-imported-count", {
                args: { count: lit.importCount },
              })}
            </div>
          )}
          <ScrollArea
            className={`lit-results-list leadero-scroll flex flex-col gap-[var(--space-2)] flex-1 pr-[var(--space-1)]${isAnySearching ? " opacity-50 pointer-events-none" : ""}`}
          >
            {mixed.merged.slice(0, mixed.visibleCount).map((entry) => {
              if (entry.kind === "library") {
                return (
                  <ResultItem
                    key={`lib-${entry.result.itemID}`}
                    result={entry.result}
                    query={lit.query}
                    onOpenItem={sem.handleOpenItem}
                  />
                );
              }
              const article = entry.article;
              // Key must match useLiteratureSearch's own indexing
              // (getArticleKey(article, i-in-lit.results)) — selection /
              // import / expand maps are keyed that way.
              const key = getArticleKey(article, entry.sourceIndex);
              return (
                <LiteratureResultCard
                  key={`art-${key}`}
                  article={article}
                  articleKey={key}
                  isSelected={lit.selectedIds.has(key)}
                  isImporting={lit.importingIds.has(key)}
                  isImported={!!lit.importResults.get(key)?.imported}
                  importResult={lit.importResults.get(key)}
                  isExpanded={lit.expandedKeys.has(key)}
                  isTranslating={lit.translatingKeys.has(key)}
                  translation={lit.translationResults.get(key)}
                  onToggleSelect={lit.toggleSelect}
                  onToggleExpand={lit.toggleExpand}
                  onTranslate={lit.handleTranslate}
                  onImport={lit.handleImport}
                />
              );
            })}
            {/* UX-M41: windowing — reveal the next slice on demand. */}
            {mixed.remaining > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="self-center mt-[var(--space-1)]"
                onClick={mixed.loadMore}
              >
                {getString("ux3-lit-load-more-remaining", {
                  args: { count: mixed.remaining },
                })}
              </Button>
            )}
          </ScrollArea>
        </div>
      )}
    </div>
  );
}

/** Results view for the anchor tools (找相似 / 查重): banner + tool output,
 *  with a ✕-style back action to the query-mixed list. */
function ToolResultsView({
  view,
  sem,
  onBack,
}: {
  view: "similar" | "duplicates";
  sem: ReturnType<typeof useSemanticSearchState>;
  onBack: () => void;
}): React.ReactElement {
  const titleKey =
    view === "similar"
      ? "semantic-results-header-similar"
      : "semantic-results-header-duplicates";

  return (
    <div className="hub-search-tool-results flex flex-col flex-1 min-h-0 gap-[var(--space-2)] overflow-y-auto scrollbar-width:thin">
      <div className="hub-search-tool-banner flex items-center justify-between gap-[var(--space-2)] text-[length:var(--text-sm)] font-[var(--font-weight-semibold)] font-[var(--font-display)]">
        <span>{getString(titleKey)}</span>
        <Button variant="ghost" size="sm" onClick={onBack}>
          {getString("hub-search-view-back")}
        </Button>
      </div>
      {view === "similar" ? (
        sem.isFindingSimilar ? (
          <EmptyState icon={<Spinner size={ICON.md} />} busy />
        ) : sem.similarResults.length === 0 ? (
          <EmptyState
            icon={<SearchIconSvg size={ICON.xl} />}
            desc={getString("common-no-selection")}
          />
        ) : (
          <div className="semantic-results-list flex flex-col gap-[var(--space-2)]">
            {sem.similarResults.map((r) => (
              <ResultItem
                key={r.itemID}
                result={r}
                onOpenItem={sem.handleOpenItem}
              />
            ))}
          </div>
        )
      ) : /* duplicates view */
      sem.isScanning && sem.scanProgress ? (
        <div className="semantic-scan-progress flex items-center gap-[var(--space-2-5)] p-[var(--space-3)] text-[length:var(--text-base)] text-[color:var(--accent-blue-dark)]">
          <Spinner size={16} />
          <span>
            {getString("semantic-scanning", {
              args: {
                current: sem.scanProgress.current,
                total: sem.scanProgress.total,
                percent:
                  sem.scanProgress.total > 0
                    ? (
                        (sem.scanProgress.current / sem.scanProgress.total) *
                        100
                      ).toFixed(0)
                    : "0",
              },
            })}
          </span>
        </div>
      ) : sem.duplicateResults.length === 0 && !sem.hasScanned ? (
        <EmptyState desc={getString("semantic-scan-desc")} />
      ) : sem.duplicateResults.length === 0 && sem.hasScanned ? (
        <EmptyState desc={getString("semantic-no-duplicates")} />
      ) : (
        <div className="semantic-duplicate-list flex flex-col gap-[var(--space-2)]">
          <div className="semantic-duplicate-count font-[var(--font-weight-semibold)] text-[length:var(--text-base)]">
            {getString("semantic-duplicate-groups", {
              args: { count: sem.duplicateResults.length },
            })}
          </div>
          {sem.duplicateResults.map((group) => (
            <DuplicateGroupItem
              key={group.itemID}
              group={group}
              onOpenItem={sem.handleOpenItem}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default LiteratureSearchPage;
