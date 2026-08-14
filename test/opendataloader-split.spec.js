/* eslint-disable no-undef */
/**
 * OpenDataLoader 端到端翻译+分屏测试
 *
 * 验证完整链路：translateAndSplitWithOpenDataLoader
 *   导入 fixture PDF → ODL 解析 → Leadero 翻译模型翻译 → pdf-lib 回填
 *   → 存 attachment → openSplitView
 *
 * 这是当前主路径的核心集成测试。互补于旧版内置路径 e2e 测试：
 *   - 本测试不依赖 Python/standalone exe，只依赖 Java + jar + 翻译模型
 *   - 验证 ODL 路径（odlToAssembly → translateParagraphs → renderLayoutPreserving）
 *
 * 前置条件：
 * - Java 11+ 已安装（resolveJavaExecutable 能找到）
 * - opendataloader-pdf-cli.jar 存在于插件目录
 * - Leadero 已配置翻译用的 AI 模型（ai.selection.translation）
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
      Zotero.Leadero?.splitTranslate?.translateAndSplitWithOpenDataLoader
    )
      return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

describe("OpenDataLoader 端到端翻译+分屏", function () {
  this.timeout(300000); // 5 分钟（解析 + 翻译可能慢）

  it("translateAndSplitWithOpenDataLoader 应解析+翻译 PDF 并分屏打开", async function () {
    const diagFile =
      "D:\\github_code\\leadero\\.scaffold\\odl-split-e2e-diag.txt";
    let diagBuf = "";
    const writeDiag = (s) => {
      diagBuf += s;
      try {
        IOUtils.writeUTF8(diagFile, diagBuf);
      } catch {
        /* expected — ignore */
      }
    };

    // 前置检查
    const hasFixture = await fixtureExists("a.pdf");
    if (!hasFixture) {
      writeDiag("SKIP: no fixture a.pdf\n");
      return;
    }

    writeDiag("step1: waiting for Leadero init\n");
    const ready = await waitInitialized();
    if (!ready) {
      writeDiag("SKIP: Leadero not initialized\n");
      return;
    }
    writeDiag("step2: Leadero ready\n");

    // 检查 JVM 可用性（通过 checkHealth，暴露在 Zotero.Leadero.opendataloaderPdf）
    writeDiag("step3: checking JVM health\n");
    let jvmOk = false;
    try {
      const health = await Zotero.Leadero?.opendataloaderPdf?.checkHealth?.();
      writeDiag(`step3: health = ${JSON.stringify(health)}\n`);
      jvmOk = health?.healthy === true;
    } catch (e) {
      writeDiag(`step3: health check threw ${e}\n`);
    }
    if (!jvmOk) {
      writeDiag("SKIP: JVM not available (Java 11+ not found)\n");
      return;
    }
    writeDiag("step4: JVM ok\n");

    // 前置检查：翻译模型（ai.selection.translation）。无模型的测试 profile
    // 按本 spec 头部声明的前置条件约定 SKIP，而非硬失败——与 fixture/JVM
    // 缺失时的跳过哲学一致。
    try {
      const { getPrefDynamic } = await import("../src/utils/prefs.js");
      const selection = getPrefDynamic("ai.selection.translation");
      if (!selection) {
        writeDiag("SKIP: no translation model configured (ai.selection.translation empty)\n");
        return;
      }
      writeDiag(`step4b: translation model = ${selection}\n`);
    } catch (e) {
      writeDiag(`step4b: translation model check threw ${e} — continuing\n`);
    }

    // 导入 fixture PDF 作为 attachment
    writeDiag("step5: importing fixture PDF\n");
    let sourceItem;
    try {
      const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      file.initWithPath(FIXTURE_DIR + "\\a.pdf");
      sourceItem = await Zotero.Attachments.importFromFile({ file });
      writeDiag(`step5: imported item ${sourceItem.id}\n`);
    } catch (e) {
      writeDiag(`step5: import failed ${e}\n`);
      throw e;
    }

    // 调用翻译+分屏
    writeDiag("step6: calling translateAndSplitWithOpenDataLoader\n");
    let result;
    try {
      result =
        await Zotero.Leadero.splitTranslate.translateAndSplitWithOpenDataLoader({
          sourceItem,
          onProgress: (msg) => writeDiag(`  progress: ${msg}\n`),
          openSplitView: Zotero.Leadero.splitView.openSplitView,
        });
      writeDiag(
        `step6: result = ${JSON.stringify({
          translatedAttachmentId: result.translatedAttachmentId,
          splitTabID: result.splitTabID,
        })}\n`,
      );
    } catch (e) {
      writeDiag(`step6: FAILED ${e?.stack || e}\n`);
      throw e;
    }

    // 断言
    expect(result).to.exist;
    expect(result.translatedAttachmentId).to.be.a("number");
    expect(result.translatedAttachmentId).to.be.greaterThan(0);
    // splitTabID may be null if no window; in scaffold test it should be a string.
    expect(result.splitTabID).to.not.equal(undefined);

    // 验证译文 attachment 存在且是 PDF
    const translatedAtt = Zotero.Items.get(result.translatedAttachmentId);
    expect(translatedAtt).to.exist;
    expect(translatedAtt.attachmentContentType).to.equal("application/pdf");

    writeDiag("step7: assertions passed\n");

    // 清理译文 attachment（保留原文供后续测试）
    try {
      await translatedAtt.eraseTx();
      writeDiag("step8: cleanup done\n");
    } catch (e) {
      writeDiag(`step8: cleanup failed (non-fatal) ${e}\n`);
    }
  });
});
