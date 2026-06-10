/**
 * RecommendItem — Single paper entry in the recommendation list.
 */

import React from 'react';
import type { RecommendedPaper } from '../../../core/crosslink/PaperRecommendService';
import { sendToBackend } from '../../../utils/bridge';
import { getString } from '../../../utils/locale';

interface RecommendItemProps {
  paper: RecommendedPaper;
}

export function RecommendItem({ paper }: RecommendItemProps) {
  function handleClick() {
    if (paper.inLibrary && paper.itemId) {
      sendToBackend('navigateToPdf', { itemId: paper.itemId });
    }
    // External papers: no-op for now (can add openExternalUrl bridge handler later)
  }

  const isClickable = paper.inLibrary && !!paper.itemId;

  return (
    <div
      className={`recommend-item ${isClickable ? 'clickable' : ''}`}
      onClick={isClickable ? handleClick : undefined}
      title={paper.doi ? `DOI: ${paper.doi}` : undefined}
    >
      <div className="recommend-item-title">
        {paper.title}
      </div>
      <div className="recommend-item-meta">
        {paper.authors && <span className="recommend-item-authors">{paper.authors}</span>}
        {paper.year && <span className="recommend-item-year">{paper.year}</span>}
        {paper.inLibrary && paper.itemId && (
          <span className="recommend-item-badge in-library">{getString('recommend-item-in-library')}</span>
        )}
        {paper.doi && (
          <span className="recommend-item-doi" title={paper.doi}>{getString('recommend-item-doi')}</span>
        )}
      </div>
    </div>
  );
}
