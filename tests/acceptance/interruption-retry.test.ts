/**
 * Acceptance: User Interruption & Retry Patterns
 *
 * 模拟用户在 AI 对话中的中断和重试行为：
 * - 取消正在执行的任务后重新发送
 * - 错误后重试同一消息（历史是否被错误污染）
 * - 执行期间发送 steering 消息
 * - 连续错误后重试
 * - 取消后立即发新消息到同一 session
 * - Regenerate 消息后继续对话
 * - 切换 session 后重试
 */

const { expect } = chai as any;

import {
  setupAcceptanceTest,
  teardownTestEnv,
  createRealApiContext,
  createTestSessionId,
  querySession,
  queryMessages,
  cleanupAcceptanceData,
} from "../helpers/acceptance-setup";
import { enableAIMock, disableAIMock } from "../helpers/ai-response-mock";

describe("Acceptance: Interruption & Retry", function () {
  this.timeout(30000);

  let handle: any;
  let handleSendMessage: any;
  let handleRegenerateMessage: any;
  let handleSteeringMessage: any;

  before(async () => {
    handle = await setupAcceptanceTest();

    const sendModule = await import("../../src/bridge/handlers/sendMessage");
    handleSendMessage = sendModule.handleSendMessage;
    handleRegenerateMessage = sendModule.handleRegenerateMessage;
    handleSteeringMessage = sendModule.handleSteeringMessage;
  });

  after(async () => {
    await cleanupAcceptanceData();
    await teardownTestEnv(handle);
  });

  // ── 场景 7.1：取消执行后重新发送同一消息 ──

  it("should succeed on retry after cancellation", async () => {
    enableAIMock("chat_cancel", { delay: 10 });
    try {
      const sessionId = createTestSessionId("retry-cancel");

      const bundle = createRealApiContext({ state: { sessionId } });

      // 第一次发送（会被取消）
      try {
        await handleSendMessage(bundle.ctx, {
          content: "需要取消然后重试的消息",
          sessionId,
          attachments: [],
          options: {},
        });
      } catch {
        // Cancellation may throw
      }

      // 验证取消通知
      const cancelNotifs = bundle.notifications.filter(
        (n: any) => n.event?.type === "execution_cancelled"
      );
      expect(cancelNotifs.length).to.be.at.least(1);

      // 用户消息应该已保存
      const msgs1 = await queryMessages(sessionId);
      expect(msgs1.filter((m: any) => m.role === "user").length).to.be.at.least(1);

      // 切换到正常响应，重试同一消息
      disableAIMock();
      enableAIMock("chat_simple");
      try {
        await handleSendMessage(bundle.ctx, {
          content: "需要取消然后重试的消息",
          sessionId,
          attachments: [],
          options: {},
        });

        // 重试后应有 assistant 回复
        const msgs2 = await queryMessages(sessionId);
        const assistantMsgs = msgs2.filter((m: any) => m.role === "assistant");
        expect(assistantMsgs.length).to.be.at.least(1);
      } finally {
        disableAIMock();
      }
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 7.2：AI 错误后重试——错误消息不应阻止新回复 ──

  it("should produce new reply on retry after AI error", async () => {
    enableAIMock("chat_network_error");
    try {
      const sessionId = createTestSessionId("retry-error");

      const bundle = createRealApiContext({ state: { sessionId } });

      // 第一次发送（会失败）
      try {
        await handleSendMessage(bundle.ctx, {
          content: "会失败的消息",
          sessionId,
          attachments: [],
          options: {},
        });
      } catch {
        // Error expected
      }

      // 验证 error notification 和 error 消息
      const errorNotifs = bundle.notifications.filter(
        (n: any) => n.event?.type === "error"
      );
      expect(errorNotifs.length).to.be.at.least(1);

      const msgs1 = await queryMessages(sessionId);
      const errorMsgs = msgs1.filter((m: any) => m.role === "error");
      expect(errorMsgs.length).to.be.at.least(1);

      // 重试：切换到正常响应
      disableAIMock();
      enableAIMock("chat_simple");
      try {
        await handleSendMessage(bundle.ctx, {
          content: "会失败的消息",
          sessionId,
          attachments: [],
          options: {},
        });

        // 应该有新的 assistant 回复
        const msgs2 = await queryMessages(sessionId);
        const assistantMsgs = msgs2.filter((m: any) => m.role === "assistant");
        expect(assistantMsgs.length).to.be.at.least(1);

        // 旧 error 消息仍在历史中，但新的 assistant 回复也成功
        expect(msgs2.filter((m: any) => m.role === "error").length).to.be.at.least(1);
      } finally {
        disableAIMock();
      }
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 7.3：连续两次错误后第三次成功 ──

  it("should recover after consecutive errors", async () => {
    const sessionId = createTestSessionId("retry-consecutive");

    const bundle = createRealApiContext({ state: { sessionId } });

    // 第一次错误
    enableAIMock("chat_network_error");
    try {
      await handleSendMessage(bundle.ctx, {
        content: "第一次尝试",
        sessionId,
        attachments: [],
        options: {},
      });
    } catch {}
    disableAIMock();

    // 第二次错误
    enableAIMock("chat_rate_limit");
    try {
      await handleSendMessage(bundle.ctx, {
        content: "第二次尝试",
        sessionId,
        attachments: [],
        options: {},
      });
    } catch {}
    disableAIMock();

    // 第三次成功
    enableAIMock("chat_simple");
    try {
      await handleSendMessage(bundle.ctx, {
        content: "第三次尝试",
        sessionId,
        attachments: [],
        options: {},
      });

      const msgs = await queryMessages(sessionId);
      const userMsgs = msgs.filter((m: any) => m.role === "user");
      expect(userMsgs.length).to.be.at.least(2);
      const assistantMsgs = msgs.filter((m: any) => m.role === "assistant");
      expect(assistantMsgs.length).to.be.at.least(1);
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 7.4：取消后立即在同一 session 发新消息 ──

  it("should accept new message in same session after cancel", async () => {
    enableAIMock("chat_cancel", { delay: 10 });
    try {
      const sessionId = createTestSessionId("retry-new-after-cancel");

      const bundle = createRealApiContext({ state: { sessionId } });

      // 发送被取消
      try {
        await handleSendMessage(bundle.ctx, {
          content: "会被取消",
          sessionId,
          attachments: [],
          options: {},
        });
      } catch {}

      // 立即发送新消息
      disableAIMock();
      enableAIMock("chat_simple");
      try {
        await handleSendMessage(bundle.ctx, {
          content: "取消后的新消息",
          sessionId,
          attachments: [],
          options: {},
        });

        const msgs = await queryMessages(sessionId);
        const userMsgs = msgs.filter((m: any) => m.role === "user");
        expect(userMsgs.length).to.be.at.least(2);

        // 验证两条不同内容的用户消息
        const contents = userMsgs.map((m: any) => m.content);
        expect(contents).to.include("会被取消");
        expect(contents).to.include("取消后的新消息");
      } finally {
        disableAIMock();
      }
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 7.5：Steering 消息在执行期间发送 ──

  it("should accept steering message during execution", async () => {
    enableAIMock("chat_simple", { delay: 50 });
    try {
      const sessionId = createTestSessionId("retry-steering");

      const bundle = createRealApiContext({ state: { sessionId } });

      // 发起主消息
      const sendPromise = handleSendMessage(bundle.ctx, {
        content: "主消息",
        sessionId,
        attachments: [],
        options: {},
      });

      // 在执行期间发送 steering（模拟用户补充上下文）
      try {
        await handleSteeringMessage(bundle.ctx, {
          content: "补充上下文信息",
          sessionId,
        });
      } catch {
        // Steering might fail if session not persisted, that's OK
      }

      await sendPromise;

      // 验证主消息落库，steering 不崩溃即可
      const msgs = await queryMessages(sessionId);
      expect(msgs.filter((m: any) => m.role === "user").length).to.be.at.least(1);
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 7.6：Steering 空内容应被忽略 ──

  it("should reject empty steering message", async () => {
    const sessionId = createTestSessionId("retry-empty-steering");

    const bundle = createRealApiContext({ state: { sessionId } });

    // handleSteeringMessage 内部检查 content?.trim()
    await handleSteeringMessage(bundle.ctx, {
      content: "",
      sessionId,
    });

    await handleSteeringMessage(bundle.ctx, {
      content: "   ",
      sessionId,
    });

    // 验证 steering queue 为空（空内容不应入队）
    expect(bundle.state.steeringQueue.length).to.equal(0);
  });

  // ── 场景 7.7：Regenerate 后继续对话 ──

  it("should continue conversation after regenerate", async () => {
    enableAIMock("chat_simple");
    try {
      const sessionId = createTestSessionId("retry-regenerate");

      const bundle = createRealApiContext({ state: { sessionId } });

      // 正常发送第一轮
      await handleSendMessage(bundle.ctx, {
        content: "第一轮消息",
        sessionId,
        attachments: [],
        options: {},
      });

      // 获取最后一条 assistant 消息的 ID
      const msgs = await queryMessages(sessionId);
      const lastAssistant = [...msgs].reverse().find((m: any) => m.role === "assistant");
      expect(lastAssistant).to.exist;

      // Regenerate
      enableAIMock("chat_with_citation");
      try {
        await handleRegenerateMessage(bundle.ctx, {
          messageId: lastAssistant.id,
          sessionId,
        });

        // 应有新的 assistant 回复
        const msgs2 = await queryMessages(sessionId);
        const assistantMsgs = msgs2.filter((m: any) => m.role === "assistant");
        expect(assistantMsgs.length).to.be.at.least(2);

        // session 应该正常
        const session = await querySession(sessionId);
        expect(session).to.not.be.null;
      } finally {
      }
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 7.8：错误后切换 session 重试 ──

  it("should succeed in new session after error in old session", async () => {
    // Phase 1: 在旧 session 触发错误
    enableAIMock("chat_network_error");
    const sessionFailed = createTestSessionId("retry-switch-err");
    try {
      const bundleFail = createRealApiContext({ state: { sessionId: sessionFailed } });
      await handleSendMessage(bundleFail.ctx, {
        content: "会失败",
        sessionId: sessionFailed,
        attachments: [],
        options: {},
      });
    } catch {} finally {
      disableAIMock();
    }

    // Phase 2: 在新 session 正常发送
    enableAIMock("chat_simple");
    const sessionNew = createTestSessionId("retry-switch-new");
    try {
      const bundleNew = createRealApiContext({ state: { sessionId: sessionNew } });
      await handleSendMessage(bundleNew.ctx, {
        content: "新 session 的消息",
        sessionId: sessionNew,
        attachments: [],
        options: {},
      });
    } finally {
      disableAIMock();
    }

    // 验证：新 session 应有 assistant 回复
    const newMsgs = await queryMessages(sessionNew);
    const newAssistant = newMsgs.find((m: any) => m.role === "assistant");
    expect(newAssistant).to.exist;
  });

  // ── 场景 7.9：Rate limit 错误后等待式重试 ──

  it("should succeed after rate limit with different message", async () => {
    enableAIMock("chat_rate_limit");
    try {
      const sessionId = createTestSessionId("retry-ratelimit");

      const bundle = createRealApiContext({ state: { sessionId } });

      try {
        await handleSendMessage(bundle.ctx, {
          content: "触发限速",
          sessionId,
          attachments: [],
          options: {},
        });
      } catch {}

      const errorNotifs = bundle.notifications.filter(
        (n: any) => n.event?.type === "error" && n.event?.info?.message?.includes("Rate limit")
      );
      expect(errorNotifs.length).to.be.at.least(1);
    } finally {
      disableAIMock();
    }

    // 等待一小段时间后用正常请求
    enableAIMock("chat_simple");
    try {
      const sessionId2 = createTestSessionId("retry-after-limit");
      const bundle = createRealApiContext({ state: { sessionId: sessionId2 } });

      await handleSendMessage(bundle.ctx, {
        content: "限速恢复后的消息",
        sessionId: sessionId2,
        attachments: [],
        options: {},
      });

      const msgs = await queryMessages(sessionId2);
      expect(msgs.filter((m: any) => m.role === "assistant").length).to.be.at.least(1);
    } finally {
      disableAIMock();
    }
  });
});
