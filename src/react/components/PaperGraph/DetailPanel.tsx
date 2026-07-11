/**
 * DetailPanel — Right panel: item metadata and abstract for the selected node.
 *
 * Reads Zotero item data directly (available in XUL window context).
 */

import React, { useMemo } from 'react';
import type { PaperNode } from '../../../core/citation/CitationGraphBuilder';
import { getString } from '../../utils/locale';

interface Props {
  node: PaperNode | null;
  onOpenItem: (itemId: number) => void;
}

export function DetailPanel({ node, onOpenItem }: Props): React.ReactElement {
  const item = useMemo(() => {
    if (!node) return null;
    try {
      return Zotero.Items.get(node.id) ?? null;
    } catch { return null; }
  }, [node]);

  if (!node) {
    return (
      <div className="leadero-pg-right-panel leadero-scroll">
        <div className="leadero-pg-detail-empty">
          {getString('pg-detail-empty-hint')}
        </div>
      </div>
    );
  }

  const title = item?.getField('title') || node.title;
  const authors = item?.getCreators?.()?.map((c: any) => c.lastName || c.firstName || '').filter(Boolean).join(', ') || '';
  const date = item?.getField('date') || '';
  const year = node.year || (date ? parseInt(date.slice(0, 4)) : null);
  const journal = item?.getField('publicationTitle') || item?.getField('containerTitle') || '';
  const doi = (item?.getField('DOI') || '').trim();
  const abstract = item?.getField('abstractNote') || '';
  const url = item?.getField('url') || '';

  return (
    <div className="leadero-pg-right-panel leadero-scroll">
      <div className="leadero-pg-detail-panel">
        <div className="leadero-pg-detail-title">{title}</div>

        <div className="leadero-pg-detail-meta">
          {authors && (
            <div className="leadero-pg-detail-meta-row">
              <span className="leadero-pg-detail-meta-label">{getString('pg-detail-authors')}</span>
              <span className="leadero-pg-detail-meta-value">{authors}</span>
            </div>
          )}
          {year && (
            <div className="leadero-pg-detail-meta-row">
              <span className="leadero-pg-detail-meta-label">{getString('pg-detail-year')}</span>
              <span className="leadero-pg-detail-meta-value">{year}</span>
            </div>
          )}
          {journal && (
            <div className="leadero-pg-detail-meta-row">
              <span className="leadero-pg-detail-meta-label">{getString('pg-detail-journal')}</span>
              <span className="leadero-pg-detail-meta-value">{journal}</span>
            </div>
          )}
          {node.citationCount > 0 && (
            <div className="leadero-pg-detail-meta-row">
              <span className="leadero-pg-detail-meta-label">{getString('pg-detail-citations-label')}</span>
              <span className="leadero-pg-detail-meta-value">{getString('pg-detail-citations-value', { count: node.citationCount })}</span>
            </div>
          )}
        </div>

        {abstract && (
          <div className="leadero-pg-detail-abstract">{abstract}</div>
        )}

        <div className="leadero-pg-detail-actions">
          <button className="leadero-pg-detail-btn leadero-pg-detail-btn-primary" onClick={() => onOpenItem(node.id)}>
            {getString('pg-detail-open-in-zotero')}
          </button>
          {doi && (
            <a className="leadero-pg-detail-btn leadero-pg-detail-btn-secondary"
              href={`https://doi.org/${doi}`}
              target="_blank"
              rel="noopener"
              onClick={(e) => e.stopPropagation()}>
              DOI
            </a>
          )}
          {url && !doi && (
            <a className="leadero-pg-detail-btn leadero-pg-detail-btn-secondary"
              href={url}
              target="_blank"
              rel="noopener"
              onClick={(e) => e.stopPropagation()}>
              {getString('pg-detail-link')}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
