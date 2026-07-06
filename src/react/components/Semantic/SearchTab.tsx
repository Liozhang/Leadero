/**
 * SearchTab — Semantic search form, build-index controls, and results list.
 *
 * Extracted from SemanticDashboard.tsx. Pure presentational component; the
 * parent owns all state (query, options, results, build status) and passes
 * values and callbacks via props.
 *
 * @module react/components/Semantic/SearchTab
 */

import React, { useMemo, useState } from 'react';
import { getString } from '../../utils/locale';
import { highlightText } from '../../utils/highlight';
import { escapeHtml } from '../../../utils/escapeHtml';
import Button from '../ui/Button';
import ConfirmButton from '../ui/ConfirmButton';
import EmptyState from '../ui/EmptyState';
import { ModelInfo, SearchResult, SECTION_OPTIONS, getSimilarityColor } from './types';

interface SearchTabProps {
  // Search form state
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  onSearchSubmit: () => void;
  onClear: () => void;
  threshold: number;
  onThresholdChange: (value: number) => void;
  limit: number;
  onLimitChange: (value: number) => void;
  useFullText: boolean;
  onUseFullTextChange: (value: boolean) => void;
  sectionCategory: string | undefined;
  onSectionCategoryChange: (value: string | undefined) => void;

  // Loading + results
  isSearching: boolean;
  searchResults: SearchResult[];
  resultsHeader: string;

  // Build index state
  isBuilding: boolean;
  buildProgress: { current: number; total: number } | null;
  buildResult: string | null;
  onBuildIndex: () => void;
  onCancelBuild: () => void;
  onRebuildIndex: () => void;

  // Model info
  modelInfo: ModelInfo | null;

  // Result interactions
  onOpenItem: (itemID: number) => void;
}

export function SearchTab(props: SearchTabProps): React.ReactElement {
  const {
    searchQuery,
    onSearchQueryChange,
    onSearchSubmit,
    onClear,
    threshold,
    onThresholdChange,
    limit,
    onLimitChange,
    useFullText,
    onUseFullTextChange,
    sectionCategory,
    onSectionCategoryChange,
    isSearching,
    searchResults,
    resultsHeader,
    isBuilding,
    buildProgress,
    buildResult,
    onBuildIndex,
    onCancelBuild,
    onRebuildIndex,
    modelInfo,
    onOpenItem,
  } = props;

  const thresholdDisplay = (threshold / 100).toFixed(2);

  const [sortBy, setSortBy] = useState<'relevance' | 'date' | 'title'>('relevance');
  const sortedResults = useMemo(() => {
    const arr = [...searchResults];
    if (sortBy === 'relevance') {
      arr.sort((a, b) => b.similarity - a.similarity);
    } else if (sortBy === 'date') {
      arr.sort((a, b) => (b.dateAdded ?? '').localeCompare(a.dateAdded ?? ''));
    } else {
      arr.sort((a, b) => (a.title ?? '').localeCompare(b.title ?? ''));
    }
    return arr;
  }, [searchResults, sortBy]);

  return (
    <div className="semantic-search-section">
      <div className="semantic-search-row">
        <input
          className="leadero-form-input semantic-search-input"
          type="text"
          placeholder={getString('semantic-placeholder')}
          value={searchQuery}
          onChange={e => onSearchQueryChange(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !isSearching) onSearchSubmit();
          }}
        />
        <Button
          variant="solid"
          size="md"
          disabled={isSearching || !searchQuery.trim()}
          onClick={onSearchSubmit}
        >
          {isSearching ? getString('common-searching') : getString('common-search')}
        </Button>
        <Button
          variant="outline"
          size="md"
          onClick={onClear}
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
          onChange={e => onThresholdChange(Number(e.target.value))}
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
          onChange={e => onLimitChange(Math.max(1, parseInt(e.target.value) || 10))}
        />
      </div>

      <div className="semantic-scope-row">
        <label className="semantic-scope-label">
          <input
            type="checkbox"
            checked={useFullText}
            onChange={e => onUseFullTextChange(e.target.checked)}
          />
          {getString('semantic-scope-fulltext')}
        </label>
        {useFullText && (
          <select
            className="leadero-form-input semantic-section-select"
            value={sectionCategory ?? ''}
            onChange={e => onSectionCategoryChange(e.target.value || undefined)}
          >
            {SECTION_OPTIONS.map(o => (
              <option key={o.value ?? 'any'} value={o.value ?? ''}>
                {getString(o.labelKey)}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Build index controls */}
      <div className="semantic-build-row">
        <ConfirmButton
          variant="outline"
          size="md"
          confirmMessage={getString('semantic-build-confirm')}
          confirmLabel={getString('semantic-build-confirm-label')}
          cancelLabel={getString('btn-cancel')}
          onConfirm={onBuildIndex}
        >
          {getString('semantic-build-index')}
        </ConfirmButton>
        {buildProgress && (
          <span className="semantic-build-progress">
            {getString('semantic-building', { args: buildProgress })}
          </span>
        )}
        {isBuilding && (
          <Button
            variant="outline"
            size="md"
            onClick={onCancelBuild}
          >
            {getString('btn-cancel')}
          </Button>
        )}
      </div>

      {/* Model stale warning */}
      {modelInfo?.hasStaleChunks && (
        <div className="semantic-model-warning">
          <span>{getString('semantic-model-changed-warning')}</span>
          <ConfirmButton
            variant="outline"
            size="md"
            confirmMessage={getString('semantic-build-confirm')}
            confirmLabel={getString('semantic-rebuild-confirm-label')}
            cancelLabel={getString('btn-cancel')}
            onConfirm={onRebuildIndex}
          >
            {getString('semantic-rebuild')}
          </ConfirmButton>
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
        <div className="semantic-results-header">
          <span>{resultsHeader}</span>
          {searchResults.length > 1 && (
            <select
              className="leadero-form-input semantic-sort-select"
              value={sortBy}
              onChange={e => setSortBy(e.target.value as 'relevance' | 'date' | 'title')}
              aria-label={getString('semantic-sort-label')}
            >
              <option value="relevance">{getString('semantic-sort-relevance')}</option>
              <option value="date">{getString('semantic-sort-date')}</option>
              <option value="title">{getString('semantic-sort-title')}</option>
            </select>
          )}
        </div>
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
          {sortedResults.map(r => (
            <div
              key={r.itemID}
              className="semantic-result-item"
              role="button"
              tabIndex={0}
              onClick={() => onOpenItem(r.itemID)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenItem(r.itemID);
                }
              }}
            >
              <div className="semantic-result-main">
                <span className="semantic-result-title">{r.title || `Item ${r.itemID}`}</span>
                {r.type && <span className="semantic-result-type">{r.type}</span>}
                {r.sectionName && (
                  <span className="semantic-result-section">{r.sectionName}</span>
                )}
                <span
                  className="semantic-result-similarity"
                  style={{ color: getSimilarityColor(r.similarity) }}
                >
                  {(r.similarity * 100).toFixed(0)}%
                </span>
              </div>
              {r.snippet && (
                <div
                  className="semantic-result-snippet"
                  dangerouslySetInnerHTML={{ __html: highlightText(escapeHtml(r.snippet), searchQuery) }}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default SearchTab;
