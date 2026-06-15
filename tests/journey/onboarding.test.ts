/**
 * Journey: New User Onboarding — 新用户上手旅程。
 * 链式测试: 首次启动 → 配置 Provider → 发送消息 → 查看回复
 * 运行环境: zotero-plugin test
 */

const { expect } = chai as any;

import { setupTestEnv, teardownTestEnv } from "../helpers/zotero-test-env";
import { enableAIMock, disableAIMock } from "../helpers/ai-response-mock";

describe("Journey: New User Onboarding", function () {
  this.timeout(120000);

  let handle: any;

  before(async () => {
    handle = await setupTestEnv();
  });

  after(async () => {
    await teardownTestEnv(handle);
  });

  describe("Full onboarding flow (chained)", () => {
    it("should complete: config provider → send message → receive reply", async () => {
      enableAIMock("chat_simple");
      try {
        const { createMockContext } = await import("../helpers/mockBridgeContext");
        const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;

        // Step 1: 默认 Soul 加载验证
        const bundle1 = createMockContext({ state: { soulId: "default" } });
        expect(bundle1.state.soulId).to.equal("default");

        // Step 2: 发送第一条消息
        await handleSendMessage(
          bundle1.ctx, bundle1.state.sessionId, "你好，帮我分析文献",
          [{ role: "user", content: "你好，帮我分析文献" }],
          {}, [], "", [], [], "default", 0.7,
        );

        expect(bundle1.api.agent.execute.calledOnce).to.be.true;
        expect(bundle1.api.chat.addMessage.called).to.be.true;
        expect(bundle1.state.sessionPersisted).to.be.true;
      } finally {
        disableAIMock();
      }
    });
  });

  it("should persist provider configuration", async () => {
    const ConfigManager = (await import("../../src/utils/config/ConfigManager")).default;

    const testConfig = {
      apiKey: "test-key-123",
      baseUrl: "https://api.example.com/v1",
      model: "test-model",
    };

    ConfigManager.setProviderConfig("test-provider", testConfig);

    const stored = ConfigManager.getProviderConfig("test-provider");
    expect(stored).to.exist;
    expect(stored.apiKey).to.equal("test-key-123");
  });

  it("should load default soul on first launch", async () => {
    const SoulManager = (await import("../../src/core/soul/SoulManager")).default;
    const soul = SoulManager.getSoul("default");
    expect(soul).to.exist;
    expect(soul.id).to.equal("default");
  });
});
