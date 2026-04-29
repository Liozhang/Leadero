/**
 * MarkdownRenderer — React-based markdown rendering using react-markdown + plugins.
 * Replaces dangerouslySetInnerHTML + server-side marked pipeline.
 *
 * Features:
 * - GFM tables, task lists, strikethrough
 * - Math (KaTeX) via remark-math + rehype-katex
 * - Raw HTML passthrough (for card blocks) via rehype-raw
 * - XUL-safe component overrides (strong/em/del → span + CSS classes)
 * - Citation preprocessing: [[itemId:123]] and (Author, Year) patterns
 * - Structured card blocks (```card) → inline card rendering
 */

import React, { useMemo, useCallback, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeRaw from 'rehype-raw';
import { CodeBlock } from './CodeBlock';

/* ==================== Citation Preprocessing ==================== */

/** Replace [[itemId:123]] with <span> citation links */
function preprocessCitations(md: string): string {
  let result = md.replace(
    /\[\[itemId:(\d+)\]\]/g,
    '<span class="citation-link" data-item-id="$1">[$1]</span>',
  );

  result = result.replace(
    /\(([A-Z][a-z]+(?:\s+[a-z]+)*(?:\s+(?:et\s+al\.|and\s+[A-Z][a-z]+(?:\s+[a-z]+)*))?)\s*,\s*(\d{4})\)/g,
    (_match, author: string, year: string) => {
      return `<span class="citation-link citation-author-year" data-author="${author}" data-year="${year}">(${author}, ${year})</span>`;
    },
  );

  return result;
}

/* ==================== Structured Card Rendering ==================== */

interface CardData {
  type: string;
  [key: string]: any;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderCardInline(data: CardData): React.ReactNode {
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
      <div className="sc-title">{data.title || 'Untitled'}</div>
      {meta && <div className="sc-meta">{meta}</div>}
      {data.abstract && <div className="sc-abstract">{data.abstract.slice(0, 300)}</div>}
      {data.doi && <div className="sc-doi">DOI: {data.doi}</div>}
    </div>
  );
}

function renderProgressCard(data: CardData): React.ReactNode {
  const percent = Math.max(0, Math.min(100, data.percent || 0));
  return (
    <div className="structured-card progress-card">
      <div className="sc-title">{data.title || 'Progress'}</div>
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
      <div className="sc-title">{data.title || 'Error'}</div>
      <div className="sc-error-msg">{data.message || data.error || 'Unknown error'}</div>
    </div>
  );
}

/* ==================== Component Overrides ==================== */

/** XUL-safe overrides: replace tags stripped by chrome:// sanitizer */
const components = {
  strong: ({ children }: any) => <span className="md-bold">{children}</span>,
  em: ({ children }: any) => <span className="md-italic">{children}</span>,
  del: ({ children }: any) => <span className="md-strike">{children}</span>,
  a: ({ href, children }: any) => (
    <span
      className="citation-link"
      role="link"
      onClick={() => href && window.open(href, '_blank', 'noopener')}
      style={{ cursor: href ? 'pointer' : undefined }}
    >
      {children}
    </span>
  ),
  pre: ({ children }: any) => {
    // Check if this is a code block from react-markdown
    if (React.isValidElement(children) && children.type === 'code') {
      const codeProps = children.props as { children?: string; className?: string };
      const code = typeof codeProps?.children === 'string' ? codeProps.children : '';
      const className = codeProps?.className || '';

      // Detect ```card blocks
      if (className === 'language-card') {
        try {
          const data = JSON.parse(code) as CardData;
          return <>{renderCardInline(data)}</>;
        } catch {
          // Fall through to normal code block
        }
      }

      return <CodeBlock className={className}>{code}</CodeBlock>;
    }
    // Fallback for non-code <pre>
    return <pre>{children}</pre>;
  },
  // Task list items (GFM)
  input: ({ checked, disabled, type }: any) => {
    if (type === 'checkbox') {
      return (
        <input type="checkbox" checked={checked} disabled={disabled} readOnly />
      );
    }
    return <input type={type} checked={checked} disabled={disabled} />;
  },
};

/* ==================== MarkdownRenderer ==================== */

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content, className }) => {
  const processed = useMemo(() => preprocessCitations(content), [content]);

  return (
    <ReactMarkdown
      className={`leadero-markdown ${className || ''}`}
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeRaw, rehypeKatex]}
      components={components}
    >
      {processed}
    </ReactMarkdown>
  );
};
