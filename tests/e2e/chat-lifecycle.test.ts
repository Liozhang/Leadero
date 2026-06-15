/**
 * Chat Lifecycle E2E — 聊天消息完整生命周期验证。
 * 运行环境: zotero-plugin test（真实 Zotero 环境）
 */

const { expect } = chai as any;

import { setupTestEnv, teardownTestEnv, createTestItem, trackId } from "../helpers/zotero-test-env";
import { enableAIMock, disableAIMock } from "../helpers/ai-response-mock";

describe("E2E: Chat Lifecycle", function () {
  this.timeout(60000);

  let handle: any;
  let handleSendMessage: any;
  let testItem: number;

  before(async () => {
    handle = await setupTestEnv();
    handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
    testItem = await createTestItem("journalArticle", {
      title: "Chat Lifecycle Test Paper",
      abstractNote: "Abstract for testing chat flow.",
    });
    trackId(handle, "item", testItem);
  });

  after(async () => {
    await teardownTestEnv(handle);
  });

  it("should send a message and receive AI response", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const bundle = createMockContext();

      await handleSendMessage(
        bundle.ctx, bundle.state.sessionId, "请总结这篇文献",
        [{ role: "user", content: "请总结这篇文献" }],
        { itemId: testItem }, [], "", [], [], "default", 0.7,
      );

      expect(bundle.api.agent.execute.calledOnce).to.be.true;
      expect(bundle.api.chat.addMessage.called).to.be.true;
    } finally {
      disableAIMock();
    }
  });

  it("should maintain context across multiple turns", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");

      const bundle1 = createMockContext({ state: { sessionId: "ctx-test-1" } });
      await handleSendMessage(
        bundle1.ctx, "ctx-test-1", "第一轮消息",
        [{ role: "user", content: "第一轮消息" }],
        { itemId: testItem }, [], "", [], [], "default", 0.7,
      );
      expect(bundle1.api.agent.execute.calledOnce).to.be.true;

      const bundle2 = createMockContext({ state: { sessionId: "ctx-test-1" } });
      await handleSendMessage(
        bundle2.ctx, "ctx-test-1", "第二轮消息",
        [
          { role: "user", content: "第一轮消息" },
          { role: "assistant", content: "回复内容" },
          { role: "user", content: "第二轮消息" },
        ],
        { itemId: testItem }, [], "", [], [], "default", 0.7,
      );
      const call = bundle2.api.agent.execute.firstCall.args[0];
      expect(call.history.length).to.equal(3);
    } finally {
      disableAIMock();
    }
  });

  it("should handle AI timeout gracefully", async () => {
    enableAIMock("chat_timeout", { delay: 100 });
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const sinon = await import("sinon");
      const bundle = createMockContext();

      bundle.api.agent.execute = sinon.default.stub().rejects(new Error("Request timeout"));

      try {
        await handleSendMessage(
          bundle.ctx, bundle.state.sessionId, "timeout test",
          [{ role: "user", content: "timeout test" }],
          {}, [], "", [], [], "default", 0.7,
        );
      } catch { /* expected */ }

      const hasError = bundle.notifications.some(
        (n: any) => n.event?.type === "error" || n.event?.type === "agent_error"
      );
      expect(hasError).to.be.true;
    } finally {
      disableAIMock();
    }
  });

  it("should regenerate message with same context", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const bundle = createMockContext();
      const handleRegenerate = (await import("../../src/bridge/handlers/sendMessage")).handleRegenerateMessage;

      await handleRegenerate(
        bundle.ctx, bundle.state.sessionId,
        [{ role: "user", content: "原始消息" }],
        { itemId: testItem }, [], "", [], [], "default", 0.7,
      );

      expect(bundle.api.agent.execute.calledOnce).to.be.true;
    } finally {
      disableAIMock();
    }
  });

  it("should handle empty AI response", async () => {
    enableAIMock("chat_empty");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const bundle = createMockContext();

      await handleSendMessage(
        bundle.ctx, bundle.state.sessionId, "empty test",
        [{ role: "user", content: "empty test" }],
        {}, [], "", [], [], "default", 0.7,
      );

      expect(bundle.api.chat.addMessage.called).to.be.true;
    } finally {
      disableAIMock();
    }
  });

  it("should persist message metadata after sending", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const sessionId = "persist-test-" + Date.now();
      const bundle = createMockContext({ state: { sessionId } });

      await handleSendMessage(
        bundle.ctx, sessionId, "持久化测试",
        [{ role: "user", content: "持久化测试" }],
        {}, [], "", [], [], "default", 0.7,
      );

      const addUserCall = (bundle.api.chat.addMessage as any).getCalls().find(
        (c: any) => c.args[2] === "user"
      );
      expect(addUserCall).to.exist;
      expect(addUserCall.args[3]).to.equal("持久化测试");
    } finally {
      disableAIMock();
    }
  });
});
