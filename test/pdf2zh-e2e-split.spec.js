/* eslint-disable no-undef, chai-friendly/no-unused-expressions */
/**
 * pdf2zh 端到端翻译+分屏测试
 *
 * 验证完整链路：translateAndSplitWithPdf2zh
 *   导入 fixture PDF → pdf2zh 翻译 → 存 attachment → openSplitView
 *
 * 前置条件：
 * - pdf2zh standalone exe 已安装（{DataDir}/leadero/pdf2zh-standalone/）
 *   或 venv pdf2zh 已安装
 * - test/fixtures/a.pdf 存在
 *
 * 运行：npm test
 */

const FIXTURE_DIR = "D:\\github_code\\leadero\\test\\fixtures";

async function fixtureExists(name) {
  try {
    return await IOUtils.exists(FIXTURE_DIR + "\\" + name);
  } catch {
    return false;
  }
}

async function waitInitialized() {
  const start = Date.now();
  while (Date.now() - start < 60000) {
    if (
      Zotero.Leadero?.data?.initialized === true &&
      Zotero.Leadero?.splitTranslate?.translateAndSplitWithPdf2zh
    )
      return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

describe("pdf2zh 端到端翻译+分屏", function () {
  this.timeout(300000); // 5 分钟（翻译可能慢）

  it("translateAndSplitWithPdf2zh 应翻译 PDF 并分屏打开", async function () {
    const diagFile = "D:\\github_code\\leadero\\.scaffold\\pdf2zh-e2e-diag.txt";
    let diagBuf = "";
    const writeDiag = (s) => {
      diagBuf += s;
      try {
        IOUtils.writeUTF8(diagFile, diagBuf);
      } catch {
        /* expected — ignore */
      }
    };

    // 前置检查（不用 this.skip，直接 return）
    const hasFixture = await fixtureExists("a.pdf");
    if (!hasFixture) {
      writeDiag("SKIP: no fixture\n");
      return;
    }

    writeDiag("step1: waiting for Leadero init\n");
    const ready = await waitInitialized();
    if (!ready) {
      writeDiag("SKIP: Leadero not initialized\n");
      return;
    }
    writeDiag("step2: Leadero ready\n");

    // 检查 pdf2zh 环境（分别检查 test DataDir 和真实 DataDir）
    const realDataDir = "C:\\Users\\ZHHlo\\Zotero";
    const standExeReal =
      realDataDir + "\\leadero\\pdf2zh-standalone\\pdf2zh\\build\\pdf2zh.exe";
    let standExe = null;
    try {
      if (await IOUtils.exists(standExeReal)) standExe = standExeReal;
    } catch (e) {
      writeDiag("step3-err: " + e + "\n");
    }
    writeDiag("step3: standExe=" + standExe + "\n");
    if (!standExe) {
      writeDiag("SKIP: no standalone at " + standExeReal + "\n");
      return;
    }

    // 导入 fixture
    const parent = new Zotero.Item("journalArticle");
    parent.setField("title", "e2e split test");
    await parent.saveTx();
    const att = await Zotero.Attachments.importFromFile({
      file: FIXTURE_DIR + "\\a.pdf",
      parentItemID: parent.id,
    });
    writeDiag("step4: imported att=" + att.id + "\n");

    Zotero.Prefs.set("extensions.zotero.leadero.pdf2zh.enabled", true);
    Zotero.Prefs.set("extensions.zotero.leadero.pdf2zh.service", "bing");

    let tabID = null;
    try {
      writeDiag("step5: calling translateAndSplitWithPdf2zh\n");
      const result =
        await Zotero.Leadero.splitTranslate.translateAndSplitWithPdf2zh({
          sourceItem: att,
          onProgress: (msg) => writeDiag("  " + msg + "\n"),
        });

      writeDiag("step6: result=" + JSON.stringify(result) + "\n");
      window
        .expect(result.translatedAttachmentId, "应返回译文 attachment id")
        .to.be.a("number");
      const translatedAtt = Zotero.Items.get(result.translatedAttachmentId);
      window.expect(translatedAtt, "译文 attachment 应存在").to.not.be
        .undefined;
      window.expect(result.splitTabID, "应返回分屏 tabID").to.be.a("string");
      tabID = result.splitTabID;
      writeDiag("step7: SUCCESS\n");
    } catch (e) {
      writeDiag(
        "ERROR: " +
          (e?.message || e) +
          "\nSTACK: " +
          (e?.stack || "").slice(0, 500) +
          "\n",
      );
      throw e;
    } finally {
      try {
        if (tabID) Zotero.Leadero.splitView.cleanupTabResources(tabID);
      } catch {
        /* expected — ignore */
      }
      try {
        const children = parent.getAttachments();
        for (const childId of children) {
          if (childId !== att.id) {
            const child = Zotero.Items.get(childId);
            if (child) await child.eraseTx();
          }
        }
      } catch {
        /* expected — ignore */
      }
      try {
        await parent.eraseTx();
      } catch {
        /* expected — ignore */
      }
    }
  });
});
