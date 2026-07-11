/**
 * SemanticDashboard — standalone semantic search window (XUL).
 *
 * Thin wrapper around `useSemanticSearchState` hook that renders the
 * 3-tab layout (Search / Similar / Duplicates) for the standalone
 * semantic search window.
 *
 * In Hub context, SearchPane directly consumes the hook and renders
 * a 4-tab layout (adding Literature Search).
 *
 * @module react/components/Semantic/SemanticDashboard
 */

import React, { useState } from 'react';
import { getString } from '../../utils/locale';
import Button from '../ui/Button';
import ErrorBanner from '../ui/ErrorBanner';
import ErrorBoundary from '../ui/ErrorBoundary';
import { SearchTab } from './SearchTab';
import { SimilarTab } from './SimilarTab';
import { DuplicatesTab } from './DuplicatesTab';
import { TabId, TAB_OPTIONS } from './types';
import { useSemanticSearchState } from './useSemanticSearchState';

export function SemanticDashboard(): React.ReactElement {
  const [activeTab, setActiveTab] = useState<TabId>('search');
  const s = useSemanticSearchState();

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
        {s.error && (
          <ErrorBanner message={s.error} onDismiss={() => s.setError(null)} />
        )}

        {/* Onboarding card */}
        {s.indexStatus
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

        {/* Search tab */}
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

        {/* Similar tab */}
        {activeTab === 'similar' && (
          <SimilarTab
            results={s.similarResults}
            isSearching={s.isFindingSimilar}
            onFindSimilar={s.handleFindSimilar}
            onOpenItem={s.handleOpenItem}
          />
        )}

        {/* Duplicates tab */}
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

export default SemanticDashboard;
