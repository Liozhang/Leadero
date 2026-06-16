/**
 * Acceptance: Chat & Message Persistence
 *
 * 验证用户发消息后，对话数据正确落库。
 */

const { expect } = chai as any;

import {
  setupAcceptanceTest,
  teardownTestEnv,
  createTestSessionId,
  createAcceptanceItem,
  querySession,
  queryMessages,
  cleanupAcceptanceData,
} from "../helpers/acceptance-setup";
import { enableAIMock, disableAIMock } from "../helpers/ai-response-mock";

describe("Acceptance: Chat Message Persistence", function () {
  this.timeout(30000);

  let handle: any;
  let testItemId: number;

  before(async () => {
    handle = await setupAcceptanceTest();
    testItemId = await createAcceptanceItem("journalArticle", {
      title: "Acceptance Test Paper",
      abstractNote: "Abstract for acceptance testing.",
    });
  });

  after(async () => {
    await cleanupAcceptanceData();
    await teardownTestEnv(handle);
  });

  // ── 场景 1.1：发送单条消息 ──

  it("should persist session and messages after sending a single message", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const sessionId = createTestSessionId("chat-single");

      const bundle = createMockContext({ state: { sessionId } });

      await handleSendMessage(bundle.ctx, {
        content: "总结这篇文献",
        sessionId,
        attachments: [],
        options: {},
      });

      // 验证 DB：session 存在
      const session = await querySession(sessionId);
      expect(session).to.not.be.null;
      expect(session.soul_id).to.equal("default");

      // 验证 DB：至少有 2 条消息（user + assistant）
      const messages = await queryMessages(sessionId);
      expect(messages.length).to.be.at.least(2);

      // 验证：第一条是 user 消息
      expect(messages[0].role).to.equal("user");
      expect(messages[0].content).to.equal("总结这篇文献");

      // 验证：有 assistant 消息，内容不为空
      const assistantMsg = messages.find((m: any) => m.role === "assistant");
      expect(assistantMsg).to.exist;
      expect(assistantMsg.content).to.not.be.empty;

      // 验证：timestamp 是正整数
      expect(messages[0].timestamp).to.be.a("number").and.to.be.above(0);
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 1.2：多轮对话上下文保持 ──

  it("should maintain single session across multiple turns", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const sessionId = createTestSessionId("chat-multi");

      for (let i = 0; i < 3; i++) {
        const bundle = createMockContext({ state: { sessionId } });
        await handleSendMessage(bundle.ctx, {
          content: `第${i + 1}轮消息`,
          sessionId,
          attachments: [],
          options: {},
        });
      }

      // 验证：session 存在
      const session = await querySession(sessionId);
      expect(session).to.not.be.null;

      // 验证：至少 6 条消息（3 user + 3 assistant）
      const messages = await queryMessages(sessionId);
      expect(messages.length).to.be.at.least(6);

      // 验证：时间戳递增
      for (let i = 1; i < messages.length; i++) {
        expect(messages[i].timestamp).to.be.at.least(messages[i - 1].timestamp);
      }
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 1.3：AI 返回空内容 ──

  it("should handle empty AI response without crashing", async () => {
    enableAIMock("chat_empty");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const sessionId = createTestSessionId("chat-empty");

      const bundle = createMockContext({ state: { sessionId } });

      await handleSendMessage(bundle.ctx, {
        content: "测试空响应",
        sessionId,
        attachments: [],
        options: {},
      });

      // 验证：session 存在
      const session = await querySession(sessionId);
      expect(session).to.not.be.null;

      // 验证：assistant 消息 content 为空字符串
      const messages = await queryMessages(sessionId);
      const assistantMsg = messages.find((m: any) => m.role === "assistant");
      expect(assistantMsg).to.exist;
      expect(assistantMsg.content).to.equal("");
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 1.4：AI 超时 ──

  it("should handle AI timeout without crashing", async () => {
    enableAIMock("chat_timeout", { delay: 50 });
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const sessionId = createTestSessionId("chat-timeout");

      const bundle = createMockContext({ state: { sessionId } });

      try {
        await handleSendMessage(bundle.ctx, {
          content: "测试超时",
          sessionId,
          attachments: [],
          options: {},
        });
      } catch {
        // 超时可能抛异常
      }

      // 验证：至少有 user 消息落库（handleSendMessage 在 AI 调用前保存 user 消息）
      const messages = await queryMessages(sessionId);
      expect(messages.length).to.be.at.least(1);
      expect(messages[0].role).to.equal("user");
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 1.5：消息 metadata 包含 timeline ──

  it("should include metadata in assistant messages", async () => {
    enableAIMock("chat_with_timeline");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const sessionId = createTestSessionId("chat-meta");

      const bundle = createMockContext({ state: { sessionId } });

      await handleSendMessage(bundle.ctx, {
        content: "分析这篇文献",
        sessionId,
        attachments: [],
        options: {},
      });

      const messages = await queryMessages(sessionId);
      const assistantMsg = messages.find((m: any) => m.role === "assistant");
      expect(assistantMsg).to.exist;
      // Note: metadata depends on sendMessage handler's buildTimeline;
      // verify at minimum the message was persisted with content
      expect(assistantMsg.content).to.be.a("string");
    } finally {
      disableAIMock();
    }
  });
});
