/**
 * PdfExcerptDisplay — Renders PDF text extraction results.
 */

import React from 'react';
import { getString } from '../../../utils/locale';

interface PdfExcerptDisplayProps {
  result: any;
}

export const PdfExcerptDisplay: React.FC<PdfExcerptDisplayProps> = ({ result }) => {
  let text = '';
  let title = '';
  let pageCount = 0;

  if (typeof result === 'string') {
    text = result;
  } else if (result) {
    text = result.text || result.content || result.pages || '';
    title = result.title || '';
    pageCount = result.pageCount || result.pages?.length || 0;
  }

  if (!text) {
    return <div className="tool-result-text">{getString('tool-result-no-text')}</div>;
  }

  const display = typeof text === 'string'
    ? (text.length > 500 ? text.slice(0, 500) + '...' : text)
    : JSON.stringify(text).slice(0, 500);

  return (
    <div className="tool-result-pdf">
      {title && <div className="tool-result-pdf-title">{title}</div>}
      {pageCount > 0 && (
        <div className="tool-result-pdf-meta">{pageCount} {getString('tool-result-pages')}</div>
      )}
      <pre className="tool-result-code-output">{display}</pre>
    </div>
  );
};
