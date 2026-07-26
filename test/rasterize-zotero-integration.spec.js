/* eslint-disable no-undef, chai-friendly/no-unused-expressions */
/**
 * PDF 栅格化 — Zotero 集成测试（Phase 2 栅格化集成，已验证通过 2026-07-17）
 *
 * 验证研究文档 §13.4 的核心点：在真实 Zotero 内把 PDF 页栅格化成 RGB 像素。
 * 实测结论：复用 reader 的 pdf.js（content realm 有 DOMMatrix）可成功渲染
 * （见 ZoteroPdfRasterizer.ts 文件头说明 + 研究文档 §12.12）。
 *
 * 两个用例：
 *   1. off-screen XHTML iframe + canvas + getImageData（验证 DiagramRenderer 范式对 canvas 成立）
 *   2. 生产栅格化器 ZoteroPdfRasterizer（复用 reader pdf.js，端到端渲染非空像素）
 *
 * 模式参照 duplicate-pdf.spec.js：每个 it 自管理 fixture，不用 before/after 钩子
 * （scaffold mocha 对 before 内 async+skip 处理有坑）。
 *
 * 运行：npm test（zotero-plugin test，真实 Zotero 进程内）
 */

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
    } catch {
      /* try next */
    }
  }
  return null;
}

describe("PDF 栅格化 — Zotero 集成", function () {
  this.timeout(60000);

  it("off-screen iframe 能创建 canvas 并拿到 2d context", function () {
    // 验证 DiagramRenderer 的 XHTML iframe 范式对 canvas 成立（主线程可用）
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
    window.expect(px[0]).to.equal(255);
    window.expect(px[1]).to.equal(0);

    iframe.remove();
  });

  it("生产栅格化器 ZoteroPdfRasterizer 能渲染出非空 RGB 像素", async function () {
    const fixturePath = await findFixturePdf();
    if (!fixturePath) {
      throw new Error(
        "未找到 test/fixtures/a.pdf（本机放置后再跑，gitignore 不入库）",
      );
    }
    const parent = new Zotero.Item("journalArticle");
    parent.setField("title", "rasterize test");
    await parent.saveTx();
    const att = await Zotero.Attachments.importFromFile({
      file: fixturePath,
      parentItemID: parent.id,
    });
    const attachmentId = att.id;

    try {
      // 复用 reader 的 pdf.js 必须先在 reader 打开 PDF
      await Zotero.Reader.open(attachmentId, undefined, {
        openInWindow: false,
      });
      // 等 PDFViewerApplication 加载完 pdfDocument
      await new Promise((resolve) => setTimeout(resolve, 4000));

      const rasterize = Zotero.Leadero.pdfTranslation.zoteroPdfRasterizer;
      const result = await rasterize({
        attachmentId,
        pageNum: 1,
        targetWidth: 800,
      });

      window.expect(result.rgb, "应返回 RGB 像素数组").to.not.be.undefined;
      window.expect(result.width, "宽度应≈800").to.be.greaterThan(700);
      window.expect(result.height, "高度应>0").to.be.greaterThan(0);
      window
        .expect(result.rgb.length, "RGB 字节数应为 width*height*3")
        .to.equal(result.width * result.height * 3);

      // 像素非全白（pdf.js render 真的画了内容）
      const rgb = result.rgb;
      let nonWhite = 0;
      for (let i = 0; i < rgb.length; i += 3) {
        if (rgb[i] < 250 || rgb[i + 1] < 250 || rgb[i + 2] < 250) {
          nonWhite++;
        }
      }
      window.expect(nonWhite, "页面应渲染出非全白内容").to.be.greaterThan(100);
    } finally {
      // 关闭 reader + 清理 attachment
      try {
        const readers = Zotero.Reader.getReaders
          ? Zotero.Reader.getReaders()
          : [];
        for (const r of readers) {
          if ((r._itemID ?? r.itemID) === attachmentId) {
            try {
              r.close ? r.close() : null;
            } catch {
              /* ignore */
            }
          }
        }
      } catch {
        /* ignore */
      }
      try {
        await parent.eraseTx();
      } catch {
        /* best-effort */
      }
    }
  });
});
