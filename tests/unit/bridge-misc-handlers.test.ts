/**
 * Bridge misc handler scenario tests.
 *
 * Tests: handleSwitchSoul, handleAttachItems, handleSaveAsNote,
 *        handleImportArticles, handleCancelReview, handleNavigateToChat,
 *        handleExecuteUndo.
 *
 * Handlers that interact heavily with Zotero globals (handleNavigateToPdf,
 * handleListNoteVersions, handleRestoreNoteVersion) are excluded since
 * they require deep Zotero.Item mocking beyond the bridge mock scope.
 */

import { expect } from "chai";
import sinon from "sinon";
import { createMockContext, findNotifications, lastNotification } from "../helpers/mockBridgeContext";

// ── Dynamic imports: each handler is imported in its own describe block ──

describe("BridgeHandler: misc", () => {
  const sandbox = sinon.createSandbox();

  afterEach(async () => {
    sandbox.restore();
    // Clean up UndoStore entries pushed by tests to avoid singleton pollution
    const undoStore = (await import("../../src/core/agent/UndoStore")).default;
    const cleanupSessions = ["test-session-1"];
    for (const sid of cleanupSessions) {
      undoStore.clear(sid);
    }
  });

  // ─────────────────────────────────────────────────────────
  // handleSwitchSoul
  // ─────────────────────────────────────────────────────────
  describe("handleSwitchSoul", () => {
    it("should update soulId in state", async () => {
      const bundle = createMockContext({ state: { soulId: "default" } });
      const { handleSwitchSoul } = await import("../../src/bridge/handlers/misc");

      await handleSwitchSoul(bundle.ctx, { soulId: "academic" });

      expect(bundle.state.soulId).to.equal("academic");
    });

    it("should call SoulManager.switchSoul with the new id", async () => {
      const bundle = createMockContext();
      const { handleSwitchSoul } = await import("../../src/bridge/handlers/misc");

      // SoulManager is dynamically imported; we stub it via module-level mock
      const SoulManager = await import("../../src/core/soul/SoulManager").then(m => (m as any).default);
      const switchSpy = sandbox.spy(SoulManager, "switchSoul");

      await handleSwitchSoul(bundle.ctx, { soulId: "creative" });

      expect(switchSpy.calledWith("creative")).to.be.true;
    });
  });

  // ─────────────────────────────────────────────────────────
  // handleCancelReview
  // ─────────────────────────────────────────────────────────
  describe("handleCancelReview", () => {
    it("should emit cancel_review notification with current sessionId", async () => {
      const bundle = createMockContext({ state: { sessionId: "session-cancel-1" } });
      const { handleCancelReview } = await import("../../src/bridge/handlers/misc");

      handleCancelReview(bundle.ctx);

      const cancelNots = findNotifications(bundle, "cancel_review");
      expect(cancelNots).to.have.lengthOf(1);
      expect(cancelNots[0].event.sessionId).to.equal("session-cancel-1");
    });
  });

  // ─────────────────────────────────────────────────────────
  // handleNavigateToChat
  // ─────────────────────────────────────────────────────────
  describe("handleNavigateToChat", () => {
    it("should update sessionId in state", async () => {
      const bundle = createMockContext({ state: { sessionId: "old-session" } });
      const { handleNavigateToChat } = await import("../../src/bridge/handlers/misc");

      await handleNavigateToChat(bundle.ctx, { sessionId: "new-session-42", timestamp: 1000 });

      expect(bundle.state.sessionId).to.equal("new-session-42");
      expect(bundle.state.sessionPersisted).to.be.true;
    });

    it("should emit session_changed notification with scrollToTimestamp", async () => {
      const bundle = createMockContext();
      const { handleNavigateToChat } = await import("../../src/bridge/handlers/misc");

      await handleNavigateToChat(bundle.ctx, { sessionId: "sess-1", timestamp: 1700000000 });

      const nots = findNotifications(bundle, "session_changed");
      expect(nots).to.have.lengthOf(1);
      expect(nots[0].event.scrollToTimestamp).to.equal(1700000000);
    });

    it("should do nothing when sessionId is missing", async () => {
      const bundle = createMockContext({ state: { sessionId: "original" } });
      const { handleNavigateToChat } = await import("../../src/bridge/handlers/misc");

      await handleNavigateToChat(bundle.ctx, {});

      expect(bundle.state.sessionId).to.equal("original");
      expect(bundle.notifications).to.have.lengthOf(0);
    });
  });

  // ─────────────────────────────────────────────────────────
  // handleExecuteUndo
  // ─────────────────────────────────────────────────────────
  describe("handleExecuteUndo", () => {
    it("should emit undo_empty when undo stack is empty", async () => {
      const bundle = createMockContext();
      const { handleExecuteUndo } = await import("../../src/bridge/handlers/misc");

      await handleExecuteUndo(bundle.ctx, { sessionId: "test-session-1" });

      const nots = findNotifications(bundle, "undo_empty");
      expect(nots).to.have.lengthOf(1);
      expect(nots[0].event.sessionId).to.equal("test-session-1");
    });

    it("should sync sessionId when payload sessionId differs from state", async () => {
      const bundle = createMockContext({ state: { sessionId: "old-sid" } });
      const { handleExecuteUndo } = await import("../../src/bridge/handlers/misc");

      await handleExecuteUndo(bundle.ctx, { sessionId: "new-sid" });

      expect(bundle.state.sessionId).to.equal("new-sid");
    });

    it("should call undoAction and emit undo_success when entry exists", async () => {
      const bundle = createMockContext();
      const { handleExecuteUndo } = await import("../../src/bridge/handlers/misc");

      // Push an entry onto the undo stack
      const undoStore = await import("../../src/core/agent/UndoStore").then(m => (m as any).default);
      const mockUndo = sandbox.stub().resolves();
      undoStore.push("test-session-1", {
        description: "Delete note",
        undoAction: mockUndo,
      });

      await handleExecuteUndo(bundle.ctx, { sessionId: "test-session-1" });

      expect(mockUndo.calledOnce).to.be.true;
      const successNot = lastNotification(bundle, "undo_success");
      expect(successNot).to.exist;
      expect(successNot!.event.info.description).to.equal("Delete note");
    });

    it("should emit undo_failed when undoAction throws", async () => {
      const bundle = createMockContext();
      const { handleExecuteUndo } = await import("../../src/bridge/handlers/misc");

      const undoStore = await import("../../src/core/agent/UndoStore").then(m => (m as any).default);
      const mockUndo = sandbox.stub().rejects(new Error("DB locked"));
      undoStore.push("test-session-1", {
        description: "Bad action",
        undoAction: mockUndo,
      });

      await handleExecuteUndo(bundle.ctx, { sessionId: "test-session-1" });

      const failNot = lastNotification(bundle, "undo_failed");
      expect(failNot).to.exist;
      expect(failNot!.event.info.message).to.equal("DB locked");
    });
  });

  // ─────────────────────────────────────────────────────────
  // handleSaveAsNote
  // ─────────────────────────────────────────────────────────
  describe("handleSaveAsNote", () => {
    it("should save assistant message as Zotero note via api.zotero.saveNote", async () => {
      const bundle = createMockContext({
        state: { sessionId: "save-note-session" },
      });
      // Extend mock API with zotero.saveNote
      (bundle.api as any).zotero = { saveNote: sandbox.stub().resolves() };
      // Setup getMessages to return a target assistant message
      bundle.api.chat.getMessages.resolves([
        { id: "msg-1", role: "user", content: "Hello" },
        { id: "msg-2", role: "assistant", content: "Hi there! Here is a detailed response." },
      ]);
      const { handleSaveAsNote } = await import("../../src/bridge/handlers/misc");

      await handleSaveAsNote(bundle.ctx, { messageId: "msg-2" });

      expect((bundle.api as any).zotero.saveNote.calledWith("Hi there! Here is a detailed response.")).to.be.true;
    });

    it("should do nothing when message is not found", async () => {
      const bundle = createMockContext();
      (bundle.api as any).zotero = { saveNote: sandbox.stub().resolves() };
      bundle.api.chat.getMessages.resolves([{ id: "msg-1", role: "user", content: "Hi" }]);
      const { handleSaveAsNote } = await import("../../src/bridge/handlers/misc");

      await handleSaveAsNote(bundle.ctx, { messageId: "nonexistent" });

      expect((bundle.api as any).zotero.saveNote.called).to.be.false;
    });

    it("should do nothing when message role is not assistant", async () => {
      const bundle = createMockContext();
      (bundle.api as any).zotero = { saveNote: sandbox.stub().resolves() };
      bundle.api.chat.getMessages.resolves([{ id: "msg-1", role: "user", content: "Hi" }]);
      const { handleSaveAsNote } = await import("../../src/bridge/handlers/misc");

      await handleSaveAsNote(bundle.ctx, { messageId: "msg-1" });

      expect((bundle.api as any).zotero.saveNote.called).to.be.false;
    });

    it("should emit error notification on failure", async () => {
      const bundle = createMockContext();
      (bundle.api as any).zotero = { saveNote: sandbox.stub().rejects(new Error("Note API error")) };
      bundle.api.chat.getMessages.resolves([
        { id: "msg-1", role: "assistant", content: "content" },
      ]);
      const { handleSaveAsNote } = await import("../../src/bridge/handlers/misc");

      await handleSaveAsNote(bundle.ctx, { messageId: "msg-1" });

      const errNot = lastNotification(bundle, "error");
      expect(errNot).to.exist;
      expect(errNot!.event.error).to.include("Save as note failed");
    });
  });

  // ─────────────────────────────────────────────────────────
  // handleImportArticles
  // ─────────────────────────────────────────────────────────
  describe("handleImportArticles", () => {
    it("should import articles and emit system message", async () => {
      const bundle = createMockContext();
      // Mock CreatorTypes (needed when articles have authors)
      (Zotero as any).CreatorTypes = { getID: () => 1 };
      const { handleImportArticles } = await import("../../src/bridge/handlers/misc");

      await handleImportArticles(bundle.ctx, {
        articles: [
          { title: "Paper 1", authors: "Alice, Bob", year: "2024", doi: "10.1/1", abstract: "Abstract 1", url: "https://example.com/1" },
          { title: "Paper 2", authors: "Charlie", year: "2023" },
        ],
      });

      const sysMsg = findNotifications(bundle, "system_message");
      expect(sysMsg.length).to.be.greaterThan(0);
      expect(sysMsg[sysMsg.length - 1].event.content).to.include("Imported");
      expect(sysMsg[sysMsg.length - 1].event.content).to.include("2");
    });

    it("should do nothing when articles array is empty", async () => {
      const bundle = createMockContext();
      const { handleImportArticles } = await import("../../src/bridge/handlers/misc");

      await handleImportArticles(bundle.ctx, { articles: [] });

      expect(bundle.notifications).to.have.lengthOf(0);
    });

    it("should do nothing when articles is not an array", async () => {
      const bundle = createMockContext();
      const { handleImportArticles } = await import("../../src/bridge/handlers/misc");

      await handleImportArticles(bundle.ctx, { articles: "not-array" });

      expect(bundle.notifications).to.have.lengthOf(0);
    });
  });

  // ─────────────────────────────────────────────────────────
  // handleAttachItems
  // ─────────────────────────────────────────────────────────
  describe("handleAttachItems", () => {
    it("should emit zotero_selection_changed with selected items", async () => {
      const bundle = createMockContext();
      const { handleAttachItems } = await import("../../src/bridge/handlers/misc");

      // Mock Zotero.getActiveZoteroPane
      (Zotero as any).getActiveZoteroPane = () => ({
        getSelectedItems: () => [
          { id: 100, itemType: "journalArticle", getDisplayTitle: () => "Paper A" },
          { id: 101, itemType: "book", getDisplayTitle: () => "Book B" },
        ],
      });

      handleAttachItems(bundle.ctx);

      const selNots = findNotifications(bundle, "zotero_selection_changed");
      expect(selNots).to.have.lengthOf(1);
      expect(selNots[0].event.info.items).to.have.lengthOf(2);
      expect(selNots[0].event.info.items[0].id).to.equal(100);
    });

    it("should emit nothing when no items are selected", async () => {
      const bundle = createMockContext();
      const { handleAttachItems } = await import("../../src/bridge/handlers/misc");

      (Zotero as any).getActiveZoteroPane = () => ({
        getSelectedItems: () => [],
      });

      handleAttachItems(bundle.ctx);

      expect(findNotifications(bundle, "zotero_selection_changed")).to.have.lengthOf(0);
    });
  });
});
