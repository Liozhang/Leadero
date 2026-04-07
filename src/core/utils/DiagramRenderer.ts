/**
 * DiagramRenderer - Mermaid 图表渲染器
 *
 * 支持 ```mermaid 代码块的图表渲染
 * 基于 Mermaid.js 实现，支持流程图、序列图、甘特图等多种图表类型
 *
 * 设计考虑:
 * 1. 延迟初始化，避免模块顶层执行问题
 * 2. 缓存机制，避免重复渲染
 * 3. 容错处理，单个图表错误不影响整体渲染
 * 4. 暗色模式适配（mermaid 自动检测 prefers-color-scheme）
 * 5. 内存泄漏防护：单例 + destroy 清理
 * 6. XUL 安全：输出为纯 SVG，通过 DOMParser 安全注入
 *
 * 生命周期:
 * - initialize(): 在 onStartup() 中调用一次
 * - destroy(): 在 onShutdown() 中调用
 *
 * @since 2026-04-07
 */

export class DiagramRenderer {
  private static instance: DiagramRenderer | null = null;
  private mermaid: any = null;
  private isInitialized = false;
  private cache: Map<string, string> = new Map();
  private idCounter = 0;

  /**
   * 获取单例实例
   */
  static getInstance(): DiagramRenderer {
    if (!DiagramRenderer.instance) {
      DiagramRenderer.instance = new DiagramRenderer();
    }
    return DiagramRenderer.instance;
  }

  /**
   * 初始化 Mermaid（延迟加载）
   * 支持两种模式：打包内嵌 或 CDN 动态加载
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      this.mermaid = await import("mermaid");
      this.mermaid.initialize({
        startOnLoad: false,
        theme: "default",
        securityLevel: "loose",
      });
      this.isInitialized = true;
    } catch (error) {
      await this.loadFromCDN();
      this.isInitialized = true;
    }
  }

  /**
   * 从 CDN 加载 Mermaid（备用方案）
   */
  private async loadFromCDN(): Promise<void> {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js";
      script.onload = () => {
        // @ts-ignore
        this.mermaid = window.mermaid;
        try {
          this.mermaid.initialize({
            startOnLoad: false,
            theme: "default",
            securityLevel: "loose",
          });
        } catch (e) {
          // ignore init errors
        }
        resolve();
      };
      script.onerror = () => reject(new Error("Mermaid CDN load failed"));
      document.head.appendChild(script);
    });
  }

  /**
   * 渲染单个 Mermaid 图表
   * @param code Mermaid 语法代码（不含 ```mermaid 标记）
   * @returns 渲染后的 SVG HTML 字符串，失败返回空字符串
   */
  async renderDiagram(code: string): Promise<string> {
    if (!this.mermaid) {
      return "";
    }

    const cacheKey = code.trim();
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!;
    }

    try {
      const id = `mermaid-${++this.idCounter}`;
      const { svg } = await this.mermaid.render(id, code);

      if (svg && svg.length > 0) {
        this.cache.set(cacheKey, svg);
        return svg;
      }
      return "";
    } catch (error: any) {
      // Return error marker so caller can display diagnostics
      return `__MERMAID_ERROR__:${error?.message || String(error)}`;
    }
  }

  /**
   * HTML 转义（用于错误显示）
   */
  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  /**
   * 异步渲染文本中的 Mermaid 图表
   * @param text 包含 Mermaid 代码块的文本
   * @returns Promise<渲染后的 HTML>
   */
  async renderTextAsync(text: string): Promise<string> {
    if (!text.includes("```mermaid")) {
      return text;
    }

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

      if (this.isInitialized && this.mermaid) {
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

  /**
   * 检查是否已初始化
   */
  isReady(): boolean {
    return this.isInitialized && this.mermaid !== null;
  }

  /**
   * 清空缓存
   */
  clearCache(): void {
    this.cache.clear();
  }

  /**
   * 销毁（符合内存泄漏防护）
   * 清空引用，便于垃圾回收
   */
  destroy(): void {
    this.mermaid = null;
    this.cache.clear();
    this.isInitialized = false;
    DiagramRenderer.instance = null;
  }
}
