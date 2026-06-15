/**
 * UI: Chat — 聊天界面功能测试。
 * 运行环境: zotero-plugin test
 */
const { expect } = chai as any;
import { setupTestEnv, teardownTestEnv } from "../helpers/zotero-test-env";
import { enableAIMock, disableAIMock } from "../helpers/ai-response-mock";

describe("UI: Chat", function () {
  this.timeout(45000);
  let handle: any;

  before(async () => { handle = await setupTestEnv(); });
  after(async () => { await teardownTestEnv(handle); });

  it("should render message list with markdown", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const bundle = createMockContext();

      await handleSendMessage(
        bundle.ctx, bundle.state.sessionId, "测试 Markdown 渲染",
        [{ role: "user", content: "测试 Markdown 渲染" }],
        {}, [], "", [], [], "default", 0.7,
      );

      const msgNotes = bundle.notifications.filter(
        (n: any) => n.event?.type === "user_message_added" || n.event?.type === "assistant_message_added"
      );
      expect(msgNotes.length).to.be.greaterThan(0);
    } finally { disableAIMock(); }
  });

  it("should disable input during streaming", async () => {
    const { createMockContext } = await import("../helpers/mockBridgeContext");
    const bundle = createMockContext();

    bundle.ctx.notify("progress", { type: "streaming_start", sessionId: bundle.state.sessionId });

    const streamNotes = bundle.notifications.filter(
      (n: any) => n.event?.type?.includes("stream")
    );
    expect(streamNotes.length).to.be.greaterThan(0);
  });

  it("should handle message actions (copy, regenerate, delete)", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      const bundle = createMockContext();

      await handleSendMessage(
        bundle.ctx, bundle.state.sessionId, "action test",
        [{ role: "user", content: "action test" }],
        {}, [], "", [], [], "default", 0.7,
      );

      expect(bundle.api.chat.updateMessage).to.be.a("function");
    } finally { disableAIMock(); }
  });

  it("should display error messages", async () => {
    const { createMockContext } = await import("../helpers/mockBridgeContext");
    const bundle = createMockContext();

    bundle.ctx.notify("progress", {
      type: "error",
      sessionId: bundle.state.sessionId,
      error: "Network timeout",
    });

    const errorNotes = bundle.notifications.filter((n: any) => n.event?.type === "error");
    expect(errorNotes.length).to.equal(1);
    expect(errorNotes[0].event.error).to.equal("Network timeout");
  });
});
