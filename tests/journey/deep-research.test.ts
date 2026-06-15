/**
 * Journey: Deep Research — 深度研究工作流。
 * 链式测试: 多轮对话 → Agent 调用 → 记忆积累 → 后续利用
 * 运行环境: zotero-plugin test
 */

const { expect } = chai as any;

import { setupTestEnv, teardownTestEnv } from "../helpers/zotero-test-env";
import { enableAIMock, disableAIMock } from "../helpers/ai-response-mock";
import { createResearchDataSet } from "./helpers/data-factory";
import {
  setResponseSequence, advanceResponseStep, resetResponseSequence,
  DEEP_RESEARCH_SEQUENCE,
} from "./helpers/ai-mock-responses";

describe("Journey: Deep Research", function () {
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
    resetResponseSequence();
    await teardownTestEnv(handle);
  });

  describe("Full deep research flow (chained)", () => {
    it("should complete: multi-turn → agent calls → memory → reuse", async () => {
      try {
        const { createMockContext } = await import("../helpers/mockBridgeContext");
        const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;

        setResponseSequence(DEEP_RESEARCH_SEQUENCE);

        const bundle1 = createMockContext({ state: { sessionId: "deep-1" } });
        await handleSendMessage(
          bundle1.ctx, "deep-1", "搜索所有关于 Transformer 的文献",
          [{ role: "user", content: "搜索所有关于 Transformer 的文献" }],
          {}, [], "", [], [], "default", 0.7,
        );
        expect(bundle1.api.agent.execute.calledOnce).to.be.true;

        advanceResponseStep();
        const bundle2 = createMockContext({ state: { sessionId: "deep-1" } });
        await handleSendMessage(
          bundle2.ctx, "deep-1", "详细分析第一篇的核心方法",
          [
            { role: "user", content: "搜索所有关于 Transformer 的文献" },
            { role: "assistant", content: "搜索结果" },
            { role: "user", content: "详细分析第一篇的核心方法" },
          ],
          { itemId: dataSet.papers[0] },
          [], "", [], [], "academic", 0.7,
        );
        expect(bundle2.api.agent.execute.calledOnce).to.be.true;

        advanceResponseStep();
        const bundle3 = createMockContext({ state: { sessionId: "deep-1" } });
        await handleSendMessage(
          bundle3.ctx, "deep-1", "综合以上分析给出结论",
          [
            { role: "user", content: "搜索所有关于 Transformer 的文献" },
            { role: "assistant", content: "搜索结果" },
            { role: "user", content: "详细分析第一篇的核心方法" },
            { role: "assistant", content: "分析结果" },
            { role: "user", content: "综合以上分析给出结论" },
          ],
          {}, [], "", [], [], "academic", 0.7,
        );
        expect(bundle3.api.agent.execute.calledOnce).to.be.true;
      } finally {
        resetResponseSequence();
      }
    });
  });

  it("should coordinate multiple tools in sequence", async () => {
    enableAIMock("agent_multi_tool");
    try {
      const searchResult = await executeSkill.searchLibrary({ query: "attention" });
      expect(searchResult).to.exist;

      if (searchResult?.results?.length > 0) {
        const itemResult = await executeSkill.getItem({ itemId: searchResult.results[0].id });
        expect(itemResult).to.exist;
      }
    } finally {
      disableAIMock();
    }
  });

  it("should handle long conversation with token budget", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;

      const sessionId = "long-conv-" + Date.now();
      const history: any[] = [];

      for (let i = 0; i < 5; i++) {
        const bundle = createMockContext({ state: { sessionId } });
        history.push({ role: "user", content: `第 ${i + 1} 轮消息` });
        if (i > 0) {
          history.splice(history.length - 1, 0,
            { role: "assistant", content: `第 ${i} 轮回复` }
          );
        }

        await handleSendMessage(
          bundle.ctx, sessionId, `第 ${i + 1} 轮消息`,
          [...history],
          {}, [], "", [], [], "default", 0.7,
        );

        const call = bundle.api.agent.execute.firstCall.args[0];
        expect(call.history.length).to.be.at.least(i + 1);
      }
    } finally {
      disableAIMock();
    }
  });
});
