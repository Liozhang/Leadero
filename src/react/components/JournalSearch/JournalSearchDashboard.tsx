/**
 * JournalSearchDashboard — Hub "Journal" tab. Single input box + 3-way mode
 * segmented control (lookup / discover / library).
 *
 * Self-contained like LiteratureSearchDashboard: owns its own state and bridge
 * calls. All async work happens in JournalSearchService (main script); this
 * component only renders results and guards request races.
 *
 * @module react/components/JournalSearch/JournalSearchDashboard
 */

import React, { useState, useRef, useCallback, useEffect } from "react";
import { getString } from "../../utils/locale";
import { NewspaperIcon, SearchIcon } from "../../utils/icons";
import { semanticRequest } from "../../utils/semanticBridge";
import { handleUiError } from "../../utils/errorHandler";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import EmptyState from "@/components/ui/EmptyState";
import ErrorBanner from "@/components/ui/ErrorBanner";
import { Select } from "@/components/ui/select";
import { TabBar } from "@/components/ui/tabs";
import JournalMetricCard from "./JournalMetricCard";
import JournalListItemView from "./JournalListItem";
import {
  MODE_OPTIONS,
  DISCOVER_SORT_OPTIONS,
  LIBRARY_SORT_OPTIONS,
} from "./types";
import type {
  JournalMetric,
  JournalListItem,
  JournalSearchMode,
  JournalSearchResult,
  JournalSortBy,
} from "../../../types/journalSearch";
import { Spinner } from "@/components/ui/Spinner";
import { ICON } from "../../utils/iconSizes";

export function JournalSearchDashboard(): React.ReactElement {
  const [mode, setMode] = useState<JournalSearchMode>("metric");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<JournalSortBy>("relevance");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [metric, setMetric] = useState<JournalMetric | null>(null);
  const [list, setList] = useState<JournalListItem[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  /** True once at least one search has completed (drives empty-state copy). */
  const [hasSearched, setHasSearched] = useState(false);

  // UX-M23: elapsed-seconds ticker for the loading state. The journal handler
  // (JournalSearchService via HubLiteratureHandler) emits no progress events,
  // so elapsed time + an indeterminate bar is the available feedback.
  const [loadElapsed, setLoadElapsed] = useState(0);

  useEffect(() => {
    if (!isLoading) return;
    const started = Date.now();
    setLoadElapsed(0);
    const timer = window.setInterval(() => {
      setLoadElapsed(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isLoading]);

  // Race guard: increment per request; ignore stale responses.
  const requestId = useRef(0);

  const isMetricMode = mode === "metric";
  const isDiscoverMode = mode === "discover";
  const isLibraryMode = mode === "library";

  const placeholderKey = isMetricMode
    ? "journal-placeholder-metric"
    : isDiscoverMode
      ? "journal-placeholder-discover"
      : "journal-placeholder-library";

  const inputDisabled = isLibraryMode;

  // nextSort: callers that change the sort (Select onChange) pass the new
  // value explicitly — the useCallback closure below still holds the previous
  // sortBy until React re-renders, so reading state there would fire the
  // request with the stale sort (first change looks like a no-op).
  const onSearch = useCallback(
    async (nextSort?: JournalSortBy) => {
      const trimmed = query.trim();
      // Library mode needs no query; the others do.
      if (!isLibraryMode && !trimmed) return;

      const effectiveSort = nextSort ?? sortBy;
      const myId = ++requestId.current;
      setIsLoading(true);
      setError(null);
      setHasSearched(false);

      try {
        const result = await semanticRequest<JournalSearchResult>(
          "journal.search",
          {
            mode,
            query: isLibraryMode ? undefined : trimmed,
            limit: isDiscoverMode ? 25 : isLibraryMode ? 50 : undefined,
            sortBy: isDiscoverMode || isLibraryMode ? effectiveSort : undefined,
          },
          60000,
        );
        if (myId !== requestId.current) return;

        if (!result) {
          setError(
            getString("journal-search-failed", {
              args: { error: getString("ux3-journal-no-response") },
            }),
          );
          return;
        }

        setMetric(result.metric ?? null);
        setList(result.list ?? []);
        setTotal(result.total ?? null);
        setHasSearched(true);
      } catch (e: unknown) {
        if (myId !== requestId.current) return;
        setError(
          handleUiError(e, { silent: true }) ||
            getString("journal-search-failed", { args: { error: "" } }),
        );
      } finally {
        if (myId === requestId.current) setIsLoading(false);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [query, mode, sortBy, isLibraryMode],
  );

  /**
   * Run a metric-mode lookup for an explicit target (journal name or ISSN),
   * bypassing the `query` state. Used by list-item clicks in discover/library
   * mode to drill into a full metric card without the caller having to wait
   * for two setState rounds (mode + query) to flush.
   */
  const runMetricLookup = useCallback(async (target: string) => {
    const trimmed = target.trim();
    if (!trimmed) return;

    const myId = ++requestId.current;
    setIsLoading(true);
    setError(null);
    setHasSearched(false);

    try {
      const result = await semanticRequest<JournalSearchResult>(
        "journal.search",
        {
          mode: "metric",
          query: trimmed,
        },
        60000,
      );
      if (myId !== requestId.current) return;

      if (!result) {
        setError(
          getString("journal-search-failed", {
            args: { error: getString("ux3-journal-no-response") },
          }),
        );
        return;
      }
      setMetric(result.metric ?? null);
      setHasSearched(true);
    } catch (e: unknown) {
      if (myId !== requestId.current) return;
      setError(
        handleUiError(e, { silent: true }) ||
          getString("journal-search-failed", { args: { error: "" } }),
      );
    } finally {
      if (myId === requestId.current) setIsLoading(false);
    }
  }, []);

  // Library mode auto-runs on entry (no input needed). Re-runs whenever the
  // sort changes there too, since there's no explicit search button press for
  // the first load. Guarded by hasSearched so manual clears can re-trigger.
  useEffect(() => {
    if (isLibraryMode && !hasSearched && !isLoading) {
      void onSearch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLibraryMode, hasSearched]);

  const onModeChange = (next: JournalSearchMode) => {
    setMode(next);
    setError(null);
    setMetric(null);
    setList([]);
    setTotal(null);
    setHasSearched(false);
    if (next === "discover") setSortBy("relevance");
    if (next === "library") setSortBy("library");
  };

  const showSortSelect =
    (isDiscoverMode || isLibraryMode) && list.length > 1 && hasSearched;
  const sortOptions = isLibraryMode
    ? LIBRARY_SORT_OPTIONS
    : DISCOVER_SORT_OPTIONS;

  return (
    <div className="flex flex-col gap-[var(--space-2-5)] flex-1 min-h-0 overflow-y-auto [scrollbar-width:thin] py-[var(--space-4)] px-[var(--page-content-padding)]">
      {/* Mode segmented control — 共享 TabBar (pill variant) 提供 WAI-ARIA 键盘导航 */}
      <TabBar
        variant="pill"
        activeId={mode}
        onChange={(id) => onModeChange(id as any)}
        tabs={MODE_OPTIONS.map((opt) => ({
          id: opt.id,
          label: getString(opt.labelKey),
        }))}
        ariaLabel={getString("hub-search-seg-journal")}
        className="semantic-mode-segmented"
      />

      {/* Input row */}
      <div className="semantic-search-row journal-search-row relative">
        <SearchIcon
          size={ICON.base}
          className="absolute left-[var(--space-3)] top-1/2 -translate-y-1/2 text-[color:var(--fill-tertiary)] pointer-events-none flex z-10"
        />
        <Input
          className={`leadero-form-input hub-search-input !pl-[var(--space-8)]${inputDisabled ? " is-anchor-mode" : ""}`}
          type="text"
          placeholder={getString(placeholderKey)}
          value={inputDisabled ? "" : query}
          disabled={inputDisabled}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !isLoading && !inputDisabled)
              void onSearch();
          }}
        />
        <Button
          variant="default"
          size="default"
          disabled={isLoading || (!isLibraryMode && !query.trim())}
          onClick={() => void onSearch()}
        >
          {isLoading
            ? getString("common-searching")
            : getString("common-search")}
        </Button>
      </div>

      {/* UX-L21: explain why the input is disabled in library mode — it scans
          the local Zotero library automatically and needs no keywords. */}
      {isLibraryMode && (
        <div className="journal-library-hint text-[length:var(--text-xs)] text-[color:var(--fill-secondary)] mt-[calc(var(--space-1)*-1)]">
          {getString("ux3-journal-library-hint")}
        </div>
      )}

      {error && (
        <ErrorBanner
          message={error}
          onDismiss={() => setError(null)}
          onRetry={onSearch}
        />
      )}

      {/* Results header */}
      {hasSearched && !isMetricMode && list.length > 0 && (
        <div className="semantic-results-header">
          <span>
            {getString("journal-results-count", {
              args: { count: total ?? list.length },
            })}
          </span>
          {showSortSelect && (
            <Select
              className="leadero-form-select semantic-sort-select"
              value={sortBy}
              onChange={(v) => {
                const next = v as JournalSortBy;
                setSortBy(next);
                // Re-query with new sort (cheap; local enrichment only).
                // Pass `next` directly — onSearch's closure captures the
                // pre-update sortBy, so calling it bare would search with
                // the old sort (issue: sort only applied on 2nd change).
                void onSearch(next);
              }}
              ariaLabel={getString("journal-sort-label")}
              options={sortOptions.map((o) => ({
                value: o.value,
                label: getString(o.labelKey),
              }))}
            />
          )}
        </div>
      )}

      {/* Results body */}
      {isLoading ? (
        <EmptyState
          icon={<Spinner size={16} />}
          busy
          title={getString("ux3-journal-searching")}
          desc={getString("progress-duration-seconds", {
            args: { seconds: loadElapsed },
          })}
        >
          {/* Indeterminate bar — the service reports no progress events. */}
          <div
            className="w-48 h-[3px] rounded-full bg-[var(--fill-quinary)] overflow-hidden"
            aria-hidden="true"
          >
            <div className="h-full w-1/2 rounded-full bg-[var(--leadero-brand)] animate-pulse motion-reduce:animate-none" />
          </div>
        </EmptyState>
      ) : isMetricMode ? (
        metric ? (
          <JournalMetricCard metric={metric} />
        ) : hasSearched ? (
          <EmptyState
            icon={<NewspaperIcon size={ICON.xl} />}
            desc={getString("journal-not-found")}
          />
        ) : (
          <EmptyState
            icon={<NewspaperIcon size={ICON.xl} />}
            desc={getString("journal-empty-hint")}
          />
        )
      ) : list.length === 0 ? (
        <EmptyState
          desc={
            hasSearched
              ? getString("journal-no-data")
              : getString("journal-empty-hint")
          }
        />
      ) : (
        <div className="flex flex-col gap-[var(--space-1-5)]">
          {list.map((item, idx) => (
            <JournalListItemView
              key={`${item.name}-${idx}`}
              item={item}
              countKind={isDiscoverMode ? "works" : "library"}
              onClick={(name, issn) => {
                // Drill into a full metric card: switch mode, seed the query
                // box (so the user sees what was looked up), then fire the
                // lookup immediately — no second manual click needed.
                const target = issn || name;
                setMode("metric");
                setQuery(target);
                void runMetricLookup(target);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default JournalSearchDashboard;
