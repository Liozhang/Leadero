/**
 * Session Management — scenario tests.
 *
 * Tests session lifecycle: load, delete, update title, export, edit message.
 * Validates handler logic through mock BridgeContext.
 */

import { expect } from "chai";
import sinon from "sinon";
import { createMockContext, findNotifications, type MockContextBundle } from "../helpers/mockBridgeContext";

let handleLoadSession: any;
let handleDeleteSession: any;
let handleUpdateTitle: any;
let handleExportChat: any;
let handleEditMessage: any;
let AgentEngine: any;
let PermissionManager: any;

describe("Scenario: Session Management", () => {
  let bundle: MockContextBundle;
  let stubs: sinon.SinonStub[] = [];

  before(async () => {
    const mod = await import("../../src/bridge/handlers/session");
    handleLoadSession = mod.handleLoadSession;
    handleDeleteSession = mod.handleDeleteSession;
    handleUpdateTitle = mod.handleUpdateTitle;
    handleExportChat = mod.handleExportChat;
    handleEditMessage = mod.handleEditMessage;

    AgentEngine = (await import("../../src/core/agent/AgentEngine")).default;
    PermissionManager = (await import("../../src/core/security/PermissionManager")).default;
  });

  beforeEach(() => {
    bundle = createMockContext();
    stubs = [];
  });

  afterEach(() => {
    stubs.forEach((s) => s.restore());
  });

  function stubModule(obj: any, method: string, impl: any) {
    const s = sinon.stub(obj, method).callsFake(impl);
    stubs.push(s);
  }

  // ── handleLoadSession ──

  describe("handleLoadSession", () => {
    it("should switch session and notify UI", async () => {
      stubModule(AgentEngine, "getState", () => ({ status: "idle" }));

      await handleLoadSession(bundle.ctx, { sessionId: "session-2" });

      expect(bundle.state.sessionId).to.equal("session-2");
      expect(bundle.state.sessionPersisted).to.be.true;
      expect(bundle.state.activeResearchSessionId).to.be.null;

      const changed = findNotifications(bundle, "session_changed");
      expect(changed).to.have.length(1);
      expect(changed[0].event.sessionId).to.equal("session-2");
    });

    it("should cancel running agent before switching session", async () => {
      stubModule(AgentEngine, "getState", () => ({ status: "executing" }));
      stubModule(AgentEngine, "cancelStream", () => {});
      stubModule(PermissionManager, "clearSessionCache", () => {});

      await handleLoadSession(bundle.ctx, { sessionId: "session-3" });

      expect(AgentEngine.cancelStream.calledOnce).to.be.true;
    });

    it("should update soulId when provided", async () => {
      stubModule(AgentEngine, "getState", () => ({ status: "idle" }));

      await handleLoadSession(bundle.ctx, { sessionId: "session-2", soulId: "academic" });

      expect(bundle.state.soulId).to.equal("academic");
    });

    it("should not change session when sessionId is empty", async () => {
      stubModule(AgentEngine, "getState", () => ({ status: "idle" }));

      await handleLoadSession(bundle.ctx, { soulId: "creative" });

      expect(bundle.state.sessionId).to.equal("test-session-1");
      expect(bundle.state.soulId).to.equal("creative");
    });
  });

  // ── handleDeleteSession ──

  describe("handleDeleteSession", () => {
    it("should delete session via API", async () => {
      await handleDeleteSession(bundle.ctx, { sessionId: "session-to-delete" });

      expect(bundle.api.chat.deleteSession.calledOnce).to.be.true;
      expect(bundle.api.chat.deleteSession.firstCall.args[0]).to.equal("session-to-delete");
    });

    it("should do nothing when API is unavailable", async () => {
      const emptyCtx = { ...bundle.ctx, getApi: () => null };
      await handleDeleteSession(emptyCtx, { sessionId: "s-1" });
      // No error thrown
    });
  });

  // ── handleUpdateTitle ──

  describe("handleUpdateTitle", () => {
    it("should update session title via API", async () => {
      await handleUpdateTitle(bundle.ctx, { sessionId: "s-1", title: "New Title" });

      expect(bundle.api.chat.updateSessionTitle.calledOnce).to.be.true;
      expect(bundle.api.chat.updateSessionTitle.firstCall.args).to.deep.equal(["s-1", "New Title"]);
    });
  });

  // ── handleExportChat ──

  describe("handleExportChat", () => {
    it("should export messages as markdown", async () => {
      bundle.api.chat.getMessages.resolves([
        { role: "user", content: "Hello" },
        { role: "assistant", content: "Hi there" },
        { role: "user", content: "How are you?" },
      ]);

      await handleExportChat(bundle.ctx, { sessionId: "test-session-1" });

      // Should have called copyToClipboard via addSystemMessage
      expect(bundle.api.chat.addMessage.called).to.be.true;
      // System message about export
      const sysCall = bundle.api.chat.addMessage.getCalls().find((c: any) => c.args[2] === "system");
      expect(sysCall).to.exist;
      expect(sysCall!.args[3]).to.include("exported");
    });

    it("should use current session when sessionId not provided", async () => {
      bundle.api.chat.getMessages.resolves([]);

      await handleExportChat(bundle.ctx, {});

      expect(bundle.api.chat.getMessages.calledWith("test-session-1")).to.be.true;
    });

    it("should send error notification when export fails", async () => {
      bundle.api.chat.getMessages.rejects(new Error("DB error"));

      await handleExportChat(bundle.ctx, { sessionId: "test-session-1" });

      const errors = findNotifications(bundle, "error");
      expect(errors).to.have.length(1);
      expect(errors[0].event.error).to.include("Export failed");
    });
  });

  // ── handleEditMessage ──

  describe("handleEditMessage", () => {
    it("should update message via API and notify UI", async () => {
      await handleEditMessage(bundle.ctx, { messageId: "msg-5", newContent: "edited content" });

      expect(bundle.api.chat.updateMessage.calledWith("msg-5", "edited content")).to.be.true;

      const updated = findNotifications(bundle, "messages_updated");
      expect(updated).to.have.length(1);
    });

    it("should send error notification when edit fails", async () => {
      bundle.api.chat.updateMessage.rejects(new Error("Not found"));

      await handleEditMessage(bundle.ctx, { messageId: "bad-id", newContent: "x" });

      const errors = findNotifications(bundle, "error");
      expect(errors).to.have.length(1);
      expect(errors[0].event.error).to.include("Edit failed");
    });
  });
});
