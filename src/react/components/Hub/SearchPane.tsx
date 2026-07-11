/**
 * SearchPane — Hub 搜索功能区，4 个平级 tab。
 *
 * Tabs: 语义搜索 / 文献搜索 / 查找相似 / 重复检测。
 * 共享状态通过 useSemanticSearchState hook 管理。
 */
import { useState } from 'react';
import { getString } from '../../utils/locale';
import Button from '../ui/Button';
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

  const isSemanticTab = activeTab !== 'literature';

  return (
    <ErrorBoundary>
      <div className="hub-search-pane">
        {/* Flat 4-tab bar */}
        <div className="semantic-tabs" role="tablist" aria-label={getString('semantic-tab-search')}>
          {SEARCH_PANE_TABS.map(t => (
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

        {/* Tab content */}
        {activeTab === 'search' && (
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
        )}
        {activeTab === 'literature' && <LiteratureSearchDashboard />}
        {activeTab === 'similar' && (
          <SimilarTab
            results={s.similarResults}
            isSearching={s.isFindingSimilar}
            onFindSimilar={s.handleFindSimilar}
            onOpenItem={s.handleOpenItem}
          />
        )}
        {activeTab === 'duplicates' && (
          <DuplicatesTab
            duplicateResults={s.duplicateResults}
            isScanning={s.isScanning}
            scanProgress={s.scanProgress}
            hasScanned={s.hasScanned}
            onScanStart={s.handleScanDuplicates}
            onOpenItem={s.handleOpenItem}
          />
        )}
      </div>
    </ErrorBoundary>
  );
}
