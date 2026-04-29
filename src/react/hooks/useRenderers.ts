/**
 * Hook for lazy-initializing math and diagram renderers via bridge API.
 * Keeps renderers in refs to avoid re-renders.
 */

import { useEffect, useRef, useState } from 'react';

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
    } else {
      // API not ready yet — poll briefly
      let attempts = 0;
      const interval = setInterval(() => {
        const a = (window as any).leaderoAPI;
        if (a?.render) {
          renderersRef.current = {
            markdownToHtml: (text: string) => a.render.markdownToHtml(text),
            renderLatex: (html: string) => a.render.renderLatex(html),
            renderMermaidAsync: (content: string) => a.render.renderMermaidAsync(content),
            isMathReady: () => a.render.isMathReady(),
            isDiagramReady: () => a.render.isDiagramReady(),
          };
          setReady(true);
          clearInterval(interval);
        }
        attempts++;
        if (attempts > 20) clearInterval(interval);
      }, 200);

      return () => clearInterval(interval);
    }
  }, []);

  return { renderers: renderersRef.current, ready };
}
