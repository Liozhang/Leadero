/**
 * LiteratureSearchDashboard — React UI for literature search and import.
 *
 * Search across academic databases, browse results, and import into Zotero.
 *
 * @module react/components/LiteratureSearch/LiteratureSearchDashboard
 */

import React, { useState, useCallback, useRef } from "react";
import { getString, friendlyErrorMessage } from "../../utils/locale";
import { toErrorMessage } from "../../utils/error";
import { Icon } from "../../utils/icons";
import { semanticRequest } from "../../utils/semanticBridge";
import Button from "../ui/Button";
import ErrorBanner from "../ui/ErrorBanner";
import EmptyState from "../ui/EmptyState";
import { useConfirm } from "../ui/ConfirmDialog";
import { Badge } from "../ui/Badge";
import { Chip } from "../ui/Chip";
import { useToast } from "../ui/Toast";
import {
  ArticleResult,
  ImportResult,
  AVAILABLE_SOURCES,
  SORT_OPTIONS,
} from "./types";

export function LiteratureSearchDashboard(): React.ReactElement {
  const confirm = useConfirm();
  const toast = useToast();
  // Search state
  const [query, setQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<ArticleResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchPerformed, setSearchPerformed] = useState(false);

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

  // Derived: use all sources if none selected
  const activeSources =
    selectedSources.length > 0 ? selectedSources : undefined;

  const handleSearch = useCallback(async () => {
    const trimmed = query.trim();
    if (!trimmed) return;

    const myId = ++requestId.current;
    setIsSearching(true);
    setSearchError(null);
    setResults([]);
    setSearchPerformed(true);
    setSelectedIds(new Set());
    setImportResults(new Map());
    setExpandedKeys(new Set());
    setTranslationResults(new Map());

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

  return (
    <div className="literature-search-dashboard">
      {/* Search bar */}
      <div className="lit-search-row">
        <input
          className="leadero-form-input lit-search-input"
          type="text"
          placeholder={getString("lit-search-placeholder")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !isSearching) handleSearch();
          }}
        />
        {isSearching ? (
          <Button variant="outline" size="md" onClick={handleStopSearch}>
            {getString("btn-cancel")}
          </Button>
        ) : (
          <Button
            variant="solid"
            size="md"
            disabled={!query.trim()}
            onClick={handleSearch}
          >
            {getString("common-search")}
          </Button>
        )}
        <Button variant="outline" size="md" onClick={handleClear}>
          {getString("btn-clear")}
        </Button>
      </div>

      {/* Advanced filters toggle */}
      <button
        type="button"
        className="lit-advanced-toggle"
        aria-expanded={showAdvanced}
        onClick={() => setShowAdvanced((v) => !v)}
      >
        {showAdvanced
          ? getString("lit-advanced-hide")
          : getString("lit-advanced-show")}
      </button>

      {showAdvanced && (
        <div className="lit-advanced-filters">
          <div className="lit-filter-group">
            <label className="leadero-form-label">
              {getString("lit-year-range")}
            </label>
            <input
              className="leadero-form-input"
              type="text"
              placeholder="e.g. 2022-2024"
              value={yearRange}
              onChange={(e) => setYearRange(e.target.value)}
            />
          </div>
          <div className="lit-filter-group">
            <label className="leadero-form-label">
              {getString("lit-filter-sources")}
            </label>
            <div className="lit-source-chips">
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
          <div className="lit-filter-row">
            <div className="lit-filter-group">
              <label className="leadero-form-label">
                {getString("lit-sort")}
              </label>
              <select
                className="leadero-form-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {getString(o.labelKey)}
                  </option>
                ))}
              </select>
            </div>
            <div className="lit-filter-group">
              <label className="leadero-form-label">
                {getString("lit-max-results")}
              </label>
              <input
                className="leadero-form-input"
                type="number"
                min={1}
                max={50}
                value={maxResults}
                onChange={(e) =>
                  setMaxResults(
                    Math.max(1, Math.min(50, parseInt(e.target.value) || 20)),
                  )
                }
              />
            </div>
            <div className="lit-filter-group">
              <label className="leadero-form-label">
                {getString("lit-filter-author")}
              </label>
              <input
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
        <div className="lit-results-header">
          <span className="lit-results-count">
            {getString("lit-results-count", {
              args: { count: results.length },
            })}
          </span>
          <div className="lit-results-actions">
            <Button variant="ghost" size="compact" onClick={selectAll}>
              {getString("lit-select-all")}
            </Button>
            <Button variant="ghost" size="compact" onClick={clearSelection}>
              {getString("lit-clear-selection")}
            </Button>
            <Button
              variant="solid"
              size="md"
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
        <div className="lit-import-status">
          {getString("lit-imported-count", { args: { count: importCount } })}
        </div>
      )}

      {/* Search results */}
      {isSearching ? (
        <EmptyState icon={<div className="leadero-spinner" />} busy />
      ) : results.length === 0 && searchPerformed ? (
        <EmptyState desc={getString("lit-no-results")} />
      ) : results.length > 0 ? (
        <div className="lit-results-list leadero-scroll">
          {results.map((article, index) => {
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
                className={`lit-result-card ${isSelected ? "selected" : ""} ${isImported ? "imported" : ""}`}
              >
                <div className="lit-result-main">
                  <input
                    type="checkbox"
                    className="lit-result-checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelect(key)}
                    disabled={isImporting || isImported}
                  />
                  <div className="lit-result-content">
                    <div
                      className={`lit-result-title ${article.abstract ? "expandable" : ""}`}
                      onClick={
                        article.abstract ? () => toggleExpand(key) : undefined
                      } role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }}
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
                      role={article.abstract ? "button" : undefined}
                      tabIndex={article.abstract ? 0 : undefined}
                    >
                      {article.title}
                      {article.abstract && (
                        <span className="lit-expand-icon">
                          {isExpanded ? (
                            <Icon name="chevronDown" size={12} />
                          ) : (
                            <Icon name="chevronRight" size={12} />
                          )}
                        </span>
                      )}
                    </div>
                    <div className="lit-result-authors">
                      {article.authors || "—"}
                    </div>
                    <div className="lit-result-meta">
                      <span className="lit-result-journal">
                        {article.journal || "—"}
                      </span>
                      {article.year && (
                        <span className="lit-result-year">
                          ({article.year})
                        </span>
                      )}
                      {article.jif != null && (
                        <span className="lit-result-if">
                          {getString("lit-if-label")}{" "}
                          <strong>{article.jif}</strong>
                        </span>
                      )}
                      {article.citationCount != null && (
                        <span className="lit-result-citations">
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
                      <div className="lit-result-metrics">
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
                          <span className="lit-result-category">
                            {article.cassCategory}
                          </span>
                        )}
                      </div>
                    )}
                    {article.doi && (
                      <div className="lit-result-doi">
                        DOI:{" "}
                        <a
                          href={`https://doi.org/${article.doi}`}
                          target="_blank"
                          rel="noreferrer"
                          className="lit-result-doi-link"
                        >
                          {article.doi}
                        </a>
                      </div>
                    )}
                    {isExpanded && article.abstract && (
                      <div className="lit-result-abstract">
                        <div className="lit-abstract-label">
                          {getString("lit-abstract-label")}
                        </div>
                        <div className="lit-abstract-text">
                          {article.abstract}
                        </div>
                        <div className="lit-abstract-actions">
                          {isTranslating ? (
                            <span className="lit-translating">
                              <span className="leadero-spinner-sm" />{" "}
                              {getString("lit-translating")}
                            </span>
                          ) : (
                            <button
                              className="lit-translate-btn"
                              onClick={() => handleTranslate(article, key)}
                            >
                              {getString("lit-translate-btn")}
                            </button>
                          )}
                        </div>
                        {translation?.status === "success" && (
                          <div className="lit-translation">
                            <div className="lit-translation-text">
                              {translation.translatedText}
                            </div>
                            {translation.truncated && (
                              <div className="lit-translation-truncated">
                                {getString("lit-translate-truncated")}
                              </div>
                            )}
                          </div>
                        )}
                        {translation?.status === "error" && (
                          <div className="lit-translation-error">
                            {translation.error}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="lit-result-tags">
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
                  <div className="lit-result-action">
                    {isImported ? (
                      <Badge tone="success">{getString("lit-imported")}</Badge>
                    ) : isImporting ? (
                      <Button variant="outline" size="compact" disabled>
                        <span className="leadero-spinner-sm" />
                        {getString("lit-importing")}
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="compact"
                        disabled={!article.doi}
                        onClick={() => handleImport(article, key)}
                      >
                        {getString("lit-import-btn")}
                      </Button>
                    )}
                  </div>
                </div>
                {importResult?.error && (
                  <div className="lit-result-error">{importResult.error}</div>
                )}
              </div>
            );
          })}
        </div>
      ) : !searchPerformed ? (
        <EmptyState desc={getString("lit-initial-hint")} />
      ) : null}
    </div>
  );
}

export default LiteratureSearchDashboard;
