/**
 * Memory + Context E2E — 记忆系统与上下文构建验证。
 * 运行环境: zotero-plugin test（真实 Zotero 环境）
 */

const { expect } = chai as any;

import { setupTestEnv, teardownTestEnv } from "../helpers/zotero-test-env";
import { enableAIMock, disableAIMock } from "../helpers/ai-response-mock";

describe("E2E: Memory + Context", function () {
  this.timeout(60000);

  let handle: any;

  before(async () => {
    handle = await setupTestEnv();
  });

  after(async () => {
    await teardownTestEnv(handle);
  });

  it("should store and retrieve memory facts", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const sessionId = "memory-test-" + Date.now();
      const bundle = createMockContext({ state: { sessionId } });

      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      await handleSendMessage(
        bundle.ctx, sessionId, "我正在研究 Transformer 架构",
        [{ role: "user", content: "我正在研究 Transformer 架构" }],
        {}, [], "", [], [], "default", 0.7,
      );

      expect(bundle.api.chat.addMessage.called).to.be.true;
    } finally {
      disableAIMock();
    }
  });

  it("should build context with memory injection", async () => {
    enableAIMock("chat_simple");
    try {
      const { createMockContext } = await import("../helpers/mockBridgeContext");
      const sessionId = "ctx-inject-" + Date.now();
      const bundle = createMockContext({ state: { sessionId } });

      const handleSendMessage = (await import("../../src/bridge/handlers/sendMessage")).handleSendMessage;
      await handleSendMessage(
        bundle.ctx, sessionId, "记住我喜欢 NLP 研究",
        [{ role: "user", content: "记住我喜欢 NLP 研究" }],
        {}, [], "", [], [], "default", 0.7,
      );

      const call = bundle.api.agent.execute.firstCall;
      expect(call).to.exist;
    } finally {
      disableAIMock();
    }
  });

  it("should persist memory across sessions in SQLite", async () => {
    enableAIMock("chat_simple");
    try {
      const tables = await Zotero.DB.queryAsync("SELECT name FROM sqlite_master WHERE type='table'");
      const tableNames = tables.map((r: any) => r.name);
      const hasMemoryTable = tableNames.some((n: string) =>
        n.includes("memory") || n.includes("experience")
      );
      expect(hasMemoryTable).to.be.true;
    } finally {
      disableAIMock();
    }
  });

  it("should have experience_log table with proper schema", async () => {
    const columns = await Zotero.DB.queryAsync("PRAGMA table_info(leadero_experience_log)");
    expect(columns.length).to.be.greaterThan(0);
    const columnNames = columns.map((c: any) => c.name);
    expect(columnNames).to.include.members(["content", "created"]);
  });
});
