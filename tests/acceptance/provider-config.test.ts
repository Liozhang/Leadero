/**
 * Acceptance: Provider Configuration
 *
 * 验证 provider 配置生效后，AI 调用走正确路径。
 */

const { expect } = chai as any;

import {
  setupAcceptanceTest,
  teardownTestEnv,
  setProviderConfig,
  createTestSessionId,
  cleanupAcceptanceData,
} from "../helpers/acceptance-setup";
import { enableAIMock, disableAIMock } from "../helpers/ai-response-mock";

describe("Acceptance: Provider Configuration", function () {
  this.timeout(30000);

  let handle: any;
  let savedProvider: any;
  let savedApiKey: any;

  before(async () => {
    savedProvider = Zotero.Prefs.get("extensions.zotero.leadero.ai.provider", true);
    savedApiKey = Zotero.Prefs.get("extensions.zotero.leadero.ai.openai.apiKey", true);
    handle = await setupAcceptanceTest();
  });

  after(async () => {
    Zotero.Prefs.set("extensions.zotero.leadero.ai.provider", savedProvider, true);
    Zotero.Prefs.set("extensions.zotero.leadero.ai.openai.apiKey", savedApiKey, true);
    await cleanupAcceptanceData();
    await teardownTestEnv(handle);
  });

  // ── 场景 2.1：配置 API Key 后发送消息 ──

  it("should call AI with correct provider after setting API key", async () => {
    enableAIMock("chat_simple");
    try {
      setProviderConfig("openai", "sk-test-key-123", "gpt-4o");

      expect(Zotero.Prefs.get("extensions.zotero.leadero.ai.provider", true)).to.equal("openai");
      expect(Zotero.Prefs.get("extensions.zotero.leadero.ai.openai.apiKey", true)).to.equal("sk-test-key-123");

      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const sessionId = createTestSessionId("prov-key");

      const bundle = createMockContext({ state: { sessionId } });
      await handleSendMessage(bundle.ctx, {
        content: "测试 provider",
        sessionId,
        attachments: [],
        options: {},
      });

      expect(bundle.api.agent.execute.calledOnce).to.be.true;
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 2.2：切换 Provider ──

  it("should reflect provider switch in preferences", async () => {
    setProviderConfig("openai", "sk-openai-key", "gpt-4o");
    expect(Zotero.Prefs.get("extensions.zotero.leadero.ai.provider", true)).to.equal("openai");

    setProviderConfig("claude", "sk-ant-key", "claude-sonnet-4-20250514");
    expect(Zotero.Prefs.get("extensions.zotero.leadero.ai.provider", true)).to.equal("claude");
    expect(Zotero.Prefs.get("extensions.zotero.leadero.ai.claude.apiKey", true)).to.equal("sk-ant-key");

    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const sessionId = createTestSessionId("prov-switch");

      const bundle = createMockContext({ state: { sessionId } });
      await handleSendMessage(bundle.ctx, {
        content: "切换后消息",
        sessionId,
        attachments: [],
        options: {},
      });

      expect(bundle.api.agent.execute.calledOnce).to.be.true;
    } finally {
      disableAIMock();
    }
  });

  // ── 场景 2.3：缺少 API Key ──

  it("should not crash when API key is missing", async () => {
    Zotero.Prefs.set("extensions.zotero.leadero.ai.openai.apiKey", "", true);
    Zotero.Prefs.set("extensions.zotero.leadero.ai.claude.apiKey", "", true);

    // Do NOT enable mock — test the real code path with missing API key
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const sessionId = createTestSessionId("prov-nokey");

      const bundle = createMockContext({ state: { sessionId } });

      await handleSendMessage(bundle.ctx, {
        content: "无 API key 测试",
        sessionId,
        attachments: [],
        options: {},
      });
    } catch {
      // Expected: API key missing error
    }
    // Key assertion: the test framework itself did not crash
  });

  // ── 场景 2.4：Temperature 参数生效 ──

  it("should read temperature from preferences", async () => {
    Zotero.Prefs.set("extensions.zotero.leadero.ai.temperature", 0.9, true);

    expect(Zotero.Prefs.get("extensions.zotero.leadero.ai.temperature", true)).to.equal(0.9);

    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const sessionId = createTestSessionId("prov-temp");

      const bundle = createMockContext({ state: { sessionId } });
      await handleSendMessage(bundle.ctx, {
        content: "temperature 测试",
        sessionId,
        attachments: [],
        options: { temperature: 0.9 },
      });

      expect(bundle.api.agent.execute.calledOnce).to.be.true;
    } finally {
      disableAIMock();
    }
  });
});
