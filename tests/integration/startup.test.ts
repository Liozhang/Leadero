/**
 * Integration: Startup Smoke Test
 *
 * 验证插件在 Zotero 环境中能正确初始化。
 */

const { expect } = chai as any;

describe("Integration: Startup Smoke Test", function () {
  this.timeout(15000);

  it("should have Zotero global object", () => {
    expect(Zotero).to.exist;
    expect(Zotero.DB).to.exist;
    expect(Zotero.Items).to.exist;
    expect(Zotero.Prefs).to.exist;
  });

  it("should have all required database tables", async () => {
    const tables = await Zotero.DB.queryAsync(
      "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'leadero_%'"
    );
    const tableNames = tables.map((r: any) => r.name);

    expect(tableNames).to.include("leadero_chat_sessions");
    expect(tableNames).to.include("leadero_chat_messages");
    expect(tableNames).to.include("leadero_memory");
  });

  it("should load core modules without errors", async () => {
    const aiRegistry = await import("../../src/core/ai/AIProviderRegistry");
    expect(aiRegistry.default).to.exist;

    const skillRegistry = await import("../../src/core/skill/builtin/registry");
    expect(skillRegistry.executeSkill).to.exist;

    const bridgeHandlers = await import("../../src/bridge/handlers/sendMessage");
    expect(bridgeHandlers.handleSendMessage).to.exist;
  });

  it("should have preferences namespace initialized", () => {
    const prefKeys = Zotero.Prefs.getAllPrefs()
      .filter((k: string) => k.startsWith("extensions.zotero.leadero."));
    expect(prefKeys.length).to.be.greaterThan(0);
  });
});
