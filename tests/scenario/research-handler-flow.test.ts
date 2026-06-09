/**
 * Research handler flow tests.
 *
 * Tests: handleResearchStart, handleResearchCancel,
 * handleResumeResearch, handleDeleteResearchSession.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";
import {
  createMockContext,
  findNotifications,
  lastNotification,
  type MockContextBundle,
} from "../helpers/mockBridgeContext";
import {
  handleResearchStart,
  handleResearchCancel,
  handleResumeResearch,
  handleDeleteResearchSession,
} from "../../src/bridge/handlers/research";

describe("research handler flow", () => {
  let bundle: MockContextBundle;
  let sandbox: sinon.SinonSandbox;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    bundle = createMockContext();
  });

  afterEach(() => {
    sandbox.restore();
  });

  // ── handleResearchStart ───────────────────────────────────────

  describe("handleResearchStart", () => {
    it("should start research and emit execution_start + execution_end", async () => {
      bundle.api.research.start.resolves({
        report: { fullContent: "Research report content", summary: "Summary" },
      });

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      const startNotifs = findNotifications(bundle, "execution_start");
      const endNotifs = findNotifications(bundle, "execution_end");
      expect(startNotifs).to.have.length(1);
      expect(endNotifs).to.have.length(1);
    });

    it("should add assistant message with report summary", async () => {
      bundle.api.research.start.resolves({
        report: { fullContent: "Full report text", summary: "Short summary" },
      });

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      expect(bundle.api.chat.addMessage.called).to.be.true;
      const callArgs = bundle.api.chat.addMessage.firstCall.args;
      expect(callArgs[2]).to.equal("assistant");
      expect(callArgs[3]).to.equal("Short summary");
    });

    it("should set activeResearchSessionId from event callback", async () => {
      bundle.api.research.start.callsFake(async (_config: any, onEvent: any) => {
        onEvent({ sessionId: "research-123" });
        return { report: { fullContent: "Report" } };
      });

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      // activeResearchSessionId should be cleared at end
      expect(bundle.state.activeResearchSessionId).to.be.null;
    });

    it("should handle rejected result", async () => {
      bundle.api.research.start.resolves({
        rejected: true,
        sessionId: "r-1",
      });

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      const errNotifs = findNotifications(bundle, "error");
      expect(errNotifs).to.have.length(1);
      expect(bundle.state.activeResearchSessionId).to.be.null;
    });

    it("should handle paused result", async () => {
      bundle.api.research.start.resolves({
        paused: true,
        sessionId: "r-2",
      });

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      const pausedNotifs = findNotifications(bundle, "research_paused");
      expect(pausedNotifs).to.have.length(1);
      expect(bundle.state.activeResearchSessionId).to.be.null;
    });

    it("should handle cancelled result", async () => {
      bundle.api.research.start.resolves({
        cancelled: true,
        sessionId: "r-3",
      });

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      const pausedNotifs = findNotifications(bundle, "research_paused");
      expect(pausedNotifs).to.have.length(1);
    });

    it("should handle abort error as research_paused", async () => {
      bundle.api.research.start.rejects(new Error("User abort requested"));
      bundle.state.activeResearchSessionId = "r-4";

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      const pausedNotifs = findNotifications(bundle, "research_paused");
      expect(pausedNotifs).to.have.length(1);
      expect(bundle.state.activeResearchSessionId).to.be.null;
    });

    it("should handle generic error without active research session", async () => {
      bundle.api.research.start.rejects(new Error("Network error"));

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      const errNotifs = findNotifications(bundle, "error");
      expect(errNotifs).to.have.length(1);
      expect(errNotifs[0].event.error).to.include("Network error");
    });

    it("should switch sessionId when provided in payload", async () => {
      bundle.api.research.start.resolves({ report: { fullContent: "R" } });

      await handleResearchStart(bundle.ctx, {
        config: { query: "test" },
        sessionId: "alt-session",
      });

      expect(bundle.state.sessionId).to.equal("alt-session");
    });
  });

  // ── handleResearchCancel ──────────────────────────────────────

  describe("handleResearchCancel", () => {
    it("should call api.research.cancel with active session id", () => {
      bundle.state.activeResearchSessionId = "r-active";

      handleResearchCancel(bundle.ctx);

      expect(bundle.api.research.cancel.calledWith("r-active")).to.be.true;
    });

    it("should call api.research.cancel with undefined when no active session", () => {
      bundle.state.activeResearchSessionId = null;

      handleResearchCancel(bundle.ctx);

      expect(bundle.api.research.cancel.calledWith(undefined)).to.be.true;
    });

    it("should NOT clear activeResearchSessionId", () => {
      bundle.state.activeResearchSessionId = "r-persist";

      handleResearchCancel(bundle.ctx);

      // Per handler comment: the orchestrator clears it on result
      expect(bundle.state.activeResearchSessionId).to.equal("r-persist");
    });
  });

  // ── handleResumeResearch ──────────────────────────────────────

  describe("handleResumeResearch", () => {
    it("should resume research and emit execution_start + execution_end", async () => {
      bundle.api.research.resume.resolves({
        report: { fullContent: "Resumed report", summary: "Resumed summary" },
      });

      await handleResumeResearch(bundle.ctx, {
        sessionId: "r-1",
        chatSessionId: "test-session-1",
      });

      const startNotifs = findNotifications(bundle, "execution_start");
      const endNotifs = findNotifications(bundle, "execution_end");
      expect(startNotifs).to.have.length(1);
      expect(endNotifs).to.have.length(1);
    });

    it("should set activeResearchSessionId when resuming", async () => {
      bundle.api.research.resume.resolves({ report: { fullContent: "R" } });

      await handleResumeResearch(bundle.ctx, {
        sessionId: "r-5",
        chatSessionId: "test-session-1",
      });

      // Should be cleared at end
      expect(bundle.state.activeResearchSessionId).to.be.null;
    });

    it("should handle rejected result", async () => {
      bundle.api.research.resume.resolves({ rejected: true });

      await handleResumeResearch(bundle.ctx, {
        sessionId: "r-6",
        chatSessionId: "test-session-1",
      });

      const errNotifs = findNotifications(bundle, "error");
      expect(errNotifs).to.have.length(1);
    });

    it("should handle cancelled result", async () => {
      bundle.api.research.resume.resolves({ cancelled: true });

      await handleResumeResearch(bundle.ctx, {
        sessionId: "r-7",
        chatSessionId: "test-session-1",
      });

      const pausedNotifs = findNotifications(bundle, "research_paused");
      expect(pausedNotifs).to.have.length(1);
    });

    it("should handle abort error", async () => {
      bundle.api.research.resume.rejects(new Error("abort signal"));

      await handleResumeResearch(bundle.ctx, {
        sessionId: "r-8",
        chatSessionId: "test-session-1",
      });

      const pausedNotifs = findNotifications(bundle, "research_paused");
      expect(pausedNotifs).to.have.length(1);
    });

    it("should handle generic error", async () => {
      bundle.api.research.resume.rejects(new Error("Server error"));

      await handleResumeResearch(bundle.ctx, {
        sessionId: "r-9",
        chatSessionId: "test-session-1",
      });

      const errNotifs = findNotifications(bundle, "error");
      expect(errNotifs).to.have.length(1);
      expect(errNotifs[0].event.error).to.include("Research resume failed");
    });

    it("should switch chatSessionId when different", async () => {
      bundle.api.research.resume.resolves({ report: { fullContent: "R" } });

      await handleResumeResearch(bundle.ctx, {
        sessionId: "r-10",
        chatSessionId: "other-session",
      });

      expect(bundle.state.sessionId).to.equal("other-session");
    });
  });

  // ── handleDeleteResearchSession ───────────────────────────────

  describe("handleDeleteResearchSession", () => {
    it("should call api.research.deleteSession", async () => {
      await handleDeleteResearchSession(bundle.ctx, { sessionId: "r-del" });

      expect(bundle.api.research.deleteSession.calledWith("r-del")).to.be.true;
    });

    it("should return early if deleteSession not available", async () => {
      const noDeleteBundle = createMockContext({
        api: {
          research: {
            start: sinon.stub().resolves({}),
            resume: sinon.stub().resolves({}),
            cancel: sinon.stub(),
            deleteSession: undefined as any,
          },
        } as any,
      });

      await handleDeleteResearchSession(noDeleteBundle.ctx, { sessionId: "r-del" });
      // No crash
    });
  });
});
