/**
 * useSemanticSearchState — shared state + handlers for semantic search features.
 *
 * Owns the three semantic capabilities (query search / find-similar /
 * duplicate scan) plus index build status, in a single hook so SearchPane
 * (onboarding card / error banner) and UnifiedSearchPanel (mode switcher)
 * observe the same instance.
 *
 * Does NOT own the active mode — UnifiedSearchPanel manages its own
 * `search | similar | duplicates` switch state. The hook only owns the data
 * and async logic each mode drives (bridge requests, race guards, progress
 * notify listeners, watchdog timers).
 *
 * @module react/components/Semantic/useSemanticSearchState
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { getString } from '../../utils/locale';
import { handleUiError } from '../../utils/errorHandler';
import { semanticRequest } from '../../utils/semanticBridge';
import { zoteroNotify } from '@/utils/zoteroNotification';
import {
  SearchResult,
  DuplicateGroup,
  ModelInfo,
} from './types';

export interface SemanticSearchState {
  // --- Search form ---
  searchQuery: string;
  setSearchQuery: (v: string) => void;
  limit: number;
  setLimit: (v: number) => void;
  useFullText: boolean;
  setUseFullText: (v: boolean) => void;
  sectionCategory: string | undefined;
  setSectionCategory: (v: string | undefined) => void;

  // --- Search results ---
  isSearching: boolean;
  searchResults: SearchResult[];
  resultsHeader: string;

  // --- Find similar ---
  isFindingSimilar: boolean;
  similarResults: SearchResult[];

  // --- Error ---
  error: string | null;
  setError: (v: string | null) => void;

  // --- Build index ---
  isBuilding: boolean;
  buildProgress: { current: number; total: number } | null;
  buildResult: string | null;

  // --- Scan duplicates ---
  isScanning: boolean;
  scanProgress: { current: number; total: number } | null;
  duplicateResults: DuplicateGroup[];
  hasScanned: boolean;

  // --- Info ---
  modelInfo: ModelInfo | null;
  indexStatus: { metadataCount: number; chunkCount: number } | null;

  // --- Handlers ---
  handleSearch: (queryOverride?: string) => Promise<void>;
  /** Cancel an in-flight semantic.search. Client-side only (no backend RPC):
   *  bumps the requestId race guard so the pending response is dropped, and
   *  clears the loading flag. Keeps existing query/results intact. */
  handleCancelSearch: () => void;
  handleClear: () => void;
  handleFindSimilar: () => Promise<void>;
  /** Cancel an in-flight semantic.findSimilar (same race-guard pattern). */
  handleCancelFindSimilar: () => void;
  handleScanDuplicates: () => Promise<void>;
  handleBuildIndex: () => Promise<void>;
  handleCancelBuild: () => Promise<void>;
  handleRebuildIndex: () => Promise<void>;
  handleOpenItem: (itemID: number) => void;
}

export function useSemanticSearchState(isActive = true): SemanticSearchState {
  // Search form state
  const [searchQuery, setSearchQuery] = useState('');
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
  // 重入守卫：build/rebuild 是重型 embedding 操作，防止按钮重复点击触发并发构建损坏索引
  const isBuildingRef = useRef(false);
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

  // Race-condition guards for search / findSimilar
  const searchRequestId = useRef(0);
  const similarRequestId = useRef(0);

  // Progress watchdog timestamps
  const buildProgressAt = useRef<number>(Date.now());
  const scanProgressAt = useRef<number>(Date.now());

  // Refresh model info callback
  const refreshModelInfo = useCallback(() => {
    semanticRequest<ModelInfo>('semantic.getModelInfo')
      .then(info => { if (info) setModelInfo(info); })
      .catch(() => {});
  }, []);

  // Refresh index status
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
      isBuildingRef.current = false;
      setBuildProgress(null);
      setBuildResult(getString('semantic-build-done', {
        args: { processed: r.processed, skipped: r.skipped, errors: r.errors },
      }) + (r.failedList ? `\n\nFailed items:\n${r.failedList}` : ''));
      refreshModelInfo();
      refreshIndexStatus();
    });
    const unsubBuildError = bridge.on('semantic.buildError', (r: { error: string }) => {
      setIsBuilding(false);
      isBuildingRef.current = false;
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

  // Watchdog — if build/scan stalls for >5 min, force-clear loading flags.
  // 仅在 isActive 时运行，避免 SearchPane 切走后 30s 定时器空转。
  useEffect(() => {
    if (!isActive) return;
    const WATCHDOG_INTERVAL_MS = 30_000;
    const STALE_THRESHOLD_MS = 5 * 60_000;
    const timer = window.setInterval(() => {
      const now = Date.now();
      if (isBuilding && now - buildProgressAt.current > STALE_THRESHOLD_MS) {
        setIsBuilding(false);
        isBuildingRef.current = false;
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
  }, [isBuilding, isScanning, isActive]);

  // Load model info + index status on mount
  useEffect(() => {
    refreshModelInfo();
    refreshIndexStatus();
  }, [refreshModelInfo, refreshIndexStatus]);

  // queryOverride lets callers fire a search with an explicit query (the Hub
  // merged page shares one input box with the literature engine) without
  // waiting a React render for setSearchQuery to flush into this closure.
  // Non-string args (e.g. a stray onClick event) fall back to state.
  const handleSearch = useCallback(async (queryOverride?: string) => {
    const trimmed = (
      typeof queryOverride === 'string' ? queryOverride : searchQuery
    ).trim();
    if (!trimmed) return;

    const myId = ++searchRequestId.current;

    setIsSearching(true);
    setError(null);
    setSearchResults([]);
    try {
      const results = await semanticRequest<SearchResult[]>('semantic.search', {
        query: trimmed,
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
      setError(handleUiError(e, { silent: true }));
    } finally {
      if (myId === searchRequestId.current) setIsSearching(false);
    }
  }, [searchQuery, limit, useFullText, sectionCategory]);

  // Cancel an in-flight semantic.search. The backend exposes no
  // semantic.searchCancel RPC (only semantic.cancelBuild), so cancellation is
  // purely client-side: bumping the race-guard id makes the pending response a
  // no-op when it resolves (myId !== searchRequestId.current guard above), and
  // clearing isSearching unblocks the UI. Existing query/results are preserved
  // so the user can refine the query and re-run. Mirrors Literature's
  // handleStopSearch minus its backend RPC (which Semantic lacks).
  const handleCancelSearch = useCallback(() => {
    searchRequestId.current++;
    setIsSearching(false);
  }, []);

  const handleClear = useCallback(() => {
    searchRequestId.current++;
    setIsSearching(false);
    setSearchQuery('');
    setSearchResults([]);
    setResultsHeader('');
    setError(null);
  }, []);

  const handleFindSimilar = useCallback(async () => {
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
      setError(handleUiError(e, { silent: true }));
    } finally {
      if (myId === similarRequestId.current) setIsFindingSimilar(false);
    }
  }, []);

  // Cancel an in-flight semantic.findSimilar (same race-guard pattern as
  // handleCancelSearch). No backend RPC; the pending response is dropped via
  // the similarRequestId guard.
  const handleCancelFindSimilar = useCallback(() => {
    similarRequestId.current++;
    setIsFindingSimilar(false);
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
      setError(handleUiError(e, { silent: true }));
    }
  }, []);

  const handleBuildIndex = useCallback(async () => {
    if (isBuildingRef.current) return;
    isBuildingRef.current = true;
    setIsBuilding(true);
    setBuildProgress(null);
    setBuildResult(null);
    setError(null);
    buildProgressAt.current = Date.now();

    try {
      await semanticRequest('semantic.buildIndex');
    } catch (e: unknown) {
      setIsBuilding(false);
      isBuildingRef.current = false;
      setError(handleUiError(e, { silent: true }));
    }
  }, []);

  const handleCancelBuild = useCallback(async () => {
    await semanticRequest('semantic.cancelBuild');
  }, []);

  const handleRebuildIndex = useCallback(async () => {
    if (isBuildingRef.current) return;
    isBuildingRef.current = true;
    setIsBuilding(true);
    setBuildProgress(null);
    setBuildResult(null);
    setError(null);
    buildProgressAt.current = Date.now();

    try {
      await semanticRequest('semantic.rebuildIndex');
    } catch (e: unknown) {
      setIsBuilding(false);
      isBuildingRef.current = false;
      setError(handleUiError(e, { silent: true }));
    }
  }, []);

  const handleOpenItem = useCallback((itemID: number) => {
    semanticRequest('semantic.openItem', { itemID }).catch((e: unknown) => {
      const errMsg = handleUiError(e);
      zoteroNotify(errMsg);
    });
  }, []);

  return {
    searchQuery, setSearchQuery,
    limit, setLimit,
    useFullText, setUseFullText,
    sectionCategory, setSectionCategory,
    isSearching, searchResults, resultsHeader,
    isFindingSimilar, similarResults,
    error, setError,
    isBuilding, buildProgress, buildResult,
    isScanning, scanProgress, duplicateResults, hasScanned,
    modelInfo, indexStatus,
    handleSearch, handleCancelSearch, handleClear, handleFindSimilar,
    handleCancelFindSimilar,
    handleScanDuplicates, handleBuildIndex, handleCancelBuild,
    handleRebuildIndex, handleOpenItem,
  };
}
