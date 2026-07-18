/**
 * SearchPane — Hub 搜索功能区，4 个平级 tab。
 *
 * Tabs: 语义搜索 / 文献搜索 / 查找相似 / 重复检测。
 * 共享状态通过 useSemanticSearchState hook 管理。
 */
import React, { useState, useEffect } from 'react';
import { getString } from '../../utils/locale';
import ErrorBanner from '../ui/ErrorBanner';
import ErrorBoundary from '../ui/ErrorBoundary';
import { TabBar } from '../ui/Tab';
import { SearchTab } from '../Semantic/SearchTab';
import { SimilarTab } from '../Semantic/SimilarTab';
import { DuplicatesTab } from '../Semantic/DuplicatesTab';
import { LiteratureSearchDashboard } from '../LiteratureSearch/LiteratureSearchDashboard';
import { useSemanticSearchState } from '../Semantic/useSemanticSearchState';
import Button from '../ui/Button';
import {
  SearchIconSvg,
  FileTextIconSvg,
  ShareNetworkIconSvg,
  CopyPlusIconSvg,
} from '../../utils/icons';

type SearchPaneTabId = 'search' | 'literature' | 'similar' | 'duplicates';

const SEARCH_PANE_TABS: { id: SearchPaneTabId; labelKey: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>> }[] = [
  { id: 'search', labelKey: 'semantic-tab-search', icon: SearchIconSvg },
  { id: 'literature', labelKey: 'hub-search-mode-literature', icon: FileTextIconSvg },
  { id: 'similar', labelKey: 'semantic-tab-similar', icon: ShareNetworkIconSvg },
  { id: 'duplicates', labelKey: 'semantic-tab-duplicates', icon: CopyPlusIconSvg },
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

  // slot: keep-alive wrapper. selfScroll=true for sub-tabs that manage their own
  // scroll skeleton (literature) — clears the default slot padding/overflow.
  const slot = (active: boolean, children: React.ReactNode, selfScroll = false) => (
    <div className={`hub-search-slot${selfScroll ? ' is-self-scroll' : ''}${active ? '' : ' hidden'}`}>{children}</div>
  );

  return (
    <ErrorBoundary>
      <div className="hub-search-pane">
        <TabBar
          variant="underline"
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as SearchPaneTabId)}
          tabs={SEARCH_PANE_TABS.map(t => ({ id: t.id, label: getString(t.labelKey), icon: t.icon }))}
          className="hub-search-tabs"
          ariaLabel={getString('semantic-tab-search')}
        />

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
            <Button variant="solid" size="md" onClick={() => { s.handleBuildIndex(); }}>
              {getString('semantic-build-index')}
            </Button>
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
            hasIndex={!!(s.indexStatus && (s.indexStatus.metadataCount > 0 || s.indexStatus.chunkCount > 0))}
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
