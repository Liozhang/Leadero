/**
 * Unit tests for chat-history skill handlers.
 *
 * Covers: chatListSessions, chatGetSession, chatGetMessages,
 * chatSearchSessions, chatSearchMessages, chatGetStats.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";

describe("chat-history handler", () => {
  let sandbox: sinon.SinonSandbox;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    // Reset DB stores
    const zotero = (globalThis as any).Zotero;
    zotero._dbStore.sessions.clear();
    zotero._dbStore.messages.clear();
  });

  afterEach(() => {
    sandbox.restore();
  });

  async function getHandlers() {
    return (await import("../../src/core/skill/builtin/handlers/chat-history")).default;
  }

  // Helper: seed sessions and messages via DB mock
  function seedSession(id: string, soulId: string, title: string) {
    const zotero = (globalThis as any).Zotero;
    zotero._dbStore.sessions.set(id, {
      id,
      soul_id: soulId,
      title,
      created_at: Date.now(),
      updated_at: Date.now(),
      message_count: 0,
      pinned: 0,
    });
  }

  function seedMessage(id: string, sessionId: string, role: string, content: string) {
    const zotero = (globalThis as any).Zotero;
    zotero._dbStore.messages.set(id, {
      id,
      session_id: sessionId,
      soul_id: "default",
      role,
      content,
      metadata: null,
      timestamp: Date.now(),
      created_at: Date.now(),
    });
    // Update message count
    const session = zotero._dbStore.sessions.get(sessionId);
    if (session) {
      session.message_count = (session.message_count || 0) + 1;
    }
  }

  // ── chatListSessions ──────────────────────────────────────────

  describe("chatListSessions", () => {
    it("should list available sessions", async () => {
      seedSession("s-1", "default", "First chat");
      seedSession("s-2", "academic", "Research chat");

      const handlers = await getHandlers();
      const result = await handlers.chatListSessions({});

      expect(result).to.have.property("total");
      expect(result.total).to.be.at.least(2);
      expect(result.sessions).to.be.an("array");
    });

    it("should filter by soulId", async () => {
      seedSession("s-3", "default", "Default chat");
      seedSession("s-4", "academic", "Academic chat");

      const handlers = await getHandlers();
      const result = await handlers.chatListSessions({ soulId: "academic" });

      expect(result.total).to.be.at.least(1);
      for (const s of result.sessions) {
        expect(s.soulId).to.equal("academic");
      }
    });

    it("should respect limit parameter", async () => {
      for (let i = 0; i < 5; i++) {
        seedSession(`s-limit-${i}`, "default", `Chat ${i}`);
      }

      const handlers = await getHandlers();
      const result = await handlers.chatListSessions({ limit: 3 });

      expect(result.sessions.length).to.be.at.most(3);
    });

    it("should return error on failure", async () => {
      const handlers = await getHandlers();
      // Force failure by corrupting internal store
      const zotero = (globalThis as any).Zotero;
      const origQuery = zotero.DB.queryAsync;
      zotero.DB.queryAsync = async () => { throw new Error("DB error"); };

      const result = await handlers.chatListSessions({});
      expect(result.success).to.be.false;

      zotero.DB.queryAsync = origQuery;
    });
  });

  // ── chatGetSession ────────────────────────────────────────────

  describe("chatGetSession", () => {
    it("should return session by id", async () => {
      seedSession("s-get", "default", "Target session");

      const handlers = await getHandlers();
      const result = await handlers.chatGetSession({ sessionId: "s-get" });

      expect(result.success).to.be.true;
      expect(result.session.id).to.equal("s-get");
      expect(result.session.title).to.equal("Target session");
    });

    it("should return error for non-existent session", async () => {
      const handlers = await getHandlers();
      const result = await handlers.chatGetSession({ sessionId: "nonexistent" });

      expect(result.success).to.be.false;
      expect(result.error).to.include("not found");
    });
  });

  // ── chatGetMessages ───────────────────────────────────────────

  describe("chatGetMessages", () => {
    it("should return messages for a session", async () => {
      seedSession("s-msg", "default", "Message session");
      seedMessage("m-1", "s-msg", "user", "Hello");
      seedMessage("m-2", "s-msg", "assistant", "Hi there");

      const handlers = await getHandlers();
      const result = await handlers.chatGetMessages({ sessionId: "s-msg" });

      expect(result.sessionId).to.equal("s-msg");
      expect(result.total).to.be.at.least(2);
      expect(result.messages).to.be.an("array");
    });

    it("should respect limit parameter", async () => {
      seedSession("s-msg2", "default", "Limited session");
      for (let i = 0; i < 5; i++) {
        seedMessage(`m-limit-${i}`, "s-msg2", "user", `Message ${i}`);
      }

      const handlers = await getHandlers();
      const result = await handlers.chatGetMessages({ sessionId: "s-msg2", limit: 3 });

      expect(result.messages.length).to.be.at.most(3);
    });
  });

  // ── chatGetStats ──────────────────────────────────────────────

  describe("chatGetStats", () => {
    it("should return session and message counts", async () => {
      seedSession("s-stat1", "default", "Stat session 1");
      seedSession("s-stat2", "academic", "Stat session 2");
      seedMessage("m-stat1", "s-stat1", "user", "msg1");

      const handlers = await getHandlers();
      const result = await handlers.chatGetStats({});

      expect(result).to.have.property("totalSessions");
      expect(result.totalSessions).to.be.at.least(2);
      expect(result).to.have.property("totalMessages");
      expect(result).to.have.property("bySoul");
    });
  });
});
