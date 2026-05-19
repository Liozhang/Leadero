/**
 * ReviewCard — Literature search results with checkboxes and batch import.
 */

import React, { useState } from 'react';
import type { ArticleResult } from '../../atoms/agent';
import { getString } from '../../utils/locale';
import { ImportIcon, NoteIcon, CloseIcon } from '../../utils/icons';
import { ICON } from '../../utils/tokens';

export interface ReviewCardProps {
  articles: ArticleResult[];
  onImport: (selected: ArticleResult[]) => Promise<void>;
  onSaveAsNote: (selected: ArticleResult[]) => void;
  onCancel: () => void;
}

export function ReviewCard({ articles, onImport, onSaveAsNote, onCancel }: ReviewCardProps) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState('');

  function toggleSelect(index: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  function toggleAll() {
    if (selected.size === articles.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(articles.map((_, i) => i)));
    }
  }

  async function handleImport() {
    const items = Array.from(selected).map((i) => articles[i]);
    if (items.length === 0) return;
    setImporting(true);
    for (let i = 0; i < items.length; i++) {
      setImportProgress(`${getString('review-card-importing')} ${i + 1}/${items.length}`);
      try {
        await onImport([items[i]]);
      } catch {
        // continue with next
      }
    }
    setImporting(false);
    setImportProgress('');
  }

  function handleSaveAsNote() {
    const items = Array.from(selected).map((i) => articles[i]);
    if (items.length === 0) return;
    onSaveAsNote(items);
  }

  return (
    <div className="review-card">
      <div className="review-card-header">
        {getString('review-card-title')} ({articles.length})
        <span className="review-card-select-all" onClick={toggleAll} role="button" tabIndex={0}>
          {selected.size === articles.length
            ? getString('review-card-deselect-all')
            : getString('review-card-select-all')}
        </span>
      </div>

      <div className="review-card-list">
        {articles.map((article, index) => (
          <div
            key={index}
            className="review-card-row"
            onClick={() => toggleSelect(index)}
          >
            <div
              className="review-checkbox"
              role="checkbox"
              tabIndex={0}
              aria-checked={String(selected.has(index))}
              onClick={(e) => {
                e.stopPropagation();
                toggleSelect(index);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggleSelect(index);
                }
              }}
            />
            <div className="review-info">
              <div className="review-title">{article.title || getString('fallback-untitled')}</div>
              <div className="review-meta">
                {[
                  article.authors?.slice(0, 3).join(', '),
                  article.year,
                  article.source,
                ]
                  .filter(Boolean)
                  .join(' \u00B7 ')}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="review-card-actions">
        <div
          className={`review-btn review-btn-import${importing ? ' importing' : ''}`}
          role="button"
          tabIndex={0}
          onClick={handleImport}
        >
          <ImportIcon size={ICON.base} />
          {importing ? importProgress : getString('review-card-import')}
        </div>
        <div
          className="review-btn review-btn-note"
          role="button"
          tabIndex={0}
          onClick={handleSaveAsNote}
        >
          <NoteIcon size={ICON.base} />
          {getString('review-card-save-note')}
        </div>
        <div
          className="review-btn review-btn-cancel"
          role="button"
          tabIndex={0}
          onClick={() => {
            onCancel();
          }}
        >
          <CloseIcon size={ICON.base} />
          {getString('review-card-cancel')}
        </div>
      </div>
    </div>
  );
}
