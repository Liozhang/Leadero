/**
 * SemanticDashboard — React UI for Semantic Search.
 *
 * Three tabs: Search, Similar Items, Duplicates.
 * Replaces SemanticSearchPanel.ts (862-line XUL DOM panel).
 * Uses shared components (Button, EmptyState, ErrorBanner, Spinner).
 *
 * @module react/components/Semantic/SemanticDashboard
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { getString, friendlyErrorMessage } from '../../utils/locale';
import { semanticRequest } from '../../utils/semanticBridge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import ErrorBanner from '../ui/ErrorBanner';

type TabId = 'search' | 'similar' | 'duplicates';

interface SearchResult {
  itemID: number;
  similarity: number;
  title?: string;
  type?: string;
}

interface DuplicateGroup {
  itemID: number;
  duplicateIDs: number[];
}

interface ModelInfo {
  name: string;
  dimension: number;
  hasStaleChunks: boolean;
}

/** Similarity color thresholds matching the old XUL panel */
function getSimilarityColor(similarity: number): string {
  if (similarity >= 0.9) return 'var(--accent-green, #39bf68)';
  if (similarity >= 0.8) return 'var(--accent-teal, #59adc4)';
  if (similarity >= 0.7) return 'var(--accent-yellow, #faa700)';
  if (similarity >= 0.6) return 'var(--accent-orange, #ff794c)';
  return 'var(--accent-red, #db2c3a)';
}

export function SemanticDashboard(): React.ReactElement {
  const [activeTab, setActiveTab] = useState<TabId>('search');
  const [searchQuery, setSearchQuery] = useState('');
  const [threshold, setThreshold] = useState(75);
  const [limit, setLimit] = useState(10);
  const [useFullText, setUseFullText] = useState(false);
  const [sectionCategory, setSectionCategory] = useState<string | undefined>(undefined);

  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [resultsHeader, setResultsHeader] = useState('');

  const [error, setError] = useState<string | null>(null);

  // Build index state
  const [isBuilding, setIsBuilding] = useState(false);
  const [buildProgress, setBuildProgress] = useState<{ current: number; total: number } | null>(null);
  const [buildResult, setBuildResult] = useState<string | null>(null);

  // Scan duplicates state
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<{ current: number; total: number } | null>(null);
  const [duplicateResults, setDuplicateResults] = useState<DuplicateGroup[]>([]);

  // Model info
  const [modelInfo, setModelInfo] = useState<ModelInfo | null>(null);

  // Listen for fire-and-forget notifications
  useEffect(() => {
    const bridge = (window as any).__bridge;
    if (!bridge) return;

    const unsubProgress = bridge.on('semantic.buildProgress', (p: { current: number; total: number }) => {
      setBuildProgress(p);
    });
    const unsubComplete = bridge.on('semantic.buildComplete', (r: {
      processed: number; skipped: number; errors: number; failedList?: string;
    }) => {
      setIsBuilding(false);
      setBuildProgress(null);
      setBuildResult(getString('semantic-build-done', {
        args: { processed: r.processed, skipped: r.skipped, errors: r.errors },
      }) + (r.failedList ? `\n\nFailed items:\n${r.failedList}` : ''));
    });
    const unsubBuildError = bridge.on('semantic.buildError', (r: { error: string }) => {
      setIsBuilding(false);
      setBuildProgress(null);
      setBuildResult(getString('semantic-build-failed', { args: { error: r.error.slice(0, 200) } }));
    });

    const unsubScanProgress = bridge.on('semantic.scanProgress', (p: { current: number; total: number }) => {
      setScanProgress(p);
    });
    const unsubScanComplete = bridge.on('semantic.scanComplete', (r: { results: DuplicateGroup[] }) => {
      setIsScanning(false);
      setScanProgress(null);
      setDuplicateResults(r.results);
    });
    const unsubScanError = bridge.on('semantic.scanError', (r: { error: string }) => {
      setIsScanning(false);
      setScanProgress(null);
      setError(getString('semantic-scan-failed', { args: { error: r.error } }));
    });

    return () => {
      unsubProgress();
      unsubComplete();
      unsubBuildError();
      unsubScanProgress();
      unsubScanComplete();
      unsubScanError();
    };
  }, []);

  // Load model info on mount
  useEffect(() => {
    semanticRequest<ModelInfo>('semantic.getModelInfo')
      .then(info => { if (info) setModelInfo(info); })
      .catch(() => {});
  }, []);

  const handleSearch = useCallback(async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;

    setIsSearching(true);
    setError(null);
    setSearchResults([]);
    try {
      const results = await semanticRequest<SearchResult[]>('semantic.search', {
        query: trimmed,
        threshold: threshold / 100,
        limit,
        fulltext: useFullText,
        sectionCategory: useFullText ? sectionCategory : undefined,
      }, 30000);
      if (results) {
        setSearchResults(results);
        setResultsHeader(getString('semantic-results-count', { args: { count: results.length } }));
      }
    } catch (e: unknown) {
      setError(friendlyErrorMessage(e instanceof Error ? e.message : String(e)));
    } finally {
      setIsSearching(false);
    }
  }, [searchQuery, threshold, limit, useFullText, sectionCategory]);

  const handleClear = useCallback(() => {
    setSearchQuery('');
    setSearchResults([]);
    setResultsHeader('');
    setError(null);
  }, []);

  const handleFindSimilar = useCallback(async () => {
    setError(null);
    setSearchResults([]);
    setResultsHeader(getString('semantic-results-header-similar'));
    try {
      const results = await semanticRequest<SearchResult[]>('semantic.findSimilar', {
        threshold: 0.80,
        limit: 10,
      }, 30000);
      if (results) setSearchResults(results);
    } catch (e: unknown) {
      setError(friendlyErrorMessage(e instanceof Error ? e.message : String(e)));
    }
  }, []);

  const handleScanDuplicates = useCallback(async () => {
    setIsScanning(true);
    setError(null);
    setDuplicateResults([]);
    setScanProgress(null);

    try {
      await semanticRequest('semantic.scanDuplicates', { threshold: 0.90 });
    } catch (e: unknown) {
      setIsScanning(false);
      setError(friendlyErrorMessage(e instanceof Error ? e.message : String(e)));
    }
  }, []);

  const handleBuildIndex = useCallback(async () => {
    setIsBuilding(true);
    setBuildProgress(null);
    setBuildResult(null);
    setError(null);

    try {
      await semanticRequest('semantic.buildIndex');
    } catch (e: unknown) {
      setIsBuilding(false);
      setError(friendlyErrorMessage(e instanceof Error ? e.message : String(e)));
    }
  }, []);

  const handleCancelBuild = useCallback(async () => {
    await semanticRequest('semantic.cancelBuild');
  }, []);

  const handleRebuildIndex = useCallback(async () => {
    setIsBuilding(true);
    setBuildProgress(null);
    setBuildResult(null);
    setError(null);

    try {
      await semanticRequest('semantic.rebuildIndex');
    } catch (e: unknown) {
      setIsBuilding(false);
      setError(friendlyErrorMessage(e instanceof Error ? e.message : String(e)));
    }
  }, []);

  const handleOpenItem = useCallback((itemID: number) => {
    semanticRequest('semantic.openItem', { itemID }).catch(() => {});
  }, []);

  const thresholdDisplay = (threshold / 100).toFixed(2);

  const tabOptions: { id: TabId; labelKey: string }[] = useMemo(() => [
    { id: 'search', labelKey: 'semantic-tab-search' },
    { id: 'similar', labelKey: 'semantic-tab-similar' },
    { id: 'duplicates', labelKey: 'semantic-tab-duplicates' },
  ], []);

  const sectionOptions = useMemo(() => [
    { value: undefined, labelKey: 'semantic-section-any' },
    { value: 'introduction', labelKey: 'semantic-section-intro' },
    { value: 'method', labelKey: 'semantic-section-method' },
    { value: 'results', labelKey: 'semantic-section-results' },
    { value: 'discussion', labelKey: 'semantic-section-discussion' },
    { value: 'conclusion', labelKey: 'semantic-section-conclusion' },
  ], []);

  return (
    <div className="semantic-dashboard">
      {/* Tab bar */}
      <div className="semantic-tabs" role="tablist" aria-label={getString('semantic-tab-search')}>
        {tabOptions.map(t => (
          <Button
            key={t.id}
            variant="outline"
            size="md"
            className={`semantic-tab ${activeTab === t.id ? 'active' : ''}`}
            onClick={() => setActiveTab(t.id)}
            role="tab"
            aria-selected={activeTab === t.id}
          >
            {getString(t.labelKey)}
          </Button>
        ))}
      </div>

      {/* Error banner */}
      {error && (
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
      )}

      {/* Search tab */}
      {activeTab === 'search' && (
        <div className="semantic-search-section">
          <div className="semantic-search-row">
            <input
              className="leadero-form-input semantic-search-input"
              type="text"
              placeholder={getString('semantic-placeholder')}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !isSearching) handleSearch();
              }}
              autoFocus
            />
            <Button
              variant="solid"
              size="md"
              disabled={isSearching || !searchQuery.trim()}
              onClick={handleSearch}
            >
              {isSearching ? getString('semantic-searching') : getString('semantic-btn-search')}
            </Button>
            <Button
              variant="outline"
              size="md"
              onClick={handleClear}
            >
              {getString('semantic-btn-clear')}
            </Button>
          </div>

          <div className="semantic-options-row">
            <span className="leadero-form-label">{getString('semantic-threshold-label')}</span>
            <input
              type="range"
              min="50"
              max="95"
              value={threshold}
              onChange={e => setThreshold(Number(e.target.value))}
              className="semantic-threshold-slider"
            />
            <span className="semantic-threshold-value">{thresholdDisplay}</span>

            <span className="leadero-form-label semantic-options-spacer">{getString('semantic-limit-label')}</span>
            <input
              className="leadero-form-input semantic-limit-input"
              type="number"
              min="1"
              max="100"
              value={limit}
              onChange={e => setLimit(Math.max(1, parseInt(e.target.value) || 10))}
            />
          </div>

          <div className="semantic-scope-row">
            <label className="semantic-scope-label">
              <input
                type="checkbox"
                checked={useFullText}
                onChange={e => setUseFullText(e.target.checked)}
              />
              {getString('semantic-scope-fulltext')}
            </label>
            {useFullText && (
              <select
                className="leadero-form-input semantic-section-select"
                value={sectionCategory ?? ''}
                onChange={e => setSectionCategory(e.target.value || undefined)}
              >
                {sectionOptions.map(o => (
                  <option key={o.value ?? 'any'} value={o.value ?? ''}>
                    {getString(o.labelKey)}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Build index controls */}
          <div className="semantic-build-row">
            <Button
              variant="outline"
              size="md"
              disabled={isBuilding}
              onClick={handleBuildIndex}
            >
              {getString('semantic-build-index')}
            </Button>
            {buildProgress && (
              <span className="semantic-build-progress">
                {getString('semantic-building', { args: buildProgress })}
              </span>
            )}
            {isBuilding && (
              <Button
                variant="outline"
                size="md"
                onClick={handleCancelBuild}
              >
                {getString('semantic-build-cancel')}
              </Button>
            )}
          </div>

          {/* Model stale warning */}
          {modelInfo?.hasStaleChunks && (
            <div className="semantic-model-warning">
              <span>{getString('semantic-model-changed-warning')}</span>
              <Button variant="outline" size="md" onClick={handleRebuildIndex}>
                {getString('semantic-rebuild')}
              </Button>
            </div>
          )}

          {/* Build result */}
          {buildResult && (
            <div className="semantic-build-result">
              <pre>{buildResult}</pre>
            </div>
          )}

          {/* Search results */}
          {resultsHeader && (
            <div className="semantic-results-header">{resultsHeader}</div>
          )}

          {isSearching ? (
            <EmptyState icon={<div className="leadero-spinner" />} />
          ) : searchResults.length === 0 && !resultsHeader ? (
            <div className="semantic-empty">
              <div className="leadero-empty-desc">{getString('semantic-empty-hint')}</div>
            </div>
          ) : searchResults.length === 0 && resultsHeader ? (
            <div className="semantic-empty">
              <div className="leadero-empty-desc">{getString('semantic-no-results')}</div>
            </div>
          ) : (
            <div className="semantic-results-list">
              {searchResults.map(r => (
                <div
                  key={r.itemID}
                  className="semantic-result-item"
                  onClick={() => handleOpenItem(r.itemID)}
                >
                  <span className="semantic-result-title">{r.title || `Item ${r.itemID}`}</span>
                  {r.type && <span className="semantic-result-type">{r.type}</span>}
                  <span
                    className="semantic-result-similarity"
                    style={{ color: getSimilarityColor(r.similarity) }}
                  >
                    {(r.similarity * 100).toFixed(0)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Similar tab */}
      {activeTab === 'similar' && (
        <div className="semantic-similar-section">
          <div className="semantic-results-header">{getString('semantic-results-header-similar')}</div>

          <Button
            variant="solid"
            size="md"
            onClick={handleFindSimilar}
          >
            {getString('semantic-btn-search')}
          </Button>

          {isSearching ? (
            <EmptyState icon={<div className="leadero-spinner" />} />
          ) : searchResults.length === 0 ? (
            <div className="semantic-empty">
              <div className="leadero-empty-desc">{getString('semantic-empty-hint')}</div>
            </div>
          ) : (
            <div className="semantic-results-list">
              {searchResults.map(r => (
                <div
                  key={r.itemID}
                  className="semantic-result-item"
                  onClick={() => handleOpenItem(r.itemID)}
                >
                  <span className="semantic-result-title">{r.title || `Item ${r.itemID}`}</span>
                  {r.type && <span className="semantic-result-type">{r.type}</span>}
                  <span
                    className="semantic-result-similarity"
                    style={{ color: getSimilarityColor(r.similarity) }}
                  >
                    {(r.similarity * 100).toFixed(0)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Duplicates tab */}
      {activeTab === 'duplicates' && (
        <div className="semantic-duplicates-section">
          <div className="semantic-results-header">{getString('semantic-results-header-duplicates')}</div>

          {!isScanning && duplicateResults.length === 0 && !scanProgress && (
            <>
              <div className="semantic-empty">
                <div className="leadero-empty-desc">{getString('semantic-scan-desc')}</div>
              </div>
              <Button variant="solid" size="md" onClick={handleScanDuplicates}>
                {getString('semantic-scan-btn')}
              </Button>
            </>
          )}

          {isScanning && scanProgress && (
            <div className="semantic-scan-progress">
              <div className="leadero-spinner" />
              <span>
                {getString('semantic-scanning', {
                  args: {
                    current: scanProgress.current,
                    total: scanProgress.total,
                    percent: ((scanProgress.current / scanProgress.total) * 100).toFixed(0),
                  },
                })}
              </span>
            </div>
          )}

          {!isScanning && duplicateResults.length === 0 && scanProgress && (
            <div className="semantic-empty">
              <div className="leadero-empty-desc">{getString('semantic-no-duplicates')}</div>
            </div>
          )}

          {!isScanning && duplicateResults.length > 0 && (
            <div className="semantic-duplicate-list">
              <div className="semantic-duplicate-count">
                {getString('semantic-duplicate-groups', { args: { count: duplicateResults.length } })}
              </div>
              {duplicateResults.map(group => (
                <div key={group.itemID} className="semantic-duplicate-group">
                  <span className="semantic-duplicate-main">
                    {getString('semantic-duplicate-item', {
                      args: { title: `Item ${group.itemID}`, count: group.duplicateIDs.length },
                    })}
                  </span>
                  <span className="semantic-duplicate-ids">
                    IDs: {group.itemID}, {group.duplicateIDs.join(', ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
