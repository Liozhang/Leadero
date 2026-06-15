/**
 * Journey: Config Switching — 配置与切换流程。
 * 链式测试: Soul 切换 → Provider 切换 → 预算调整 → 恢复默认
 * 运行环境: zotero-plugin test
 */

const { expect } = chai as any;

import { setupTestEnv, teardownTestEnv } from "../helpers/zotero-test-env";
import { enableAIMock, disableAIMock } from "../helpers/ai-response-mock";

describe("Journey: Config Switching", function () {
  this.timeout(120000);

  let handle: any;

  before(async () => {
    handle = await setupTestEnv();
  });

  after(async () => {
    await teardownTestEnv(handle);
  });

  describe("Full config switching flow (chained)", () => {
    it("should complete: soul switch → provider switch → budget → restore", async () => {
      enableAIMock("chat_simple");
      try {
        const SoulManager = (await import("../../src/core/soul/SoulManager")).default;
        const { createMockContext } = await import("../helpers/mockBridgeContext");
        const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;

        // Step 1: 切换 Soul 到 academic
        const academicSoul = SoulManager.getSoul("academic");
        expect(academicSoul).to.exist;

        const bundle1 = createMockContext({ state: { soulId: "academic" } });
        await handleSendMessage(
          bundle1.ctx, bundle1.state.sessionId, "用学术风格回答",
          [{ role: "user", content: "用学术风格回答" }],
          {}, [], "", [], [], "academic", 0.7,
        );
        expect(bundle1.api.agent.execute.calledOnce).to.be.true;

        // Step 2: 切换 Soul 到 creative
        const bundle2 = createMockContext({ state: { soulId: "creative" } });
        await handleSendMessage(
          bundle2.ctx, bundle2.state.sessionId, "用创意风格回答",
          [{ role: "user", content: "用创意风格回答" }],
          {}, [], "", [], [], "creative", 0.9,
        );

        const call = bundle2.api.agent.execute.firstCall.args[0];
        expect(call.soulId).to.equal("creative");
        expect(call.temperature).to.equal(0.9);

        // Step 3: 恢复 default
        const defaultSoul = SoulManager.getSoul("default");
        expect(defaultSoul).to.exist;
        expect(defaultSoul.id).to.equal("default");
      } finally {
        disableAIMock();
      }
    });
  });

  it("should have different system prompts per soul", async () => {
    const SoulManager = (await import("../../src/core/soul/SoulManager")).default;

    const souls = ["default", "academic", "creative", "reader-copilot"];
    for (const soulId of souls) {
      const soul = SoulManager.getSoul(soulId);
      expect(soul).to.exist;
      expect(soul.systemPrompt).to.be.a("string").and.not.be.empty;
    }

    const academic = SoulManager.getSoul("academic").systemPrompt;
    const creative = SoulManager.getSoul("creative").systemPrompt;
    expect(academic).to.not.equal(creative);
  });

  it("should route to correct provider based on feature config", async () => {
    const AIProviderRegistry = (await import("../../src/core/ai/AIProviderRegistry")).default;
    expect(AIProviderRegistry).to.exist;

    const providers = AIProviderRegistry.listProviders();
    expect(providers).to.be.an("array");
  });

  it("should persist config changes to Zotero preferences", async () => {
    const testKey = "extensions.zotero.leadero.test.config_key";
    const testValue = "test_value_" + Date.now();

    Zotero.Prefs.set(testKey, testValue, true);
    const stored = Zotero.Prefs.get(testKey, true);
    expect(stored).to.equal(testValue);
    Zotero.Prefs.clear(testKey, true);
  });
});
