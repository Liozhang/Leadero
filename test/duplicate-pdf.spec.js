/* eslint-disable no-undef, chai-friendly/no-unused-expressions */
// 端到端集成测试 — 在真实 Zotero 内通过 `npm test` 运行
// 框架:Mocha + Chai(由 zotero-plugin-scaffold 注入 window.expect/assert)

describe("Duplicate PDF deduplication", function () {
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

  describe("Multi-group duplicates", function () {
    this.timeout(30000);

    it("handles multiple groups with different MD5 in same item", async function () {
      // 需要两个不同的 PDF fixture(实施时准备 test/fixtures/a.pdf, b.pdf)
      const pdfA = await window.getTestPDFPath?.("a");
      const pdfB = await window.getTestPDFPath?.("b");
      if (!pdfA || !pdfB) this.skip();

      const parent = new Zotero.Item("journalArticle");
      parent.setField("title", "Multi-group test");
      await parent.saveTx();

      try {
        // 导入 a 两次、b 两次 → 两组重复
        const a1 = await Zotero.Attachments.importFromFile({ file: pdfA, parentItemID: parent.id });
        await Zotero.Attachments.importFromFile({ file: pdfA, parentItemID: parent.id });
        const b1 = await Zotero.Attachments.importFromFile({ file: pdfB, parentItemID: parent.id });
        await Zotero.Attachments.importFromFile({ file: pdfB, parentItemID: parent.id });

        const { scanDuplicatePdfsInItem } = await import("../../src/core/zotero/attachmentDedupe");
        const plan = await scanDuplicatePdfsInItem(parent.id);
        window.expect(plan).to.not.be.null;
        window.expect(plan.sets.length).to.equal(2);
        // 两组的 keep 应该分别是 a1 和 b1(dateAdded 最早)
        const keepIds = plan.sets.map((s) => s.keep.id).sort();
        window.expect(keepIds).to.deep.equal([a1.id, b1.id].sort());
      } finally {
        await parent.eraseTx();
      }
    });

    it("handles 3+ PDFs with same MD5", async function () {
      const pdfPath = await window.getTestPDFPath?.();
      if (!pdfPath) this.skip();

      const parent = new Zotero.Item("journalArticle");
      await parent.saveTx();
      try {
        const p1 = await Zotero.Attachments.importFromFile({ file: pdfPath, parentItemID: parent.id });
        // 稍等一下确保 dateAdded 顺序
        await new Promise((r) => setTimeout(r, 100));
        await Zotero.Attachments.importFromFile({ file: pdfPath, parentItemID: parent.id });
        await new Promise((r) => setTimeout(r, 100));
        await Zotero.Attachments.importFromFile({ file: pdfPath, parentItemID: parent.id });

        const { scanDuplicatePdfsInItem } = await import("../../src/core/zotero/attachmentDedupe");
        const plan = await scanDuplicatePdfsInItem(parent.id);
        window.expect(plan.sets.length).to.equal(2); // 2 个 set,分别对应 p2、p3
        window.expect(plan.sets[0].keep.id).to.equal(p1.id);
      } finally {
        await parent.eraseTx();
      }
    });
  });

  describe("Annotation conflict skipping", function () {
    this.timeout(30000);

    it("skips annotations that collide with keep PDF's existing position", async function () {
      const pdfPath = await window.getTestPDFPath?.();
      if (!pdfPath) this.skip();

      const parent = new Zotero.Item("journalArticle");
      await parent.saveTx();
      try {
        const keep = await Zotero.Attachments.importFromFile({ file: pdfPath, parentItemID: parent.id });
        const remove = await Zotero.Attachments.importFromFile({ file: pdfPath, parentItemID: parent.id });

        const conflictPos = '{"pageIndex":0,"rects":[[100,100,200,120]]}';
        const uniquePos = '{"pageIndex":1,"rects":[[100,100,200,120]]}';

        // 在 keep 上加一个标注(position=conflictPos)
        const keepAnnot = new Zotero.Item("annotation");
        keepAnnot.libraryID = keep.libraryID;
        keepAnnot.parentID = keep.id;
        keepAnnot.annotationType = 1;
        keepAnnot.annotationText = "existing";
        keepAnnot.annotationPosition = conflictPos;
        keepAnnot.annotationSortIndex = "00000|000001|00010";
        await keepAnnot.saveTx();

        // 在 remove 上加两个标注:一个冲突、一个不冲突
        const removeAnnot1 = new Zotero.Item("annotation");
        removeAnnot1.libraryID = remove.libraryID;
        removeAnnot1.parentID = remove.id;
        removeAnnot1.annotationType = 1;
        removeAnnot1.annotationText = "conflicting";
        removeAnnot1.annotationPosition = conflictPos;
        removeAnnot1.annotationSortIndex = "00000|000001|00020";
        await removeAnnot1.saveTx();

        const removeAnnot2 = new Zotero.Item("annotation");
        removeAnnot2.libraryID = remove.libraryID;
        removeAnnot2.parentID = remove.id;
        removeAnnot2.annotationType = 1;
        removeAnnot2.annotationText = "unique";
        removeAnnot2.annotationPosition = uniquePos;
        removeAnnot2.annotationSortIndex = "00000|000001|00030";
        await removeAnnot2.saveTx();

        const { scanDuplicatePdfsInItem } = await import("../../src/core/zotero/attachmentDedupe");
        const plan = await scanDuplicatePdfsInItem(parent.id);
        const set = plan.sets[0];
        window.expect(set.migrated.length).to.equal(1);
        window.expect(set.migrated[0].annotationText).to.equal("unique");
        window.expect(set.skipped.length).to.equal(1);
        window.expect(set.skipped[0].annotationText).to.equal("conflicting");
      } finally {
        await parent.eraseTx();
      }
    });
  });
});
