/**
 * useMixedSearch — fan-out orchestration for the Hub merged search page.
 *
 * One 「检索」 press fires BOTH engines in parallel:
 *   - library leg : SemanticSearchState.handleSearch(queryOverride)
 *   - external leg: useLiteratureSearch.handleSearch()
 * Each hook settles independently (own race guards, loading flags, errors),
 * so the engine status strip lands per-engine and one leg failing never
 * swallows the other's results (section-level gates — stats-merge lesson).
 *
 * This hook only adds the thin fan-out layer on top: merge+dedup+sort via
 * mergeResults (pure, unit-tested), shared loading/cancel/clear, and the
 * merged-list windowing. All per-engine state stays in the two source hooks.
 *
 * @module react/components/Hub/search/useMixedSearch
 */

import { useMemo, useState, useCallback, useEffect } from "react";
import type { SemanticSearchState } from "../../Semantic/useSemanticSearchState";
import type { LiteratureSearchState } from "../../LiteratureSearch/useLiteratureSearch";
import {
  mergeResults,
  sortMixedResults,
  countMixed,
  type MixedResult,
  type MixedSortBy,
} from "./mergeResults";
import { VISIBLE_STEP } from "../../LiteratureSearch/useLiteratureSearch";

export { DISPLAY_SORT_OPTIONS } from "./mergeResults";

export function useMixedSearch(
  sem: SemanticSearchState,
  lit: LiteratureSearchState,
  options: { includeLibrary: boolean },
) {
  const { includeLibrary } = options;

  /** Display sort for the merged list (relevance = merge order). */
  const [displaySort, setDisplaySort] = useState<MixedSortBy>("relevance");
  /** Merged-list windowing (independent from lit's internal windowing). */
  const [visibleCount, setVisibleCount] = useState(VISIBLE_STEP);

  // Cross-hook config bridge（自页面 JSX 收编）：两腿密度上限共用外部源的
  // maxResults，语义腿结果数跟随之。
  useEffect(() => {
    sem.setLimit(lit.maxResults);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lit.maxResults]);

  /** Either leg in flight. */
  const isAnySearching = (includeLibrary && sem.isSearching) || lit.isSearching;

  /** Fan-out search: both engines with the shared query. The semantic leg is
   *  skipped entirely when the 库内 chip is off (not fired-and-discarded). */
  const handleSearch = useCallback(
    async (queryOverride?: string) => {
      const q =
        typeof queryOverride === "string" ? queryOverride : lit.query;
      const trimmed = q.trim();
      if (!trimmed) return;

      // Both legs read the same query string. Fire concurrently; each hook
      // manages its own race guard / loading / error reporting.
      const legs: Promise<unknown>[] = [lit.handleSearch()];
      if (includeLibrary) {
        legs.push(sem.handleSearch(trimmed));
      }
      await Promise.allSettled(legs);
    },
    [lit, sem, includeLibrary],
  );

  /** Cancel whichever legs are in flight (semantic = client-side race-guard
   *  bump; literature = backend searchCancel RPC). */
  const handleCancel = useCallback(() => {
    if (sem.isSearching) sem.handleCancelSearch();
    if (lit.isSearching) void lit.handleStopSearch();
  }, [sem, lit]);

  /** Clear everything: query, both result sets, filters (lit clears its own
   *  filters; semantic keeps index-related state). */
  const handleClear = useCallback(() => {
    sem.handleClear();
    lit.handleClear();
  }, [sem, lit]);

  /** Merged + deduped + sorted list. Recomputed as either leg lands. */
  const merged: MixedResult[] = useMemo(() => {
    const library = includeLibrary ? sem.searchResults : [];
    const out = mergeResults(library, lit.results);
    return sortMixedResults(out, displaySort);
  }, [includeLibrary, sem.searchResults, lit.results, displaySort]);

  const counts = useMemo(() => countMixed(merged), [merged]);

  // Reset windowing whenever a fresh merged list changes shape.
  useEffect(() => {
    setVisibleCount(VISIBLE_STEP);
  }, [merged]);

  const remaining = Math.max(0, merged.length - visibleCount);
  const loadMore = useCallback(
    () => setVisibleCount((v) => v + VISIBLE_STEP),
    [],
  );

  return {
    // lifecycle
    isAnySearching,
    handleSearch,
    handleCancel,
    handleClear,
    // merged list
    merged,
    counts,
    visibleCount,
    remaining,
    loadMore,
    // display sort
    displaySort,
    setDisplaySort,
  };
}

export type MixedSearchState = ReturnType<typeof useMixedSearch>;
