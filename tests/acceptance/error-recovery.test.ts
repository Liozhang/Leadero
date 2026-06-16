/**
 * Acceptance: Error & Recovery
 *
 * 验证异常场景不崩溃，且有合理的用户反馈。
 */

const { expect } = chai as any;

import {
  setupAcceptanceTest,
  teardownTestEnv,
  createTestSessionId,
  queryMessages,
  cleanupAcceptanceData,
} from "../helpers/acceptance-setup";
import { enableAIMock, disableAIMock } from "../helpers/ai-response-mock";

describe("Acceptance: Error & Recovery", function () {
  this.timeout(30000);

  let handle: any;

  before(async () => {
    handle = await setupAcceptanceTest();
  });

  after(async () => {
    await cleanupAcceptanceData();
    await teardownTestEnv(handle);
  });

  // ── 场景 5.1：Provider 不可用时的错误恢复 ──

  it("should not crash on invalid API key and provide error feedback", async () => {
    Zotero.Prefs.set("extensions.zotero.leadero.ai.openai.apiKey", "sk-invalid-key", true);

    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const sessionId = createTestSessionId("error-invalid-key");

      const bundle = createMockContext({ state: { sessionId } });
      (bundle.api.agent.execute as any).rejects(new Error("Invalid API key"));

      try {
        await handleSendMessage(bundle.ctx, {
          content: "测试无效 key",
          sessionId,
          attachments: [],
          options: {},
        });
      } catch {
        // 可能抛异常
      }

      const hasError = bundle.notifications.some(
        (n: any) => n.event?.type === "error" || n.event?.type === "agent_error"
      );
      expect(hasError).to.be.true;
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 5.2：空文献库 ──

  it("should respond when library is empty (no item context)", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const sessionId = createTestSessionId("error-empty-lib");

      const bundle = createMockContext({ state: { sessionId } });

      await handleSendMessage(bundle.ctx, {
        content: "你好",
        sessionId,
        attachments: [],
        options: {},
      });

      expect(bundle.api.agent.execute.calledOnce).to.be.true;
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 5.3：快速连续操作 ──

  it("should handle rapid consecutive messages without data corruption", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const sessionId = createTestSessionId("error-rapid");

      const promises: Promise<void>[] = [];
      for (let i = 0; i < 5; i++) {
        const bundle = createMockContext({ state: { sessionId } });
        promises.push(
          handleSendMessage(bundle.ctx, {
            content: `快速消息 ${i}`,
            sessionId,
            attachments: [],
            options: {},
          }).catch(() => { /* agent busy 是预期行为 */ })
        );
      }

      await Promise.allSettled(promises);

      const messages = await queryMessages(sessionId);
      const userMessages = messages.filter((m: any) => m.role === "user");
      expect(userMessages.length).to.be.at.least(1);

      if (userMessages.length > 1) {
        for (let i = 1; i < userMessages.length; i++) {
          expect(userMessages[i].timestamp).to.be.at.least(userMessages[i - 1].timestamp);
        }
      }
    } finally {
      disableAIMock();
    }
  });
});
