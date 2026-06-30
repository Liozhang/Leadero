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

  it("executeDedupePlan migrates annotations and trashes new PDF", async function () {
    // 在新 PDF 上加一个标注(模拟用户标注)
    const annot = new Zotero.Item("annotation");
    annot.libraryID = pdfAttachment2.libraryID;
    annot.parentID = pdfAttachment2.id;
    annot.annotationType = 1; // highlight
    annot.annotationText = "highlighted text";
    annot.annotationPosition = '{"pageIndex":0,"rects":[[100,100,200,120]]}';
    annot.annotationSortIndex = "00000|000001|00010";
    await annot.saveTx();

    const { scanDuplicatePdfsInItem, executeDedupePlan } =
      await import("../../src/core/zotero/attachmentDedupe");
    const plan = await scanDuplicatePdfsInItem(parentItem.id);
    window.expect(plan).to.not.be.null;

    const result = await executeDedupePlan(plan);
    window.expect(result.errors).to.deep.equal([]);

    // 验证标注已迁移到 pdfAttachment1
    const keepAnns = pdfAttachment1.getAnnotations(false);
    window.expect(keepAnns.length).to.be.at.least(1);
    const migrated = keepAnns.find(
      (a) => a.annotationText === "highlighted text",
    );
    window.expect(migrated).to.not.be.undefined;
    window.expect(migrated.parentItemID).to.equal(pdfAttachment1.id);

    // 验证新 PDF 已 trash
    const trashedPdf = await Zotero.Items.getAsync(pdfAttachment2.id);
    window.expect(trashedPdf.deleted).to.equal(true);
  });
});
