/**
 * SemanticDashboard — React UI for Semantic Search.
 *
 * Three tabs: Search, Similar Items, Duplicates.
 * Replaces SemanticSearchPanel.ts (862-line XUL DOM panel).
 * Uses shared components (Button, EmptyState, ErrorBanner, Spinner).
 *
 * This module owns all state and event subscriptions; each tab is a pure
 * presentational child component (see SearchTab, SimilarTab, DuplicatesTab).
 *
 * @module react/components/Semantic/SemanticDashboard
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { getString, friendlyErrorMessage } from '../../utils/locale';
import { semanticRequest } from '../../utils/semanticBridge';
import Button from '../ui/Button';
import ErrorBanner from '../ui/ErrorBanner';
import ErrorBoundary from '../ui/ErrorBoundary';
import { SearchTab } from './SearchTab';
import { SimilarTab } from './SimilarTab';
import { DuplicatesTab } from './DuplicatesTab';
import {
  TabId,
  SearchResult,
  DuplicateGroup,
  ModelInfo,
  TAB_OPTIONS,
} from './types';

export function SemanticDashboard(): React.ReactElement {
  const [activeTab, setActiveTab] = useState<TabId>('search');
  const [searchQuery, setSearchQuery] = useState('');
  const [threshold, setThreshold] = useState(75);
  const [limit, setLimit] = useState(10);
  const [useFullText, setUseFullText] = useState(false);
  const [sectionCategory, setSectionCategory] = useState<string | undefined>(undefined);

  const [isSearching, setIsSearching] = useState(false);
  const [isFindingSimilar, setIsFindingSimilar] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [similarResults, setSimilarResults] = useState<SearchResult[]>([]);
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
  const [hasScanned, setHasScanned] = useState(false);

  // Model info
  const [modelInfo, setModelInfo] = useState<ModelInfo | null>(null);

  // Index status — distinguishes "library not indexed" (show onboarding card)
  // from "indexed but no matches" (show normal empty hint). null = not loaded yet.
  const [indexStatus, setIndexStatus] = useState<{ metadataCount: number; chunkCount: number } | null>(null);

  // Race-condition guards for search / findSimilar (BUG-2)
  const searchRequestId = useRef(0);
  const similarRequestId = useRef(0);

  // Progress watchdog timestamps (BUG-4)
  const buildProgressAt = useRef<number>(Date.now());
  const scanProgressAt = useRef<number>(Date.now());

  // Refresh model info callback (DATA-1)
  const refreshModelInfo = useCallback(() => {
    semanticRequest<ModelInfo>('semantic.getModelInfo')
      .then(info => { if (info) setModelInfo(info); })
      .catch(() => {});
  }, []);

  // Refresh index status — called on mount and after build/scan completes so
  // the onboarding card appears/disappears correctly.
  const refreshIndexStatus = useCallback(() => {
    semanticRequest<{ metadataCount: number; chunkCount: number }>('semantic.getIndexStatus')
      .then(status => { if (status) setIndexStatus(status); })
      .catch(() => {});
  }, []);

  // Listen for fire-and-forget notifications
  useEffect(() => {
    const bridge = (window as any).__bridge;
    if (!bridge) return;

    const unsubProgress = bridge.on('semantic.buildProgress', (p: { current: number; total: number }) => {
      setBuildProgress(p);
      buildProgressAt.current = Date.now();
    });
    const unsubComplete = bridge.on('semantic.buildComplete', (r: {
      processed: number; skipped: number; errors: number; failedList?: string;
    }) => {
      setIsBuilding(false);
      setBuildProgress(null);
      setBuildResult(getString('semantic-build-done', {
        args: { processed: r.processed, skipped: r.skipped, errors: r.errors },
      }) + (r.failedList ? `\n\nFailed items:\n${r.failedList}` : ''));
      // DATA-1: refresh model info to pick up new chunks / dimension changes
      refreshModelInfo();
      // Refresh index counts so the onboarding card hides once chunks exist.
      refreshIndexStatus();
    });
    const unsubBuildError = bridge.on('semantic.buildError', (r: { error: string }) => {
      setIsBuilding(false);
      setBuildProgress(null);
      setBuildResult(getString('semantic-build-failed', { args: { error: r.error.slice(0, 200) } }));
    });

    const unsubScanProgress = bridge.on('semantic.scanProgress', (p: { current: number; total: number }) => {
      setScanProgress(p);
      scanProgressAt.current = Date.now();
    });
    const unsubScanComplete = bridge.on('semantic.scanComplete', (r: { results: DuplicateGroup[] }) => {
      setIsScanning(false);
      setScanProgress(null);
      setDuplicateResults(r.results);
      setHasScanned(true);
    });
    const unsubScanError = bridge.on('semantic.scanError', (r: { error: string }) => {
      setIsScanning(false);
      setScanProgress(null);
      // Do NOT setHasScanned(true) on error — doing so makes DuplicatesTab fall
      // through to the "No duplicates found!" branch, masking the real failure.
      // The error is surfaced via the ErrorBanner above; leaving hasScanned=false
      // keeps the scan button visible so the user can retry.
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
  }, [refreshModelInfo, refreshIndexStatus]);

  // BUG-4: watchdog — if build/scan stalls for >5 min, force-clear loading flags
  useEffect(() => {
    const WATCHDOG_INTERVAL_MS = 30_000;
    const STALE_THRESHOLD_MS = 5 * 60_000;
    const timer = window.setInterval(() => {
      const now = Date.now();
      if (isBuilding && now - buildProgressAt.current > STALE_THRESHOLD_MS) {
        setIsBuilding(false);
        setBuildProgress(null);
        setError(getString('semantic-build-failed', { args: { error: 'watchdog timeout' } }));
      }
      if (isScanning && now - scanProgressAt.current > STALE_THRESHOLD_MS) {
        setIsScanning(false);
        setScanProgress(null);
        setError(getString('semantic-scan-failed', { args: { error: 'watchdog timeout' } }));
      }
    }, WATCHDOG_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isBuilding, isScanning]);

  // Load model info + index status on mount
  useEffect(() => {
    refreshModelInfo();
    refreshIndexStatus();
  }, [refreshModelInfo, refreshIndexStatus]);

  const handleSearch = useCallback(async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;

    // BUG-2: race guard — only the latest request may commit results
    const myId = ++searchRequestId.current;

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
      if (myId !== searchRequestId.current) return;
      if (results) {
        setSearchResults(results);
        setResultsHeader(getString('semantic-results-count', { args: { count: results.length } }));
      }
    } catch (e: unknown) {
      if (myId !== searchRequestId.current) return;
      setError(friendlyErrorMessage(e instanceof Error ? e.message : String(e)));
    } finally {
      if (myId === searchRequestId.current) setIsSearching(false);
    }
  }, [searchQuery, threshold, limit, useFullText, sectionCategory]);

  const handleClear = useCallback(() => {
    searchRequestId.current++;
    setIsSearching(false);
    setSearchQuery('');
    setSearchResults([]);
    setResultsHeader('');
    setError(null);
  }, []);

  const handleFindSimilar = useCallback(async () => {
    // BUG-2: race guard
    const myId = ++similarRequestId.current;

    setError(null);
    setSimilarResults([]);
    setIsFindingSimilar(true);
    try {
      const results = await semanticRequest<SearchResult[]>('semantic.findSimilar', {
        threshold: 0.80,
        limit: 10,
      }, 30000);
      if (myId !== similarRequestId.current) return;
      if (results) setSimilarResults(results);
    } catch (e: unknown) {
      if (myId !== similarRequestId.current) return;
      setError(friendlyErrorMessage(e instanceof Error ? e.message : String(e)));
    } finally {
      if (myId === similarRequestId.current) setIsFindingSimilar(false);
    }
  }, []);

  const handleScanDuplicates = useCallback(async () => {
    setIsScanning(true);
    setError(null);
    setDuplicateResults([]);
    setScanProgress(null);
    setHasScanned(false);
    scanProgressAt.current = Date.now();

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
    buildProgressAt.current = Date.now();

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
    buildProgressAt.current = Date.now();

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

  return (
    <ErrorBoundary>
      <div className="semantic-dashboard">
        {/* Tab bar */}
        <div className="semantic-tabs" role="tablist" aria-label={getString('semantic-tab-search')}>
          {TAB_OPTIONS.map(t => (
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

        {/* Onboarding card — only when both indexes are empty and nothing is
            in flight. Helps users understand they need to build an index before
            search/similar/duplicates can return anything meaningful. */}
        {indexStatus
          && indexStatus.metadataCount === 0
          && indexStatus.chunkCount === 0
          && !isBuilding
          && !isScanning && (
          <div className="semantic-onboarding-card">
            <div className="semantic-onboarding-title">
              {getString('semantic-onboarding-title')}
            </div>
            <div className="semantic-onboarding-desc">
              {getString('semantic-onboarding-desc')}
            </div>
          </div>
        )}

        {/* Search tab */}
        {activeTab === 'search' && (
          <SearchTab
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            onSearchSubmit={handleSearch}
            onClear={handleClear}
            threshold={threshold}
            onThresholdChange={setThreshold}
            limit={limit}
            onLimitChange={setLimit}
            useFullText={useFullText}
            onUseFullTextChange={setUseFullText}
            sectionCategory={sectionCategory}
            onSectionCategoryChange={setSectionCategory}
            isSearching={isSearching}
            searchResults={searchResults}
            resultsHeader={resultsHeader}
            isBuilding={isBuilding}
            buildProgress={buildProgress}
            buildResult={buildResult}
            onBuildIndex={handleBuildIndex}
            onCancelBuild={handleCancelBuild}
            onRebuildIndex={handleRebuildIndex}
            modelInfo={modelInfo}
            onOpenItem={handleOpenItem}
          />
        )}

        {/* Similar tab */}
        {activeTab === 'similar' && (
          <SimilarTab
            results={similarResults}
            isSearching={isFindingSimilar}
            onFindSimilar={handleFindSimilar}
            onOpenItem={handleOpenItem}
          />
        )}

        {/* Duplicates tab */}
        {activeTab === 'duplicates' && (
          <DuplicatesTab
            duplicateResults={duplicateResults}
            isScanning={isScanning}
            scanProgress={scanProgress}
            hasScanned={hasScanned}
            onScanStart={handleScanDuplicates}
            onOpenItem={handleOpenItem}
          />
        )}
      </div>
    </ErrorBoundary>
  );
}

export default SemanticDashboard;
