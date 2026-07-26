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
      if (
        typeof IOUtils !== "undefined" &&
        IOUtils.exists &&
        (await IOUtils.exists(probe))
      ) {
        return probe;
      }
    } catch {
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
      throw new Error(
        "需要 test/fixtures/a.pdf 和 b.pdf（gitignore 不入库，本机放置）",
      );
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
      const att1 = await Zotero.Attachments.importFromFile({
        file: pdfA,
        parentItemID: parent1.id,
      });
      const att2 = await Zotero.Attachments.importFromFile({
        file: pdfB,
        parentItemID: parent2.id,
      });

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
      window.expect(state.rightBrowser, "右 browser 应存在").to.not.be
        .undefined;

      // 两个 reader 都应就绪（_reader 可达）
      window.expect(state.leftAdapter.ready, "左 reader 应就绪").to.equal(true);
      window
        .expect(state.rightAdapter.ready, "右 reader 应就绪")
        .to.equal(true);

      // scrollContainer 可达（pdf.js #viewerContainer）
      const leftScroll = state.leftAdapter.getScrollContainer();
      const rightScroll = state.rightAdapter.getScrollContainer();
      window.expect(leftScroll, "左 scrollContainer 应可达").to.not.be.null;
      window.expect(rightScroll, "右 scrollContainer 应可达").to.not.be.null;
    } finally {
      try {
        if (tabID) Zotero.Leadero.splitView.cleanupTabResources(tabID);
      } catch {
        /* ignore */
      }
      try {
        await parent1.eraseTx();
        await parent2.eraseTx();
      } catch {
        /* best-effort */
      }
    }
  });

  it("页码同步：左 reader 翻页后右 reader 应跟随到同页", async function () {
    // 新的同步方案基于 getPreciseState（页码+偏移），不再依赖 scrollTop。
    // 用 b.pdf（73页）做两侧，测试翻页后右侧 pageIndex 是否跟随。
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
      const att1 = await Zotero.Attachments.importFromFile({
        file: pdfB,
        parentItemID: parent1.id,
      });
      const att2 = await Zotero.Attachments.importFromFile({
        file: pdfB,
        parentItemID: parent2.id,
      });
      const win = Zotero.getMainWindow();
      const splitView = Zotero.Leadero.splitView;
      tabID = await splitView.openSplitView(win, att1, att2);

      const state = splitView.getSplitTabState(tabID);

      // 等待 reader 初始化（pdfViewer._location 可用）
      await new Promise((r) => setTimeout(r, 3000));

      const diagFile = "D:\\github_code\\leadero\\.scaffold\\sync-diag.txt";
      let diagBuf = "";
      const writeDiag = (s) => {
        diagBuf += s;
        try {
          IOUtils.writeUTF8(diagFile, diagBuf);
        } catch {
          /* expected — ignore */
        }
      };

      // 读初始页码
      const leftBefore = state.leftAdapter.getPreciseState();
      const rightBefore = state.rightAdapter.getPreciseState();
      writeDiag(
        "before: left=" +
          JSON.stringify(leftBefore) +
          " right=" +
          JSON.stringify(rightBefore) +
          "\n",
      );

      // 诊断：探测 PDFViewerApplication 的实际路径
      try {
        const leftBrowser = state.leftAdapter.browser;
        const readerWin = leftBrowser.contentWindow;
        const rWrapped = readerWin.wrappedJSObject || readerWin;
        const rInternal = rWrapped._reader?._internalReader;
        const rPrimaryView = rInternal?._primaryView;
        writeDiag(
          "diag: _reader=" +
            !!rWrapped._reader +
            " _internalReader=" +
            !!rInternal +
            " _primaryView=" +
            !!rPrimaryView +
            " _iframe=" +
            !!rPrimaryView?._iframe +
            "\n",
        );
        if (rPrimaryView?._iframe) {
          const pIframeWin = rPrimaryView._iframe.contentWindow;
          const pWrapped = pIframeWin?.wrappedJSObject || pIframeWin;
          writeDiag(
            "diag2: PDFViewerApplication=" +
              !!pWrapped?.PDFViewerApplication +
              " pdfViewer=" +
              !!pWrapped?.PDFViewerApplication?.pdfViewer +
              "\n",
          );
          // 也检查内层 iframe
          const innerDocs =
            pWrapped?.document?.querySelectorAll?.("iframe") || [];
          writeDiag("diag3: inner iframes=" + innerDocs.length + "\n");
          for (let i = 0; i < Math.min(innerDocs.length, 3); i++) {
            const innerWin = innerDocs[i].contentWindow;
            const innerWrapped = innerWin?.wrappedJSObject || innerWin;
            writeDiag(
              "diag3-" +
                i +
                ": PDFViewerApplication=" +
                !!innerWrapped?.PDFViewerApplication +
                "\n",
            );
          }
        }
      } catch (e) {
        writeDiag("diag error: " + e + "\n");
      }

      // 翻页：直接用 pdfViewer.currentPageNumber（getPreciseState 证明 pdfViewer 可达）
      try {
        // getPdfViewer 是 private——用 getPreciseState 验证可达后，直接走 browser 路径
        const leftReader =
          state.leftAdapter.browser.contentWindow.wrappedJSObject?._reader;
        const leftPrimaryView = leftReader?._primaryView;
        const leftIframe = leftPrimaryView?._iframe;
        const leftIframeWin = leftIframe?.contentWindow;
        const leftWrapped = leftIframeWin?.wrappedJSObject || leftIframeWin;
        const pdfViewer = leftWrapped?.PDFViewerApplication?.pdfViewer;
        if (pdfViewer) {
          writeDiag(
            "pdfViewer found, currentPage=" +
              pdfViewer.currentPageNumber +
              " pagesCount=" +
              pdfViewer.pagesCount +
              "\n",
          );
          pdfViewer.currentPageNumber = 5;
          writeDiag(
            "set currentPageNumber=5, now=" +
              pdfViewer.currentPageNumber +
              "\n",
          );
        } else {
          writeDiag("pdfViewer NOT found via _primaryView._iframe path\n");
        }
      } catch (e) {
        writeDiag("page change error: " + e + "\n");
      }

      // 等同步传播（poll 间隔 200ms + pdf.js 跳转动画）
      await new Promise((r) => setTimeout(r, 2000));

      const leftAfter = state.leftAdapter.getPreciseState();
      const rightAfter = state.rightAdapter.getPreciseState();
      writeDiag(
        "after: left=" +
          JSON.stringify(leftAfter) +
          " right=" +
          JSON.stringify(rightAfter) +
          "\n",
      );

      // 断言：左侧翻到了第5页附近（pageIndex >= 3）
      window
        .expect(leftAfter?.pageIndex, "左侧应翻到第5页附近")
        .to.be.greaterThan(2);
      // 断言：右侧跟随到同一页（pageIndex 差距 <= 1）
      const pageDiff = Math.abs(
        (rightAfter?.pageIndex ?? 0) - (leftAfter?.pageIndex ?? 0),
      );
      window.expect(pageDiff, "左右页码差应<=1（同步生效）").to.be.lessThan(2);
    } finally {
      try {
        if (tabID) Zotero.Leadero.splitView.cleanupTabResources(tabID);
      } catch {
        /* ignore */
      }
      try {
        await parent1.eraseTx();
        await parent2.eraseTx();
      } catch {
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

    let tabID;
    try {
      const att1 = await Zotero.Attachments.importFromFile({
        file: pdfA,
        parentItemID: parent1.id,
      });
      const att2 = await Zotero.Attachments.importFromFile({
        file: pdfB,
        parentItemID: parent2.id,
      });
      const win = Zotero.getMainWindow();
      const splitView = Zotero.Leadero.splitView;
      tabID = await splitView.openSplitView(win, att1, att2);
      window.expect(splitView.getSplitTabState(tabID), "清理前 state 应存在").to
        .not.be.undefined;

      splitView.cleanupTabResources(tabID);
      window.expect(
        splitView.getSplitTabState(tabID),
        "清理后 state 应为 undefined",
      ).to.be.undefined;
    } finally {
      try {
        await parent1.eraseTx();
        await parent2.eraseTx();
      } catch {
        /* best-effort */
      }
    }
  });
});
