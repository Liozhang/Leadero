/**
 * useLiteratureSearch — stateful core of the literature (external databases)
 * search, extracted from LiteratureSearchDashboard so the Hub merged search
 * page can drive it alongside the semantic engine.
 *
 * Owns: search request lifecycle (race-guard + cancel + elapsed ticker),
 * filters (sources / year / sort / max / author), selection & import maps
 * (keyed by stable article identity), per-article expand + translate state,
 * and the UX-M32 export actions (copy list / CSV). Purely presentational
 * concerns stay in the components.
 *
 * @module react/components/LiteratureSearch/useLiteratureSearch
 */

import { useState, useCallback, useRef, useEffect } from "react";
import { getString, friendlyErrorMessage } from "../../utils/locale";
import { toErrorMessage } from "../../utils/error";
import { semanticRequest } from "../../utils/semanticBridge";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import {
  ArticleResult,
  ImportResult,
  AVAILABLE_SOURCES,
} from "./types";
import { useClipboard } from "@/hooks/useClipboard";

/** UX-M41: windowing page size for the results list (module const: stable dep). */
export const VISIBLE_STEP = 30;

/** Stable key for an article (doi / title / positional fallback). Same article
 *  always yields the same key, so selection/import/expand state survives
 *  result-list reordering / filtering. */
export const getArticleKey = (r: ArticleResult, i: number): string =>
  r.doi || r.title || `idx-${i}`;

/** UX-M32: RFC-4180 escaping for CSV cell values. */
const csvEscape = (v: unknown): string => {
  const s = v == null ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function useLiteratureSearch() {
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
    } catch (e) {
      Zotero.debug("[Leadero] " + e);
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
    setSelectedIds(new Set(results.map((a, i) => getArticleKey(a, i))));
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
        const idx = results.findIndex((a, i) => getArticleKey(a, i) === k);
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
    } catch (e) {
      Zotero.debug("[Leadero] " + e);
      toast.error(getString("ux3-lit-export-failed"));
    }
  }, [results, toast]);

  return {
    // query
    query,
    setQuery,
    // search lifecycle
    isSearching,
    searchError,
    setSearchError,
    searchPerformed,
    searchElapsed,
    searchSourceCount,
    handleSearch,
    handleStopSearch,
    handleClear,
    // filters
    yearRange,
    setYearRange,
    selectedSources,
    setSelectedSources,
    toggleSource,
    sortBy,
    setSortBy,
    maxResults,
    setMaxResults,
    authorFilter,
    setAuthorFilter,
    journalFilter,
    setJournalFilter,
    // results
    results,
    visibleCount,
    setVisibleCount,
    // selection + import
    selectedIds,
    selectedCount,
    importCount,
    importingIds,
    importResults,
    toggleSelect,
    selectAll,
    clearSelection,
    handleImport,
    handleBatchImport,
    // expand + translate
    expandedKeys,
    toggleExpand,
    translatingKeys,
    translationResults,
    handleTranslate,
    // export
    handleCopyList,
    handleExportCsv,
  };
}

export type LiteratureSearchState = ReturnType<typeof useLiteratureSearch>;
