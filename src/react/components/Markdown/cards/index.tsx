/**
 * Structured card rendering — ```card code blocks render as rich inline cards
 * (paper / progress / code / error / fallback JSON dump).
 *
 * Extracted from MarkdownRenderer.tsx.
 */

import React from 'react';
import { getString } from '../../../utils/locale';

export interface CardData {
  type: string;
  [key: string]: any;
}

export function renderCardInline(data: CardData): React.ReactNode {
  switch (data.type) {
    case 'paper':
      return renderPaperCard(data);
    case 'progress':
      return renderProgressCard(data);
    case 'code':
      return renderCodeCard(data);
    case 'error':
      return renderErrorCard(data);
    default:
      return (
        <div className="structured-card">
          <pre>{JSON.stringify(data, null, 2)}</pre>
        </div>
      );
  }
}

function renderPaperCard(data: CardData): React.ReactNode {
  const authors = Array.isArray(data.authors) ? data.authors.join(', ') : '';
  const year = data.year ? String(data.year) : '';
  const meta = [authors, year].filter(Boolean).join(' · ');
  return (
    <div className="structured-card paper-card">
      <div className="sc-title">{data.title || getString('fallback-untitled')}</div>
      {meta && <div className="sc-meta">{meta}</div>}
      {data.abstract && <div className="sc-abstract">{data.abstract.slice(0, 300)}</div>}
      {data.doi && <div className="sc-doi">{getString('markdown-doi-prefix')} {data.doi}</div>}
    </div>
  );
}

function renderProgressCard(data: CardData): React.ReactNode {
  const percent = Math.max(0, Math.min(100, data.percent ?? 0));
  return (
    <div className="structured-card progress-card">
      <div className="sc-title">{data.title || getString('markdown-progress')}</div>
      <div className="sc-progress-bar">
        <div className="sc-progress-fill" style={{ width: `${percent}%` }} />
      </div>
      {Array.isArray(data.steps) && (
        <div className="sc-steps">
          {data.steps.map((s: any, i: number) => (
            <div key={i} className={`sc-step${s.done ? ' done' : ''}`}>
              {s.done ? '\u2713' : '\u25CB'} {s.text || ''}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function renderCodeCard(data: CardData): React.ReactNode {
  return (
    <div className="structured-card code-card">
      {data.language && <div className="sc-lang">{data.language}</div>}
      <pre className="sc-code"><code>{data.code || ''}</code></pre>
    </div>
  );
}

function renderErrorCard(data: CardData): React.ReactNode {
  return (
    <div className="structured-card error-card">
      <div className="sc-title">{data.title || getString('markdown-error')}</div>
      <div className="sc-error-msg">{data.message || data.error || getString('markdown-unknown-error')}</div>
    </div>
  );
}
