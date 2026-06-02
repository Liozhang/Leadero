/**
 * MathRenderer - Math formula renderer
 *
 * Supports LaTeX inline ($...$) and block-level ($$...$$) syntax
 * Based on KaTeX, lightweight and high-performance
 *
 * Design considerations:
 * 1. Lazy initialization to avoid module top-level execution issues
 * 2. Caching mechanism to avoid redundant rendering
 * 3. Error tolerance: individual formula errors don't affect overall rendering
 * 4. Dark mode adaptation
 * 5. Memory leak prevention: singleton + destroy cleanup
 *
 * Lifecycle:
 * - initialize(): called once in startup()
 * - destroy(): called in shutdown()
 *
 * @since 2026-04-07
 */

export class MathRenderer {
  private static instance: MathRenderer | null = null;
  private katex: any = null;
  private cache: Map<string, string> = new Map();
  private isInitialized = false;

  /**
   * Get singleton instance
   */
  static getInstance(): MathRenderer {
    if (!MathRenderer.instance) {
      MathRenderer.instance = new MathRenderer();
    }
    return MathRenderer.instance;
  }

  /**
   * Initialize KaTeX (lazy load)
   * Supports two modes: bundled inline or CDN dynamic load
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      // Option A: Import from node_modules (bundled)
      this.katex = await import("katex");
      this.isInitialized = true;
    } catch (error) {
      // Option B: Dynamic CDN load (fallback)
      await this.loadFromCDN();
      this.isInitialized = true;
    }
  }

  /**
   * Load KaTeX from CDN (fallback)
   */
  private async loadFromCDN(): Promise<void> {
    return new Promise((resolve, reject) => {
      // Load CSS
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css";
      link.onload = () => {
        // Load JS
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js";
        script.onload = () => {
          // @ts-ignore
          this.katex = window.katex;
          resolve();
        };
        script.onerror = (_e: Event) => reject(new Error("KaTeX JS CDN load failed"));
        document.head.appendChild(script);
      };
      link.onerror = () => reject(new Error("KaTeX CSS CDN load failed"));
      document.head.appendChild(link);
    });
  }

  /**
   * Render a single LaTeX formula
   * @param latex LaTeX source code
   * @param displayMode true=block-level ($$), false=inline ($)
   * @param color Color (for dark mode adaptation, optional)
   * @returns Rendered HTML string
   */
  render(latex: string, displayMode: boolean = false, color?: string): string {
    const cacheKey = `${displayMode ? "D" : "I"}:${latex}:${color || "default"}`;

    // Check cache
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!;
    }

    if (!this.katex) {
      return `<code class="latex-raw">${this.escapeHtml(latex)}</code>`;
    }

    try {
      const html = this.katex.renderToString(latex, {
        displayMode,
        throwOnError: false,  // Don't throw; return error indicator
        errorColor: "#cc0000",
        trust: false,  // Disallow \htmlId etc. to prevent HTML injection
        strict: false,  // Lenient mode
        output: "html",  // Avoid MathML mathvariant='bold' deprecation warning
      });

      // Apply color (theme adaptation)
      let finalHtml = html;
      if (color) {
        finalHtml = `<span style="color: ${color}">${html}</span>`;
      }

      this.cache.set(cacheKey, finalHtml);
      return finalHtml;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return `<code class="latex-error" title="${this.escapeHtml(message)}">${this.escapeHtml(latex)}</code>`;
    }
  }

  /**
   * Batch render LaTeX formulas in text
   * Supports syntax: $inline$ and $$display$$
   *
   * @param text Text containing LaTeX formulas
   * @returns Rendered HTML
   */
  renderText(text: string): string {
    // Fast path: no formula markers
    if (!text.includes("$")) {
      return text;
    }

    // Skip already-rendered content (contains katex markers)
    if (text.includes("katex")) {
      return text;
    }

    let result = text;

    // Regex match $$...$$ (block-level) - non-greedy
    result = result.replace(/\$\$([\s\S]*?)\$\$/g, (match, formula) => {
      const trimmed = formula.trim();
      if (!trimmed) return match;  // Empty formula preserved as-is
      return this.render(trimmed, true);
    });

    // Regex match $...$ (inline, excluding already-matched $$)
    // Use negative lookahead to ensure it's not $$...$$
    result = result.replace(/\$(?!\$)([^\$\n]+?)\$/g, (match, formula) => {
      const trimmed = formula.trim();
      if (!trimmed) return match;
      return this.render(trimmed, false);
    });

    return result;
  }

  /**
   * HTML escape (security protection)
   */
  private escapeHtml(text: string): string {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  /**
   * Check if initialized
   */
  isReady(): boolean {
    return this.isInitialized && this.katex !== null;
  }

  /**
   * Clear cache
   */
  clearCache(): void {
    this.cache.clear();
  }

  /**
   * Destroy (memory leak prevention)
   */
  destroy(): void {
    this.katex = null;
    this.cache.clear();
    this.isInitialized = false;
    MathRenderer.instance = null;
  }
};
