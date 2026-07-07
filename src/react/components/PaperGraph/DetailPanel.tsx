/**
 * DetailPanel — Right panel: item metadata and abstract for the selected node.
 *
 * Reads Zotero item data directly (available in XUL window context).
 */

import React, { useMemo } from 'react';
import type { PaperNode } from '../../../core/citation/CitationGraphBuilder';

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
          点击图节点或左侧条目<br/>查看文献详情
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
              <span className="leadero-pg-detail-meta-label">作者</span>
              <span className="leadero-pg-detail-meta-value">{authors}</span>
            </div>
          )}
          {year && (
            <div className="leadero-pg-detail-meta-row">
              <span className="leadero-pg-detail-meta-label">年份</span>
              <span className="leadero-pg-detail-meta-value">{year}</span>
            </div>
          )}
          {journal && (
            <div className="leadero-pg-detail-meta-row">
              <span className="leadero-pg-detail-meta-label">期刊</span>
              <span className="leadero-pg-detail-meta-value">{journal}</span>
            </div>
          )}
          {node.citationCount > 0 && (
            <div className="leadero-pg-detail-meta-row">
              <span className="leadero-pg-detail-meta-label">引用</span>
              <span className="leadero-pg-detail-meta-value">{node.citationCount} 次</span>
            </div>
          )}
        </div>

        {abstract && (
          <div className="leadero-pg-detail-abstract">{abstract}</div>
        )}

        <div className="leadero-pg-detail-actions">
          <button className="leadero-pg-detail-btn leadero-pg-detail-btn-primary" onClick={() => onOpenItem(node.id)}>
            在 Zotero 中打开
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
              链接
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
