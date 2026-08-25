/**
 * LiteratureSearchPage — the 文献 half of the Hub merged search page.
 *
 * One input box fans out to BOTH engines in parallel (library semantic search
 * + external databases); results land in ONE merged, DOI-deduped list with
 * library hits (Semantic ResultItem) first and external articles
 * (LiteratureResultCard) after (hub-redesign baseline: 全域并联).
 *
 * 三段稳定骨架（2026-08-25 布局重构，任何状态高度恒定零跳动）：
 *   工具行（唯一）：查询输入 + 搜索/取消/清空 ‖ 右端 [筛选][找相似][查重]；
 *   状态区（条件渲染）：引擎状态条 + 索引生命周期全部住这里（建索引 CTA /
 *   stale 重建横幅 / 构建进度 / 可折叠构建摘要）；
 *   结果区：唯一滚动容器，结果头 + 混合窗口化列表；锚点工具输出以整块
 *   替换 body（✕ 返回横幅）。
 *
 * 页面不再持有任何过滤控件——九维搜索前配置（引擎/来源/年份/排序/上限/
 * 作者/期刊/全文范围/章节）全部收进 LiteratureFilterDialog。
 *
 * @module react/components/Hub/search/LiteratureSearchPage
 */

import React, { useState } from "react";
import { getString } from "../../../utils/locale";
import { SearchIconSvg, FunnelIcon } from "../../../utils/icons";
import Button from "@/components/ui/button";
import { SearchInput } from "@/components/ui/SearchInput";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import ConfirmButton from "@/components/ui/ConfirmButton";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Spinner } from "@/components/ui/Spinner";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ICON } from "../../../utils/iconSizes";
import { useSemanticSearchState } from "../../Semantic/useSemanticSearchState";
import ResultItem from "../../Semantic/ResultItem";
import DuplicateGroupItem from "../../Semantic/DuplicateGroupItem";
import {
  useLiteratureSearch,
  getArticleKey,
} from "../../LiteratureSearch/useLiteratureSearch";
import { LiteratureResultCard } from "../../LiteratureSearch/LiteratureResultCard";
import { DISPLAY_SORT_OPTIONS } from "./mergeResults";
import { useMixedSearch } from "./useMixedSearch";
import {
  LiteratureFilterDialog,
  countActiveLiteratureFilters,
  type LiteratureFilterValues,
} from "./LiteratureFilterDialog";

/** Results-area view: query-mixed list (default) or an anchor tool's output. */
type ResultsView = "search" | "similar" | "duplicates";

export function LiteratureSearchPage({
  isActive = true,
}: {
  isActive?: boolean;
}): React.ReactElement {
  const sem = useSemanticSearchState(isActive);
  const lit = useLiteratureSearch();

  // 筛选弹窗开关（页面唯一的配置入口）。
  const [showFilters, setShowFilters] = useState(false);
  // Which tool owns the results area (search results vs 找相似 / 查重 output).
  const [resultsView, setResultsView] = useState<ResultsView>("search");
  // 构建摘要折叠态（低频管理信息默认收起）。
  const [showBuildResult, setShowBuildResult] = useState(false);

  // 库内语义腿是否参与 fan-out（配置面在筛选弹窗「来源与引擎」区）。
  const [includeLibrary, setIncludeLibrary] = useState(true);

  const mixed = useMixedSearch(sem, lit, { includeLibrary });

  // 弹窗托管的九维搜索前配置（跨 lit/sem 两 hook + 页面 includeLibrary）。
  const filterValues: LiteratureFilterValues = {
    includeLibrary,
    selectedSources: lit.selectedSources,
    yearRange: lit.yearRange,
    sortBy: lit.sortBy,
    maxResults: lit.maxResults,
    author: lit.authorFilter,
    journal: lit.journalFilter,
    useFullText: sem.useFullText,
    sectionCategory: sem.sectionCategory,
  };
  const activeFilterCount = countActiveLiteratureFilters(filterValues);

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

  // 状态区整体可见性：引擎条 + 索引生命周期任一有内容即占位。
  const showStatusZone =
    showEngineStrip ||
    !!sem.buildProgress ||
    !!sem.modelInfo?.hasStaleChunks ||
    !!sem.buildResult;

  return (
    <div className="hub-lit-page flex flex-col h-full py-[var(--space-4)] px-[var(--page-content-padding)] gap-[var(--space-4)] overflow-hidden">
      {/* ═══ 工具行（唯一、常驻）：查询簇 ‖ 右端 配置+锚点工具簇 ═══ */}
      <div className="flex gap-[var(--space-2)] items-center relative">
        <SearchInput
          className="flex-1 min-w-0"
          placeholder={getString("hub-search-placeholder")}
          value={lit.query}
          onChange={(e) => lit.setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !isAnySearching) void mixed.handleSearch();
          }}
        />
        {isAnySearching ? (
          <Button variant="ghost" size="default" onClick={mixed.handleCancel}>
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
        <Button variant="ghost" size="default" onClick={handleClearAll}>
          {getString("btn-clear")}
        </Button>

        <div className="flex gap-[var(--space-1-5)] items-center ml-auto shrink-0">
          {/* 筛选弹窗触发钮：has-filter 黑 chip 高亮（hub-graph-filter-btn 同词汇） */}
          <Button
            variant="ghost"
            size="sm"
            className={`hub-graph-filter-btn${activeFilterCount > 0 ? " has-filter" : ""}`}
            aria-haspopup="dialog"
            onClick={() => setShowFilters(true)}
          >
            <FunnelIcon size={ICON.sm} />
            {getString("hub-search-filter-trigger")}
          </Button>
          {/* 锚点工具常驻（作用于 Zotero 选中条目）；无索引时禁用 */}
          <Button
            variant="ghost"
            size="sm"
            disabled={!hasIndex || sem.isFindingSimilar}
            title={
              hasIndex ? undefined : getString("hub-search-empty-index")
            }
            onClick={runFindSimilar}
          >
            {getString("semantic-tab-similar")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={!hasIndex || sem.isScanning}
            title={
              hasIndex ? undefined : getString("hub-search-empty-index")
            }
            onClick={runScanDuplicates}
          >
            {getString("semantic-tab-duplicates")}
          </Button>
        </div>
      </div>

      {/* ═══ 状态区：引擎条 + 索引生命周期（低频管理操作的全部归宿） ═══ */}
      {showStatusZone && (
        <div className="flex flex-col gap-[var(--space-2)]">
          {/* §23.4 状态手法：6px 色点 + 纯文字 */}
          {showEngineStrip && (
            <div className="hub-search-engine-strip flex flex-wrap items-center gap-[var(--space-2)] [font:var(--ui-font-meta)] text-[color:var(--text-secondary)]">
              {libStatus && (
                <span className="hub-search-engine-status inline-flex items-center gap-[var(--space-1-5)]">
                  {libStatus.tone === "busy" ? (
                    <Spinner size={12} />
                  ) : (
                    <span
                      className="hub-search-engine-dot"
                      style={{
                        background:
                          libStatus.tone === "error"
                            ? "var(--destructive)"
                            : libStatus.tone === "warn"
                              ? "var(--warning)"
                              : "var(--text-tertiary)",
                      }}
                    />
                  )}
                  <span className="font-[var(--font-weight-medium)]">
                    {getString("hub-search-source-library")}
                  </span>
                  <span>·</span>
                  <span>{libStatus.text}</span>
                  {libStatus.tone === "warn" && !sem.isBuilding && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void sem.handleBuildIndex()}
                    >
                      {getString("semantic-build-index")}
                    </Button>
                  )}
                </span>
              )}
              <span className="hub-search-engine-status inline-flex items-center gap-[var(--space-1-5)]">
                {extStatus.tone === "busy" ? (
                  <Spinner size={12} />
                ) : (
                  <span
                    className="hub-search-engine-dot"
                    style={{
                      background:
                        extStatus.tone === "error"
                          ? "var(--destructive)"
                          : "var(--text-tertiary)",
                    }}
                  />
                )}
                <span className="font-[var(--font-weight-medium)]">
                  {getString("hub-search-engine-external")}
                </span>
                <span>·</span>
                <span>{extStatus.text}</span>
              </span>
            </div>
          )}

          {/* 构建进度 */}
          {sem.buildProgress && (
            <span className="[font:var(--ui-font-caption)] text-[color:var(--text-secondary)]">
              {getString("semantic-building", { args: sem.buildProgress })}
            </span>
          )}

          {/* Model stale warning */}
          {sem.modelInfo?.hasStaleChunks && (
            <div className="hub-status" data-tone="warn" role="status">
              <span>{getString("semantic-model-changed-warning")}</span>
              <ConfirmButton
                variant="ghost"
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

          {/* 上次构建摘要：折叠 meta 行替代裸 pre 块 */}
          {sem.buildResult && (
            <div>
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={showBuildResult}
                className="bg-transparent border-none text-[color:var(--text-secondary)] [font:var(--ui-font-meta)] cursor-pointer py-[var(--space-0-5)] font-[var(--font-sans)] hover:underline hover:text-[color:var(--text-primary)]"
                onClick={() => setShowBuildResult((v) => !v)}
              >
                {showBuildResult ? "▾" : "▸"}{" "}
                {getString("hub-lit-build-summary")}
              </Button>
              {showBuildResult && (
                <div className="rounded-[var(--radius-md)] px-[var(--space-3)] py-[var(--space-2-5)] overflow-x-auto [&_pre]:m-0 [&_pre]:[font:var(--ui-font-meta)] [&_pre]:whitespace-pre-wrap [&_pre]:break-words">
                  <pre>{sem.buildResult}</pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ═══ 错误横幅（按腿独立重试——一条腿失败不重跑另一条） ═══ */}
      {lit.searchError && (
        <ErrorBanner
          message={lit.searchError}
          onDismiss={() => lit.setSearchError(null)}
          onRetry={() => void lit.handleSearch()}
        />
      )}
      {includeLibrary && sem.error && (
        <ErrorBanner
          message={sem.error}
          onDismiss={() => sem.setError(null)}
          onRetry={() => void sem.handleSearch(lit.query)}
        />
      )}

      {resultsView === "similar" || resultsView === "duplicates" ? (
        <ToolResultsView view={resultsView} sem={sem} onBack={backToSearch} />
      ) : (
        <>
          {isAnySearching && mixed.merged.length === 0 ? (
            <div className="flex-1 min-h-0 flex flex-col items-center justify-center">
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
                  className="w-48 h-[var(--space-1)] rounded-full overflow-hidden"
                  aria-hidden="true"
                >
                  <div className="h-full w-1/2 rounded-full bg-[var(--leadero-brand)] animate-pulse motion-reduce:animate-none" />
                </div>
              </EmptyState>
            </div>
          ) : mixed.merged.length === 0 ? (
            <div className="flex-1 min-h-0 flex flex-col items-center justify-center">
              {hasSearched ? (
                <EmptyState
                  icon={<SearchIconSvg size={ICON.xl} />}
                  desc={getString("semantic-no-results")}
                />
              ) : (
                <EmptyState desc={getString("lit-initial-hint")} />
              )}
            </div>
          ) : (
            <div className="relative flex flex-col flex-1 min-h-0 gap-[var(--space-2)]">
          {/* UX-M25: refresh overlay — previous results stay visible, greyed
              and inert, until the new ones land. */}
          {isAnySearching && (
            <div className="flex items-center justify-center gap-[var(--space-1-5)] py-[var(--space-1)] px-[var(--space-2)] [font:var(--ui-font-meta)] text-[color:var(--text-secondary)] bg-transparent border-t border-[var(--hub-hairline)]">
              <Spinner size={12} />
              {getString("ux3-lit-refreshing")}
            </div>
          )}
          {/* Results header: display sort + list actions + 右轨 tabular 计数（§23.4） */}
          <div className="flex flex-wrap justify-between items-center gap-[var(--space-2)] py-[var(--space-1)]">
            <div className="flex flex-wrap gap-[var(--space-2)] items-center">
              <ToggleGroup
                variant="filter"
                multiple={false}
                value={[mixed.displaySort]}
                onValueChange={(v) => {
                  if (!v.length) return;
                  const found = DISPLAY_SORT_OPTIONS.find(
                    (o) => o.value === v[0],
                  );
                  if (found) mixed.setDisplaySort(found.value);
                }}
                aria-label={getString("semantic-sort-label")}
                className="[font:var(--ui-font-meta)] font-[var(--font-weight-medium)]"
              >
                {DISPLAY_SORT_OPTIONS.map((o) => (
                  <ToggleGroupItem key={o.value} value={o.value}>
                    {getString(o.labelKey)}
                  </ToggleGroupItem>
                ))}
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
            <span className="flex items-center gap-[var(--space-2)] [font:var(--ui-font-meta)] text-[color:var(--text-secondary)] font-[var(--font-weight-medium)] [font-variant-numeric:tabular-nums] ml-auto">
              {getString("hub-search-results-count", {
                args: {
                  count: mixed.merged.length,
                  library: mixed.counts.library,
                  external: mixed.counts.article,
                },
              })}
              {lit.results.length >= lit.maxResults && (
                <span className="[font:var(--ui-font-caption)] opacity-80 font-[var(--font-weight-normal)]">
                  {getString("ux3-lit-results-capped", {
                    args: { count: lit.results.length },
                  })}
                </span>
              )}
            </span>
          </div>
          {/* Import status footer */}
          {lit.importCount > 0 && (
            <div className="[font:var(--ui-font-meta)] text-[color:var(--signal-green-dark)] py-[var(--space-1)]">
              {getString("lit-imported-count", {
                args: { count: lit.importCount },
              })}
            </div>
          )}
          <ScrollArea
            className={`leadero-scroll flex flex-col gap-[var(--space-2)] flex-1 pr-[var(--space-1)]${isAnySearching ? " opacity-50 pointer-events-none" : ""}`}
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
                  query={lit.query}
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
                variant="ghost"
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
          )
        }
        </>
      )}

      {/* ═══ 筛选弹窗：页面全部过滤与选择器的唯一面（改动即时上抛、下次搜索生效） ═══ */}
      <LiteratureFilterDialog
        open={showFilters}
        values={filterValues}
        onChange={(v) => {
          setIncludeLibrary(v.includeLibrary);
          lit.setSelectedSources(v.selectedSources);
          lit.setYearRange(v.yearRange);
          lit.setSortBy(v.sortBy);
          lit.setMaxResults(v.maxResults);
          lit.setAuthorFilter(v.author);
          lit.setJournalFilter(v.journal);
          sem.setUseFullText(v.useFullText);
          sem.setSectionCategory(v.sectionCategory);
        }}
        onClose={() => setShowFilters(false)}
      />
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
    <div className="flex flex-col flex-1 min-h-0 gap-[var(--space-2)] overflow-y-auto [scrollbar-width:thin]">
      <div className="hub-overline flex items-center justify-between gap-[var(--space-2)]">
        <span>{getString(titleKey)}</span>
        <Button variant="ghost" size="sm" onClick={onBack}>
          {getString("hub-search-view-back")}
        </Button>
      </div>
      {view === "similar" ? (
        sem.isFindingSimilar ? (
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center">
            <EmptyState icon={<Spinner size={ICON.md} />} busy />
          </div>
        ) : sem.similarResults.length === 0 ? (
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center">
            <EmptyState
              icon={<SearchIconSvg size={ICON.xl} />}
              desc={getString("common-no-selection")}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-[var(--space-2)]">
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
        /* v1.53：手拼 Spinner+span → LoadingState inline（UsageDashboard v1.52 同款收编） */
        <LoadingState
          inline
          title={getString("semantic-scanning", {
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
        />
      ) : sem.duplicateResults.length === 0 && !sem.hasScanned ? (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center">
          <EmptyState desc={getString("semantic-scan-desc")} />
        </div>
      ) : sem.duplicateResults.length === 0 && sem.hasScanned ? (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center">
          <EmptyState desc={getString("semantic-no-duplicates")} />
        </div>
      ) : (
        <div className="flex flex-col gap-[var(--space-2)]">
          <div className="[font:var(--ui-font-meta)] [font-variant-numeric:tabular-nums] text-[color:var(--text-secondary)]">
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
