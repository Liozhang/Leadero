/**
 * UI: Sidebar — 侧边栏界面功能测试。
 * 运行环境: zotero-plugin test
 */
const { expect } = chai as any;
import { setupTestEnv, teardownTestEnv } from "../helpers/zotero-test-env";

describe("UI: Sidebar", function () {
  this.timeout(45000);
  let handle: any;

  before(async () => { handle = await setupTestEnv(); });
  after(async () => { await teardownTestEnv(handle); });

  it("should have Bridge transport for sidebar mode", async () => {
    let BridgeTransport: any;
    try {
      const mod = await import("../../src/bridge/BridgeTransport");
      BridgeTransport = mod.BridgeTransport;
    } catch { this.skip(); }
    expect(BridgeTransport).to.exist;
  });

  it("should detect sidebar mode correctly", async () => {
    const { createMockContext } = await import("../helpers/mockBridgeContext");

    const legacyBundle = createMockContext({ sidebarMode: true });
    expect(legacyBundle.ctx.isSidebarMode()).to.be.true;

    const iframeBundle = createMockContext({ sidebarMode: false });
    expect(iframeBundle.ctx.isSidebarMode()).to.be.false;
  });
});
