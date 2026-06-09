/**
 * Unit tests for session bridge handlers
 *
 * Tests handleLoadSession, handleDeleteSession, handleUpdateTitle,
 * handleExportChat, handleEditMessage, handleCompactSession.
 *
 * Uses sinon to stub singleton dependencies (AgentEngine, PermissionManager).
 */

import { expect } from "chai";
import sinon from "sinon";

// ── Import singletons and stub them before importing handlers ────────

import AgentEngine from "../../src/core/agent/AgentEngine";
import PermissionManager from "../../src/core/security/PermissionManager";
import chatHistoryStore from "../../src/core/memory/ChatHistoryStore";
import modelRouter from "../../src/core/ai/ModelRouter";
import RequestQueue from "../../src/core/ai/RequestQueue";

// Now import handlers (they reference the singletons at module level)
import {
  handleLoadSession,
  handleDeleteSession,
  handleUpdateTitle,
  handleExportChat,
  handleEditMessage,
  handleCompactSession,
} from "../../src/bridge/handlers/session";

// ── Mock helpers ──────────────────────────────────────────────────────

function createMockContext(overrides?: Partial<{
  notify: any;
  getApi: any;
  addSystemMessage: any;
}>) {
  const state: Record<string, any> = {
    sessionId: "session-1",
    soulId: "default",
    sessionPersisted: false,
    activeResearchSessionId: null,
  };
  return {
    setState: (patch: any) => Object.assign(state, patch),
    notify: overrides?.notify || sinon.stub(),
    getApi: overrides?.getApi || sinon.stub().returns(null),
    addSystemMessage: overrides?.addSystemMessage || sinon.stub(),
    getState: () => state,
    _state: state,
    ...overrides,
  };
}

// ── Tests ──────────────────────────────────────────────────────────────

describe("handleLoadSession", () => {
  let getStateStub: sinon.SinonStub;
  let cancelStreamStub: sinon.SinonStub;
  let clearCacheStub: sinon.SinonStub;

  beforeEach(() => {
    getStateStub = sinon.stub(AgentEngine, "getState").returns({ status: "idle" });
    cancelStreamStub = sinon.stub(AgentEngine, "cancelStream");
    clearCacheStub = sinon.stub(PermissionManager, "clearSessionCache");
  });

  afterEach(() => {
    getStateStub.restore();
    cancelStreamStub.restore();
    clearCacheStub.restore();
  });

  it("should set sessionId and mark persisted in state", async () => {
    const ctx = createMockContext();
    await handleLoadSession(ctx, { sessionId: "new-session" });

    expect(ctx._state.sessionId).to.equal("new-session");
    expect(ctx._state.sessionPersisted).to.be.true;
  });

  it("should cancel running agent before switching session", async () => {
    getStateStub.returns({ status: "executing" });
    const ctx = createMockContext();
    await handleLoadSession(ctx, { sessionId: "new-session" });

    expect(cancelStreamStub.called).to.be.true;
  });

  it("should not cancel agent when idle", async () => {
    getStateStub.returns({ status: "idle" });
    const ctx = createMockContext();
    await handleLoadSession(ctx, { sessionId: "new-session" });

    expect(cancelStreamStub.called).to.be.false;
  });

  it("should notify progress with session_changed type", async () => {
    const notify = sinon.stub();
    const ctx = createMockContext({ notify });
    await handleLoadSession(ctx, { sessionId: "s1" });

    expect(notify.called).to.be.true;
    expect(notify.firstCall.args[0]).to.equal("progress");
    expect(notify.firstCall.args[1].type).to.equal("session_changed");
    expect(notify.firstCall.args[1].sessionId).to.equal("s1");
  });

  it("should call clearSessionCache", async () => {
    const ctx = createMockContext();
    await handleLoadSession(ctx, { sessionId: "s1" });

    expect(clearCacheStub.calledWith("s1")).to.be.true;
  });

  it("should set soulId when newSoulId provided", async () => {
    const ctx = createMockContext();
    await handleLoadSession(ctx, { sessionId: "s1", soulId: "academic" });

    expect(ctx._state.soulId).to.equal("academic");
  });

  it("should not change state when sid is null/falsy", async () => {
    const ctx = createMockContext();
    const originalSessionId = ctx._state.sessionId;
    await handleLoadSession(ctx, { sessionId: null });

    expect(ctx._state.sessionId).to.equal(originalSessionId);
  });
});

describe("handleDeleteSession", () => {
  it("should call api.chat.deleteSession with correct ID", async () => {
    const deleteSession = sinon.stub().resolves();
    const ctx = createMockContext({
      getApi: sinon.stub().returns({ chat: { deleteSession } }),
    });

    await handleDeleteSession(ctx, { sessionId: "s1" });

    expect(deleteSession.calledOnce).to.be.true;
    expect(deleteSession.firstCall.args[0]).to.equal("s1");
  });

  it("should do nothing when api is null", async () => {
    const ctx = createMockContext({ getApi: sinon.stub().returns(null) });
    try {
      await handleDeleteSession(ctx, { sessionId: "s1" });
    } catch (e) {
      expect.fail("should not throw or reject");
    }
  });
});

describe("handleUpdateTitle", () => {
  it("should call api.chat.updateSessionTitle with correct params", async () => {
    const updateSessionTitle = sinon.stub().resolves();
    const ctx = createMockContext({
      getApi: sinon.stub().returns({ chat: { updateSessionTitle } }),
    });

    await handleUpdateTitle(ctx, { sessionId: "s1", title: "New Title" });

    expect(updateSessionTitle.calledOnce).to.be.true;
    expect(updateSessionTitle.firstCall.args[0]).to.equal("s1");
    expect(updateSessionTitle.firstCall.args[1]).to.equal("New Title");
  });

  it("should do nothing when api is null", async () => {
    const ctx = createMockContext({ getApi: sinon.stub().returns(null) });
    try {
      await handleUpdateTitle(ctx, {});
    } catch (e) {
      expect.fail("should not throw or reject");
    }
  });
});

describe("handleExportChat", () => {
  it("should export messages and add system message", async () => {
    const getMessages = sinon.stub().resolves([
      { role: "user", content: "Hello" },
      { role: "assistant", content: "Hi there" },
    ]);
    const ctx = createMockContext({
      getApi: sinon.stub().returns({ chat: { getMessages } }),
    });

    await handleExportChat(ctx, { sessionId: "s1" });

    expect(getMessages.calledWith("s1")).to.be.true;
  });

  it("should use active session ID when sid not provided", async () => {
    const getMessages = sinon.stub().resolves([]);
    const ctx = createMockContext({
      getApi: sinon.stub().returns({ chat: { getMessages } }),
    });

    await handleExportChat(ctx, {});

    expect(getMessages.firstCall.args[0]).to.equal("session-1");
  });

  it("should do nothing when api is null", async () => {
    const ctx = createMockContext({ getApi: sinon.stub().returns(null) });
    try {
      await handleExportChat(ctx, { sessionId: "s1" });
    } catch (e) {
      expect.fail("should not throw or reject");
    }
  });
});

describe("handleEditMessage", () => {
  it("should call api.chat.updateMessage with correct params", async () => {
    const updateMessage = sinon.stub().resolves();
    const notify = sinon.stub();
    const ctx = createMockContext({
      getApi: sinon.stub().returns({ chat: { updateMessage } }),
      notify,
    });

    await handleEditMessage(ctx, { messageId: "m1", newContent: "edited" });

    expect(updateMessage.calledWith("m1", "edited")).to.be.true;
    expect(notify.called).to.be.true;
    expect(notify.firstCall.args[1].type).to.equal("messages_updated");
  });

  it("should notify error on failure", async () => {
    const updateMessage = sinon.stub().rejects(new Error("DB error"));
    const notify = sinon.stub();
    const ctx = createMockContext({
      getApi: sinon.stub().returns({ chat: { updateMessage } }),
      notify,
    });

    await handleEditMessage(ctx, { messageId: "m1", newContent: "edited" });

    expect(notify.calledOnce).to.be.true;
    expect(notify.firstCall.args[1].type).to.equal("error");
    expect(notify.firstCall.args[1].error).to.include("Edit failed");
  });

  it("should do nothing when api is null", async () => {
    const ctx = createMockContext({ getApi: sinon.stub().returns(null) });
    try {
      await handleEditMessage(ctx, { messageId: "m1", newContent: "x" });
    } catch (e) {
      expect.fail("should not throw or reject");
    }
  });
});

describe("handleCompactSession", () => {
  let getStateStub: sinon.SinonStub;
  let getMessagesStub: sinon.SinonStub;
  let addMessageStub: sinon.SinonStub;
  let deleteMessageStub: sinon.SinonStub;
  let resolveStub: sinon.SinonStub;

  beforeEach(() => {
    getStateStub = sinon.stub(AgentEngine, "getState").returns({ status: "idle" });
    getMessagesStub = sinon.stub(chatHistoryStore, "getMessages").resolves([]);
    addMessageStub = sinon.stub(chatHistoryStore, "addMessage").resolves();
    deleteMessageStub = sinon.stub(chatHistoryStore, "deleteMessage").resolves();
    resolveStub = sinon.stub(modelRouter, "resolve").returns(null);
  });

  afterEach(() => {
    getStateStub.restore();
    getMessagesStub.restore();
    addMessageStub.restore();
    deleteMessageStub.restore();
    resolveStub.restore();
  });

  it("should reject compact while agent is executing", async () => {
    getStateStub.returns({ status: "executing" });
    const notify = sinon.stub();
    const ctx = createMockContext({ notify });

    await handleCompactSession(ctx, { sessionId: "s1" });

    expect(getMessagesStub.called).to.be.false;
    expect(notify.firstCall.args[1].type).to.equal("error");
    expect(notify.firstCall.args[1].error).to.include("Cannot compact");
  });

  it("should notify compact_too_short when fewer than KEEP_RECENT messages", async () => {
    getMessagesStub.resolves([
      { id: "m1", role: "user", content: "Q1" },
      { id: "m2", role: "assistant", content: "A1" },
      { id: "m3", role: "user", content: "Q2" },
    ]);
    const notify = sinon.stub();
    const ctx = createMockContext({ notify });

    await handleCompactSession(ctx, { sessionId: "s1" });

    expect(notify.firstCall.args[1].type).to.equal("compact_start");
    expect(notify.secondCall.args[1].type).to.equal("compact_too_short");
  });

  it("should notify compact_too_short when no AI provider available", async () => {
    // Enough messages (10 dialog) but no compact provider
    const msgs = Array.from({ length: 10 }, (_, i) => ({
      id: `m${i}`,
      role: i % 2 === 0 ? "user" : "assistant",
      content: `Msg ${i}`,
    }));
    getMessagesStub.resolves(msgs);
    resolveStub.returns(null);
    const notify = sinon.stub();
    const ctx = createMockContext({ notify });

    await handleCompactSession(ctx, { sessionId: "s1" });

    expect(notify.firstCall.args[1].type).to.equal("compact_start");
    expect(notify.secondCall.args[1].type).to.equal("compact_too_short");
  });

  it("should notify compact_done and write summary when compact succeeds", async () => {
    const msgs = Array.from({ length: 10 }, (_, i) => ({
      id: `m${i}`,
      role: i % 2 === 0 ? "user" : "assistant",
      content: `Msg ${i}`,
      soulId: "default",
    }));
    getMessagesStub.resolves(msgs);
    resolveStub.returns({
      execute: sinon.stub().resolves({ content: "Summary text" }),
    });
    const notify = sinon.stub();
    const ctx = createMockContext({ notify });

    await handleCompactSession(ctx, { sessionId: "s1" });

    expect(notify.firstCall.args[1].type).to.equal("compact_start");
    expect(notify.secondCall.args[1].type).to.equal("compact_done");
    // 10 dialog messages - 6 KEEP_RECENT = 4 compacted
    expect(notify.secondCall.args[1].count).to.equal(4);
    expect(addMessageStub.calledOnce).to.be.true;
    expect(addMessageStub.firstCall.args[1]).to.equal("default");
    expect(addMessageStub.firstCall.args[2]).to.equal("system");
    expect(addMessageStub.firstCall.args[3]).to.include("Summary text");
    expect(deleteMessageStub.callCount).to.equal(4);
  });

  it("should notify compact_failed on error", async () => {
    getMessagesStub.rejects(new Error("DB error"));
    const notify = sinon.stub();
    const ctx = createMockContext({ notify });

    await handleCompactSession(ctx, { sessionId: "s1" });

    expect(notify.firstCall.args[1].type).to.equal("compact_start");
    expect(notify.secondCall.args[1].type).to.equal("compact_failed");
    expect(notify.secondCall.args[1].error).to.include("DB error");
  });

  it("should use active session ID when sessionId not in payload", async () => {
    getMessagesStub.resolves([]);
    const ctx = createMockContext();

    await handleCompactSession(ctx, {});

    expect(getMessagesStub.firstCall.args[0]).to.equal("session-1");
  });
});
