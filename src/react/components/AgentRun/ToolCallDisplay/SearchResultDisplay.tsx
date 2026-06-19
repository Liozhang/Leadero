/**
 * SearchResultDisplay — Renders academic search results as paper cards.
 */

import React, { useState } from 'react';
import { ChevronDownIcon } from '../../../utils/icons';
import { ICON } from '../../../utils/iconSizes';
import { getString } from '../../../utils/locale';
import { truncate } from '../../../../utils/truncate';

interface SearchResultDisplayProps {
  results: any[];
}

const MAX_VISIBLE = 5;

export const SearchResultDisplay: React.FC<SearchResultDisplayProps> = ({ results }) => {
  const [expanded, setExpanded] = useState(false);

  if (!Array.isArray(results) || results.length === 0) return null;

  const visible = expanded ? results : results.slice(0, MAX_VISIBLE);
  const hasMore = results.length > MAX_VISIBLE;

  return (
    <div className="tool-result-search">
      {visible.map((item, i) => (
        <SearchResultItem key={item.doi || item.title || `result-${i}`} item={item} />
      ))}
      {hasMore && (
        <button
          className="tool-result-search-more"
          onClick={() => setExpanded(!expanded)}
        >
          <ChevronDownIcon
            size={ICON.xs}
            className={`chevron-toggle${expanded ? ' expanded' : ''}`}
          />
          {expanded
            ? getString('btn-show-less')
            : getString('btn-show-more-results', { count: results.length - MAX_VISIBLE })}
        </button>
      )}
    </div>
  );
};

/* ==================== SearchResultItem ==================== */

interface SearchResultItemProps {
  item: any;
}

const SearchResultItem: React.FC<SearchResultItemProps> = ({ item }) => {
  const title = item.title || item.name || getString('fallback-untitled');
  const authors = formatAuthors(item.authors || item.author);
  const year = item.year || item.date?.substring(0, 4) || '';
  const source = item.source || item.journal || item.venue || '';
  const abstract = item.abstract || item.summary || '';
  const doi = item.doi || item.url || '';

  const meta = [authors, year, source].filter(Boolean).join(' · ');

  return (
    <div className="tool-result-search-item">
      <div className="tool-result-search-title">{title}</div>
      {meta && <div className="tool-result-search-meta">{meta}</div>}
      {abstract && (
        <div className="tool-result-search-abstract">
          {truncate(abstract, 150)}
        </div>
      )}
      {doi && (
        <div className="tool-result-search-doi">{doi}</div>
      )}
    </div>
  );
};

function formatAuthors(authors: any): string {
  if (!authors) return '';
  if (typeof authors === 'string') return authors;
  if (Array.isArray(authors)) {
    if (authors.length <= 3) return authors.join(', ');
    return `${authors[0]}${getString('search-result-et-al')}`;
  }
  return String(authors);
}
