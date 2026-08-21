/**
 * DiagramRenderer - Mermaid diagram renderer
 *
 * Renders diagrams from ```mermaid code blocks.
 * Based on Mermaid.js, supports flowcharts, sequence diagrams, Gantt charts, and more.
 *
 * Key design: mermaid.js requires an HTML document to render (creates temporary DOM elements).
 * Zotero's leadero.js loads in a XUL window where document is a XUL document.
 * When mermaid initializes, it captures the XUL document via closure; swapping
 * globalThis.document afterwards cannot change its internal reference
 * (d3's htmlConstant accesses this.ownerDocument).
 *
 * Solution: bundle mermaid separately as mermaid-standalone.js and load it
 * in an off-screen iframe. The iframe's contentDocument is a standard HTML document,
 * so mermaid naturally captures the HTML document during initialization
 * and all DOM operations work correctly.
 *
 * Build process: scripts/build-mermaid.cjs uses esbuild to bundle mermaid into
 * addon/content/scripts/mermaid-standalone.js, loaded via chrome:// URL into the iframe.
 *
 * @since 2026-04-07
 */

import { escapeHtml } from "../../utils/escapeHtml";

export class DiagramRenderer {
  private static instance: DiagramRenderer | null = null;
  private isInitialized = false;
  /** Single init promise — prevents duplicate initialization */
  private initPromise: Promise<void> | null = null;
  private cache: Map<string, string> = new Map();
  private idCounter = 0;
  /** Mutex to prevent concurrent renders (mermaid uses element IDs internally) */
  private renderLock: Promise<void> = Promise.resolve();
  /** Reference to the off-screen iframe element */
  private iframeElement: HTMLIFrameElement | null = null;
  /** mermaid API handle (iframe window), for theme re-init on light/dark switch */
  private mermaidApi: any = null;
  /** Theme applied at last mermaid.initialize — "default" | "dark" */
  private appliedTheme: string | null = null;

  /**
   * Current mermaid theme derived from the OS/Zotero color scheme.
   * In chrome documents prefers-color-scheme follows Zotero's theme pref,
   * matching the iframe UI (leadero-tokens.css dark block).
   */
  private currentMermaidTheme(): "default" | "dark" {
    try {
      return typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "default";
    } catch (e) {
      Zotero.debug("[Leadero] " + e);
      return "default";
    }
  }

  /**
   * Re-initialize mermaid when the color scheme flipped since last init.
   * Must be called under the render lock (shared element IDs).
   */
  private syncMermaidTheme(): void {
    if (!this.mermaidApi || typeof this.mermaidApi.initialize !== "function") {
      return;
    }
    const theme = this.currentMermaidTheme();
    if (theme === this.appliedTheme) return;
    this.mermaidApi.initialize({
      startOnLoad: false,
      theme,
      securityLevel: "strict",
    });
    this.appliedTheme = theme;
    // Cached SVGs embed theme colors — drop them so renders pick up the new theme
    this.cache.clear();
  }

  static getInstance(): DiagramRenderer {
    if (!DiagramRenderer.instance) {
      DiagramRenderer.instance = new DiagramRenderer();
    }
    return DiagramRenderer.instance;
  }

  /**
   * Initialize the off-screen iframe and load mermaid into it.
   *
   * Creates an about:blank iframe positioned off-screen (not display:none,
   * to preserve SVG layout measurements for sequence/ER/gantt diagrams).
   * Loads mermaid-standalone.js via chrome:// URL into the iframe.
   * Falls back to CDN if chrome:// loading fails.
   *
   * Thread-safe: multiple calls await the same init promise.
   */
  async initialize(parentDoc?: Document): Promise<void> {
    if (this.isInitialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = this._initialize(parentDoc);
    return this.initPromise;
  }

  private async _initialize(parentDoc?: Document): Promise<void> {
    if (!parentDoc) {
      this.isInitialized = true;
      return;
    }

    try {
      // Create off-screen iframe with live layout for SVG measurements
      const iframe = parentDoc.createElementNS(
        "http://www.w3.org/1999/xhtml",
        "iframe"
      ) as HTMLIFrameElement;
      iframe.setAttribute("src", "about:blank");
      iframe.setAttribute("id", "leadero-mermaid-context");
      iframe.style.cssText =
        "position:absolute;top:-9999px;left:-9999px;width:1200px;height:800px;border:none;";

      const root = parentDoc.documentElement || parentDoc.body;
      if (!root) {
        this.isInitialized = true;
        return;
      }

      root.appendChild(iframe);

      // Wait for iframe to load (about:blank loads synchronously but be safe)
      await new Promise<void>((resolve, reject) => {
        const onLoad = () => {
          resolve();
          cleanup();
        };
        const onError = () => {
          reject(new Error("iframe load failed"));
          cleanup();
        };
        const cleanup = () => {
          iframe.removeEventListener("load", onLoad);
          iframe.removeEventListener("error", onError);
        };
        iframe.addEventListener("load", onLoad);
        iframe.addEventListener("error", onError);
      });

      const doc = iframe.contentDocument;
      const win = iframe.contentWindow;
      if (!doc || !win) {
        this.isInitialized = true;
        return;
      }

      // Load mermaid into the iframe context
      await this.loadMermaid(doc, win);

      this.iframeElement = iframe;
    } catch (e) {
      Zotero.debug("[Leadero] " + e);
      // Initialization failed — mermaid won't be available
    }

    this.isInitialized = true;
  }

  /**
   * Load mermaid library into the iframe via <script> tag.
   * Tries chrome:// URL first (bundled with extension), falls back to CDN.
   */
  private async loadMermaid(doc: Document, win: Window): Promise<void> {
    const scriptUrls = [
      "chrome://leadero/content/scripts/mermaid-standalone.js",
      "https://cdn.jsdelivr.net/npm/mermaid@11.16.0/dist/mermaid.min.js",
    ];

    for (const url of scriptUrls) {
      try {
        await new Promise<void>((resolve, reject) => {
          const script = doc.createElement("script");
          script.src = url;
          script.onload = () => resolve();
          script.onerror = () => reject(new Error(`Failed to load: ${url}`));
          (doc.head || doc.documentElement!).appendChild(script);
        });

        // Verify mermaid is available and initialize it
        const m = (win as any).mermaid;
        if (m && typeof m.initialize === "function") {
          this.mermaidApi = m;
          const theme = this.currentMermaidTheme();
          m.initialize({
            startOnLoad: false,
            theme,
            securityLevel: "strict",
          });
          this.appliedTheme = theme;
          return; // Success
        }
      } catch (e) {
        Zotero.debug("[Leadero] " + e);
        // Try next URL
      }
    }
  }

  /**
   * Render a single Mermaid diagram.
   * Runs entirely inside the off-screen iframe where mermaid's document
   * is a standard HTML document — no XUL compatibility issues.
   */
  async renderDiagram(code: string): Promise<string> {
    const cacheKey = code.trim();
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!;
    }

    // Ensure initialization is complete before rendering
    await this.initialize();

    // Acquire lock — prevents concurrent mermaid.render() calls (shared element IDs)
    let releaseLock!: () => void;
    const waitForLock = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    const prevLock = this.renderLock;
    this.renderLock = waitForLock;

    try {
      await prevLock;

      const win = this.iframeElement?.contentWindow;
      const mermaid = win ? (win as any).mermaid : null;

      if (!mermaid) {
        return "__MERMAID_ERROR__:Mermaid not available — failed to load in iframe";
      }

      // Follow light/dark switches between renders (clears theme-colored cache)
      this.syncMermaidTheme();

      try {
        const id = `mermaid-${++this.idCounter}`;
        const result = await mermaid.render(id, code);
        const svg = result.svg || result;

        if (svg && svg.length > 0) {
          this.cache.set(cacheKey, svg);
          return svg;
        }
        return "";
      } catch (error: any) {
        return `__MERMAID_ERROR__:${error?.message || String(error)}`;
      }
    } finally {
      releaseLock();
    }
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
            `<pre class="mermaid-error"><code>${escapeHtml(code)}</code></pre><div class="mermaid-error" style="font-size:11px;color:#e55;padding:4px 8px;">Mermaid error: ${escapeHtml(errMsg)}</div>`
          );
        }
      }
    }

    return result;
  }

  isReady(): boolean {
    return this.isInitialized && !!this.iframeElement?.contentWindow?.mermaid;
  }

  clearCache(): void {
    this.cache.clear();
  }

  destroy(): void {
    if (this.iframeElement?.parentNode) {
      this.iframeElement.parentNode.removeChild(this.iframeElement);
    }
    this.iframeElement = null;
    this.cache.clear();
    this.isInitialized = false;
    this.initPromise = null;
    DiagramRenderer.instance = null;
  }
}
