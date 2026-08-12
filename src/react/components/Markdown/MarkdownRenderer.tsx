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

import React, { useMemo, useRef, useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import { sanitizeSchema } from './sanitizeSchema';
import { runningInIframe, sendToBackend, bridgeRequest } from '../../utils/bridge';
import { loadKatexStyles, hasMathContent } from '../../utils/loadKatexStyles';
import { usePref } from '../../hooks/usePref';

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

/* ==================== CSL in-text citation cache ==================== */

/**
 * Process-wide cache of resolved CSL in-text citations, keyed by `${style}:${itemId}`.
 * Populated by the async resolution effect; read synchronously via the cslMap state.
 * Avoids re-flashing `[N] → (Smith, 2023)` for items already seen, and avoids redundant
 * backend round-trips across messages/reports. (Per-id keying is safe under concurrent
 * mounts with different itemId sets; a few redundant requests for brand-new ids are
 * acceptable and the `cancelled` guard prevents stale state writes.)
 */
const cslTextCache = new Map<string, string>();

async function fetchCitations(
  itemIds: number[],
  style: string,
): Promise<Record<number, string>> {
  try {
    const res = (await bridgeRequest('render.citations', {
      itemIds,
      style,
    })) as Record<number, string> | null;
    return res ?? {};
  } catch {
    return {};
  }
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
  const [citationStyle] = usePref<string>('research.citationStyle', 'apa');
  const [cslMap, setCslMap] = useState<Record<number, string>>({});

  // Async-resolve [[itemId:N]] → real CSL in-text citations (§1-7 dynamic style switching).
  // Switching the style pref broadcasts leadero:prefChanged → usePref updates → this effect
  // re-fires with the new style → citations re-resolve → useMemo re-renders. Skipped during
  // streaming (content churns too fast); flash-free for already-cached items.
  useEffect(() => {
    if (streaming) return;
    const ids = Array.from(
      new Set(
        Array.from(content.matchAll(/\[\[itemId:(\d+)/g)).map((m) =>
          Number(m[1]),
        ),
      ),
    );
    if (ids.length === 0) return;

    // Seed state synchronously from the process cache (flash-free for seen items).
    const cached: Record<number, string> = {};
    const missing: number[] = [];
    for (const id of ids) {
      const hit = cslTextCache.get(`${citationStyle}:${id}`);
      if (hit != null) cached[id] = hit;
      else missing.push(id);
    }
    if (Object.keys(cached).length > 0) {
      setCslMap((prev) => ({ ...prev, ...cached }));
    }
    if (missing.length === 0) return;

    let cancelled = false;
    fetchCitations(missing, citationStyle).then((resolved) => {
      if (cancelled) return;
      const merged: Record<number, string> = {};
      for (const id of missing) {
        const v = resolved[id];
        if (v) {
          cslTextCache.set(`${citationStyle}:${id}`, v);
          merged[id] = v;
        }
      }
      if (Object.keys(merged).length > 0) {
        setCslMap((prev) => ({ ...prev, ...merged }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [content, citationStyle, streaming]);

  const processed = useMemo(() => {
    let source = streaming ? processPartialContent(content) : content;
    source = preprocessCitations(source, cslMap);
    if (searchQuery) {
      source = highlightSearchInContent(source, searchQuery);
    }
    return source;
  }, [content, streaming, searchQuery, cslMap]);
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
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeRaw, [rehypeSanitize, sanitizeSchema], rehypeKatex]}
      components={componentsMap}
    >
      {processed}
    </ReactMarkdown>
  );

  return <CollapsibleBlock streaming={streaming}><div ref={containerRef} className={`leadero-markdown ${themeClass} ${className || ''}`}>{markdown}</div></CollapsibleBlock>;
});
