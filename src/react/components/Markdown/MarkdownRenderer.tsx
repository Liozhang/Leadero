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

import React, { useMemo, useCallback, useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeRaw from 'rehype-raw';
import { CodeBlock } from './CodeBlock';
import { ChevronDownIcon } from '../../utils/icons';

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

/** XUL-safe overrides: replace tags stripped by chrome:// sanitizer.
 *  SVG elements are suppressed (return null) because React cannot create
 *  SVG elements in XUL namespace — causes "Flattening unsafe node" warnings.
 */
const components: Record<string, React.FC<any>> = {
  strong: ({ children }) => <span className="md-bold">{children}</span>,
  em: ({ children }) => <span className="md-italic">{children}</span>,
  del: ({ children }) => <span className="md-strike">{children}</span>,
  // Suppress SVG elements — React can't create them in XUL context
  svg: () => null,
  line: () => null,
  polyline: () => null,
  circle: () => null,
  path: () => null,
  rect: () => null,
  polygon: () => null,
  ellipse: () => null,
  g: ({ children }: any) => <>{children}</>,
  text: ({ children }: any) => <>{children}</>,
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

/* ==================== CollapsibleBlock ==================== */

const COLLAPSE_HEIGHT = 400;

/**
 * Wraps children and auto-collapses when rendered height exceeds COLLAPSE_HEIGHT.
 * Shows a gradient fade + "展开全文" toggle. One-time measurement on mount.
 */
function CollapsibleBlock({ children }: { children: React.ReactNode }) {
  const innerRef = useRef<HTMLDivElement>(null);
  const [needsCollapse, setNeedsCollapse] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const el = innerRef.current;
    if (el && el.scrollHeight > COLLAPSE_HEIGHT) {
      setNeedsCollapse(true);
    }
  }, [children]);

  if (!needsCollapse) return <>{children}</>;

  return (
    <div className={`leadero-collapsible-wrapper${expanded ? ' expanded' : ''}`}>
      <div
        ref={innerRef}
        className="leadero-collapsible-content"
        style={expanded ? undefined : { maxHeight: COLLAPSE_HEIGHT }}
      >
        {children}
      </div>
      {!expanded && (
        <button
          className="leadero-collapsible-toggle"
          onClick={() => setExpanded(true)}
        >
          <ChevronDownIcon size={10} />
          展开全文
        </button>
      )}
    </div>
  );
}

/* ==================== Markdown Theme Management ==================== */

type MarkdownTheme = 'default' | 'github' | 'ds';

const THEME_CLASS_MAP: Record<MarkdownTheme, string> = {
  default: '',
  github: 'markdown-body',
  ds: 'ds-markdown',
};

const THEME_CSS_MAP: Record<string, string> = {
  github: 'chrome://leadero/content/css/themes/github.css',
  ds: 'chrome://leadero/content/css/themes/ds.css',
};

/**
 * Manages dynamic markdown theme CSS loading.
 * Only one instance's effect is active at a time (tracked via module-level ref).
 */
let currentManagedTheme: MarkdownTheme | null = null;

function useMarkdownTheme(): string {
  const themeRef = useRef<MarkdownTheme | null>(null);
  const [, forceUpdate] = useState(0);

  useEffect(() => {
    // Listen for theme change events dispatched from ChatTab
    function onThemeChange(e: Event) {
      const theme = (e as CustomEvent).detail?.theme as MarkdownTheme;
      if (theme && theme !== themeRef.current) {
        themeRef.current = theme;
        applyTheme(theme);
        forceUpdate((n) => n + 1);
      }
    }
    document.addEventListener('leadero:markdown-theme', onThemeChange);
    return () => document.removeEventListener('leadero:markdown-theme', onThemeChange);
  }, []);

  // Apply theme on mount and when themeRef changes
  useEffect(() => {
    const api = (window as any).leaderoAPI;
    const theme = (api?.prefs?.get?.('chat.markdownTheme') || 'default') as MarkdownTheme;
    if (theme !== themeRef.current) {
      themeRef.current = theme;
      applyTheme(theme);
      forceUpdate((n) => n + 1);
    }
  }, []);

  return THEME_CLASS_MAP[themeRef.current || 'default'] || '';
}

function applyTheme(theme: MarkdownTheme) {
  if (theme === currentManagedTheme) return;

  const doc = document;
  const head = doc.head;
  if (!head) return;

  // Remove old theme link
  const oldLink = doc.querySelector<HTMLLinkElement>('link[data-markdown-theme]');
  if (oldLink) oldLink.remove();

  // Toggle base markdown.css
  const baseLink = doc.querySelector<HTMLLinkElement>('link[data-markdown-base]');
  if (baseLink) {
    baseLink.disabled = theme !== 'default';
  }

  // Add theme CSS link
  if (theme !== 'default' && THEME_CSS_MAP[theme]) {
    const link = doc.createElement('link');
    link.setAttribute('rel', 'stylesheet');
    link.setAttribute('type', 'text/css');
    link.setAttribute('href', THEME_CSS_MAP[theme]);
    link.setAttribute('data-markdown-theme', theme);
    head.appendChild(link);
  }

  currentManagedTheme = theme;
}

/** Dispatch theme change event so all MarkdownRenderer instances update. */
export function notifyMarkdownThemeChange(theme: string) {
  document.dispatchEvent(
    new CustomEvent('leadero:markdown-theme', { detail: { theme } }),
  );
}

/* ==================== MarkdownRenderer ==================== */

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content, className }) => {
  const processed = useMemo(() => preprocessCitations(content), [content]);
  const themeClass = useMarkdownTheme();

  const markdown = (
    <ReactMarkdown
      className={`leadero-markdown ${themeClass} ${className || ''}`}
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeRaw, rehypeKatex]}
      components={components}
    >
      {processed}
    </ReactMarkdown>
  );

  return <CollapsibleBlock>{markdown}</CollapsibleBlock>;
};
