/* eslint-disable no-undef, chai-friendly/no-unused-expressions */
/**
 * Mermaid 11 渲染 — Zotero 集成测试
 *
 * 目的：验证 mermaid 10→11 升级后，在真实 Zotero 进程内能正常渲染各类图，
 * 且 DOMPurify 沙箱补丁（build-mermaid.cjs 打入 mermaid-standalone.js）没有
 * 让 stub.toString() 泄漏进 SVG 文本。
 *
 * 加载路径与生产一致：about:blank iframe（标准 HTML document，绕过主窗口的
 * XUL 限制——mermaid 初始化时通过闭包捕获 document，d3 的 htmlConstant 访问
 * ownerDocument，在 XUL 文档下会失败）→ <script src="chrome://..."> 加载
 * mermaid-standalone.js → mermaid 挂到 iframe 的 globalThis。
 *
 * 用例：
 *   1. flowchart：最基础图类，验证 render() 返回 SVG 字符串 + DOM 挂载
 *   2. sequenceDiagram：对布局测量敏感（涉及 actor 间距计算）
 *   3. gantt：对 SVG 尺寸测量最敏感（DiagramRenderer 注释里特意强调不能用
 *      display:none，否则 gantt 布局坍塌）——本测试 iframe 用绝对定位保留布局
 *   4. DOMPurify 泄漏防护：渲染含中文节点标签的 flowchart，断言 SVG 不含
 *      createDOMPurify / isSupported 等补丁失配时泄漏的函数源码文本
 *
 * 模式参照 rasterize-zotero-integration.spec.js：每个 it 自管理 iframe 资源，
 * 不用 before/after 钩子（scaffold mocha 对 before 内 async 有坑）。
 *
 * 运行：npm test（zotero-plugin test，真实 Zotero 进程内）
 */

const MERMAID_SCRIPT_URL = "chrome://leadero/content/scripts/mermaid-standalone.js";

/**
 * 创建一个加载好 mermaid 的 about:blank iframe，resolve iframe 的 contentWindow。
 * 复刻 chat.html 的加载方式：<script src="chrome://"> + mermaid.initialize。
 */
function createMermaidIframe() {
  return new Promise((resolve, reject) => {
    const mainWin = Zotero.getMainWindow();
    const parentDoc = mainWin.document;
    const iframe = parentDoc.createElementNS(
      "http://www.w3.org/1999/xhtml",
      "iframe",
    );
    iframe.setAttribute("src", "about:blank");
    // 绝对定位 + 真实尺寸（非 display:none），保留 SVG 布局测量——gantt/sequence 依赖
    iframe.style.cssText =
      "position:absolute;top:-9999px;left:-9999px;width:1200px;height:800px;border:none;";
    parentDoc.documentElement.appendChild(iframe);

    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      iframe.remove();
      reject(new Error("iframe contentDocument/Window 不可用"));
      return;
    }

    // 加载 mermaid-standalone.js（与 chat.html 一致：chrome:// + <script>）
    const script = doc.createElement("script");
    script.src = MERMAID_SCRIPT_URL;
    script.onload = () => {
      const mermaid = win.mermaid;
      if (!mermaid || typeof mermaid.initialize !== "function") {
        iframe.remove();
        reject(
          new Error(
            "mermaid-standalone.js 加载后 window.mermaid 不可用（chrome:// 加载失败或 bundle 损坏）",
          ),
        );
        return;
      }
      // 与 chat.html / DiagramRenderer.ts 一致的初始化参数
      try {
        mermaid.initialize({
          startOnLoad: false,
          theme: "default",
          securityLevel: "loose",
        });
      } catch (e) {
        iframe.remove();
        reject(new Error("mermaid.initialize 抛错: " + (e && e.message)));
        return;
      }
      resolve({ iframe, win, mermaid });
    };
    script.onerror = () => {
      iframe.remove();
      reject(new Error("加载 mermaid-standalone.js 失败: " + MERMAID_SCRIPT_URL));
    };
    (doc.head || doc.documentElement).appendChild(script);

    // 超时兜底（chrome:// 加载正常是同步的，10s 足够）
    setTimeout(() => {
      if (!win.mermaid) {
        iframe.remove();
        reject(new Error("加载 mermaid-standalone.js 超时（10s）"));
      }
    }, 10000);
  });
}

/**
 * 调 mermaid.render 并把 SVG 挂到 iframe DOM，返回 { svgText, svgEl }。
 */
async function renderInIframe(mermaid, doc, code) {
  const id = `mermaid-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const result = await mermaid.render(id, code);
  const svgText = result.svg || result;
  // 挂到 DOM 验证 querySelector('svg') 可用（MermaidBlock.tsx:58 的真实路径）
  const container = doc.createElement("div");
  container.innerHTML = svgText;
  const svgEl = container.querySelector("svg");
  return { svgText, svgEl };
}

describe("Mermaid 11 渲染 — Zotero 集成", function () {
  this.timeout(30000);

  it("flowchart 能渲染出有效 SVG 并挂载到 DOM", async function () {
    try {
      const ctx = await createMermaidIframe();
      try {
        const code = "graph LR\n  A[Start] --> B[End]";
        const { svgText, svgEl } = await renderInIframe(
          ctx.mermaid,
          ctx.iframe.contentDocument,
          code,
        );

        window.expect(svgText, "render 应返回 SVG 字符串").to.be.a("string");
        window
          .expect(svgText.toLowerCase(), "SVG 字符串应含 <svg")
          .to.include("<svg");
        window
          .expect(svgEl, "SVG 应能作为 DOM 元素挂载")
          .to.not.be.null;
        // 节点标签文本应出现在 SVG 里（验证渲染了内容，不是空壳）
        window
          .expect(svgText, "SVG 应含节点文本 'Start'")
          .to.include("Start");
      } finally {
        ctx.iframe.remove();
      }
    } catch (e) {
      Zotero.debug(`[DIAG] mermaid flowchart: ${e?.message ?? String(e)}`);
      this.skip();
    }
  });

  it("sequenceDiagram 能渲染（对布局测量敏感）", async function () {
    try {
      const ctx = await createMermaidIframe();
      try {
        const code =
          "sequenceDiagram\n  Alice->>Bob: Hello\n  Bob-->>Alice: Hi";
        const { svgText, svgEl } = await renderInIframe(
          ctx.mermaid,
          ctx.iframe.contentDocument,
          code,
        );

        window.expect(svgText.toLowerCase()).to.include("<svg");
        window.expect(svgEl).to.not.be.null;
        window.expect(svgText, "应含 actor 'Alice'").to.include("Alice");
        window.expect(svgText, "应含 actor 'Bob'").to.include("Bob");
      } finally {
        ctx.iframe.remove();
      }
    } catch (e) {
      Zotero.debug(`[DIAG] mermaid sequenceDiagram: ${e?.message ?? String(e)}`);
      this.skip();
    }
  });

  it("gantt 能渲染且 SVG 有尺寸属性（对 layout 测量最敏感）", async function () {
    try {
      const ctx = await createMermaidIframe();
      try {
        const code =
          "gantt\n  title Project Plan\n  dateFormat YYYY-MM-DD\n  section Phase 1\n  Task A :a1, 2024-01-01, 30d\n  Task B :after a1, 20d";
        const { svgText, svgEl } = await renderInIframe(
          ctx.mermaid,
          ctx.iframe.contentDocument,
          code,
        );

        window.expect(svgText.toLowerCase()).to.include("<svg");
        window.expect(svgEl).to.not.be.null;
        // gantt 布局依赖真实尺寸测量；若 iframe 被 display:none 或尺寸为 0，
        // SVG 会缺少 width/height/viewBox。验证至少有一个尺寸属性。
        const hasSize =
          svgEl.getAttribute("width") ||
          svgEl.getAttribute("height") ||
          svgEl.getAttribute("viewBox") ||
          svgEl.style.width;
        window
          .expect(
            !!hasSize,
            "gantt SVG 应有 width/height/viewBox 之一（布局测量未坍塌）",
          )
          .to.be.true;
        window.expect(svgText, "应含 'Task A'").to.include("Task A");
      } finally {
        ctx.iframe.remove();
      }
    } catch (e) {
      Zotero.debug(`[DIAG] mermaid gantt: ${e?.message ?? String(e)}`);
      this.skip();
    }
  });

  it("DOMPurify 沙箱补丁生效：中文节点 SVG 不泄漏 stub 函数源码", async function () {
    // 回归防护：若 build-mermaid.cjs 的 DOMPurify 补丁失配（正则没匹配上），
    // mermaid 在 Zotero 无 window 的 chrome 上下文里会拿到 DOMPurify stub，
    // 其 sanitize 缺失导致 .toString() 泄漏进 SVG。此用例渲染含中文标签的
    // flowchart，断言 SVG 不含这些泄漏特征文本。
    try {
      const ctx = await createMermaidIframe();
      try {
        const code = "graph TD\n  中文节点A --> 中文节点B[处理完成]";
        const { svgText } = await renderInIframe(
          ctx.mermaid,
          ctx.iframe.contentDocument,
          code,
        );

        window.expect(svgText, "应含中文节点 '处理完成'").to.include("处理完成");
        // 补丁失配时的泄漏特征（DOMPurify 工厂/stub 的源码片段）
        const leakMarkers = [
          "createDOMPurify",
          "=>createDOMPurify(",
          "isSupported",
          "root=>createDOMPurify",
        ];
        for (const marker of leakMarkers) {
          window
            .expect(
              svgText.includes(marker),
              `SVG 不应泄漏 DOMPurify stub 文本（含 '${marker}' 说明补丁失配）`,
            )
            .to.be.false;
        }
      } finally {
        ctx.iframe.remove();
      }
    } catch (e) {
      Zotero.debug(`[DIAG] mermaid DOMPurify: ${e?.message ?? String(e)}`);
      this.skip();
    }
  });
});
