/**
 * ResultItem — single semantic search / find-similar result row.
 *
 * Shared between search and similar modes (both render `SearchResult[]`).
 * Extracted from the former SearchTab / SimilarTab to eliminate duplication;
 * the optional `query` enables snippet keyword highlighting (full-text only).
 *
 * @module react/components/Semantic/ResultItem
 */

import React from 'react';
import { getString } from '../../utils/locale';
import { highlightText } from '../../utils/highlight';
import { escapeHtml } from '../../../utils/escapeHtml';
import { SearchResult, getSimilarityColor } from './types';

interface ResultItemProps {
  result: SearchResult;
  /** Search query used for snippet highlighting (full-text search only). */
  query?: string;
  onOpenItem: (itemID: number) => void;
}

export function ResultItem({ result, query, onOpenItem }: ResultItemProps): React.ReactElement {
  const open = () => onOpenItem(result.itemID);
  return (
    <div
      className="semantic-result-item"
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      }}
    >
      <div className="semantic-result-main">
        <span className="semantic-result-title">{result.title || `Item ${result.itemID}`}</span>
        {result.type && <span className="semantic-result-type">{result.type}</span>}
        {result.sectionName && (
          <span className="semantic-result-section">{result.sectionName}</span>
        )}
        <span
          className="semantic-result-similarity"
          style={{ color: getSimilarityColor(result.similarity) }}
          aria-label={getString('semantic-sort-relevance')}
        >
          {(result.similarity * 100).toFixed(0)}%
        </span>
      </div>
      {result.snippet && (
        <div
          className="semantic-result-snippet"
          dangerouslySetInnerHTML={{ __html: highlightText(escapeHtml(result.snippet), query ?? '') }}
        />
      )}
    </div>
  );
}

export default ResultItem;
