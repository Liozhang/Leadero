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
 *
 * This module is the main entry point. Implementation details are split into:
 *   - preprocess/citations.ts        — citation pattern → <span> rewriting
 *   - preprocess/partialContent.ts   — streaming-safe partial markdown fixing
 *   - cards/index.tsx                — structured card renderers (paper/progress/code/error)
 *   - blocks/MermaidBlock.tsx        — mermaid diagram rendering (iframe + legacy)
 *   - blocks/SvgBlock.tsx            — raw SVG block rendering (iframe + legacy)
 *   - blocks/CollapsibleBlock.tsx    — auto-collapse long content
 *   - components.tsx                 — react-markdown component overrides + helpers
 */

import React, { useMemo, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import { sanitizeSchema } from './sanitizeSchema';
import { runningInIframe, sendToBackend } from '../../utils/bridge';
import { loadKatexStyles, hasMathContent } from '../../utils/loadKatexStyles';

import { preprocessCitations } from './preprocess/citations';
import { processPartialContent } from './preprocess/partialContent';
import { getComponents } from './components';
import { CollapsibleBlock } from './blocks/CollapsibleBlock';

// Re-export public components so existing imports from this path keep working.
export { MermaidBlock } from './blocks/MermaidBlock';
export { SvgBlock } from './blocks/SvgBlock';

/* ==================== Markdown Theme (GitHub fixed) ==================== */

const GITHUB_CSS = 'chrome://leadero/content/css/themes/github.css';

let githubCssLoaded = false;

function useMarkdownTheme(): string {
  useEffect(() => {
    if (githubCssLoaded) return;
    // In iframe mode, github.css is already bundled and injected via index.tsx
    if (runningInIframe()) { githubCssLoaded = true; return; }
    // Legacy XUL mode: load via chrome:// <link>
    const doc = document;
    const head = doc.head;
    if (!head) return;
    const link = doc.createElement('link');
    link.setAttribute('rel', 'stylesheet');
    link.setAttribute('type', 'text/css');
    link.setAttribute('href', GITHUB_CSS);
    link.setAttribute('data-markdown-theme', 'github');
    head.appendChild(link);
    githubCssLoaded = true;
  }, []);
  return 'markdown-body';
}

/* ==================== MarkdownRenderer ==================== */

interface MarkdownRendererProps {
  content: string;
  className?: string;
  streaming?: boolean;
  /** In-conversation search query — matches are highlighted with <mark> */
  searchQuery?: string;
}

/** Wrap search matches in <mark> tags in the raw markdown content */
function highlightSearchInContent(text: string, query: string): string {
  if (!query) return text;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(`(${escaped})`, 'gi'), '<mark class="leadero-search-highlight">$1</mark>');
}

export const MarkdownRenderer = React.memo(function MarkdownRenderer({ content, className, streaming, searchQuery }: MarkdownRendererProps) {
  const processed = useMemo(() => {
    let source = streaming ? processPartialContent(content) : content;
    source = preprocessCitations(source);
    if (searchQuery) {
      source = highlightSearchInContent(source, searchQuery);
    }
    return source;
  }, [content, streaming, searchQuery]);
  const themeClass = useMarkdownTheme();
  const componentsMap = useMemo(() => getComponents(), []);
  const containerRef = useRef<HTMLDivElement>(null);

  // Lazy-load KaTeX CSS when math content is detected
  useEffect(() => {
    if (hasMathContent(processed)) {
      loadKatexStyles().catch(() => {});
    }
  }, [processed]);

  // Click delegation for [[itemId:N]] citation spans and [[chat:...]] links
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const citationLink = target.closest('.citation-link') as HTMLElement | null;
      if (!citationLink) return;

      const itemId = citationLink.getAttribute('data-item-id');
      if (itemId) {
        e.preventDefault();
        e.stopPropagation();
        const payload: any = { itemId: parseInt(itemId, 10) };
        const pageLabel = citationLink.getAttribute('data-page-label');
        const annotationKey = citationLink.getAttribute('data-annotation-key');
        if (pageLabel) payload.pageLabel = pageLabel;
        if (annotationKey) payload.annotationKey = annotationKey;
        sendToBackend('navigateToPdf', payload);
        return;
      }

      const sessionId = citationLink.getAttribute('data-session-id');
      const timestamp = citationLink.getAttribute('data-timestamp');
      if (sessionId && timestamp) {
        e.preventDefault();
        e.stopPropagation();
        sendToBackend('navigateToChat', { sessionId, timestamp: parseInt(timestamp, 10) });
      }
    };

    container.addEventListener('click', handleClick);
    return () => container.removeEventListener('click', handleClick);
  }, []);

  const markdown = (
    <ReactMarkdown
      className={`leadero-markdown ${themeClass} ${className || ''}`}
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeRaw, [rehypeSanitize, sanitizeSchema], rehypeKatex]}
      components={componentsMap}
    >
      {processed}
    </ReactMarkdown>
  );

  return <CollapsibleBlock streaming={streaming}><div ref={containerRef}>{markdown}</div></CollapsibleBlock>;
});
