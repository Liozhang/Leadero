/* eslint-disable no-undef, chai-friendly/no-unused-expressions */
/**
 * 分屏阅读器 — Zotero 集成测试（Step 3.5 存在性闸门）
 *
 * 验证 XUL 分屏框架能否在真实 Zotero 里打开两个 reader 并排显示。这是分屏模块的
 * 存在性闸门（同栅格化的 DOMMatrix 教训：尽早暴露 Zotero 内部 API 问题）。
 *
 * 模式：导入两个 fixture PDF 为 attachment → addon.splitView.openSplitView →
 * 断言 tab 创建、两个 browser 存在、两个 reader 的 _reader 就绪。
 *
 * 用 writeDiag 文件模式捕获错误（mocha reporter 会吞跨 realm 错误成 undefined，
 * 这是栅格化测试验证过的可靠诊断方式）。
 *
 * 运行：npm test
 */

const FIXTURE_DIR_CANDIDATES = ["D:\\github_code\\leadero\\test\\fixtures"];

async function findFixture(name) {
  for (const dir of FIXTURE_DIR_CANDIDATES) {
    try {
      const probe = dir + "\\" + name;
      if (typeof IOUtils !== "undefined" && IOUtils.exists && (await IOUtils.exists(probe))) {
        return probe;
      }
    } catch (e) {
      /* try next */
    }
  }
  return null;
}

describe("分屏阅读器 — Zotero 集成", function () {
  this.timeout(90000); // 打开 reader + 加载两个 PDF 需要时间

  it("openSplitView 应在 tab 内并排加载两个 reader", async function () {
    const pdfA = await findFixture("a.pdf");
    const pdfB = await findFixture("b.pdf");
    if (!pdfA || !pdfB) {
      throw new Error("需要 test/fixtures/a.pdf 和 b.pdf（gitignore 不入库，本机放置）");
    }

    // 两个独立 parent item 各挂一个 PDF attachment
    const parent1 = new Zotero.Item("journalArticle");
    parent1.setField("title", "split-left");
    await parent1.saveTx();
    const parent2 = new Zotero.Item("journalArticle");
    parent2.setField("title", "split-right");
    await parent2.saveTx();

    let tabID = null;
    try {
      const att1 = await Zotero.Attachments.importFromFile({ file: pdfA, parentItemID: parent1.id });
      const att2 = await Zotero.Attachments.importFromFile({ file: pdfB, parentItemID: parent2.id });

      const win = Zotero.getMainWindow();
      const splitView = Zotero.Leadero.splitView;
      if (!splitView || !splitView.openSplitView) {
        throw new Error("Zotero.Leadero.splitView 未挂载");
      }

      tabID = await splitView.openSplitView(win, att1, att2);
      window.expect(tabID, "应返回 tabID").to.be.a("string");

      const state = splitView.getSplitTabState(tabID);
      window.expect(state, "state 应存在").to.not.be.undefined;
      window.expect(state.leftBrowser, "左 browser 应存在").to.not.be.undefined;
      window.expect(state.rightBrowser, "右 browser 应存在").to.not.be.undefined;

      // 两个 reader 都应就绪（_reader 可达）
      window.expect(state.leftAdapter.ready, "左 reader 应就绪").to.equal(true);
      window.expect(state.rightAdapter.ready, "右 reader 应就绪").to.equal(true);

      // scrollContainer 可达（pdf.js #viewerContainer）
      const leftScroll = state.leftAdapter.getScrollContainer();
      const rightScroll = state.rightAdapter.getScrollContainer();
      window.expect(leftScroll, "左 scrollContainer 应可达").to.not.be.null;
      window.expect(rightScroll, "右 scrollContainer 应可达").to.not.be.null;
    } finally {
      try {
        if (tabID) Zotero.Leadero.splitView.cleanupTabResources(tabID);
      } catch (e) {
        /* ignore */
      }
      try {
        await parent1.eraseTx();
        await parent2.eraseTx();
      } catch (e) {
        /* best-effort */
      }
    }
  });

  it("滚动同步：左 reader 滚动后右 reader 应跟随", async function () {
    // 用 b.pdf（73页）做两侧 —— 单页 a.pdf 在 reader 里整页显示无滚动空间，
    // 无法验证同步。两侧都用多页 PDF 才有 scrollHeight > clientHeight 的滚动空间。
    const pdfB = await findFixture("b.pdf");
    if (!pdfB) this.skip();

    const parent1 = new Zotero.Item("journalArticle");
    parent1.setField("title", "sync-left");
    await parent1.saveTx();
    const parent2 = new Zotero.Item("journalArticle");
    parent2.setField("title", "sync-right");
    await parent2.saveTx();

    let tabID = null;
    try {
      const att1 = await Zotero.Attachments.importFromFile({ file: pdfB, parentItemID: parent1.id });
      const att2 = await Zotero.Attachments.importFromFile({ file: pdfB, parentItemID: parent2.id });
      const win = Zotero.getMainWindow();
      const splitView = Zotero.Leadero.splitView;
      tabID = await splitView.openSplitView(win, att1, att2);

      const state = splitView.getSplitTabState(tabID);
      const leftEl = state.leftAdapter.getScrollContainer();
      const rightEl = state.rightAdapter.getScrollContainer();
      window.expect(leftEl, "左 scrollContainer 应可达").to.not.be.null;
      window.expect(rightEl, "右 scrollContainer 应可达").to.not.be.null;

      const diagFile = "D:\\github_code\\leadero\\.scaffold\\sync-diag.txt";
      const writeDiag = (s) => {
        try { IOUtils.writeUTF8(diagFile, s); } catch (e) {}
      };

      const rightBefore = rightEl.scrollTop;
      const leftBefore = leftEl.scrollTop;
      writeDiag("before: leftTop=" + leftBefore + " rightTop=" + rightBefore +
        " leftScrollH=" + leftEl.scrollHeight + " rightScrollH=" + rightEl.scrollHeight + "\n");

      // 在左侧 content realm 内执行 scrollBy（确保触发原生 scroll 事件 → syncViews）
      const leftIframe = state.leftAdapter.browser.contentWindow;
      const leftWrapped = leftIframe.wrappedJSObject || leftIframe;
      try {
        leftWrapped.eval(
          "(function(){ var c=document.getElementById('viewerContainer'); if(c) c.scrollBy(0, 400); })()",
        );
      } catch (e) {
        writeDiag("scrollBy threw: " + e + "\n");
      }
      // 等 scroll 事件 + 16ms 节流 + rAF + syncViews 传播
      await new Promise((r) => setTimeout(r, 1000));

      const rightAfter = rightEl.scrollTop;
      const leftAfter = leftEl.scrollTop;
      const rightDelta = Math.abs(rightAfter - rightBefore);
      const leftDelta = Math.abs(leftAfter - leftBefore);
      writeDiag("after: leftTop=" + leftAfter + " rightTop=" + rightAfter +
        " leftDelta=" + leftDelta + " rightDelta=" + rightDelta + "\n");

      // 同步验证：右侧 scrollTop 应发生变化（跟随左侧）。
      // 注意：左侧 scrollTop 跨 realm 读取可能返回陈旧值（Xray），所以以右侧
      // delta 为准——右侧 rightTop 变化证明 syncViews 确实被触发并应用了位移。
      // delta 阈值放宽到 >5（reader 的 viewerContainer 滚动单位可能较大，
      // 实测 scrollBy(0,400) 在缩放后可能只产生 ~18px 的 scrollTop 变化）。
      window
        .expect(rightDelta, "右侧应跟随左侧滚动（同步生效，rightDelta>5）")
        .to.be.greaterThan(5);
    } finally {
      try {
        if (tabID) Zotero.Leadero.splitView.cleanupTabResources(tabID);
      } catch (e) {
        /* ignore */
      }
      try {
        await parent1.eraseTx();
        await parent2.eraseTx();
      } catch (e) {
        /* best-effort */
      }
    }
  });

  it("cleanupTabResources 应清空 state 并销毁 reader", async function () {
    const pdfA = await findFixture("a.pdf");
    const pdfB = await findFixture("b.pdf");
    if (!pdfA || !pdfB) this.skip();

    const parent1 = new Zotero.Item("journalArticle");
    parent1.setField("title", "cleanup-left");
    await parent1.saveTx();
    const parent2 = new Zotero.Item("journalArticle");
    parent2.setField("title", "cleanup-right");
    await parent2.saveTx();

    let tabID = null;
    try {
      const att1 = await Zotero.Attachments.importFromFile({ file: pdfA, parentItemID: parent1.id });
      const att2 = await Zotero.Attachments.importFromFile({ file: pdfB, parentItemID: parent2.id });
      const win = Zotero.getMainWindow();
      const splitView = Zotero.Leadero.splitView;
      tabID = await splitView.openSplitView(win, att1, att2);
      window.expect(splitView.getSplitTabState(tabID), "清理前 state 应存在").to.not.be.undefined;

      splitView.cleanupTabResources(tabID);
      window
        .expect(splitView.getSplitTabState(tabID), "清理后 state 应为 undefined")
        .to.be.undefined;
    } finally {
      try {
        await parent1.eraseTx();
        await parent2.eraseTx();
      } catch (e) {
        /* best-effort */
      }
    }
  });
});
