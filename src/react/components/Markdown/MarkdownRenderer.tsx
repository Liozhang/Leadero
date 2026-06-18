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
import { getString } from '../../utils/locale';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import { sanitizeSchema } from './sanitizeSchema';
import { CodeBlock } from './CodeBlock';
import { ChevronDownIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { runningInIframe, sendToBackend } from '../../utils/bridge';
import { escapeHtml } from '../../../utils/escapeHtml';
import { sanitizeSvgHtml } from '../../../utils/sanitizeSvgHtml';
import { loadKatexStyles, hasMathContent } from '../../utils/loadKatexStyles';

/* ==================== Citation Preprocessing ==================== */

/** Replace [[itemId:123]], [[itemId:123:page=5]], [[itemId:123:ann=ABC]] with <span> citation links */
function preprocessCitations(md: string): string {
  let result = md.replace(
    /\[\[itemId:(\d+)(?::([\w=]+))?\]\]/g,
    (_match, itemId: string, extra: string | undefined) => {
      let dataAttrs = `data-item-id="${itemId}"`;
      if (extra) {
        if (extra.startsWith('page=')) {
          dataAttrs += ` data-page-label="${escapeHtml(extra.slice(5))}"`;
        } else if (extra.startsWith('ann=')) {
          dataAttrs += ` data-annotation-key="${escapeHtml(extra.slice(4))}"`;
        }
      }
      return `<span class="citation-link" ${dataAttrs}>[${itemId}]</span>`;
    },
  );

  // Fallback: strip malformed [[itemId:non-digit]] → plain text
  // Keep valid formats (with or without :page=N or :ann=K); strip unknown prefixes but preserve base itemId
  result = result.replace(
    /\[\[itemId:([^\]]+)\]\]/g,
    (_match, inner: string) => /^\d+(?::(page=\w+|ann=\w+|[\w=]+))?$/.test(inner) ? _match : inner,
  );

  // Chat history references: [[chat:sessionId:timestamp]] → clickable link
  result = result.replace(
    /\[\[chat:([^:\]]+):(\d+)\]\]/g,
    (_match, sessionId: string, ts: string) => {
      return `<span class="citation-link citation-chat" data-session-id="${sessionId}" data-timestamp="${ts}">💬history</span>`;
    },
  );

  result = result.replace(
    /\(([A-Z][a-z]+(?:\s+[a-z]+)*(?:\s+(?:et\s+al\.|and\s+[A-Z][a-z]+(?:\s+[a-z]+)*))?)\s*,\s*(\d{4})\)/g,
    (_match, author: string, year: string) => {
      // Skip false positives: author text containing digits (e.g. "See Figure 2")
      if (/\d/.test(author)) return _match;
      return `<span class="citation-link citation-author-year" data-author="${author}" data-year="${year}">(${author}, ${year})</span>`;
    },
  );

  return result;
}

/* ==================== Partial Content Preprocessing (streaming) ==================== */

/**
 * Heuristically fix incomplete markdown during streaming.
 * - Close unclosed bold (**), italic (*), inline code (`)
 * - Strip trailing incomplete fenced code blocks
 * - Close unclosed $$ math delimiters
 */
function processPartialContent(text: string): string {
  if (!text) return text;
  let result = text;

  // Strip trailing incomplete fenced code block (opened ``` but not closed)
  const lastFence = result.lastIndexOf('```');
  if (lastFence !== -1) {
    const afterFence = result.slice(lastFence + 3);
    if (!afterFence.includes('```')) {
      result = result.slice(0, lastFence);
    }
  }

  // Close unclosed inline code (`)
  const backtickCount = (result.match(/(?<!`)`(?!`)/g) || []).length;
  if (backtickCount % 2 !== 0) {
    result += '`';
  }

  // Close unclosed $$ math
  const doubleDollarCount = (result.match(/\$\$/g) || []).length;
  if (doubleDollarCount % 2 !== 0) {
    result += '$$';
  }

  // Close unclosed ** (bold)
  const boldCount = (result.match(/\*\*/g) || []).length;
  if (boldCount % 2 !== 0) {
    result += '**';
  }

  // Close unclosed single * (italic) — but only odd count after excluding **
  // Simple heuristic: count standalone * not part of **
  const singleStarCount = (result.match(/(?<!\*)\*(?!\*)/g) || []).length;
  if (singleStarCount % 2 !== 0) {
    result += '*';
  }

  return result;
}

/* ==================== Structured Card Rendering ==================== */

interface CardData {
  type: string;
  [key: string]: any;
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
      <div className="sc-title">{data.title || getString('fallback-untitled')}</div>
      {meta && <div className="sc-meta">{meta}</div>}
      {data.abstract && <div className="sc-abstract">{data.abstract.slice(0, 300)}</div>}
      {data.doi && <div className="sc-doi">{getString('markdown-doi-prefix')} {data.doi}</div>}
    </div>
  );
}

function renderProgressCard(data: CardData): React.ReactNode {
  const percent = Math.max(0, Math.min(100, data.percent || 0));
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

/* ==================== Component Overrides ==================== */

/** Shared pre handler: detects mermaid/card language classes and renders accordingly */
function PreHandler({ children }: any): React.ReactElement {
  if (React.isValidElement(children) && children.type === 'code') {
    const codeProps = children.props as { children?: string; className?: string };
    const code = typeof codeProps?.children === 'string' ? codeProps.children : '';
    const className = codeProps?.className || '';
    if (className === 'language-mermaid') return <MermaidBlock code={code} />;
    if (className === 'language-svg') return <SvgBlock code={code} />;
    if (className === 'language-card') {
      try { return <>{renderCardInline(JSON.parse(code) as CardData)}</>; } catch { /* fall through */ }
    }
    return <CodeBlock className={className}>{code}</CodeBlock>;
  }
  return <pre>{children}</pre>;
}

/** Shared input handler: adds readOnly to checkboxes for display-only */
function InputHandler({ checked, disabled, type }: any): React.ReactElement {
  if (type === 'checkbox') return <input type="checkbox" checked={checked} disabled={disabled} readOnly />;
  return <input type={type} checked={checked} disabled={disabled} />;
}

/** Mermaid error display: shows source code + error message */
function MermaidErrorDisplay({ code, error }: { code: string; error: string }): React.ReactElement {
  return (
    <div className="mermaid-error">
      <pre><code>{code}</code></pre>
      <div className="mermaid-error-msg">{getString('markdown-mermaid-error')} {error}</div>
    </div>
  );
}

/** Mermaid toolbar label: shows copied feedback */
function mermaidToolbarLabel(copied: string | null, key: string, text: string): string {
  return copied === key ? getString('markdown-copied') : text;
}

/**
 * Component overrides for react-markdown.
 *
 * In iframe mode (standard HTML document): native elements work fine,
 * no XUL workarounds needed. SVG renders natively with accessibility.
 *
 * In legacy mode (XUL document): strong/em/del are replaced with span+CSS
 * because XUL sanitizer strips them. SVG elements are suppressed entirely.
 */
function getComponents(): Record<string, React.FC<any>> {
  if (runningInIframe()) {
    // Iframe mode: use native HTML elements (standard HTML document)
    return {
      a: ({ href, children }: any) => (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => { if (href) { e.preventDefault(); window.open(href, '_blank', 'noopener'); } }}
        >
          {children}
        </a>
      ),
      pre: PreHandler,
      input: InputHandler,
    };
  }

  // Legacy mode: XUL-safe overrides
  return {
    strong: ({ children }) => <span className="md-bold">{children}</span>,
    em: ({ children }) => <span className="md-italic">{children}</span>,
    del: ({ children }) => <span className="md-strike">{children}</span>,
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
    pre: PreHandler,
    input: InputHandler,
  };
}

/* ==================== MermaidBlock ==================== */

/**
 * Renders a mermaid diagram.
 *
 * In iframe mode: renders directly using window.mermaid (CDN loaded in chat.html).
 *   - SVG is native HTML, fully accessible
 *   - No double-iframe workaround needed
 *
 * In legacy mode (XUL): renders via leaderoAPI.renderDiagram into an isolated
 *   iframe (Blob URL) to bypass XUL's SVG suppression.
 */

export function MermaidBlock({ code }: { code: string }) {
  if (runningInIframe()) return <MermaidBlockIframe code={code} />;
  return <MermaidBlockLegacy code={code} />;
}

/**
 * Iframe mode: renders mermaid directly using window.mermaid (CDN loaded in chat.html).
 * SVG is native HTML, fully accessible — no double-iframe workaround needed.
 */
function MermaidBlockIframe({ code }: { code: string }) {
  const mermaidContainerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const svgRef = useRef<string>('');

  useEffect(() => {
    let cancelled = false;
    const render = async () => {
      try {
        const mermaid = (window as any).mermaid;
        if (!mermaid) {
          setError('Mermaid not loaded');
          return;
        }
        const id = `mermaid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const { svg } = await mermaid.render(id, code);
        if (cancelled) return;
        svgRef.current = svg;
        setError(null);
        if (mermaidContainerRef.current) {
          mermaidContainerRef.current.innerHTML = sanitizeSvgHtml(svg);
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message || String(err));
      }
    };
    render();
    return () => { cancelled = true; };
  }, [code]);

  // Zoom via CSS transform on the container
  useEffect(() => {
    if (mermaidContainerRef.current) {
      mermaidContainerRef.current.style.transform = `scale(${zoom})`;
      mermaidContainerRef.current.style.transformOrigin = 'top center';
    }
  }, [zoom]);

  if (error) {
    return <MermaidErrorDisplay code={code} error={error} />;
  }

  return (
    <div className="mermaid-container">
      <div className="mermaid-toolbar">
        {showCode ? (
          <button className="mermaid-zoom-btn" onClick={() => setShowCode(false)}>{getString('mermaid-btn-diagram')}</button>
        ) : (
          <>
            <button className="mermaid-zoom-btn" onClick={() => setZoom(z => Math.min(z * 1.25, 4))}>+</button>
            <button className="mermaid-zoom-btn" onClick={() => setZoom(z => Math.max(z / 1.25, 0.25))}>{'\u2212'}</button>
            <button className="mermaid-zoom-btn" onClick={() => setZoom(1)}>1:1</button>
          </>
        )}
        <div className="mermaid-toolbar-spacer" />
        <button className="mermaid-action-btn" onClick={() => setShowCode(s => !s)}>
          {showCode ? getString('mermaid-btn-diagram') : getString('mermaid-btn-code')}
        </button>
        <button className="mermaid-action-btn" onClick={async () => {
          try { await navigator.clipboard.writeText(code); setCopied('code'); setTimeout(() => setCopied(null), 1500); } catch {}
        }}>
          {mermaidToolbarLabel(copied, 'code', getString('mermaid-btn-copy-code'))}
        </button>
        {!showCode && (
          <button className="mermaid-action-btn" onClick={async () => {
            if (!svgRef.current) return;
            try { await navigator.clipboard.writeText(svgRef.current); setCopied('svg'); setTimeout(() => setCopied(null), 1500); } catch {}
          }}>
            {mermaidToolbarLabel(copied, 'svg', getString('mermaid-btn-copy-svg'))}
          </button>
        )}
      </div>
      <div className={`mermaid-viewport${showCode ? ' mermaid-viewport-hidden' : ''}`}>
        <div ref={mermaidContainerRef} className="mermaid-zoom-target" />
      </div>
      {showCode && (
        <pre className="mermaid-source-view"><code>{code}</code></pre>
      )}
    </div>
  );
}

/**
 * Legacy mode (XUL): renders via leaderoAPI.renderDiagram into an isolated
 * iframe (Blob URL) to bypass XUL's SVG suppression.
 */
function MermaidBlockLegacy({ code }: { code: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const svgRef = useRef<string>('');
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const blobUrlRef = useRef<string>('');
  const zoomRef = useRef(1);
  zoomRef.current = zoom;

  function buildMermaidHtml(svg: string, z: number): string {
    return (
      '<!DOCTYPE html><html><head><style>' +
      'body{margin:0;padding:12px;display:flex;justify-content:center;background:transparent;overflow:auto}' +
      '.m-zoom{transform-origin:top center;transition:transform 0.15s ease}' +
      '</style></head><body>' +
      '<div class="m-zoom" style="transform:scale(' + z + ')">' + svg + '</div>' +
      '</body></html>'
    );
  }

  // Create HTML iframe via createElementNS (XUL-safe)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const iframe = document.createElementNS(
      'http://www.w3.org/1999/xhtml', 'iframe'
    ) as HTMLIFrameElement;
    iframe.className = 'mermaid-iframe';
    container.appendChild(iframe);
    iframeRef.current = iframe;

    return () => {
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = '';
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      iframeRef.current = null;
    };
  }, []);

  // Load handler — adjusts iframe height after blob URL loads
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    const onLoad = () => {
      try {
        const doc = iframe.contentDocument;
        const svg = doc?.querySelector('svg');
        if (svg) {
          const h = parseFloat(svg.getAttribute('height')) || 200;
          iframe.style.height = Math.ceil(h * zoomRef.current + 24) + 'px';
        }
      } catch {}
    };
    iframe.addEventListener('load', onLoad);
    return () => iframe.removeEventListener('load', onLoad);
  }, []);

  // Render SVG via leaderoAPI.renderDiagram
  useEffect(() => {
    let cancelled = false;
    const render = async () => {
      try {
        const api = (window as any).leaderoAPI?.render;
        if (!api?.renderDiagram) return;
        if (!iframeRef.current) return;

        const result = await api.renderDiagram(code);
        if (cancelled || !iframeRef.current) return;

        if (typeof result === 'string' && result.startsWith('__MERMAID_ERROR__:')) {
          setError(result.replace('__MERMAID_ERROR__:', ''));
          return;
        }
        if (!result) return;

        svgRef.current = result;
        setError(null);

        if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
        const blob = new Blob([buildMermaidHtml(result, zoomRef.current)], { type: 'text/html' });
        blobUrlRef.current = URL.createObjectURL(blob);
        iframeRef.current.src = blobUrlRef.current;
      } catch (err: any) {
        if (!cancelled) setError(err.message || String(err));
      }
    };
    render();
    return () => { cancelled = true; };
  }, [code]);

  // Zoom update via DOM manipulation
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || !svgRef.current) return;
    try {
      const doc = iframe.contentDocument;
      if (!doc) return;
      const zoomDiv = doc.querySelector('.m-zoom');
      if (zoomDiv) zoomDiv.style.transform = 'scale(' + zoom + ')';
      const svg = doc.querySelector('svg');
      if (svg) {
        const h = parseFloat(svg.getAttribute('height')) || 200;
        iframe.style.height = Math.ceil(h * zoom + 24) + 'px';
      }
    } catch {}
  }, [zoom]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied('code');
      setTimeout(() => setCopied(null), 1500);
    } catch {
      try {
        (Zotero as any).Utilities?.copyToClipboard?.(code);
        setCopied('code');
        setTimeout(() => setCopied(null), 1500);
      } catch {}
    }
  };

  const handleCopySvg = async () => {
    if (!svgRef.current) return;
    try {
      await navigator.clipboard.writeText(svgRef.current);
      setCopied('svg');
      setTimeout(() => setCopied(null), 1500);
    } catch {
      try {
        (Zotero as any).Utilities?.copyToClipboard?.(svgRef.current);
        setCopied('svg');
        setTimeout(() => setCopied(null), 1500);
      } catch {}
    }
  };

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;

    try {
      const fp = (Zotero as any).FilePicker;
      if (fp?.save) {
        const defaultName = `diagram-${Date.now()}.svg`;
        fp.save(svgRef.current, defaultName, (saved: boolean) => {
          if (saved) {
            setCopied('download');
            setTimeout(() => setCopied(null), 1500);
          }
        });
        return;
      }
    } catch {}

    // Fallback: download via iframe blob URL
    const iframe = iframeRef.current;
    const iframeDoc = iframe?.contentDocument;
    if (iframeDoc) {
      try {
        const blob = new Blob([svgRef.current], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const a = iframeDoc.createElement('a');
        a.href = url;
        a.download = `diagram-${Date.now()}.svg`;
        iframeDoc.body.appendChild(a);
        a.click();
        iframeDoc.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 100);
        setCopied('download');
        setTimeout(() => setCopied(null), 1500);
      } catch {}
    }
  };

  if (error) {
    return <MermaidErrorDisplay code={code} error={error} />;
  }

  return (
    <div className="mermaid-container">
      <div className="mermaid-toolbar">
        {showCode ? (
          <button className="mermaid-zoom-btn" onClick={() => setShowCode(false)} title={getString('mermaid-tooltip-view-diagram')}>
            {getString('mermaid-btn-diagram')}
          </button>
        ) : (
          <>
            <button className="mermaid-zoom-btn" onClick={() => setZoom(z => Math.min(z * 1.25, 4))} title={getString('mermaid-tooltip-zoom-in')}>+</button>
            <button className="mermaid-zoom-btn" onClick={() => setZoom(z => Math.max(z / 1.25, 0.25))} title={getString('mermaid-tooltip-zoom-out')}>{'\u2212'}</button>
            <button className="mermaid-zoom-btn" onClick={() => setZoom(1)} title={getString('mermaid-tooltip-reset')}>1:1</button>
          </>
        )}
        <div className="mermaid-toolbar-spacer" />
        <button className="mermaid-action-btn" onClick={() => setShowCode(s => !s)} title={showCode ? getString('mermaid-tooltip-view-diagram') : getString('mermaid-tooltip-view-source')}>
          {showCode ? getString('mermaid-btn-diagram') : getString('mermaid-btn-code')}
        </button>
        <button className="mermaid-action-btn" onClick={handleCopyCode} title={getString('mermaid-tooltip-copy-source')}>
          {mermaidToolbarLabel(copied, 'code', getString('mermaid-btn-copy-code'))}
        </button>
        {!showCode && (
          <>
            <button className="mermaid-action-btn" onClick={handleCopySvg} title={getString('mermaid-tooltip-copy-svg')}>
              {mermaidToolbarLabel(copied, 'svg', getString('mermaid-btn-copy-svg'))}
            </button>
            <button className="mermaid-action-btn" onClick={handleDownloadSvg} title={getString('mermaid-tooltip-download-svg')}>
              {mermaidToolbarLabel(copied, 'download', getString('mermaid-btn-download'))}
            </button>
          </>
        )}
      </div>
      {/* Container for manually-created HTML iframe (createElementNS) */}
      <div className={`mermaid-viewport${showCode ? ' mermaid-viewport-hidden' : ''}`}>
        <div ref={containerRef} />
      </div>
      {showCode && (
        <pre className="mermaid-source-view"><code>{code}</code></pre>
      )}
    </div>
  );
}

/* ==================== SvgBlock ==================== */

/**
 * Renders an SVG code block as a live SVG graphic.
 *
 * In iframe mode: injects SVG via dangerouslySetInnerHTML — native HTML, fully accessible.
 * In legacy mode (XUL): renders into an isolated iframe (Blob URL) to bypass XUL's SVG suppression.
 */
export function SvgBlock({ code }: { code: string }) {
  if (runningInIframe()) return <SvgBlockIframe code={code} />;
  return <SvgBlockLegacy code={code} />;
}

function SvgBlockIframe({ code }: { code: string }) {
  const svgContainerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    const el = svgContainerRef.current;
    if (!el) return;
    // Basic validation: check that code contains <svg
    if (!/<svg[\s>]/i.test(code.trim())) {
      setError('Invalid SVG: missing <svg> element');
      return;
    }
    setError(null);
    el.innerHTML = sanitizeSvgHtml(code);
    return () => { if (el) el.innerHTML = ''; };
  }, [code]);

  // Zoom via CSS transform
  useEffect(() => {
    if (svgContainerRef.current) {
      svgContainerRef.current.style.transform = `scale(${zoom})`;
      svgContainerRef.current.style.transformOrigin = 'top center';
    }
  }, [zoom]);

  if (error) {
    return <MermaidErrorDisplay code={code} error={error} />;
  }

  return (
    <div className="mermaid-container svg-block">
      <div className="mermaid-toolbar">
        {showCode ? (
          <button className="mermaid-zoom-btn" onClick={() => setShowCode(false)}>{getString('mermaid-btn-svg')}</button>
        ) : (
          <>
            <button className="mermaid-zoom-btn" onClick={() => setZoom(z => Math.min(z * 1.25, 4))}>+</button>
            <button className="mermaid-zoom-btn" onClick={() => setZoom(z => Math.max(z / 1.25, 0.25))}>{'\u2212'}</button>
            <button className="mermaid-zoom-btn" onClick={() => setZoom(1)}>1:1</button>
          </>
        )}
        <div className="mermaid-toolbar-spacer" />
        <button className="mermaid-action-btn" onClick={() => setShowCode(s => !s)}>
          {showCode ? getString('mermaid-btn-svg') : getString('mermaid-btn-code')}
        </button>
        <button className="mermaid-action-btn" onClick={async () => {
          try { await navigator.clipboard.writeText(code); setCopied('code'); setTimeout(() => setCopied(null), 1500); } catch {}
        }}>
          {mermaidToolbarLabel(copied, 'code', getString('mermaid-btn-copy-code'))}
        </button>
        {!showCode && (
          <button className="mermaid-action-btn" onClick={async () => {
            try { await navigator.clipboard.writeText(code); setCopied('svg'); setTimeout(() => setCopied(null), 1500); } catch {}
          }}>
            {mermaidToolbarLabel(copied, 'svg', getString('mermaid-btn-copy-svg'))}
          </button>
        )}
        {!showCode && (
          <button className="mermaid-action-btn" onClick={() => {
            const blob = new Blob([code], { type: 'image/svg+xml' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `diagram-${Date.now()}.svg`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 100);
            setCopied('download');
            setTimeout(() => setCopied(null), 1500);
          }}>
            {mermaidToolbarLabel(copied, 'download', getString('mermaid-btn-download'))}
          </button>
        )}
      </div>
      <div className={`mermaid-viewport${showCode ? ' mermaid-viewport-hidden' : ''}`}>
        <div ref={svgContainerRef} className="mermaid-zoom-target" />
      </div>
      {showCode && (
        <pre className="mermaid-source-view"><code>{code}</code></pre>
      )}
    </div>
  );
}

function SvgBlockLegacy({ code }: { code: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const blobUrlRef = useRef<string>('');
  const zoomRef = useRef(1);
  zoomRef.current = zoom;

  if (!/<svg[\s>]/i.test(code.trim())) {
    setError('Invalid SVG: missing <svg> element');
  }

  function buildSvgHtml(svg: string, z: number): string {
    return (
      '<!DOCTYPE html><html><head><style>' +
      'body{margin:0;padding:12px;display:flex;justify-content:center;background:transparent;overflow:auto}' +
      '.m-zoom{transform-origin:top center;transition:transform 0.15s ease}' +
      'svg{max-width:100%;height:auto}' +
      '</style></head><body>' +
      '<div class="m-zoom" style="transform:scale(' + z + ')">' + svg + '</div>' +
      '</body></html>'
    );
  }

  // Create HTML iframe via createElementNS (XUL-safe)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const iframe = document.createElementNS(
      'http://www.w3.org/1999/xhtml', 'iframe'
    ) as HTMLIFrameElement;
    iframe.className = 'mermaid-iframe';
    container.appendChild(iframe);
    iframeRef.current = iframe;

    return () => {
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = '';
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      iframeRef.current = null;
    };
  }, []);

  // Load handler — adjusts iframe height
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    const onLoad = () => {
      try {
        const doc = iframe.contentDocument;
        const svg = doc?.querySelector('svg');
        if (svg) {
          const h = parseFloat(svg.getAttribute('height')) || 200;
          iframe.style.height = Math.ceil(h * zoomRef.current + 24) + 'px';
        }
      } catch {}
    };
    iframe.addEventListener('load', onLoad);
    return () => iframe.removeEventListener('load', onLoad);
  }, []);

  // Render SVG into iframe
  useEffect(() => {
    if (error) return;
    const iframe = iframeRef.current;
    if (!iframe) return;

    if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    const blob = new Blob([buildSvgHtml(code, zoomRef.current)], { type: 'text/html' });
    blobUrlRef.current = URL.createObjectURL(blob);
    iframe.src = blobUrlRef.current;
  }, [code, error]);

  // Zoom update
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument;
      if (!doc) return;
      const zoomDiv = doc.querySelector('.m-zoom');
      if (zoomDiv) zoomDiv.style.transform = 'scale(' + zoom + ')';
      const svg = doc.querySelector('svg');
      if (svg) {
        const h = parseFloat(svg.getAttribute('height')) || 200;
        iframe.style.height = Math.ceil(h * zoom + 24) + 'px';
      }
    } catch {}
  }, [zoom]);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      try {
        (Zotero as any).Utilities?.copyToClipboard?.(text);
        setCopied(key);
        setTimeout(() => setCopied(null), 1500);
      } catch {}
    }
  };

  const handleDownload = () => {
    try {
      const fp = (Zotero as any).FilePicker;
      if (fp?.save) {
        const defaultName = `diagram-${Date.now()}.svg`;
        fp.save(code, defaultName, (saved: boolean) => {
          if (saved) {
            setCopied('download');
            setTimeout(() => setCopied(null), 1500);
          }
        });
        return;
      }
    } catch {}

    // Fallback: download via iframe blob URL
    const iframe = iframeRef.current;
    const iframeDoc = iframe?.contentDocument;
    if (iframeDoc) {
      try {
        const blob = new Blob([code], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const a = iframeDoc.createElement('a');
        a.href = url;
        a.download = `diagram-${Date.now()}.svg`;
        iframeDoc.body.appendChild(a);
        a.click();
        iframeDoc.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 100);
        setCopied('download');
        setTimeout(() => setCopied(null), 1500);
      } catch {}
    }
  };

  if (error) {
    return <MermaidErrorDisplay code={code} error={error} />;
  }

  return (
    <div className="mermaid-container svg-block">
      <div className="mermaid-toolbar">
        {showCode ? (
          <button className="mermaid-zoom-btn" onClick={() => setShowCode(false)} title={getString('mermaid-tooltip-view-svg')}>{getString('mermaid-btn-svg')}</button>
        ) : (
          <>
            <button className="mermaid-zoom-btn" onClick={() => setZoom(z => Math.min(z * 1.25, 4))} title={getString('mermaid-tooltip-zoom-in')}>+</button>
            <button className="mermaid-zoom-btn" onClick={() => setZoom(z => Math.max(z / 1.25, 0.25))} title={getString('mermaid-tooltip-zoom-out')}>{'\u2212'}</button>
            <button className="mermaid-zoom-btn" onClick={() => setZoom(1)} title={getString('mermaid-tooltip-reset')}>1:1</button>
          </>
        )}
        <div className="mermaid-toolbar-spacer" />
        <button className="mermaid-action-btn" onClick={() => setShowCode(s => !s)} title={showCode ? getString('mermaid-tooltip-view-svg') : getString('mermaid-tooltip-view-source')}>
          {showCode ? getString('mermaid-btn-svg') : getString('mermaid-btn-code')}
        </button>
        <button className="mermaid-action-btn" onClick={() => handleCopy(code, 'code')} title={getString('mermaid-tooltip-copy-source')}>
          {mermaidToolbarLabel(copied, 'code', getString('mermaid-btn-copy-code'))}
        </button>
        {!showCode && (
          <>
            <button className="mermaid-action-btn" onClick={() => handleCopy(code, 'svg')} title={getString('mermaid-tooltip-copy-svg')}>
              {mermaidToolbarLabel(copied, 'svg', getString('mermaid-btn-copy-svg'))}
            </button>
            <button className="mermaid-action-btn" onClick={handleDownload} title={getString('mermaid-tooltip-download-svg')}>
              {mermaidToolbarLabel(copied, 'download', getString('mermaid-btn-download'))}
            </button>
          </>
        )}
      </div>
      <div className={`mermaid-viewport${showCode ? ' mermaid-viewport-hidden' : ''}`}>
        <div ref={containerRef} />
      </div>
      {showCode && (
        <pre className="mermaid-source-view"><code>{code}</code></pre>
      )}
    </div>
  );
}

/* ==================== CollapsibleBlock ==================== */

const COLLAPSE_HEIGHT = 400;

/**
 * Wraps children and auto-collapses when rendered height exceeds COLLAPSE_HEIGHT.
 * Shows a gradient fade + "Expand full text" toggle. One-time measurement on mount.
 */
function CollapsibleBlock({ children, streaming }: { children: React.ReactNode; streaming?: boolean }) {
  const innerRef = useRef<HTMLDivElement>(null);
  const [needsCollapse, setNeedsCollapse] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    // Skip height measurement during streaming to avoid layout thrashing
    if (streaming) return;
    const el = innerRef.current;
    if (el && el.scrollHeight > COLLAPSE_HEIGHT) {
      setNeedsCollapse(true);
    }
  }, [children, streaming]);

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
          <ChevronDownIcon size={ICON.xs} />
          {getString('markdown-expand-full')}
        </button>
      )}
    </div>
  );
}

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
