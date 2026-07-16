/**
 * SearchPane — Hub 搜索功能区，4 个平级 tab。
 *
 * Tabs: 语义搜索 / 文献搜索 / 查找相似 / 重复检测。
 * 共享状态通过 useSemanticSearchState hook 管理。
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { getString } from '../../utils/locale';
import ErrorBanner from '../ui/ErrorBanner';
import ErrorBoundary from '../ui/ErrorBoundary';
import { SearchTab } from '../Semantic/SearchTab';
import { SimilarTab } from '../Semantic/SimilarTab';
import { DuplicatesTab } from '../Semantic/DuplicatesTab';
import { LiteratureSearchDashboard } from '../LiteratureSearch/LiteratureSearchDashboard';
import { useSemanticSearchState } from '../Semantic/useSemanticSearchState';

type SearchPaneTabId = 'search' | 'literature' | 'similar' | 'duplicates';

const SEARCH_PANE_TABS: { id: SearchPaneTabId; labelKey: string }[] = [
  { id: 'search', labelKey: 'semantic-tab-search' },
  { id: 'literature', labelKey: 'hub-search-mode-literature' },
  { id: 'similar', labelKey: 'semantic-tab-similar' },
  { id: 'duplicates', labelKey: 'semantic-tab-duplicates' },
];

export function SearchPane(): React.ReactElement {
  const [activeTab, setActiveTab] = useState<SearchPaneTabId>('search');
  const s = useSemanticSearchState();

  // keep-alive：子 tab lazy mount + display 切换，避免切换 tab 丢失状态
  // （尤其 LiteratureSearchDashboard 的搜索结果/选中项/导入进度等本地 state）
  const [mounted, setMounted] = useState<Set<SearchPaneTabId>>(() => new Set([activeTab]));
  useEffect(() => {
    setMounted(prev => (prev.has(activeTab) ? prev : new Set(prev).add(activeTab)));
  }, [activeTab]);

  const isSemanticTab = activeTab !== 'literature';

  // Keyboard navigation for sub-tabs with focus-follow
  const searchTabsRef = useRef<HTMLDivElement>(null);
  const handleTabKeyDown = useCallback((e: React.KeyboardEvent) => {
    const ids = SEARCH_PANE_TABS.map(t => t.id);
    const idx = ids.indexOf(activeTab);
    if (idx === -1) return;
    let nextIdx = -1;
    switch (e.key) {
      case 'ArrowRight': nextIdx = (idx + 1) % ids.length; break;
      case 'ArrowLeft':  nextIdx = (idx - 1 + ids.length) % ids.length; break;
      case 'Home':       nextIdx = 0; break;
      case 'End':        nextIdx = ids.length - 1; break;
      default: return;
    }
    e.preventDefault();
    setActiveTab(ids[nextIdx] as SearchPaneTabId);
    requestAnimationFrame(() => {
      const btns = searchTabsRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
      btns?.[nextIdx]?.focus();
    });
  }, [activeTab]);

  // slot: keep-alive wrapper. selfScroll=true for sub-tabs that manage their own
  // scroll skeleton (literature) — clears the default slot padding/overflow.
  const slot = (active: boolean, children: React.ReactNode, selfScroll = false) => (
    <div className={`hub-search-slot${selfScroll ? ' is-self-scroll' : ''}${active ? '' : ' hidden'}`}>{children}</div>
  );

  return (
    <ErrorBoundary>
      <div className="hub-search-pane">
        {/* Flat 4-tab bar — Hub 风格，与顶部 tab / Brain sub-tab 视觉一致 */}
        <div className="hub-search-tabs" role="tablist" aria-label={getString('semantic-tab-search')} ref={searchTabsRef} onKeyDown={handleTabKeyDown}>
          {SEARCH_PANE_TABS.map(t => (
            <button
              key={t.id}
              type="button"
              className={`hub-search-tab${activeTab === t.id ? ' active' : ''}`}
              onClick={() => setActiveTab(t.id)}
              role="tab"
              aria-selected={activeTab === t.id}
              tabIndex={activeTab === t.id ? 0 : -1}
            >
              {getString(t.labelKey)}
            </button>
          ))}
        </div>

        {/* Error banner — only for semantic tabs */}
        {isSemanticTab && s.error && (
          <ErrorBanner message={s.error} onDismiss={() => s.setError(null)} />
        )}

        {/* Onboarding card — only for semantic tabs when index is empty */}
        {isSemanticTab
          && s.indexStatus
          && s.indexStatus.metadataCount === 0
          && s.indexStatus.chunkCount === 0
          && !s.isBuilding
          && !s.isScanning && (
          <div className="semantic-onboarding-card">
            <div className="semantic-onboarding-title">
              {getString('semantic-onboarding-title')}
            </div>
            <div className="semantic-onboarding-desc">
              {getString('semantic-onboarding-desc')}
            </div>
          </div>
        )}

        {/* Tab content — keep-alive（lazy mount + display 切换）保留各 tab 状态 */}
        {mounted.has('search') && slot(activeTab === 'search', (
          <SearchTab
            searchQuery={s.searchQuery}
            onSearchQueryChange={s.setSearchQuery}
            onSearchSubmit={s.handleSearch}
            onClear={s.handleClear}
            limit={s.limit}
            onLimitChange={s.setLimit}
            useFullText={s.useFullText}
            onUseFullTextChange={s.setUseFullText}
            sectionCategory={s.sectionCategory}
            onSectionCategoryChange={s.setSectionCategory}
            isSearching={s.isSearching}
            searchResults={s.searchResults}
            resultsHeader={s.resultsHeader}
            isBuilding={s.isBuilding}
            buildProgress={s.buildProgress}
            buildResult={s.buildResult}
            onBuildIndex={s.handleBuildIndex}
            onCancelBuild={s.handleCancelBuild}
            onRebuildIndex={s.handleRebuildIndex}
            modelInfo={s.modelInfo}
            onOpenItem={s.handleOpenItem}
          />
        ))}
        {mounted.has('literature') && slot(activeTab === 'literature', <LiteratureSearchDashboard />, true)}
        {mounted.has('similar') && slot(activeTab === 'similar', (
          <SimilarTab
            results={s.similarResults}
            isSearching={s.isFindingSimilar}
            onFindSimilar={s.handleFindSimilar}
            onOpenItem={s.handleOpenItem}
          />
        ))}
        {mounted.has('duplicates') && slot(activeTab === 'duplicates', (
          <DuplicatesTab
            duplicateResults={s.duplicateResults}
            isScanning={s.isScanning}
            scanProgress={s.scanProgress}
            hasScanned={s.hasScanned}
            onScanStart={s.handleScanDuplicates}
            onOpenItem={s.handleOpenItem}
          />
        ))}
      </div>
    </ErrorBoundary>
  );
}
