/**
 * Lazy-load KaTeX CSS on demand.
 *
 * katex-bundled.css (~370KB with base64 fonts) is no longer bundled
 * into reactBundle.js. Instead, it's fetched from chrome:// at runtime
 * when math content is first rendered, then injected as a <style> tag.
 */

let loaded = false;
let loading: Promise<void> | null = null;

const KATEX_CSS_URL = 'chrome://leadero/content/css/katex-bundled.css';

export function loadKatexStyles(): Promise<void> {
  if (loaded) return Promise.resolve();
  if (loading) return loading;

  loading = new Promise<void>((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', KATEX_CSS_URL, true);
    xhr.overrideMimeType('text/css');
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const target = document.head || document.documentElement;
        if (target) {
          const style = document.createElement('style');
          style.textContent = xhr.responseText;
          target.appendChild(style);
        }
      }
      // Treat both success and failure as terminal — no retries.
      // Missing CSS only degrades formula styling, never breaks functionality.
      loaded = true;
      loading = null;
      resolve();
    };
    xhr.onerror = () => {
      loaded = true;
      loading = null;
      resolve();
    };
    xhr.send();
  });
  return loading;
}

/** Check if text contains math markers: $...$ or $$...$$ or \(...\) or \[...\] */
export function hasMathContent(text: string): boolean {
  return /\$\$|\$[^$\n]|\\\(|\\\[/.test(text);
}
