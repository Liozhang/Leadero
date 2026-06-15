/**
 * Agent Execution E2E — Agent 执行流程验证。
 * 运行环境: zotero-plugin test（真实 Zotero 环境）
 */

const { expect } = chai as any;

import { setupTestEnv, teardownTestEnv, createTestItem, trackId } from "../helpers/zotero-test-env";
import { enableAIMock, disableAIMock } from "../helpers/ai-response-mock";

describe("E2E: Agent Execution", function () {
  this.timeout(60000);

  let handle: any;
  let testItem: number;
  let executeSkill: any;

  before(async () => {
    handle = await setupTestEnv();
    testItem = await createTestItem("journalArticle", {
      title: "Agent Execution Test Paper",
      abstractNote: "Reinforcement learning for robotics control with deep neural networks.",
    });
    trackId(handle, "item", testItem);
    const mod = await import("../../src/core/skill/builtin/registry");
    executeSkill = mod.executeSkill;
  });

  after(async () => {
    await teardownTestEnv(handle);
  });

  it("should execute single tool call via Agent", async () => {
    enableAIMock("agent_single_tool");
    try {
      const result = await executeSkill.searchLibrary({ query: "machine learning" });
      expect(result).to.exist;
      expect(result).to.be.an("object");
    } finally {
      disableAIMock();
    }
  });

  it("should chain multiple tool calls", async () => {
    enableAIMock("agent_multi_tool");
    try {
      const searchResult = await executeSkill.searchLibrary({ query: "attention mechanism" });
      expect(searchResult).to.exist;

      if (searchResult?.results?.length > 0) {
        const itemResult = await executeSkill.getItem({ itemId: searchResult.results[0].id });
        expect(itemResult).to.exist;
      }
    } finally {
      disableAIMock();
    }
  });

  it("should handle tool call failure gracefully", async () => {
    enableAIMock("agent_with_error");
    try {
      const result = await executeSkill.searchLibrary({ query: "xyznonexistent12345" });
      expect(result).to.exist;
    } finally {
      disableAIMock();
    }
  });

  it("should report execution state transitions", async () => {
    enableAIMock("agent_single_tool");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const bundle = createMockContext();
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;

      await handleSendMessage(
        bundle.ctx, bundle.state.sessionId, "搜索文献",
        [{ role: "user", content: "搜索文献" }],
        {}, [], "", [], [], "default", 0.7,
      );

      const progressNotes = bundle.notifications.filter((n: any) => n.channel === "progress");
      expect(progressNotes.length).to.be.greaterThan(0);
    } finally {
      disableAIMock();
    }
  });

  it("should route to different souls correctly", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;

      const bundleAcademic = createMockContext({ state: { soulId: "academic" } });
      await handleSendMessage(
        bundleAcademic.ctx, bundleAcademic.state.sessionId, "分析文献",
        [{ role: "user", content: "分析文献" }],
        {}, [], "", [], [], "academic", 0.7,
      );

      const call = bundleAcademic.api.agent.execute.firstCall.args[0];
      expect(call.soulId).to.equal("academic");
    } finally {
      disableAIMock();
    }
  });
});
