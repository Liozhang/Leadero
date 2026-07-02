/* eslint-disable no-undef, chai-friendly/no-unused-expressions */
// 端到端集成测试 — 在真实 Zotero 内通过 `npm test` 运行
// 框架:Mocha + Chai(由 zotero-plugin-scaffold 注入 window.expect/assert)
//
// Fixture:需要在 test/fixtures/ 放 a.pdf 和 b.pdf(两个不同内容的 PDF)。
// 这些 PDF 已加入 .gitignore,不会 commit。本机验证时手动放置或修改下面路径候选。

// Fixture 路径候选:第一个含 a.pdf 的目录被采用
// Windows IOUtils 要求反斜杠绝对路径(不接受 D:/... 正斜杠)
const FIXTURE_DIR_CANDIDATES = [
  // 本机开发路径(可加更多候选)
  "D:\\github_code\\leadero\\test\\fixtures",
];

let _fixtureDirResolved = null; // null=未解析, string=找到, false=未找到

async function findFixtureDir() {
  if (_fixtureDirResolved !== null) return _fixtureDirResolved;
  for (const dir of FIXTURE_DIR_CANDIDATES) {
    try {
      const probe = dir + "\\a.pdf";
      // 同时支持 IOUtils(Firefox 115+)和 Zotero.File(legacy)
      let exists = false;
      if (typeof IOUtils !== "undefined" && IOUtils.exists) {
        exists = await IOUtils.exists(probe);
      } else if (typeof Zotero.File !== "undefined" && Zotero.File.exists) {
        exists = await Zotero.File.exists(probe);
      }
      if (exists) {
        _fixtureDirResolved = dir;
        return dir;
      }
    } catch (e) {
      // try next
    }
  }
  _fixtureDirResolved = false;
  return false;
}

async function getFixturePath(name = "a") {
  const dir = await findFixtureDir();
  if (!dir) return null;
  return dir + "\\" + name + ".pdf";
}

// 从 Zotero.Leadero 命名空间取核心函数(servicesInit.ts 挂载)
function getDedupeModule() {
  return Zotero.Leadero.attachmentDedupe;
}

describe("Duplicate PDF deduplication", function () {
  describe("Duplicate PDF detection", function () {
    this.timeout(30000); // 算 MD5 + 创建 fixture 需要时间

    let parentItem;
    let pdfAttachment1;
    let pdfAttachment2;

    before(async function () {
      const pdfPath = await getFixturePath("a");
      if (!pdfPath) {
        this.skip();
      }

      // 创建一个 regular item(journalArticle)
      parentItem = new Zotero.Item("journalArticle");
      parentItem.setField("title", "Test Paper for Dedupe");
      parentItem.setField("date", "2023-01-15");
      await parentItem.saveTx();

      // 导入同一 PDF 两次(模拟用户重复导入)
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
      const { scanDuplicatePdfsInItem } = getDedupeModule();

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
        const pdfPath = await getFixturePath("a");
        if (!pdfPath) this.skip();
        await Zotero.Attachments.importFromFile({
          file: pdfPath,
          parentItemID: singlePdfItem.id,
        });

        const { scanDuplicatePdfsInItem } = getDedupeModule();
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
      annot.annotationType = "highlight";
      annot.annotationText = "highlighted text";
      annot.annotationPosition = '{"pageIndex":0,"rects":[[100,100,200,120]]}';
      annot.annotationSortIndex = "00000|000001|00010";
      await annot.saveTx();

      const { scanDuplicatePdfsInItem, executeDedupePlan } = getDedupeModule();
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
      const pdfA = await getFixturePath("a");
      const pdfB = await getFixturePath("b");
      if (!pdfA || !pdfB) this.skip();

      const parent = new Zotero.Item("journalArticle");
      parent.setField("title", "Multi-group test");
      await parent.saveTx();

      try {
        // 导入 a 两次、b 两次 → 两组重复
        // 注意：相邻 import 之间 sleep 1100ms 确保 dateAdded 跨秒（SQL datetime 精度仅到秒），
        // 避免 pickKeepByDateAdded 在平局时依赖不稳定的 sort 顺序（Zotero 默认按 title 排序）。
        const a1 = await Zotero.Attachments.importFromFile({ file: pdfA, parentItemID: parent.id });
        await new Promise((r) => setTimeout(r, 1100));
        await Zotero.Attachments.importFromFile({ file: pdfA, parentItemID: parent.id });
        await new Promise((r) => setTimeout(r, 1100));
        const b1 = await Zotero.Attachments.importFromFile({ file: pdfB, parentItemID: parent.id });
        await new Promise((r) => setTimeout(r, 1100));
        await Zotero.Attachments.importFromFile({ file: pdfB, parentItemID: parent.id });

        const { scanDuplicatePdfsInItem } = getDedupeModule();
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
      const pdfPath = await getFixturePath("a");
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

        const { scanDuplicatePdfsInItem } = getDedupeModule();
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
      const pdfPath = await getFixturePath("a");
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
        keepAnnot.annotationType = "highlight";
        keepAnnot.annotationText = "existing";
        keepAnnot.annotationPosition = conflictPos;
        keepAnnot.annotationSortIndex = "00000|000001|00010";
        await keepAnnot.saveTx();

        // 在 remove 上加两个标注:一个冲突、一个不冲突
        const removeAnnot1 = new Zotero.Item("annotation");
        removeAnnot1.libraryID = remove.libraryID;
        removeAnnot1.parentID = remove.id;
        removeAnnot1.annotationType = "highlight";
        removeAnnot1.annotationText = "conflicting";
        removeAnnot1.annotationPosition = conflictPos;
        removeAnnot1.annotationSortIndex = "00000|000001|00020";
        await removeAnnot1.saveTx();

        const removeAnnot2 = new Zotero.Item("annotation");
        removeAnnot2.libraryID = remove.libraryID;
        removeAnnot2.parentID = remove.id;
        removeAnnot2.annotationType = "highlight";
        removeAnnot2.annotationText = "unique";
        removeAnnot2.annotationPosition = uniquePos;
        removeAnnot2.annotationSortIndex = "00000|000001|00030";
        await removeAnnot2.saveTx();

        const { scanDuplicatePdfsInItem } = getDedupeModule();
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
