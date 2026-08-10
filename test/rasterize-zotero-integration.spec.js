/* eslint-disable chai-friendly/no-unused-expressions */
/**
 * PDF 栅格化 — Zotero 集成测试（Phase 2 栅格化集成，已验证通过 2026-07-17）
 *
 * 验证研究文档 §13.4 的核心点：在真实 Zotero 内把 PDF 页栅格化成 RGB 像素。
 * 实测结论：复用 reader 的 pdf.js（content realm 有 DOMMatrix）可成功渲染
 * （见 ZoteroPdfRasterizer.ts 文件头说明 + 研究文档 §12.12）。
 *
 * 当前保留用例：
 *   1. off-screen XHTML iframe + canvas + getImageData（验证 DiagramRenderer 范式对 canvas 成立）
 *
 * 原「生产栅格化器 ZoteroPdfRasterizer」用例已移除——该全页栅格器属于已删除的内置
 * ORT/DocLayout-YOLO 翻译路径。区域栅格化（rasterizeRegionToDataURL）仍由 ODL 翻译
 * 路径在 formulaExtractor 中调用，不在此单测覆盖。
 *
 * 模式参照 duplicate-pdf.spec.js：每个 it 自管理 fixture，不用 before/after 钩子
 * （scaffold mocha 对 before 内 async+skip 处理有坑）。
 *
 * 运行：npm test（zotero-plugin test，真实 Zotero 进程内）
 */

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
});
