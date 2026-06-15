/**
 * UI: Preferences — 偏好设置界面功能测试。
 * 运行环境: zotero-plugin test
 */
const { expect } = chai as any;
import { setupTestEnv, teardownTestEnv } from "../helpers/zotero-test-env";

describe("UI: Preferences", function () {
  this.timeout(45000);
  let handle: any;

  before(async () => { handle = await setupTestEnv(); });
  after(async () => { await teardownTestEnv(handle); });

  it("should load Agent config panel", async () => {
    const agentEnabled = Zotero.Prefs.get("extensions.zotero.leadero.agent.enabled", true);
    expect(agentEnabled !== undefined).to.be.true;
  });

  it("should support Provider config CRUD", async () => {
    const ConfigManager = (await import("../../src/utils/config/ConfigManager")).default;

    const testProvider = {
      apiKey: "sk-test",
      baseUrl: "https://api.test.com/v1",
      model: "test-model",
      name: "Test Provider",
    };
    ConfigManager.setProviderConfig("ui-test-provider", testProvider);

    const read = ConfigManager.getProviderConfig("ui-test-provider");
    expect(read).to.exist;
    expect(read.apiKey).to.equal("sk-test");

    ConfigManager.setProviderConfig("ui-test-provider", { ...testProvider, model: "updated-model" });
    const updated = ConfigManager.getProviderConfig("ui-test-provider");
    expect(updated.model).to.equal("updated-model");

    ConfigManager.deleteProviderConfig("ui-test-provider");
    const deleted = ConfigManager.getProviderConfig("ui-test-provider");
    expect(deleted).to.be.null;
  });

  it("should read Feature config from preferences", async () => {
    const featureKeys = [
      "extensions.zotero.leadero.feature.chat.enabled",
      "extensions.zotero.leadero.feature.brain.enabled",
    ];
    for (const key of featureKeys) {
      const val = Zotero.Prefs.get(key, true);
      expect(val !== undefined).to.be.true;
    }
  });
});
