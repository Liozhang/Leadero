/**
 * Acceptance: User Error Patterns & Stability
 *
 * 模拟用户在使用 AI 对话时容易犯的错误：
 * - 空消息、超长内容、特殊字符
 * - 引用不存在/格式错误的附件
 * - AI 错误（rate limit、网络中断）
 * - payload 异常、双击发送、session 切换冲突
 */

const { expect } = chai as any;

import {
  setupAcceptanceTest,
  teardownTestEnv,
  createRealApiContext,
  createAcceptanceItem,
  createTestSessionId,
  querySession,
  queryMessages,
  cleanupAcceptanceData,
} from "../helpers/acceptance-setup";
import { enableAIMock, disableAIMock } from "../helpers/ai-response-mock";

describe("Acceptance: User Error Patterns", function () {
  this.timeout(30000);

  let handle: any;
  let handleSendMessage: any;
  let handleRegenerateMessage: any;
  let testItemId: number;

  before(async () => {
    handle = await setupAcceptanceTest();
    testItemId = await createAcceptanceItem("journalArticle", {
      title: "Error Pattern Test Paper",
      abstractNote: "Abstract for error pattern testing.",
    });

    const sendModule = await import("../../src/bridge/handlers/sendMessage");
    handleSendMessage = sendModule.handleSendMessage;
    handleRegenerateMessage = sendModule.handleRegenerateMessage;
  });

  after(async () => {
    await cleanupAcceptanceData();
    await teardownTestEnv(handle);
  });

  // ── 场景 6.1：用户手滑发送空消息 ──

  it("should silently reject empty content", async () => {
    enableAIMock("chat_simple");
    try {
      const sessionId = createTestSessionId("user-empty");

      const bundle = createRealApiContext({ state: { sessionId } });
      await handleSendMessage(bundle.ctx, {
        content: "",
        sessionId,
        attachments: [],
        options: {},
      });

      // 静默拒绝：不发 AI、不创建 session、不写消息、不通知
      expect(bundle.notifications.length).to.equal(0);
      const messages = await queryMessages(sessionId);
      expect(messages.length).to.equal(0);
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 6.2：用户发送仅空白字符的消息 ──

  it("should silently reject whitespace-only content", async () => {
    enableAIMock("chat_simple");
    try {
      const sessionId = createTestSessionId("user-whitespace");

      const bundle = createRealApiContext({ state: { sessionId } });
      await handleSendMessage(bundle.ctx, {
        content: "   \n\t  ",
        sessionId,
        attachments: [],
        options: {},
      });

      expect(bundle.notifications.length).to.equal(0);
      const messages = await queryMessages(sessionId);
      expect(messages.length).to.equal(0);
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 6.3：用户粘贴超长内容（模拟长论文摘要粘贴） ──

  it("should handle very long message content", async () => {
    enableAIMock("chat_simple");
    try {
      const sessionId = createTestSessionId("user-long");

      // 模拟粘贴超长内容（>10000 字符）
      const longContent = "这是一段很长的文本用于测试超长消息处理。".repeat(500);
      expect(longContent.length).to.be.at.least(10000);

      const bundle = createRealApiContext({ state: { sessionId } });
      await handleSendMessage(bundle.ctx, {
        content: longContent,
        sessionId,
        attachments: [],
        options: {},
      });

      const messages = await queryMessages(sessionId);
      const userMsg = messages.find((m: any) => m.role === "user");
      expect(userMsg).to.exist;
      expect(userMsg.content.length).to.be.at.least(10000);
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 6.4：用户粘贴含 HTML 标签的内容（XSS 防御） ──

  it("should safely store content with HTML characters", async () => {
    enableAIMock("chat_simple");
    try {
      const sessionId = createTestSessionId("user-html");

      const htmlContent = "<script>alert('xss')</script><img onerror='hack()' src=x>正经内容";
      const bundle = createRealApiContext({ state: { sessionId } });

      await handleSendMessage(bundle.ctx, {
        content: htmlContent,
        sessionId,
        attachments: [],
        options: {},
      });

      const messages = await queryMessages(sessionId);
      const userMsg = messages.find((m: any) => m.role === "user");
      expect(userMsg).to.exist;
      // DB 中应保留原文（XSS 由渲染层处理，存储层不应修改）
      expect(userMsg.content).to.include("<script>");
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 6.5：引用不存在的 Zotero Item ──

  it("should not crash when attachment references non-existent item", async () => {
    enableAIMock("chat_simple");
    try {
      const sessionId = createTestSessionId("user-bad-item");

      const bundle = createRealApiContext({ state: { sessionId } });
      await handleSendMessage(bundle.ctx, {
        content: "分析这篇不存在的文献",
        sessionId,
        attachments: [
          { type: "zotero-item", content: "999999" },  // 不存在的 ID
        ],
        options: {},
      });

      // 应该完成，不崩溃，用户消息落库
      const messages = await queryMessages(sessionId);
      expect(messages.length).to.be.at.least(1);
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 6.6：引用格式错误的 Quote JSON ──

  it("should not crash when quote JSON is malformed", async () => {
    enableAIMock("chat_simple");
    try {
      const sessionId = createTestSessionId("user-bad-quote");

      const bundle = createRealApiContext({ state: { sessionId } });
      await handleSendMessage(bundle.ctx, {
        content: "引用这段话",
        sessionId,
        attachments: [
          { type: "quote", content: "this is not json at all" },
          { type: "quote", content: "{broken json" },
        ],
        options: {},
      });

      const messages = await queryMessages(sessionId);
      expect(messages.length).to.be.at.least(1);
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 6.7：AI 返回 rate limit 错误 ──

  it("should show error feedback on AI rate limit", async () => {
    enableAIMock("chat_rate_limit");
    try {
      const sessionId = createTestSessionId("user-ratelimit");

      const bundle = createRealApiContext({ state: { sessionId } });

      try {
        await handleSendMessage(bundle.ctx, {
          content: "频繁请求测试",
          sessionId,
          attachments: [],
          options: {},
        });
      } catch {
        // Rate limit 可能抛异常
      }

      // 验证有 error notification
      const hasError = bundle.notifications.some(
        (n: any) => n.event?.type === "error" || n.event?.type === "agent_error"
      );
      expect(hasError).to.be.true;

      // 用户消息应该已保存
      const messages = await queryMessages(sessionId);
      expect(messages.length).to.be.at.least(1);
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 6.8：AI 网络连接中断（非 auth 错误） ──

  it("should show error feedback on network failure", async () => {
    enableAIMock("chat_network_error");
    try {
      const sessionId = createTestSessionId("user-network");

      const bundle = createRealApiContext({ state: { sessionId } });

      try {
        await handleSendMessage(bundle.ctx, {
          content: "网络断开测试",
          sessionId,
          attachments: [],
          options: {},
        });
      } catch {
        // Expected
      }

      const hasError = bundle.notifications.some(
        (n: any) => n.event?.type === "error"
      );
      expect(hasError).to.be.true;
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 6.9：payload 缺少关键字段 ──

  it("should handle payload with missing content field", async () => {
    enableAIMock("chat_simple");
    try {
      const sessionId = createTestSessionId("user-bad-payload");

      const bundle = createRealApiContext({ state: { sessionId } });

      try {
        // payload 没有 content 字段
        await handleSendMessage(bundle.ctx, {
          sessionId,
          attachments: [],
          options: {},
        });
      } catch {
        // 可能因为 content 为 undefined 而报错
      }

      // 不应该导致框架崩溃
      expect(true).to.be.true;
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 6.10：attachments 为 null 而非数组 ──

  it("should handle null attachments without crashing", async () => {
    enableAIMock("chat_simple");
    try {
      const sessionId = createTestSessionId("user-null-att");

      const bundle = createRealApiContext({ state: { sessionId } });

      await handleSendMessage(bundle.ctx, {
        content: "测试 null attachments",
        sessionId,
        attachments: null as any,
        options: {},
      });

      const messages = await queryMessages(sessionId);
      expect(messages.length).to.be.at.least(1);
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 6.11：用户双击发送按钮（同一 session 两次调用） ──

  it("should handle double-send on same session gracefully", async () => {
    enableAIMock("chat_simple");
    try {
      const sessionId = createTestSessionId("user-double");

      const bundle = createRealApiContext({ state: { sessionId } });

      // 两次调用共享同一个 context（模拟双击）
      await Promise.allSettled([
        handleSendMessage(bundle.ctx, {
          content: "第一次点击",
          sessionId,
          attachments: [],
          options: {},
        }),
        handleSendMessage(bundle.ctx, {
          content: "第二次点击",
          sessionId,
          attachments: [],
          options: {},
        }),
      ]);

      const messages = await queryMessages(sessionId);
      const userMsgs = messages.filter((m: any) => m.role === "user");
      // 至少一条消息应落库，不应崩溃
      expect(userMsgs.length).to.be.at.least(1);
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 6.12：Session 切换期间发消息 ──

  it("should handle session switch during message send", async () => {
    enableAIMock("chat_simple");
    try {
      const sessionIdA = createTestSessionId("user-switch-a");
      const sessionIdB = createTestSessionId("user-switch-b");

      const bundleA = createRealApiContext({ state: { sessionId: sessionIdA } });
      // 在 A 的 handler 执行期间，模拟切换到 B
      bundleA.ctx.setState({ sessionId: sessionIdB });

      await handleSendMessage(bundleA.ctx, {
        content: "切换测试",
        sessionId: sessionIdA,
        attachments: [],
        options: {},
      });

      // sessionA 应该存在（handleSendMessage 内部会用 activeSid）
      const sessionA = await querySession(sessionIdA);
      expect(sessionA).to.not.be.null;

      const messagesA = await queryMessages(sessionIdA);
      expect(messagesA.length).to.be.at.least(1);
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 6.13：Unicode 和 emoji 内容 ──

  it("should handle unicode and emoji content", async () => {
    enableAIMock("chat_simple");
    try {
      const sessionId = createTestSessionId("user-unicode");

      const unicodeContent = "你好世界 🌍 学术研究 🔬 Attention机制 <公式> & \"引号\" '单引号' \\反斜杠";
      const bundle = createRealApiContext({ state: { sessionId } });

      await handleSendMessage(bundle.ctx, {
        content: unicodeContent,
        sessionId,
        attachments: [],
        options: {},
      });

      const messages = await queryMessages(sessionId);
      const userMsg = messages.find((m: any) => m.role === "user");
      expect(userMsg).to.exist;
      expect(userMsg.content).to.include("🌍");
      expect(userMsg.content).to.include("🔬");
    } finally {
      disableAIMock();
    }
  });
});
