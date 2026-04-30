/**
 * DiagramRenderer - Mermaid 图表渲染器
 *
 * 支持 ```mermaid 代码块的图表渲染
 * 基于 Mermaid.js 实现，支持流程图、序列图、甘特图等多种图表类型
 *
 * 关键设计：mermaid.js 需要 HTML document 才能渲染（创建临时 DOM 元素）。
 * Zotero 沙箱的 document 是 XUL document（无 body、不兼容 HTML DOM）。
 * 解决方案：initialize() 时动态创建 off-screen about:blank iframe，
 * 其 contentDocument 是标准 HTML document。渲染前临时 globalThis.document 替换，
 * 渲染后恢复。iframe 使用 off-screen positioning（非 display:none）以保持
 * SVG 布局测量功能（序列图、关系图需要）。
 *
 * @since 2026-04-07
 */

import mermaid from "mermaid";

export class DiagramRenderer {
  private static instance: DiagramRenderer | null = null;
  private isInitialized = false;
  private cache: Map<string, string> = new Map();
  private idCounter = 0;
  /** Mutex to prevent concurrent globalThis.document swaps */
  private renderLock: Promise<void> = Promise.resolve();

  /** HTML document for mermaid rendering — off-screen iframe's contentDocument */
  private htmlDocument: Document | null = null;
  /** Reference to the iframe element for cleanup */
  private iframeElement: HTMLIFrameElement | null = null;

  static getInstance(): DiagramRenderer {
    if (!DiagramRenderer.instance) {
      DiagramRenderer.instance = new DiagramRenderer();
    }
    return DiagramRenderer.instance;
  }

  /**
   * Set a pre-existing HTML document for rendering.
   * Used as fallback if initialize(parentDoc) was not called.
   */
  setHtmlDocument(doc: Document): void {
    this.htmlDocument = doc;
  }

  /**
   * Initialize Mermaid by creating an off-screen iframe for the HTML document context.
   * @param parentDoc — any document (including XUL) used to create the iframe element
   */
  async initialize(parentDoc?: Document): Promise<void> {
    if (this.isInitialized) return;

    // Create off-screen iframe for a real HTML document context.
    // Must be off-screen (not display:none) so SVG elements can be laid out
    // and measured — needed for sequence diagrams, ER diagrams, gantt charts.
    if (parentDoc && !this.htmlDocument) {
      try {
        const iframe = parentDoc.createElementNS(
          'http://www.w3.org/1999/xhtml', 'iframe'
        ) as HTMLIFrameElement;
        iframe.setAttribute('src', 'about:blank');
        iframe.setAttribute('id', 'leadero-mermaid-context');
        iframe.style.cssText =
          'position:absolute;top:-9999px;left:-9999px;width:1200px;height:800px;border:none;';

        // Append to root element — XUL windows use documentElement, HTML uses body
        const root = parentDoc.documentElement || parentDoc.body;
        if (root) {
          root.appendChild(iframe);
          // about:blank iframe loads synchronously — contentDocument available now
          const doc = iframe.contentDocument;
          if (doc) {
            this.htmlDocument = doc;
            this.iframeElement = iframe;
          }
        }
      } catch {
        // If iframe creation fails, htmlDocument stays null — setHtmlDocument fallback
      }
    }

    if (this.htmlDocument) {
      const origDoc = (globalThis as any).document;
      (globalThis as any).document = this.htmlDocument;
      try {
        mermaid.initialize({
          startOnLoad: false,
          theme: "default",
          securityLevel: "strict",
        });
      } catch {
        // initialize() may fail; render() might still work
      } finally {
        (globalThis as any).document = origDoc;
      }
    }

    this.isInitialized = true;
  }

  /**
   * Render a single Mermaid diagram.
   * Uses a mutex to prevent concurrent globalThis.document swaps.
   */
  async renderDiagram(code: string): Promise<string> {
    const cacheKey = code.trim();
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!;
    }

    // Acquire lock — prevents concurrent document swaps
    let releaseLock!: () => void;
    const waitForLock = new Promise<void>(resolve => { releaseLock = resolve; });
    const prevLock = this.renderLock;
    this.renderLock = waitForLock;

    try {
      await prevLock;

      const origDoc = (globalThis as any).document;
      if (this.htmlDocument) {
        (globalThis as any).document = this.htmlDocument;
      }

      try {
        const id = `mermaid-${++this.idCounter}`;
        const { svg } = await mermaid.render(id, code);

        if (svg && svg.length > 0) {
          this.cache.set(cacheKey, svg);
          return svg;
        }
        return "";
      } catch (error: any) {
        return `__MERMAID_ERROR__:${error?.message || String(error)}`;
      } finally {
        (globalThis as any).document = origDoc;
      }
    } finally {
      releaseLock();
    }
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  /**
   * Async render all Mermaid blocks in text.
   */
  async renderTextAsync(text: string): Promise<string> {
    if (!text.includes("```mermaid")) return text;

    let result = text;
    const matches = text.matchAll(/```mermaid\n([\s\S]*?)\n```/g);

    for (const match of matches) {
      const fullBlock = match[0];
      const code = match[1].trim();
      if (!code) continue;

      if (this.cache.has(code)) {
        const svg = this.cache.get(code)!;
        result = result.replace(fullBlock, `<div class="mermaid">${svg}</div>`);
        continue;
      }

      if (this.isInitialized) {
        const svg = await this.renderDiagram(code);
        if (svg && !svg.startsWith("__MERMAID_ERROR__")) {
          result = result.replace(fullBlock, `<div class="mermaid">${svg}</div>`);
        } else {
          const errMsg = svg?.replace("__MERMAID_ERROR__:", "") || "unknown error";
          result = result.replace(
            fullBlock,
            `<pre class="mermaid-error"><code>${this.escapeHtml(code)}</code></pre><div class="mermaid-error" style="font-size:11px;color:#e55;padding:4px 8px;">Mermaid error: ${this.escapeHtml(errMsg)}</div>`
          );
        }
      }
    }

    return result;
  }

  isReady(): boolean {
    return this.isInitialized;
  }

  clearCache(): void {
    this.cache.clear();
  }

  destroy(): void {
    // Remove the off-screen iframe from DOM
    if (this.iframeElement?.parentNode) {
      this.iframeElement.parentNode.removeChild(this.iframeElement);
    }
    this.iframeElement = null;
    this.htmlDocument = null;
    this.cache.clear();
    this.isInitialized = false;
    DiagramRenderer.instance = null;
  }
}
