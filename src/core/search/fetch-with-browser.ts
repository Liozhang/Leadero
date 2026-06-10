/**
 * fetch-with-browser — 使用 Zotero HiddenBrowser 进行 JS 渲染
 *
 * 当静态 HTML 提取结果不足时（SPA 页面），利用 Zotero 内置的
 * HiddenBrowser API 加载页面并执行 JavaScript，获取渲染后内容。
 *
 * 整体流程：静态提取 → SPA 检测 → HiddenBrowser 渲染 → 质量比较 → 择优返回
 * 任何环节失败都透明降级到静态结果。
 */

/** 计数信号量，限制并发 HiddenBrowser 实例数 */
class Semaphore {
  private queue: Array<() => void> = [];
  private running = 0;

  constructor(private readonly max: number) {}

  /** 获取一个槽位，返回 Promise<release 函数> */
  acquire(): Promise<() => void> {
    return new Promise<() => void>((resolve) => {
      const tryRun = () => {
        if (this.running < this.max) {
          this.running++;
          let released = false;
          const release = () => {
            if (released) return; // 幂等保护
            released = true;
            this.running--;
            if (this.queue.length > 0) {
              const next = this.queue.shift()!;
              next();
            }
          };
          resolve(release);
        } else {
          this.queue.push(tryRun);
        }
      };
      tryRun();
    });
  }
}

/** 全局信号量，最多 2 个并发浏览器实例 */
const browserSemaphore = new Semaphore(2);

/** HiddenBrowser 可用性缓存 */
let _hiddenBrowserAvailable: boolean | null = null;

/**
 * 检测 HiddenBrowser API 是否可用
 * 结果会被缓存；import 失败时会置为 false 防止重复尝试
 */
function isHiddenBrowserAvailable(): boolean {
  if (_hiddenBrowserAvailable !== null) return _hiddenBrowserAvailable;
  try {
    const mod = ChromeUtils.importESModule("chrome://zotero/content/HiddenBrowser.mjs");
    _hiddenBrowserAvailable = typeof mod.HiddenBrowser === "function";
  } catch {
    _hiddenBrowserAvailable = false;
  }
  return _hiddenBrowserAvailable;
}

/** 辅助：延迟指定毫秒 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 整体超时包装：限制整个操作的 wall time */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  const timer = delay(ms).then(() => null as T | null);
  return Promise.race([promise, timer]);
}

/**
 * SPA 检测所需的 DOM 快照数据
 * 由调用方在 removeSelectors 清理前提取，避免引用别名 bug
 */
export interface SpaCheckData {
  scriptCount: number;
  bodyChildCount: number;
  bodyTextLen: number;
  hasSpaRoot: boolean;
  hasNoscript: boolean;
  generatorMeta: string;
}

/**
 * SPA 检测：判断静态 HTML 提取结果是否可能来自需要 JS 渲染的页面
 *
 * @param html 原始 HTML 字符串
 * @param spaData removeSelectors 清理前提取的 DOM 快照
 * @param extractedText 静态提取的文本内容
 * @returns 是否需要 JS 渲染
 */
function needsJsRendering(html: string, spaData: SpaCheckData, extractedText: string): boolean {
  // 规则 1: HTML 很大但提取文本极少
  const textLen = extractedText.replace(/\s+/g, "").length;
  if (html.length > 5000 && textLen < 50) return true;

  // 规则 2: 常见 SPA 框架根节点
  if (spaData.hasSpaRoot) return true;

  // 规则 3: <noscript> 提示需要 JavaScript
  if (spaData.hasNoscript) return true;

  // 规则 4: 大量脚本但 body 内容极少
  if (spaData.scriptCount > 3 && spaData.bodyChildCount <= 2 && spaData.bodyTextLen < 50) return true;

  // 规则 5: meta generator 包含 SPA 框架标识
  if (/next\.js|nuxt|gatsby|create\s*react\s*app/.test(spaData.generatorMeta)) return true;

  // 规则 6: 非自然字符（代码字符）占比过高
  if (extractedText.length > 100) {
    const codeChars = (extractedText.match(/[{}()[\];=<>!&|+\-*\/\\]/g) || []).length;
    if (codeChars / extractedText.length > 0.3) return true;
  }

  // 规则 7: 未渲染的模板变量过多
  const templateVars = (extractedText.match(/\{\{[^}]*\}\}/g) || []).length;
  const wordCount = extractedText.split(/\s+/).length;
  if (templateVars > 3 && wordCount > 0 && templateVars > wordCount / 10) return true;

  return false;
}

/**
 * 文本密度算法：从 DOM 中找到主要内容区域
 *
 * @param doc DOM Document
 * @returns 最可能包含正文内容的元素
 */
function findBestContent(doc: Document): Element {
  // 优先使用语义化标签
  const article = doc.querySelector("article");
  if (article && (article.textContent || "").length > 200) return article;

  const main = doc.querySelector("main");
  if (main && main !== article && (main.textContent || "").length > 200) return main;

  // 文本密度 fallback：找到文本最密集的 div/section
  let bestScore = 0;
  let bestEl: Element | null = null;
  const divs = doc.querySelectorAll("div, section");
  const scanLimit = Math.min(divs.length, 200);
  for (let i = 0; i < scanLimit; i++) {
    const el = divs[i];
    const textLen = (el.textContent || "").replace(/\s+/g, "").length;
    const htmlLen = (el.innerHTML || "").length;
    if (htmlLen < 500 || textLen < 200) continue;
    const density = textLen / htmlLen;
    const score = textLen * density;
    if (score > bestScore) {
      bestScore = score;
      bestEl = el;
    }
  }
  return bestEl || doc.body || doc.documentElement;
}

/** fetchWithBrowser 返回的结果 */
export interface BrowserFetchResult {
  url: string;
  title: string;
  text: string;
  wordCount: number;
  sections: string[];
}

/** 整体操作超时（含 load + wait + extract），防止信号量永久占用 */
const TOTAL_TIMEOUT_MS = 20_000;

/**
 * 使用 HiddenBrowser 加载并渲染页面，提取文本内容
 *
 * 生命周期：acquire 信号量 → 创建 → load → wait → extract → destroy → release
 * finally 保证 destroy + release 必执行
 *
 * @param url 目标 URL
 * @param maxLength 最大文本长度
 * @returns 渲染结果，失败或质量不足时返回 null
 */
export async function fetchWithBrowser(url: string, maxLength: number): Promise<BrowserFetchResult | null> {
  // 可用性检查
  if (!isHiddenBrowserAvailable()) return null;

  // 获取信号量槽位
  const release = await browserSemaphore.acquire();

  let hiddenBrowser: any = null;

  try {
    // 动态导入并创建 HiddenBrowser 实例
    const mod = ChromeUtils.importESModule("chrome://zotero/content/HiddenBrowser.mjs");
    const HiddenBrowserClass = mod.HiddenBrowser;

    hiddenBrowser = new HiddenBrowserClass();

    // 整个加载-提取流程在超时保护内
    const result = await withTimeout(
      (async () => {
        // load() 内部已 await _createdPromise，无需手动等待
        const loaded = await hiddenBrowser.load(url);
        if (!loaded) return null;

        // 等待文档就绪，允许 2 秒交互缓冲（而非 5 秒）
        await hiddenBrowser.waitForDocument({ allowInteractiveAfter: 2000 });

        // 短延迟让 SPA 完成 hydration（简单策略，后续可优化为 DOM 稳定检测）
        await delay(2000);

        // 获取渲染后的页面数据
        const pageData = await hiddenBrowser.getPageData(["title", "bodyText", "documentHTML"]);

        let text = "";
        let title = pageData.title || "";
        let sections: string[] = [];

        // 优先使用 bodyText（已经是渲染后纯文本）
        const bodyText = (pageData.bodyText || "").replace(/\s+/g, " ").trim();
        if (bodyText.replace(/\s+/g, "").length >= 100) {
          text = bodyText;
        } else {
          // bodyText 质量不足，用 documentHTML 手动提取
          const html = pageData.documentHTML || "";
          if (!html) return null;

          const truncatedHtml = html.length > 500_000 ? html.substring(0, 500_000) : html;
          const parser = new DOMParser();
          const doc = parser.parseFromString(truncatedHtml, "text/html");

          if (!title) {
            title = doc.querySelector("title")?.textContent?.trim() || "";
          }

          // 移除干扰元素
          const removeSelectors = [
            "script", "style", "nav", "footer", "header", "aside",
            "iframe", "noscript", ".ad", ".advertisement", ".sidebar",
            ".comment", ".comments", "#comments",
          ];
          for (const sel of removeSelectors) {
            doc.querySelectorAll(sel).forEach((el: Element) => el.remove());
          }

          const source = findBestContent(doc);
          text = (source.textContent || "").replace(/\s+/g, " ").trim();

          source.querySelectorAll("h1, h2, h3").forEach((h: Element) => {
            const t = (h.textContent || "").trim();
            if (t.length > 0 && t.length < 200) sections.push(t);
          });
        }

        // 质量检查
        if (text.replace(/\s+/g, "").length < 100) return null;

        // 截断
        if (text.length > maxLength) {
          text = text.substring(0, maxLength) + "...";
        }

        return { url, title, text, sections };
      })(),
      TOTAL_TIMEOUT_MS,
    );

    if (!result) return null;

    return {
      url: result.url,
      title: result.title,
      text: result.text,
      wordCount: result.text.split(/\s+/).length,
      sections: result.sections,
    };
  } catch {
    // import 失败时标记不可用，防止后续重复尝试
    _hiddenBrowserAvailable = false;
    return null;
  } finally {
    if (hiddenBrowser) {
      try { hiddenBrowser.destroy(); } catch { /* 忽略清理错误 */ }
    }
    release();
  }
}

export { needsJsRendering, isHiddenBrowserAvailable };
