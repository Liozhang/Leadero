/**
 * Acceptance: Session Lifecycle
 *
 * 验证会话创建、独立性和生命周期。
 */

const { expect } = chai as any;

import {
  setupAcceptanceTest,
  teardownTestEnv,
  createTestSessionId,
  querySession,
  queryMessages,
  cleanupAcceptanceData,
} from "../helpers/acceptance-setup";
import { enableAIMock, disableAIMock } from "../helpers/ai-response-mock";

describe("Acceptance: Session Lifecycle", function () {
  this.timeout(30000);

  let handle: any;

  before(async () => {
    handle = await setupAcceptanceTest();
  });

  after(async () => {
    await cleanupAcceptanceData();
    await teardownTestEnv(handle);
  });

  // ── 场景 4.1：新会话创建 ──

  it("should create a new session record on first message", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const sessionId = createTestSessionId("session-new");

      const before = await querySession(sessionId);
      expect(before).to.be.null;

      const bundle = createMockContext({ state: { sessionId } });
      await handleSendMessage(bundle.ctx, {
        content: "第一条消息",
        sessionId,
        attachments: [],
        options: {},
      });

      const after = await querySession(sessionId);
      expect(after).to.not.be.null;
      expect(after.soul_id).to.not.be.empty;
      expect(after.message_count).to.be.at.least(1);
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 4.2：多个独立会话 ──

  it("should keep sessions independent", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const sessionIdA = createTestSessionId("session-a");
      const sessionIdB = createTestSessionId("session-b");

      const bundleA = createMockContext({ state: { sessionId: sessionIdA } });
      await handleSendMessage(bundleA.ctx, {
        content: "会话 A 消息",
        sessionId: sessionIdA,
        attachments: [],
        options: {},
      });

      const bundleB = createMockContext({ state: { sessionId: sessionIdB } });
      await handleSendMessage(bundleB.ctx, {
        content: "会话 B 消息",
        sessionId: sessionIdB,
        attachments: [],
        options: {},
      });

      const sessionA = await querySession(sessionIdA);
      const sessionB = await querySession(sessionIdB);
      expect(sessionA).to.not.be.null;
      expect(sessionB).to.not.be.null;
      expect(sessionA.id).to.not.equal(sessionB.id);

      const messagesA = await queryMessages(sessionIdA);
      const messagesB = await queryMessages(sessionIdB);

      const aContent = messagesA.find((m: any) => m.content.includes("会话 A"));
      const bContent = messagesB.find((m: any) => m.content.includes("会话 B"));
      expect(aContent).to.exist;
      expect(bContent).to.exist;

      expect(messagesA.find((m: any) => m.content.includes("会话 B"))).to.be.undefined;
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 4.3：会话标题自动生成 ──

  it("should have non-empty title after first message", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const sessionId = createTestSessionId("session-title");

      const bundle = createMockContext({ state: { sessionId } });
      await handleSendMessage(bundle.ctx, {
        content: "测试标题生成",
        sessionId,
        attachments: [],
        options: {},
      });

      const session = await querySession(sessionId);
      expect(session).to.not.be.null;
      expect(session.title).to.be.a("string").and.to.not.be.empty;
    } finally {
      disableAIMock();
    }
  });
});
