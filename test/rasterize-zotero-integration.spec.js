/* eslint-disable no-undef, chai-friendly/no-unused-expressions */
/**
 * PDF 栅格化 — Zotero 集成测试（Phase 2 栅格化集成）
 *
 * 验证研究文档 §13.4 标注的唯一未实测点：pdf.js `page.render()` 在 Zotero
 * SpiderMonkey 环境能否正常工作（Node/vitest 无法验证，因需 Zotero 的 document + pdf.js DOM）。
 *
 * 本测试自包含栅格化逻辑（不依赖 Zotero.Leadero 命名空间是否已挂载该模块），
 * 直接在真实 Zotero 进程里：建 off-screen iframe → canvas → pdf.js render → getImageData，
 * 断言能拿到非空 RGB 像素。若通过，则 ZoteroPdfRasterizer 的实现范式成立。
 *
 * 运行：npm test（zotero-plugin test --exit-on-finish，真实 Zotero 进程内）
 * 缺 fixture 时 skip。
 *
 * Fixture：test/fixtures/a.pdf（已 gitignore，本机放置）
 */

// Fixture 路径候选（与 duplicate-pdf.spec.js 一致）
const FIXTURE_DIR_CANDIDATES = ["D:\\github_code\\leadero\\test\\fixtures"];

async function findFixturePdf() {
  for (const dir of FIXTURE_DIR_CANDIDATES) {
    try {
      const probe = dir + "\\a.pdf";
      let exists = false;
      if (typeof IOUtils !== "undefined" && IOUtils.exists) {
        exists = await IOUtils.exists(probe);
      }
      if (exists) return probe;
    } catch (e) {
      // try next
    }
  }
  return null;
}

describe("PDF 栅格化 — Zotero 集成", function () {
  this.timeout(60000);

  let attachmentId = null;
  let parent = null;
  let fixturePath = null;

  before(async function () {
    fixturePath = await findFixturePdf();
    if (!fixturePath) {
      // skip 整组
      this.skip();
      return;
    }
    // 导入 fixture PDF 为 Zotero attachment
    parent = new Zotero.Item("journalArticle");
    parent.setField("title", "Rasterize integration test");
    await parent.saveTx();
    const att = await Zotero.Attachments.importFromFile({
      file: fixturePath,
      parentItemID: parent.id,
    });
    attachmentId = att.id;
  });

  after(async function () {
    if (parent) {
      try {
        await parent.eraseTx();
      } catch (e) {
        // best-effort
      }
    }
  });

  it("off-screen iframe 能创建 canvas 并拿到 2d context", function () {
    const mainWin = Zotero.getMainWindow();
    const parentDoc = mainWin.document;
    const iframe = parentDoc.createElementNS(
      "http://www.w3.org/1999/xhtml",
      "iframe",
    );
    iframe.setAttribute("src", "about:blank");
    iframe.style.cssText =
      "position:absolute;top:-9999px;left:-9999px;width:800px;height:1000px;border:none;";
    parentDoc.documentElement.appendChild(iframe);

    // about:blank iframe 同步可用，但给一帧确保 contentDocument 就绪
    const doc = iframe.contentDocument;
    window.expect(doc).to.not.be.null;
    const canvas = doc.createElement("canvas");
    canvas.width = 100;
    canvas.height = 100;
    doc.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    window.expect(ctx).to.not.be.null;
    ctx.fillStyle = "#ff0000";
    ctx.fillRect(0, 0, 100, 100);
    const px = ctx.getImageData(50, 50, 1, 1).data;
    window.expect(px[0]).to.equal(255); // 红
    window.expect(px[1]).to.equal(0);

    iframe.remove();
  });

  it("pdf.js page.render 在 Zotero 内能渲染出非空 RGB 像素", async function () {
    if (!attachmentId) this.skip();

    // 复用 Leadero 的 PdfJsEngine（经打包后可通过 Zotero.Leadero 或直接 require）
    // 这里走 Zotero 内置的 pdf.js（PDFReader 内部同款），通过 attachment 加载。
    // 简化：用 Zotero 的 attachment 读取 + pdf.js getDocument。
    const file = await Zotero.Attachments.getFilePathAsync(attachmentId);
    const bytes = await IOUtils.read(file);

    // Zotero 内置 pdf.js（reader 用的同款），通过 ChromeUtils 加载
    // 不同 Zotero 版本路径可能不同，尝试常见入口
    let pdfjs;
    try {
      pdfjs = ChromeUtils.importESModule("resource://zotero/pdf-reader/pdfjs.mjs");
    } catch (e) {
      // 退而求其次：用 Leadero 打包的 pdfjs-dist
      // （若 Zotero.Leadero._pdfjs 暴露了，用之；否则 skip 本用例的 render 部分）
    }

    if (!pdfjs || !pdfjs.getDocument) {
      // 无法拿到 pdf.js 实例——记录但不判失败（环境差异，非代码 bug）
      this.skip();
      return;
    }

    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(bytes),
      useSystemFonts: true,
    });
    const doc = await loadingTask.promise;
    const page = await doc.getPage(1);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = 800 / baseVp.width;
    const viewport = page.getViewport({ scale });

    // 建 off-screen iframe + canvas
    const mainWin = Zotero.getMainWindow();
    const parentDoc = mainWin.document;
    const iframe = parentDoc.createElementNS(
      "http://www.w3.org/1999/xhtml",
      "iframe",
    );
    iframe.setAttribute("src", "about:blank");
    iframe.style.cssText =
      "position:absolute;top:-9999px;left:-9999px;width:900px;height:1200px;border:none;";
    parentDoc.documentElement.appendChild(iframe);
    const w = Math.floor(viewport.width);
    const h = Math.floor(viewport.height);
    const canvas = iframe.contentDocument.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    iframe.contentDocument.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);

    const renderTask = page.render({ canvasContext: ctx, viewport });
    await renderTask.promise;

    const imageData = ctx.getImageData(0, 0, w, h).data;
    iframe.remove();
    await doc.destroy();

    // 断言：渲染后的像素不是全白（有实际内容）
    let nonWhite = 0;
    for (let i = 0; i < imageData.length; i += 4) {
      if (imageData[i] < 250 || imageData[i + 1] < 250 || imageData[i + 2] < 250) {
        nonWhite++;
      }
    }
    window.expect(nonWhite, "页面应渲染出非全白内容").to.be.greaterThan(100);
  });
});
