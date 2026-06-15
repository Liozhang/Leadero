/**
 * UI: Research Hub — 研究中心界面功能测试。
 * 运行环境: zotero-plugin test
 */
const { expect } = chai as any;
import { setupTestEnv, teardownTestEnv } from "../helpers/zotero-test-env";

describe("UI: Research Hub", function () {
  this.timeout(45000);
  let handle: any;

  before(async () => { handle = await setupTestEnv(); });
  after(async () => { await teardownTestEnv(handle); });

  it("should support task mode research", async () => {
    const { createMockContext } = await import("../helpers/mockBridgeContext");
    const bundle = createMockContext({
      state: { activeResearchSessionId: "research-task-1" },
    });

    expect(bundle.api.research.start).to.be.a("function");
    expect(bundle.api.research.cancel).to.be.a("function");
  });

  it("should notify phase transitions", async () => {
    const { createMockContext } = await import("../helpers/mockBridgeContext");
    const bundle = createMockContext();

    bundle.ctx.notify("progress", {
      type: "research_phase",
      sessionId: "research-1",
      phase: "investigation",
      phaseNumber: 2,
    });

    const phaseNotes = bundle.notifications.filter(
      (n: any) => n.event?.type === "research_phase"
    );
    expect(phaseNotes.length).to.equal(1);
    expect(phaseNotes[0].event.phase).to.equal("investigation");
  });
});
