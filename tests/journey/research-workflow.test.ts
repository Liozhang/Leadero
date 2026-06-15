/**
 * Journey: Research Workflow — 文献研究工作流。
 * 链式测试: 导入文献 → 标注 → 对话 → 摘要 → Note 存储
 * 运行环境: zotero-plugin test
 */

const { expect } = chai as any;

import { setupTestEnv, teardownTestEnv } from "../helpers/zotero-test-env";
import { enableAIMock, disableAIMock } from "../helpers/ai-response-mock";
import { createResearchDataSet } from "./helpers/data-factory";

describe("Journey: Research Workflow", function () {
  this.timeout(120000);

  let handle: any;
  let dataSet: any;
  let executeSkill: any;

  before(async () => {
    handle = await setupTestEnv();
    const mod = await import("../../src/core/skill/builtin/registry");
    executeSkill = mod.executeSkill;
    dataSet = await createResearchDataSet(handle);
  });

  after(async () => {
    await teardownTestEnv(handle);
  });

  describe("Full research flow (chained)", () => {
    it("should complete: import → annotate → chat → summary → note", async () => {
      enableAIMock("chat_simple");
      try {
        const { createMockContext } = await import("../helpers/mockBridgeContext");
        const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;

        // Step 1: 验证文献已导入
        const item = await Zotero.Items.getAsync(dataSet.papers[0]);
        expect(item).to.exist;
        expect(item.getField("title")).to.include("Attention");

        // Step 2: 基于文献对话
        const bundle = createMockContext();
        await handleSendMessage(
          bundle.ctx, bundle.state.sessionId, "总结第一篇文献",
          [{ role: "user", content: "总结第一篇文献" }],
          { itemId: dataSet.papers[0] },
          [], "", [], [], "academic", 0.7,
        );
        expect(bundle.api.agent.execute.calledOnce).to.be.true;

        // Step 3: 生成摘要 Note
        const noteResult = await executeSkill.storeHTML({
          html: "<h1>摘要</h1><p>Transformer 架构基于自注意力机制。</p>",
          title: "Research Summary",
          mode: "note",
          parentItemId: dataSet.papers[0],
        });
        expect(noteResult.success).to.be.true;

        // Step 4: 验证 Note 关联
        const note = await Zotero.Items.getAsync(noteResult.id);
        expect(note.parentID).to.equal(dataSet.papers[0]);
        expect(note.getNote()).to.include("Transformer");
      } finally {
        disableAIMock();
      }
    });
  });

  it("should accurately extract item metadata", async () => {
    for (const paperId of dataSet.papers) {
      const item = await Zotero.Items.getAsync(paperId);
      expect(item).to.exist;
      const title = item.getField("title");
      expect(title).to.be.a("string").and.not.be.empty;
      const date = item.getField("date");
      expect(date).to.be.a("string");
    }
  });

  it("should compare multiple papers", async () => {
    enableAIMock("chat_simple");
    try {
      const comparison = await executeSkill.crossAnalyzePapers({
        itemIds: [dataSet.papers[0], dataSet.papers[1]],
        aspect: "methodology",
      });

      expect(comparison).to.exist;
      expect(comparison.papers).to.have.length.at.least(2);
    } finally {
      disableAIMock();
    }
  });
});
