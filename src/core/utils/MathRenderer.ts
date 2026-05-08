/**
 * MathRenderer - 数学公式渲染器
 *
 * 支持 LaTeX 内联 ($...$) 和块级 ($$...$$) 语法
 * 基于 KaTeX 实现，轻量级且高性能
 *
 * 设计考虑:
 * 1. 延迟初始化，避免模块顶层执行问题
 * 2. 缓存机制，避免重复渲染
 * 3. 容错处理，单个公式错误不影响整体渲染
 * 4. 暗色模式适配
 * 5. 内存泄漏防护：单例 + destroy 清理
 *
 * 生命周期:
 * - initialize(): 在 startup() 中调用一次
 * - destroy(): 在 shutdown() 中调用
 *
 * @since 2026-04-07
 */

export class MathRenderer {
  private static instance: MathRenderer | null = null;
  private katex: any = null;
  private cache: Map<string, string> = new Map();
  private isInitialized = false;

  /**
   * 获取单例实例
   */
  static getInstance(): MathRenderer {
    if (!MathRenderer.instance) {
      MathRenderer.instance = new MathRenderer();
    }
    return MathRenderer.instance;
  }

  /**
   * 初始化 KaTeX（延迟加载）
   * 支持两种模式：打包内嵌 或 CDN 动态加载
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      // 方案 A: 从 node_modules 导入（打包时包含）
      this.katex = await import("katex");
      this.isInitialized = true;
    } catch (error) {
      // 方案 B: 动态加载 CDN（备用）
      await this.loadFromCDN();
      this.isInitialized = true;
    }
  }

  /**
   * 从 CDN 加载 KaTeX（备用方案）
   */
  private async loadFromCDN(): Promise<void> {
    return new Promise((resolve, reject) => {
      // 加载 CSS
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css";
      link.onload = () => {
        // 加载 JS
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
   * 渲染单个 LaTeX 公式
   * @param latex LaTeX 源码
   * @param displayMode true=块级（$$），false=内联（$）
   * @param color 颜色（适配暗色模式，可选）
   * @returns 渲染后的 HTML 字符串
   */
  render(latex: string, displayMode: boolean = false, color?: string): string {
    const cacheKey = `${displayMode ? "D" : "I"}:${latex}:${color || "default"}`;

    // 检查缓存
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!;
    }

    if (!this.katex) {
      return `<code class="latex-raw">${this.escapeHtml(latex)}</code>`;
    }

    try {
      const html = this.katex.renderToString(latex, {
        displayMode,
        throwOnError: false,  // 不抛异常，返回错误提示
        errorColor: "#cc0000",
        trust: false,  // 禁止 \htmlId 等命令，防止 HTML 注入
        strict: false,  // 宽松模式
        output: "html",  // 避免 MathML mathvariant='bold' deprecation 警告
      });

      // 应用颜色（适配主题）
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
   * 批量渲染文本中的 LaTeX 公式
   * 支持语法: $inline$ 和 $$display$$
   *
   * @param text 包含 LaTeX 公式的文本
   * @returns 渲染后的 HTML
   */
  renderText(text: string): string {
    // 快速路径：无公式符号
    if (!text.includes("$")) {
      return text;
    }

    // 防止重复渲染（已包含 katex 标记的跳过）
    if (text.includes("katex")) {
      return text;
    }

    let result = text;

    // 正则匹配 $$...$$ (块级) - 非贪婪匹配
    result = result.replace(/\$\$([\s\S]*?)\$\$/g, (match, formula) => {
      const trimmed = formula.trim();
      if (!trimmed) return match;  // 空公式保留原样
      return this.render(trimmed, true);
    });

    // 正则匹配 $...$ (内联，排除 $$ 已匹配的)
    // 使用负向查找确保不是 $$...$$
    result = result.replace(/\$(?!\$)([^\$\n]+?)\$/g, (match, formula) => {
      const trimmed = formula.trim();
      if (!trimmed) return match;
      return this.render(trimmed, false);
    });

    return result;
  }

  /**
   * HTML 转义（安全防护）
   */
  private escapeHtml(text: string): string {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  /**
   * 检查是否已初始化
   */
  isReady(): boolean {
    return this.isInitialized && this.katex !== null;
  }

  /**
   * 清空缓存
   */
  clearCache(): void {
    this.cache.clear();
  }

  /**
   * 销毁（符合内存泄漏防护）
   */
  destroy(): void {
    this.katex = null;
    this.cache.clear();
    this.isInitialized = false;
    MathRenderer.instance = null;
  }
};
