/**
 * Reader Workflow E2E — 文献/Reader 工作流验证。
 * 运行环境: zotero-plugin test（真实 Zotero 环境）
 */

const { expect } = chai as any;

import { setupTestEnv, teardownTestEnv, createTestItem, trackId } from "../helpers/zotero-test-env";
import { enableAIMock, disableAIMock } from "../helpers/ai-response-mock";

describe("E2E: Reader Workflow", function () {
  this.timeout(60000);

  let handle: any;
  let testPaper: number;
  let executeSkill: any;

  before(async () => {
    handle = await setupTestEnv();
    const mod = await import("../../src/core/skill/builtin/registry");
    executeSkill = mod.executeSkill;

    testPaper = await createTestItem("journalArticle", {
      title: "Attention Is All You Need",
      abstractNote:
        "The dominant sequence transduction models are based on complex recurrent or " +
        "convolutional neural networks. We propose a new simple network architecture, " +
        "the Transformer, based solely on attention mechanisms.",
      date: "2017",
    });
    trackId(handle, "item", testPaper);
  });

  after(async () => {
    await teardownTestEnv(handle);
  });

  it("should extract annotations from item metadata", async () => {
    enableAIMock("chat_simple");
    try {
      const result = await executeSkill.getItem({ itemId: testPaper });
      expect(result).to.exist;
      expect(result.title).to.include("Attention");
      expect(result.abstractNote).to.include("attention mechanisms");
    } finally {
      disableAIMock();
    }
  });

  it("should generate AI response with paper context", async () => {
    enableAIMock("chat_with_citation");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const bundle = createMockContext();

      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      await handleSendMessage(
        bundle.ctx, bundle.state.sessionId, "解释这篇文献的核心贡献",
        [{ role: "user", content: "解释这篇文献的核心贡献" }],
        { itemId: testPaper }, [], "", [], [], "academic", 0.7,
      );

      expect(bundle.api.agent.execute.calledOnce).to.be.true;
      const callArgs = bundle.api.agent.execute.firstCall.args[0];
      expect(callArgs.context).to.deep.include({ itemId: testPaper });
    } finally {
      disableAIMock();
    }
  });

  it("should generate summary and store as Note", async () => {
    enableAIMock("chat_simple");
    try {
      const htmlContent = `
        <h1>文献摘要</h1>
        <p>本文提出了 Transformer 架构，完全基于注意力机制。</p>
        <ul>
          <li>Self-Attention 机制</li>
          <li>Multi-Head Attention</li>
          <li>Position Encoding</li>
        </ul>
      `;

      const result = await executeSkill.storeHTML({
        html: htmlContent,
        title: "AI Generated Summary",
        mode: "note",
        parentItemId: testPaper,
      });

      expect(result).to.exist;
      expect(result.success).to.be.true;
      expect(result.id).to.be.a("number");

      const note = await Zotero.Items.getAsync(result.id);
      expect(note).to.exist;
      expect(note.isNote()).to.be.true;
      expect(note.parentID).to.equal(testPaper);

      trackId(handle, "item", result.id);
    } finally {
      disableAIMock();
    }
  });

  it("should analyze multiple papers", async () => {
    enableAIMock("chat_simple");
    try {
      const paper2 = await createTestItem("journalArticle", {
        title: "BERT: Pre-training of Deep Bidirectional Transformers",
        abstractNote: "We introduce a new language representation model called BERT.",
        date: "2019",
      });
      trackId(handle, "item", paper2);

      const comparison = await executeSkill.crossAnalyzePapers({
        itemIds: [testPaper, paper2],
        aspect: "methodology",
      });

      expect(comparison).to.exist;
      expect(comparison.papers).to.have.length(2);
    } finally {
      disableAIMock();
    }
  });

  it("should create Note with correct metadata", async () => {
    enableAIMock("chat_simple");
    try {
      const result = await executeSkill.storeHTML({
        html: "<p>Metadata test note</p>",
        title: "Metadata Test",
        mode: "note",
        parentItemId: testPaper,
      });

      const note = await Zotero.Items.getAsync(result.id);
      expect(note.parentID).to.equal(testPaper);
      expect(note.getNote()).to.include("Metadata test");

      trackId(handle, "item", result.id);
    } finally {
      disableAIMock();
    }
  });
});
