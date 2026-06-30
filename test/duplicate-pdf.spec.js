/* eslint-disable no-undef, chai-friendly/no-unused-expressions */
// 端到端集成测试 — 在真实 Zotero 内通过 `npm test` 运行
// 框架:Mocha + Chai(由 zotero-plugin-scaffold 注入 window.expect/assert)

describe("Duplicate PDF detection", function () {
  this.timeout(30000); // 算 MD5 + 创建 fixture 需要时间

  let parentItem;
  let pdfAttachment1;
  let pdfAttachment2;

  before(async function () {
    // 创建一个 regular item(journalArticle)
    parentItem = new Zotero.Item("journalArticle");
    parentItem.setField("title", "Test Paper for Dedupe");
    parentItem.setField("date", "2023-01-15");
    await parentItem.saveTx();

    // 导入同一 PDF 两次(模拟用户重复导入)
    // 用 Zotero 测试 fixture PDF,或一个最小可读 PDF
    const pdfPath = await window.getTestPDFPath?.();
    if (!pdfPath) {
      // 没有 fixture PDF 时跳过(集成测试环境应提供)
      this.skip();
    }

    pdfAttachment1 = await Zotero.Attachments.importFromFile({
      file: pdfPath,
      parentItemID: parentItem.id,
    });
    pdfAttachment2 = await Zotero.Attachments.importFromFile({
      file: pdfPath,
      parentItemID: parentItem.id,
    });
  });

  after(async function () {
    if (parentItem) {
      await parentItem.eraseTx();
    }
  });

  it("scanDuplicatePdfsInItem detects two same-content PDFs", async function () {
    // 通过 Leadero 模块系统拿到函数
    const { scanDuplicatePdfsInItem } =
      await import("../../src/core/zotero/attachmentDedupe");
    // 注:实际路径取决于 Leadero 在 Zotero 内的模块解析方式,
    // 可能需要从 Zotero.Leadero 命名空间取,实施时确认入口

    const plan = await scanDuplicatePdfsInItem(parentItem.id);

    window.expect(plan).to.not.be.null;
    window.expect(plan.sets.length).to.equal(1);
    const set = plan.sets[0];
    window.expect(set.keep.id).to.equal(pdfAttachment1.id); // dateAdded 最早
    window.expect(set.remove.id).to.equal(pdfAttachment2.id);
  });

  it("returns null for item with single PDF", async function () {
    const singlePdfItem = new Zotero.Item("journalArticle");
    await singlePdfItem.saveTx();
    try {
      const pdfPath = await window.getTestPDFPath?.();
      if (!pdfPath) this.skip();
      await Zotero.Attachments.importFromFile({
        file: pdfPath,
        parentItemID: singlePdfItem.id,
      });

      const { scanDuplicatePdfsInItem } =
        await import("../../src/core/zotero/attachmentDedupe");
      const plan = await scanDuplicatePdfsInItem(singlePdfItem.id);
      window.expect(plan).to.be.null;
    } finally {
      await singlePdfItem.eraseTx();
    }
  });
});
