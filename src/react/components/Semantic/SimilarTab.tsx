/**
 * SimilarTab — Lists items semantically similar to the currently selected one.
 *
 * Extracted from SemanticDashboard.tsx. Pure presentational component; all
 * state (results, loading) is owned by the parent and passed via props.
 *
 * @module react/components/Semantic/SimilarTab
 */

import React from 'react';
import { getString } from '../../utils/locale';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import { SearchResult, getSimilarityColor } from './types';

interface SimilarTabProps {
  results: SearchResult[];
  isSearching: boolean;
  onFindSimilar: () => void;
  onOpenItem: (itemID: number) => void;
}

export function SimilarTab({
  results,
  isSearching,
  onFindSimilar,
  onOpenItem,
}: SimilarTabProps): React.ReactElement {
  return (
    <div className="semantic-similar-section">
      <div className="semantic-results-header">{getString('semantic-results-header-similar')}</div>

      <Button
        variant="solid"
        size="md"
        disabled={isSearching}
        onClick={onFindSimilar}
      >
        {isSearching ? getString('common-searching') : getString('common-search')}
      </Button>

      {isSearching ? (
        <EmptyState icon={<div className="leadero-spinner" />} />
      ) : results.length === 0 ? (
        <div className="semantic-empty">
          <div className="leadero-empty-desc">{getString('common-no-selection')}</div>
        </div>
      ) : (
        <div className="semantic-results-list">
          {results.map(r => (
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
                <span
                  className="semantic-result-similarity"
                  style={{ color: getSimilarityColor(r.similarity) }}
                >
                  {(r.similarity * 100).toFixed(0)}%
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default SimilarTab;
