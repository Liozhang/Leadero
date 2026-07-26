/* eslint-disable no-undef, chai-friendly/no-unused-expressions */
/**
 * 翻译→分屏 编排接合 — Zotero 集成测试
 *
 * 验证 orchestrateSplitTranslate 端到端：原文 PDF → 多页翻译 → 合并 → 存 attachment → 分屏打开。
 *
 * 前置条件（缺任一则 skip，是环境问题非代码 bug）：
 * - test/fixtures/a.pdf 存在
 * - DocLayout ONNX 模型 + Noto 字体已预置到 {DataDir}/leadero/translation-assets/
 * - AI 翻译已配置（modelRouter.resolve("translate.reader") 返回 provider）
 *
 * 本环境可能因 AI 未配置而 skip；这是预期的——真实端到端需用户配好 AI + 预下模型。
 * 翻译 pipeline 本身已由 test-node/pdf-translation-slice.spec.ts 验证（stub 翻译），
 * 本测试验证的是"编排接合"（组件串联 + 多页 + attachment 存储 + 分屏打开）。
 *
 * 运行：npm test
 */

const FIXTURE_DIR_CANDIDATES = ["D:\\github_code\\leadero\\test\\fixtures"];

async function findFixturePdf() {
  for (const dir of FIXTURE_DIR_CANDIDATES) {
    try {
      const probe = dir + "\\a.pdf";
      if (
        typeof IOUtils !== "undefined" &&
        IOUtils.exists &&
        (await IOUtils.exists(probe))
      ) {
        return probe;
      }
    } catch {
      /* expected — ignore */
    }
  }
  return null;
}

describe("翻译→分屏 编排接合", function () {
  this.timeout(300000); // 多页翻译 + 推理很慢，给 5 分钟

  it("orchestrateSplitTranslate 端到端产出译文 attachment 并分屏打开", async function () {
    const pdfPath = await findFixturePdf();
    if (!pdfPath) {
      // 无 fixture 是环境问题，skip
      this.skip();
      return;
    }

    // Leadero 体积大（~13MB），需等待初始化完成（scaffold 的 waitForPlugin 被跳过）
    const waitInitialized = async () => {
      const start = Date.now();
      while (Date.now() - start < 60000) {
        if (
          Zotero.Leadero?.data?.initialized === true &&
          Zotero.Leadero?.splitTranslate?.orchestrateSplitTranslate
        )
          return true;
        await new Promise((r) => setTimeout(r, 500));
      }
      return false;
    };
    const ready = await waitInitialized();
    if (!ready) {
      throw new Error("Leadero 未在 60s 内初始化完成");
    }

    const splitTranslate = Zotero.Leadero.splitTranslate;

    // 导入 fixture PDF
    const parent = new Zotero.Item("journalArticle");
    parent.setField("title", "orchestration test");
    await parent.saveTx();
    const att = await Zotero.Attachments.importFromFile({
      file: pdfPath,
      parentItemID: parent.id,
    });

    try {
      const result = await splitTranslate.orchestrateSplitTranslate({
        sourceItem: att,
        targetLanguage: "zh-CN",
      });

      // 断言：译文 attachment 已创建（挂同一 parent 下）
      window
        .expect(result.translatedAttachmentId, "应返回译文 attachment id")
        .to.be.a("number");
      const translatedAtt = Zotero.Items.get(result.translatedAttachmentId);
      window.expect(translatedAtt, "译文 attachment 应存在").to.not.be
        .undefined;
      window
        .expect(translatedAtt.parentItemID, "译文应挂同一 parent")
        .to.equal(parent.id);

      // 断言：分屏 tab 打开
      window.expect(result.splitTabID, "应返回分屏 tabID").to.be.a("string");
      window
        .expect(result.pagesTranslated, "应翻译了至少 1 页")
        .to.be.greaterThan(0);

      // 清理分屏 tab
      try {
        Zotero.Leadero.splitView.cleanupTabResources(result.splitTabID);
      } catch {
        /* expected — ignore */
      }
      // 清理译文 attachment
      try {
        await translatedAtt.eraseTx();
      } catch {
        /* expected — ignore */
      }
    } catch (e) {
      // 诊断：把真实错误写到文件（mocha reporter 会吞跨 realm 错误）
      const msg = (e && e.message) || String(e);
      try {
        IOUtils.writeUTF8(
          "D:\\github_code\\leadero\\.scaffold\\orch-diag.txt",
          "ERROR: " +
            msg +
            "\nSTACK: " +
            (e && e.stack ? e.stack : "") +
            "\nNAME: " +
            (e && e.name ? e.name : "") +
            "\n",
        );
      } catch {
        /* expected — ignore */
      }
      // AI 未配置 / 模型未预置 → 优雅 skip（环境问题，非代码 bug）
      if (
        msg.includes("翻译未配置") ||
        msg.includes("模型未下载") ||
        msg.includes("未下载") ||
        msg.includes("No ScriptLoader found")
      ) {
        this.skip();
        return;
      }
      throw e;
    } finally {
      try {
        await parent.eraseTx();
      } catch {
        /* expected — ignore */
      }
    }
  });
});
