/**
 * LiteratureSearchDashboard — React UI for literature search and import.
 *
 * Search across academic databases, browse results, and import into Zotero.
 *
 * @module react/components/LiteratureSearch/LiteratureSearchDashboard
 */

import React, { useState, useCallback, useRef, useEffect } from "react";
import { getString, friendlyErrorMessage } from "../../utils/locale";
import { toErrorMessage } from "../../utils/error";
import { Icon, SearchIcon } from "../../utils/icons";
import { semanticRequest } from "../../utils/semanticBridge";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { NumberField } from "@/components/ui/number-field";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Badge } from "@/components/ui/Badge";
import { Chip } from "@/components/ui/Chip";
import { useToast } from "@/components/ui/Toast";
import {
  ArticleResult,
  ImportResult,
  AVAILABLE_SOURCES,
  SORT_OPTIONS,
} from "./types";
import { Spinner } from "@/components/ui/Spinner";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useClipboard } from "@/hooks/useClipboard";
import { ICON } from "../../utils/iconSizes";

/** UX-M41: windowing page size for the results list (module const: stable dep). */
const VISIBLE_STEP = 30;

/** UX-M32: RFC-4180 escaping for CSV cell values. */
const csvEscape = (v: unknown): string => {
  const s = v == null ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function LiteratureSearchDashboard(): React.ReactElement {
  const confirm = useConfirm();
  const toast = useToast();
  // Search state
  const [query, setQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<ArticleResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchPerformed, setSearchPerformed] = useState(false);

  // UX-M23: elapsed-seconds ticker + requested-source count for the loading
  // state. The backend handler (HubLiteratureHandler) iterates sources
  // sequentially without emitting progress events, so elapsed time + source
  // count + an indeterminate bar is the best available feedback without
  // backend changes.
  const [searchElapsed, setSearchElapsed] = useState(0);
  const [searchSourceCount, setSearchSourceCount] = useState(0);

  // UX-M41: simple windowing (MessageList visibleCount pattern) — render the
  // first VISIBLE_STEP cards; a "load more" action reveals the rest instead of
  // mapping the full list at once.
  const [visibleCount, setVisibleCount] = useState(VISIBLE_STEP);

  // Filters state
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [yearRange, setYearRange] = useState("");
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<string>("relevance");
  const [maxResults, setMaxResults] = useState(20);
  const [authorFilter, setAuthorFilter] = useState("");
  const [journalFilter, setJournalFilter] = useState("");

  // Selection + import state — keyed by stable article identity (doi / title /
  // positional fallback) so state survives result-list reordering / filtering.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [importingIds, setImportingIds] = useState<Set<string>>(new Set());
  const [importResults, setImportResults] = useState<Map<string, ImportResult>>(
    new Map(),
  );

  // Expand + translate state (per-article, keyed by stable article identity)
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const [translatingKeys, setTranslatingKeys] = useState<Set<string>>(
    new Set(),
  );
  const [translationResults, setTranslationResults] = useState<
    Map<
      string,
      {
        status: "loading" | "success" | "error";
        translatedText?: string;
        truncated?: boolean;
        error?: string;
      }
    >
  >(new Map());

  // Stable key for an article. Same article (by doi / title) always yields the
  // same key. Positional fallback only when both are missing — rare in practice.
  const getKey = (r: ArticleResult, i: number): string =>
    r.doi || r.title || `idx-${i}`;

  const requestId = useRef(0);
  // 批量导入重入守卫：位置映射（keys[i]↔data[i]）要求单批顺序响应，并发批会错乱
  const importingRef = useRef(false);

  // UX-M23: 1s ticker while a search is in flight (drives the elapsed readout).
  useEffect(() => {
    if (!isSearching) return;
    const started = Date.now();
    setSearchElapsed(0);
    const timer = window.setInterval(() => {
      setSearchElapsed(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isSearching]);

  // Reset windowing whenever a fresh result list lands (UX-M41).
  useEffect(() => {
    setVisibleCount(VISIBLE_STEP);
  }, [results]);

  // Derived: use all sources if none selected
  const activeSources =
    selectedSources.length > 0 ? selectedSources : undefined;

  const handleSearch = useCallback(async () => {
    const trimmed = query.trim();
    if (!trimmed) return;

    const myId = ++requestId.current;
    setIsSearching(true);
    setSearchError(null);
    setSearchPerformed(true);
    // UX-M25: keep previous results visible (greyed out behind a refresh
    // strip) until new data lands — a failed/timed-out search no longer wipes
    // the list. Selection state is only reset when results are actually
    // replaced, so stale results stay fully usable.
    const requestedSources =
      activeSources ?? AVAILABLE_SOURCES.map((s) => s.value);
    setSearchSourceCount(requestedSources.length);

    try {
      const data = await semanticRequest<ArticleResult[]>(
        "literature.search",
        {
          query: trimmed,
          year: yearRange || undefined,
          sources: activeSources,
          maxResults,
          sort: sortBy,
          author: authorFilter || undefined,
          journal: journalFilter || undefined,
        },
        60000,
      );

      if (myId !== requestId.current) return;
      if (data) {
        setResults(data);
        setSelectedIds(new Set());
        setImportResults(new Map());
        setExpandedKeys(new Set());
        setTranslationResults(new Map());
      }
    } catch (e: unknown) {
      if (myId !== requestId.current) return;
      setSearchError(friendlyErrorMessage(toErrorMessage(e)));
    } finally {
      if (myId === requestId.current) setIsSearching(false);
    }
  }, [
    query,
    yearRange,
    activeSources,
    maxResults,
    sortBy,
    authorFilter,
    journalFilter,
  ]);

  const handleClear = useCallback(() => {
    const wasSearching = isSearching;
    requestId.current++;
    setIsSearching(false);
    setQuery("");
    setResults([]);
    setSearchPerformed(false);
    setSearchError(null);
    setSelectedIds(new Set());
    setImportResults(new Map());
    setExpandedKeys(new Set());
    setTranslationResults(new Map());
    setYearRange("");
    setSelectedSources([]);
    setSortBy("relevance");
    setMaxResults(20);
    setAuthorFilter("");
    setJournalFilter("");
    // If a search is in flight, also tell the Bridge to stop iterating
    // sources; otherwise the backend loop keeps running to completion.
    if (wasSearching) {
      semanticRequest("literature.searchCancel", undefined, 5000).catch(
        () => {},
      );
    }
  }, [isSearching]);

  const handleStopSearch = useCallback(async () => {
    // requestId++ must run before setIsSearching (CLAUDE.md: setState before await).
    // It also drops the in-flight response when it eventually resolves.
    requestId.current++;
    setIsSearching(false);
    try {
      await semanticRequest("literature.searchCancel", undefined, 5000);
    } catch {
      /* UI already stopped; cancel failure is non-blocking */
    }
  }, []);

  const toggleSource = useCallback((source: string) => {
    setSelectedSources((prev) =>
      prev.includes(source)
        ? prev.filter((s) => s !== source)
        : [...prev, source],
    );
  }, []);

  const toggleSelect = useCallback((key: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelectedIds(new Set(results.map((a, i) => getKey(a, i))));
  }, [results]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const toggleExpand = useCallback((key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const handleTranslate = useCallback(
    async (article: ArticleResult, key: string) => {
      const text = article.abstract?.trim();
      if (!text) return;

      setTranslatingKeys((prev) => new Set(prev).add(key));
      setTranslationResults((prev) => {
        const next = new Map(prev);
        next.set(key, { status: "loading" });
        return next;
      });

      try {
        const data = await semanticRequest<{
          success: boolean;
          translatedText?: string;
          truncated?: boolean;
          error?: string;
        }>("literature.translate", { text }, 60000);
        if (data?.success && data.translatedText) {
          setTranslationResults((prev) => {
            const next = new Map(prev);
            next.set(key, {
              status: "success",
              translatedText: data.translatedText,
              truncated: data.truncated,
            });
            return next;
          });
        } else {
          setTranslationResults((prev) => {
            const next = new Map(prev);
            next.set(key, {
              status: "error",
              error: data?.error || getString("lit-translate-error"),
            });
            return next;
          });
        }
      } catch (e: unknown) {
        setTranslationResults((prev) => {
          const next = new Map(prev);
          next.set(key, {
            status: "error",
            error: friendlyErrorMessage(toErrorMessage(e)),
          });
          return next;
        });
      } finally {
        setTranslatingKeys((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [],
  );

  const handleImport = useCallback(
    async (article: ArticleResult, key: string) => {
      if (!article.doi) {
        toast.warning(getString("lit-import-no-doi"));
        return;
      }

      setImportingIds((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });

      try {
        const data = await semanticRequest<ImportResult[]>(
          "literature.import",
          {
            identifiers: [article.doi],
          },
          30000,
        );

        const result = data?.[0];
        if (result) {
          setImportResults((prev) => new Map(prev).set(key, result));
          if (result.imported) {
            toast.success(
              getString("lit-import-success", {
                args: { title: (article.title || "").slice(0, 40) },
              }),
            );
          }
        }
      } catch (e: unknown) {
        setImportResults((prev) =>
          new Map(prev).set(key, {
            success: false,
            title: article.title,
            error: friendlyErrorMessage(toErrorMessage(e)),
            imported: false,
          }),
        );
      } finally {
        setImportingIds((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [toast],
  );

  const handleBatchImport = useCallback(async () => {
    if (importingRef.current) return;
    importingRef.current = true;
    // Build key→article pairs for selected articles that have a DOI.
    // Order is preserved so response[i] maps back to keys[i].
    const keyArticlePairs = Array.from(selectedIds)
      .map((k) => {
        const idx = results.findIndex((a, i) => getKey(a, i) === k);
        return idx === -1 ? null : { key: k, article: results[idx] };
      })
      .filter(
        (p): p is { key: string; article: ArticleResult } =>
          p !== null && !!p.article.doi,
      );

    if (keyArticlePairs.length === 0) {
      importingRef.current = false;
      return;
    }

    // 原生 confirm() 在 Hub iframe 内焦点割裂；改用共享 useConfirm（ConfirmDialog）。
    const ok = await confirm({
      message: getString("lit-batch-import-confirm", {
        args: { count: keyArticlePairs.length },
      }),
      confirmLabel: getString("lit-import-btn"),
      cancelLabel: getString("btn-cancel"),
    });
    if (!ok) {
      importingRef.current = false;
      return;
    }

    const dois = keyArticlePairs.map((p) => p.article.doi!);
    const keys = keyArticlePairs.map((p) => p.key);

    setImportingIds(new Set(keys));

    try {
      const data = await semanticRequest<ImportResult[]>(
        "literature.import",
        {
          identifiers: dois,
        },
        60000,
      );

      const resultsMap = new Map(importResults);
      data?.forEach((r: ImportResult, i: number) => {
        if (i < keys.length) {
          resultsMap.set(keys[i], r);
        }
      });
      setImportResults(resultsMap);

      const successCount =
        data?.filter((r: ImportResult) => r.imported).length ?? 0;
      toast.success(
        getString("lit-batch-import-done", {
          args: { count: successCount, total: dois.length },
        }),
      );
    } catch (e: unknown) {
      toast.error(
        getString("lit-batch-import-error", {
          args: { error: friendlyErrorMessage(toErrorMessage(e)) },
        }),
      );
    } finally {
      setImportingIds(new Set());
      importingRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIds, results, importResults, toast]);

  const selectedCount = selectedIds.size;
  const importCount = Array.from(importResults.values()).filter(
    (r) => r.imported,
  ).length;

  // ─── UX-M32: export actions ────────────────────────────────────────────
  const clipboard = useClipboard();

  const handleCopyList = useCallback(async () => {
    const lines = results.map((r, i) => {
      const byline = [r.authors || "—"];
      if (r.year) byline.push(`(${r.year})`);
      const block = [`${i + 1}. ${r.title || "—"}`, `    ${byline.join(" ")}`];
      if (r.doi) block.push(`    DOI: ${r.doi}`);
      return block.join("\n");
    });
    const ok = await clipboard.copy(lines.join("\n"));
    if (ok) toast.success(getString("copy-success"));
    else toast.error(getString("copy-failed"));
  }, [results, clipboard, toast]);

  const handleExportCsv = useCallback(() => {
    if (results.length === 0) return;
    try {
      const header = [
        "Title",
        "Authors",
        "Year",
        "Journal",
        "DOI",
        "Citations",
        "Source",
        "PDF URL",
      ];
      const rows = results.map((r) => [
        r.title,
        r.authors,
        r.year,
        r.journal,
        r.doi,
        r.citationCount,
        r.source,
        r.pdfUrl,
      ]);
      // BOM keeps Excel from mangling CJK titles.
      const csv =
        "\uFEFF" +
        [header, ...rows]
          .map((row) => row.map(csvEscape).join(","))
          .join("\r\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `literature-search-${Date.now()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error(getString("ux3-lit-export-failed"));
    }
  }, [results, toast]);

  return (
    <div className="literature-search-dashboard flex flex-col h-full p-[var(--page-content-padding)] gap-[var(--space-3)] overflow-hidden">
      {/* Search bar */}
      <div className="lit-search-row flex gap-[var(--space-2)] items-center">
        <Input
          className="leadero-form-input lit-search-input flex-1 min-w-0"
          type="text"
          placeholder={getString("lit-search-placeholder")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !isSearching) handleSearch();
          }}
        />
        {isSearching ? (
          <Button variant="outline" size="default" onClick={handleStopSearch}>
            {getString("btn-cancel")}
          </Button>
        ) : (
          <Button
            variant="default"
            size="default"
            disabled={!query.trim()}
            onClick={handleSearch}
          >
            {getString("common-search")}
          </Button>
        )}
        <Button variant="outline" size="default" onClick={handleClear}>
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
              value={yearRange}
              onChange={(e) => setYearRange(e.target.value)}
            />
          </div>
          <div className="lit-filter-group flex flex-col gap-[var(--space-1)]">
            <label className="leadero-form-label">
              {getString("lit-filter-sources")}
            </label>
            <div className="lit-source-chips flex flex-wrap gap-[var(--space-1-5)]">
              {AVAILABLE_SOURCES.map((s) => (
                <Chip
                  key={s.value}
                  selected={selectedSources.includes(s.value)}
                  onClick={() => toggleSource(s.value)}
                >
                  {getString(s.labelKey)}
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
                value={sortBy}
                onChange={setSortBy}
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
                value={maxResults}
                onChange={(v) =>
                  setMaxResults(Math.max(1, Math.min(50, v ?? 20)))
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
                value={authorFilter}
                onChange={(e) => setAuthorFilter(e.target.value)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Error banner */}
      {searchError && (
        <ErrorBanner
          message={searchError}
          onDismiss={() => setSearchError(null)}
          onRetry={handleSearch}
        />
      )}

      {/* Results header + actions */}
      {searchPerformed && results.length > 0 && (
        <div className="lit-results-header flex justify-between items-center py-[var(--space-3)] mt-[var(--space-2)]">
          <span className="lit-results-count flex items-center gap-[var(--space-2)] text-[length:var(--text-sm)] text-[color:var(--fill-secondary)] font-[var(--font-weight-medium)]">
            {getString("lit-results-count", {
              args: { count: results.length },
            })}
            {/* UX-M32: the backend truncates at maxResults (≤50), so there is
                no page 2 to fetch — tell the user this is the cap instead of
                silently dropping the rest. */}
            {results.length >= maxResults && (
              <span className="lit-results-capped text-[length:var(--text-xs)] opacity-80 font-[var(--font-weight-normal)]">
                {getString("ux3-lit-results-capped", {
                  args: { count: results.length },
                })}
              </span>
            )}
          </span>
          <div className="lit-results-actions flex gap-[var(--space-2)] items-center">
            <Button variant="ghost" size="sm" onClick={handleCopyList}>
              {getString("ux3-lit-copy-list")}
            </Button>
            <Button variant="ghost" size="sm" onClick={handleExportCsv}>
              {getString("ux3-lit-export-csv")}
            </Button>
            <Button variant="ghost" size="sm" onClick={selectAll}>
              {getString("lit-select-all")}
            </Button>
            <Button variant="ghost" size="sm" onClick={clearSelection}>
              {getString("lit-clear-selection")}
            </Button>
            <Button
              variant="default"
              size="default"
              disabled={selectedCount === 0 || importingIds.size > 0}
              onClick={handleBatchImport}
            >
              {getString("lit-import-selected", {
                args: { count: selectedCount },
              })}
            </Button>
          </div>
        </div>
      )}

      {/* Import status footer */}
      {importCount > 0 && (
        <div className="lit-import-status text-[length:var(--text-sm)] text-[color:var(--accent-green-dark)] py-[var(--space-1)]">
          {getString("lit-imported-count", { args: { count: importCount } })}
        </div>
      )}

      {/* Search results */}
      {isSearching && results.length === 0 ? (
        <EmptyState
          icon={<Spinner size={16} />}
          busy
          title={getString("ux3-lit-searching", {
            args: { count: searchSourceCount },
          })}
          desc={getString("progress-duration-seconds", {
            args: { seconds: searchElapsed },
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
      ) : results.length === 0 && searchPerformed ? (
        <EmptyState
          icon={<SearchIcon size={ICON.xl} />}
          desc={getString("lit-no-results")}
        />
      ) : results.length > 0 ? (
        <div className="relative flex flex-col flex-1 min-h-0 gap-[var(--space-2)]">
          {/* UX-M25: refresh overlay — previous results stay visible, greyed
              and inert, until the new ones land. */}
          {isSearching && (
            <div className="lit-refresh-strip flex items-center justify-center gap-[var(--space-1-5)] py-[var(--space-1)] px-[var(--space-2)] text-[length:var(--text-xs)] text-[color:var(--fill-secondary)] bg-[var(--hub-bg-elev)] border border-[var(--fill-quarternary)] rounded-[var(--radius-sm)]">
              <Spinner size={12} />
              {getString("ux3-lit-refreshing")}
            </div>
          )}
          <ScrollArea
            className={`lit-results-list leadero-scroll flex flex-col gap-[var(--space-2)] flex-1 pr-[var(--space-1)]${isSearching ? " opacity-50 pointer-events-none" : ""}`}
          >
            {results.slice(0, visibleCount).map((article, index) => {
              const key = getKey(article, index);
              const importResult = importResults.get(key);
              const isImporting = importingIds.has(key);
              const isSelected = selectedIds.has(key);
              const isImported = importResult?.imported;
              const isExpanded = expandedKeys.has(key);
              const isTranslating = translatingKeys.has(key);
              const translation = translationResults.get(key);

              return (
                <div
                  key={key}
                  className={`lit-result-card box-border bg-[var(--hub-bg-elev)] border border-[var(--fill-quinary)] border-l-[3px] border-l-transparent shadow-[var(--shadow-sm)] rounded-[var(--radius-xl)_var(--radius-xl)_var(--radius-md)_var(--radius-md)] px-[var(--space-4)] py-[var(--space-3)] transition-[background-color,border-color,box-shadow,transform] duration-[var(--transition-fast)] hover:bg-[var(--hub-bg-hover)] hover:border-[var(--leadero-brand-light)] hover:shadow-[var(--shadow-md)] hover:-translate-y-px${isSelected ? " bg-[var(--leadero-brand-bg)] !border-l-[var(--leadero-brand)]" : ""}${isImported ? " bg-[var(--accent-green-bg)] !border-l-[var(--accent-green-dark)]" : ""}`}
                >
                  <div className="lit-result-main flex items-start gap-[var(--space-3)]">
                    <Checkbox
                      className={`lit-result-checkbox mt-[var(--space-1)] [accent-color:var(--leadero-brand)] cursor-pointer w-[var(--icon-md)] h-[var(--icon-md)] flex-shrink-0${isImporting || isImported ? " opacity-40 cursor-default" : ""}`}
                      checked={isSelected}
                      onChange={() => toggleSelect(key)}
                      disabled={isImporting || isImported}
                    />
                    <div className="lit-result-content flex-1 min-w-0">
                      <div
                        className={`lit-result-title text-[length:var(--text-base)] font-[var(--font-weight-semibold)] font-[var(--font-display)] text-[color:var(--accent-blue-dark)] leading-[var(--leading-tight)] mb-[var(--space-1)] break-words${article.abstract ? " expandable cursor-pointer flex items-baseline gap-[var(--space-1)] hover:opacity-85" : ""}`}
                        onClick={
                          article.abstract ? () => toggleExpand(key) : undefined
                        }
                        role={article.abstract ? "button" : undefined}
                        tabIndex={article.abstract ? 0 : undefined}
                        onKeyDown={
                          article.abstract
                            ? (e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  toggleExpand(key);
                                }
                              }
                            : undefined
                        }
                      >
                        {article.title}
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
                              {article.jif}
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
                            <span className="lit-tag lit-tag-warning">
                              ⚠ {getString("lit-warning")}
                            </span>
                          )}
                          {article.jcrQuartile && (
                            <span
                              className={`lit-tag lit-tag-jcr lit-tag-q${article.jcrQuartile.slice(1)}`}
                            >
                              {getString(
                                `lit-quartile-jcr-q${article.jcrQuartile.slice(1)}`,
                              )}
                            </span>
                          )}
                          {article.cassQuartile && (
                            <span
                              className={`lit-tag lit-tag-cass cass-${article.cassQuartile}`}
                            >
                              {getString(
                                `lit-quartile-cass-${article.cassQuartile}`,
                              )}
                            </span>
                          )}
                          {article.cassIsTop && (
                            <span className="lit-tag lit-tag-top">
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
                          <div className="lit-abstract-text text-[length:var(--text-sm)] text-[color:var(--fill-secondary)] leading-[var(--leading-normal)] whitespace-pre-wrap break-words">
                            {article.abstract}
                          </div>
                          <div className="lit-abstract-actions mt-[var(--space-2)]">
                            {isTranslating ? (
                              <span className="lit-translating inline-flex items-center gap-[var(--space-1)] text-[length:var(--text-xs)] text-[color:var(--fill-secondary)]">
                                <Spinner size={12} />{" "}
                                {getString("lit-translating")}
                              </span>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="lit-translate-btn bg-transparent border-none text-[color:var(--accent-blue-dark)] text-[length:var(--text-xs)] cursor-pointer py-[var(--space-0-5)] font-[var(--font-sans)] hover:underline"
                                onClick={() => handleTranslate(article, key)}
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
                          <span className="lit-tag lit-tag-pdf">
                            {getString("lit-tag-pdf")}
                          </span>
                        )}
                        {article.isOpenAccess && (
                          <span className="lit-tag lit-tag-oa">
                            {getString("lit-tag-oa")}
                          </span>
                        )}
                        <span className="lit-tag lit-tag-source">
                          {article.source}
                        </span>
                      </div>
                    </div>
                    <div className="lit-result-action flex items-center flex-shrink-0 ml-[var(--space-2)]">
                      {isImported ? (
                        <Badge tone="success">
                          {getString("lit-imported")}
                        </Badge>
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
                          onClick={() => handleImport(article, key)}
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
                </div>
              );
            })}
            {/* UX-M41: windowing — reveal the next slice on demand. */}
            {visibleCount < results.length && (
              <Button
                variant="outline"
                size="sm"
                className="self-center mt-[var(--space-1)]"
                onClick={() => setVisibleCount((v) => v + VISIBLE_STEP)}
              >
                {getString("ux3-lit-load-more-remaining", {
                  args: { count: results.length - visibleCount },
                })}
              </Button>
            )}
          </ScrollArea>
        </div>
      ) : !searchPerformed ? (
        <EmptyState desc={getString("lit-initial-hint")} />
      ) : null}
    </div>
  );
}

export default LiteratureSearchDashboard;
