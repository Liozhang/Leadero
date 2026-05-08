/**
 * Hook for lazy-initializing math and diagram renderers.
 *
 * In iframe mode: initializes renderers locally (KaTeX/mermaid via CDN, markdown-it via bundle).
 * In legacy mode: proxies to backend via leaderoAPI.render.
 *
 * Keeps renderers in refs to avoid re-renders.
 */

import { useEffect, useRef, useState } from 'react';
import { runningInIframe } from '../utils/bridge';

export interface Renderers {
  markdownToHtml(text: string): string;
  renderLatex(html: string): string;
  renderMermaidAsync(content: string): Promise<string>;
  isMathReady(): boolean;
  isDiagramReady(): boolean;
}

/** Null renderer that returns input unchanged */
const nullRenderers: Renderers = {
  markdownToHtml: (t) => t,
  renderLatex: (h) => h,
  renderMermaidAsync: async (c) => c,
  isMathReady: () => false,
  isDiagramReady: () => false,
};

export function useRenderers() {
  const renderersRef = useRef<Renderers>(nullRenderers);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (runningInIframe()) {
      // Iframe mode: initialize renderers locally
      return initLocalRenderers(renderersRef, setReady);
    } else {
      // Legacy mode: proxy to backend via window.leaderoAPI.render
      return initBackendRenderers(renderersRef, setReady);
    }
  }, []);

  return { renderers: renderersRef.current, ready };
}

/**
 * Initialize renderers locally in the iframe (standard HTML document).
 * KaTeX is bundled into reactBundle.js via rehype-katex (dynamic import).
 * Mermaid is loaded locally via chrome:// in chat.html.
 * markdown-it is bundled into reactBundle.js.
 */
function initLocalRenderers(
  renderersRef: React.MutableRefObject<Renderers>,
  setReady: (r: boolean) => void,
): () => void {
  let cancelled = false;

  async function init() {
    if (cancelled) return;

    let markdownToHtml = (t: string) => t;
    let renderLatex = (h: string) => h;
    let renderMermaidAsync = async (c: string) => c;
    let mathReady = false;
    let diagramReady = false;

    // markdown-it: bundled into reactBundle.js
    try {
      const mod = await import('markdown-it');
      const md = (mod.default || mod)();
      markdownToHtml = (text: string) => md.render(text);
    } catch { /* markdown-it not available, passthrough */ }

    // KaTeX: bundled via rehype-katex into reactBundle.js — use dynamic import
    try {
      const katex = await import('katex');
      if (katex?.default) {
        renderLatex = (html: string) => renderKatex(katex.default, html);
        mathReady = true;
      }
    } catch { /* katex not available in bundle */ }

    // Mermaid: loaded via async CDN in chat.html, may not be ready yet
    // Poll for window.mermaid (CDN loads asynchronously)
    diagramReady = !!(await pollForGlobal('mermaid', 3000));
    if (diagramReady) {
      renderMermaidAsync = async (content: string) => {
        try {
          const mermaid = (window as any).mermaid;
          const id = `mermaid-${Date.now()}`;
          const { svg } = await mermaid.render(id, content);
          return svg;
        } catch (e: any) {
          return `<div class="mermaid-error" style="color:#cc0000;">Mermaid error: ${e.message || e}</div>`;
        }
      };
    }

    if (cancelled) return;

    renderersRef.current = {
      markdownToHtml,
      renderLatex,
      renderMermaidAsync,
      isMathReady: () => mathReady,
      isDiagramReady: () => diagramReady,
    };
    setReady(true);
  }

  init();
  return () => { cancelled = true; };
}

/** Shared KaTeX renderToString options (only displayMode differs) */
const KATEX_BASE = {
  throwOnError: false,
  errorColor: '#cc0000',
  trust: false,
  strict: false,
  output: 'html' as const,
};

/**
 * Render LaTeX using KaTeX's renderToString (sync).
 */
function renderKatex(katex: any, html: string): string {
  if (!html.includes('$')) return html;
  if (html.includes('katex')) return html;

  let result = html;

  // Block-level $$...$$
  result = result.replace(/\$\$([\s\S]*?)\$\$/g, (match, formula) => {
    const trimmed = formula.trim();
    if (!trimmed) return match;
    try {
      return katex.renderToString(trimmed, { ...KATEX_BASE, displayMode: true });
    } catch {
      return `<code class="latex-error">${trimmed}</code>`;
    }
  });

  // Inline $...$
  result = result.replace(/\$(?!\$)([^\$\n]+?)\$/g, (match, formula) => {
    const trimmed = formula.trim();
    if (!trimmed) return match;
    try {
      return katex.renderToString(trimmed, { ...KATEX_BASE, displayMode: false });
    } catch {
      return `<code class="latex-error">${trimmed}</code>`;
    }
  });

  return result;
}

/**
 * Poll for a global variable on window (e.g. CDN-loaded katex/mermaid).
 * Returns the value if found within timeoutMs, otherwise null.
 */
function pollForGlobal(name: string, timeoutMs: number): Promise<any> {
  return new Promise((resolve) => {
    const w = window as any;
    if (w[name]) { resolve(w[name]); return; }
    const start = Date.now();
    const interval = setInterval(() => {
      if (w[name]) { clearInterval(interval); resolve(w[name]); }
      else if (Date.now() - start > timeoutMs) { clearInterval(interval); resolve(null); }
    }, 100);
  });
}

/**
 * Legacy mode: proxy render calls to backend via window.leaderoAPI.render.
 */
function initBackendRenderers(
  renderersRef: React.MutableRefObject<Renderers>,
  setReady: (r: boolean) => void,
): () => void {
  let attempts = 0;
  let interval: number | undefined;

  function tryInit() {
    const api = (window as any).leaderoAPI;
    if (api?.render) {
      renderersRef.current = {
        markdownToHtml: (text: string) => api.render.markdownToHtml(text),
        renderLatex: (html: string) => api.render.renderLatex(html),
        renderMermaidAsync: (content: string) => api.render.renderMermaidAsync(content),
        isMathReady: () => api.render.isMathReady(),
        isDiagramReady: () => api.render.isDiagramReady(),
      };
      setReady(true);
      if (interval) clearInterval(interval);
    }
    attempts++;
    if (attempts > 20 && interval) clearInterval(interval);
  }

  tryInit();
  interval = window.setInterval(tryInit, 200) as unknown as number;
  return () => { if (interval) clearInterval(interval); };
}
