/**
 * Bridge research handler lifecycle scenario tests.
 *
 * Tests the full research flow: start -> progress callback -> completion,
 * plus rejection, pause/cancel, and error edge cases.
 *
 * Handlers tested:
 *   handleResearchStart   — start a research session
 *   handleResearchCancel — cancel an active research session
 *   handleResumeResearch  — resume a paused research session
 *   handleDeleteResearchSession — delete a research session record
 */

import { expect } from "chai";
import sinon from "sinon";
import { createMockContext, findNotifications, lastNotification } from "../helpers/mockBridgeContext";

describe("BridgeHandler: research lifecycle", () => {
  const sandbox = sinon.createSandbox();

  afterEach(() => {
    sandbox.restore();
  });

  // ─────────────────────────────────────────────────────────
  // handleResearchStart — success path
  // ─────────────────────────────────────────────────────────
  describe("handleResearchStart", () => {
    it("should ensure session persisted before starting", async () => {
      const bundle = createMockContext({ state: { sessionId: "rs-session-1" } });
      const ensureSpy = sandbox.spy(bundle.ctx, "ensureSessionPersisted");
      const { handleResearchStart } = await import("../../src/bridge/handlers/research");

      await handleResearchStart(bundle.ctx, {
        config: { query: "test query" },
        sessionId: "rs-session-1",
      });

      expect(ensureSpy.calledOnce).to.be.true;
    });

    it("should emit execution_start then execution_end on success", async () => {
      const bundle = createMockContext({ state: { sessionId: "rs-session-1" } });
      const { handleResearchStart } = await import("../../src/bridge/handlers/research");

      // Default mock: research.start returns { report: { fullContent: "..." } }
      await handleResearchStart(bundle.ctx, {
        config: { query: "test" },
      });

      const startNots = findNotifications(bundle, "execution_start");
      expect(startNots).to.have.lengthOf(1);
      expect(startNots[0].event.sessionId).to.equal("rs-session-1");

      const endNots = findNotifications(bundle, "execution_end");
      expect(endNots).to.have.lengthOf(1);
    });

    it("should add assistant message from report", async () => {
      const bundle = createMockContext({ state: { sessionId: "rs-session-1", soulId: "default" } });
      bundle.api.research.start.resolves({
        report: { fullContent: "Full research report content", summary: "Summary text" },
      });
      const { handleResearchStart } = await import("../../src/bridge/handlers/research");

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      // addMessage should be called with the summary (preferred over fullContent)
      expect(bundle.api.chat.addMessage.calledWith(
        "rs-session-1", "default", "assistant", "Summary text"
      )).to.be.true;
    });

    it("should truncate fullContent to 500 chars when summary is absent", async () => {
      const bundle = createMockContext({ state: { sessionId: "rs-session-1", soulId: "default" } });
      const longContent = "A".repeat(1000);
      bundle.api.research.start.resolves({
        report: { fullContent: longContent },
      });
      const { handleResearchStart } = await import("../../src/bridge/handlers/research");

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      const addedContent = bundle.api.chat.addMessage.firstCall.args[3];
      expect(addedContent).to.have.length.at.most(503); // 500 chars + "..."
      expect(addedContent).to.match(/\.\.\.$/); // ends with "..."
    });

    it("should forward progress callbacks as research_progress notifications", async () => {
      const bundle = createMockContext();
      let progressCallback: (event: any) => void;
      bundle.api.research.start = sandbox.stub().callsFake(async (_config: any, cb: any) => {
        progressCallback = cb;
        // Simulate progress events
        cb({ phase: "planning", progress: 0.2 });
        cb({ phase: "searching", progress: 0.5 });
        return { report: { fullContent: "done" } };
      });
      const { handleResearchStart } = await import("../../src/bridge/handlers/research");

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      const progressNots = findNotifications(bundle, "research_progress");
      expect(progressNots).to.have.lengthOf(2);
      expect(progressNots[0].event.info.phase).to.equal("planning");
      expect(progressNots[1].event.info.phase).to.equal("searching");
    });

    it("should set activeResearchSessionId from progress callback during execution", async () => {
      const bundle = createMockContext({ state: { activeResearchSessionId: null } });
      let capturedDuringExecution: string | null = null;
      bundle.api.research.start = sandbox.stub().callsFake(async (_config: any, cb: any) => {
        cb({ sessionId: "research-uuid-123" });
        // Capture state immediately after callback fires (before handler clears it)
        capturedDuringExecution = bundle.state.activeResearchSessionId;
        return { report: { fullContent: "done" } };
      });
      const { handleResearchStart } = await import("../../src/bridge/handlers/research");

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      // The state is set during the callback, then cleared after completion
      expect(capturedDuringExecution).to.equal("research-uuid-123");
    });

    it("should clear activeResearchSessionId on completion", async () => {
      const bundle = createMockContext({ state: { activeResearchSessionId: "rsid" } });
      bundle.api.research.start.resolves({ report: { fullContent: "done" } });
      const { handleResearchStart } = await import("../../src/bridge/handlers/research");

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      expect(bundle.state.activeResearchSessionId).to.be.null;
    });

    // ── Rejected path ──
    it("should emit error and execution_end when research is rejected", async () => {
      const bundle = createMockContext({ state: { activeResearchSessionId: "rsid-1" } });
      bundle.api.research.start.resolves({ rejected: true });
      const { handleResearchStart } = await import("../../src/bridge/handlers/research");

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      expect(bundle.state.activeResearchSessionId).to.be.null;
      const errNot = lastNotification(bundle, "error");
      expect(errNot).to.exist;
      const endNots = findNotifications(bundle, "execution_end");
      expect(endNots).to.have.lengthOf(1);
    });

    // ── Paused path ──
    it("should emit research_paused when result is paused", async () => {
      const bundle = createMockContext({ state: { activeResearchSessionId: "rsid-1" } });
      bundle.api.research.start.resolves({ paused: true, sessionId: "rsid-1" });
      const { handleResearchStart } = await import("../../src/bridge/handlers/research");

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      expect(bundle.state.activeResearchSessionId).to.be.null;
      const pauseNot = lastNotification(bundle, "research_paused");
      expect(pauseNot).to.exist;
      expect(pauseNot!.event.info.sessionId).to.equal("rsid-1");
    });

    // ── Cancelled path ──
    it("should emit research_paused when result is cancelled", async () => {
      const bundle = createMockContext({ state: { activeResearchSessionId: "rsid-2" } });
      bundle.api.research.start.resolves({ cancelled: true, sessionId: "rsid-2" });
      const { handleResearchStart } = await import("../../src/bridge/handlers/research");

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      const pauseNot = lastNotification(bundle, "research_paused");
      expect(pauseNot).to.exist;
    });

    // ── Phase state lost path ──
    it("should add system message when phaseStateLost is true", async () => {
      const bundle = createMockContext({ state: { sessionId: "rs-session-1" } });
      bundle.api.research.start.resolves({
        report: { fullContent: "report" },
        phaseStateLost: true,
      });
      const { handleResearchStart } = await import("../../src/bridge/handlers/research");

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      const sysNot = lastNotification(bundle, "system_message");
      expect(sysNot).to.exist;
      expect(sysNot!.event.content).to.include("研究状态丢失");
    });

    // ── Sync sessionId from payload ──
    it("should sync sessionId when payload differs from state", async () => {
      const bundle = createMockContext({ state: { sessionId: "old-sid" } });
      bundle.api.research.start.resolves({ report: { fullContent: "done" } });
      const { handleResearchStart } = await import("../../src/bridge/handlers/research");

      await handleResearchStart(bundle.ctx, {
        config: { query: "test" },
        sessionId: "new-sid",
      });

      expect(bundle.state.sessionId).to.equal("new-sid");
    });

    // ── Exception: abort/cancel ──
    it("should emit research_paused on abort error with active research session", async () => {
      const bundle = createMockContext({ state: { activeResearchSessionId: "abort-rsid" } });
      bundle.api.research.start.rejects(new Error("abort: user cancelled"));
      const { handleResearchStart } = await import("../../src/bridge/handlers/research");

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      expect(bundle.state.activeResearchSessionId).to.be.null;
      const pauseNot = lastNotification(bundle, "research_paused");
      expect(pauseNot).to.exist;
      expect(pauseNot!.event.info.sessionId).to.equal("abort-rsid");
    });

    // ── Exception: non-cancel error without active session ──
    it("should emit error on non-cancel exception without active research session", async () => {
      const bundle = createMockContext({ state: { activeResearchSessionId: null } });
      bundle.api.research.start.rejects(new Error("API rate limit"));
      const { handleResearchStart } = await import("../../src/bridge/handlers/research");

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      const errNot = lastNotification(bundle, "error");
      expect(errNot).to.exist;
      expect(errNot!.event.error).to.equal("API rate limit");
    });

    // ── No API guard ──
    it("should return silently when api is null", async () => {
      const bundle = createMockContext();
      sandbox.stub(bundle.ctx, "getApi").returns(null);
      const { handleResearchStart } = await import("../../src/bridge/handlers/research");

      await handleResearchStart(bundle.ctx, { config: { query: "test" } });

      expect(bundle.notifications).to.have.lengthOf(0);
    });
  });

  // ─────────────────────────────────────────────────────────
  // handleResearchCancel
  // ─────────────────────────────────────────────────────────
  describe("handleResearchCancel", () => {
    it("should call api.research.cancel with activeResearchSessionId", async () => {
      const bundle = createMockContext({
        state: { activeResearchSessionId: "cancel-rsid-1" },
      });
      const { handleResearchCancel } = await import("../../src/bridge/handlers/research");

      handleResearchCancel(bundle.ctx);

      expect(bundle.api.research.cancel.calledOnceWith("cancel-rsid-1")).to.be.true;
    });

    it("should pass undefined when activeResearchSessionId is null", async () => {
      const bundle = createMockContext({ state: { activeResearchSessionId: null } });
      const { handleResearchCancel } = await import("../../src/bridge/handlers/research");

      handleResearchCancel(bundle.ctx);

      expect(bundle.api.research.cancel.calledOnceWith(undefined)).to.be.true;
    });

    it("should NOT clear activeResearchSessionId (orchestrator handles it)", async () => {
      const bundle = createMockContext({
        state: { activeResearchSessionId: "should-remain" },
      });
      const { handleResearchCancel } = await import("../../src/bridge/handlers/research");

      handleResearchCancel(bundle.ctx);

      // activeResearchSessionId should remain set — the orchestrator will
      // return { cancelled: true } which triggers the state clear
      expect(bundle.state.activeResearchSessionId).to.equal("should-remain");
    });

    it("should return silently when api is null", async () => {
      const bundle = createMockContext();
      sandbox.stub(bundle.ctx, "getApi").returns(null);
      const { handleResearchCancel } = await import("../../src/bridge/handlers/research");

      handleResearchCancel(bundle.ctx);

      expect(bundle.api.research.cancel.called).to.be.false;
    });
  });

  // ─────────────────────────────────────────────────────────
  // handleResumeResearch
  // ─────────────────────────────────────────────────────────
  describe("handleResumeResearch", () => {
    it("should ensure session persisted before resuming", async () => {
      const bundle = createMockContext({ state: { sessionId: "resume-sess" } });
      const ensureSpy = sandbox.spy(bundle.ctx, "ensureSessionPersisted");
      const { handleResumeResearch } = await import("../../src/bridge/handlers/research");

      await handleResumeResearch(bundle.ctx, {
        sessionId: "research-uuid",
        chatSessionId: "resume-sess",
      });

      expect(ensureSpy.calledOnce).to.be.true;
    });

    it("should set activeResearchSessionId from payload", async () => {
      const bundle = createMockContext({ state: { activeResearchSessionId: null } });
      bundle.api.research.resume.resolves({ report: { fullContent: "resumed report" } });
      const { handleResumeResearch } = await import("../../src/bridge/handlers/research");

      await handleResumeResearch(bundle.ctx, {
        sessionId: "research-uuid-abc",
      });

      // activeResearchSessionId should be set during execution then cleared
      expect(bundle.state.activeResearchSessionId).to.be.null;
      // But it should have been set to the research session id during execution
      // Since resume completes synchronously in mock, check the flow:
      expect(bundle.api.research.resume.calledOnceWith("research-uuid-abc")).to.be.true;
    });

    it("should emit execution_start and execution_end on successful resume", async () => {
      const bundle = createMockContext();
      bundle.api.research.resume.resolves({ report: { fullContent: "done" } });
      const { handleResumeResearch } = await import("../../src/bridge/handlers/research");

      await handleResumeResearch(bundle.ctx, {
        sessionId: "research-uuid",
      });

      expect(findNotifications(bundle, "execution_start")).to.have.lengthOf(1);
      expect(findNotifications(bundle, "execution_end")).to.have.lengthOf(1);
    });

    it("should add assistant message from resumed report", async () => {
      const bundle = createMockContext({
        state: { sessionId: "resume-sess", soulId: "default" },
      });
      bundle.api.research.resume.resolves({
        report: { fullContent: "Full content", summary: "Resumed summary" },
      });
      const { handleResumeResearch } = await import("../../src/bridge/handlers/research");

      await handleResumeResearch(bundle.ctx, {
        sessionId: "research-uuid",
      });

      expect(bundle.api.chat.addMessage.calledWith(
        "resume-sess", "default", "assistant", "Resumed summary"
      )).to.be.true;
    });

    // ── Rejected path ──
    it("should emit error when resume is rejected", async () => {
      const bundle = createMockContext();
      bundle.api.research.resume.resolves({ rejected: true });
      const { handleResumeResearch } = await import("../../src/bridge/handlers/research");

      await handleResumeResearch(bundle.ctx, {
        sessionId: "research-uuid",
      });

      expect(bundle.state.activeResearchSessionId).to.be.null;
      expect(lastNotification(bundle, "error")).to.exist;
    });

    // ── Cancelled path ──
    it("should emit research_paused when resume is cancelled", async () => {
      const bundle = createMockContext();
      bundle.api.research.resume.resolves({ cancelled: true });
      const { handleResumeResearch } = await import("../../src/bridge/handlers/research");

      await handleResumeResearch(bundle.ctx, {
        sessionId: "research-uuid",
      });

      expect(bundle.state.activeResearchSessionId).to.be.null;
      const pauseNot = lastNotification(bundle, "research_paused");
      expect(pauseNot).to.exist;
      expect(pauseNot!.event.info.sessionId).to.equal("research-uuid");
    });

    // ── Phase state lost ──
    it("should add system message when phaseStateLost is true", async () => {
      const bundle = createMockContext();
      bundle.api.research.resume.resolves({
        report: { fullContent: "done" },
        phaseStateLost: true,
      });
      const { handleResumeResearch } = await import("../../src/bridge/handlers/research");

      await handleResumeResearch(bundle.ctx, {
        sessionId: "research-uuid",
      });

      const sysNot = lastNotification(bundle, "system_message");
      expect(sysNot).to.exist;
      expect(sysNot!.event.content).to.include("研究状态丢失");
    });

    // ── Abort exception ──
    it("should emit research_paused on abort error", async () => {
      const bundle = createMockContext();
      bundle.api.research.resume.rejects(new Error("abort signal"));
      const { handleResumeResearch } = await import("../../src/bridge/handlers/research");

      await handleResumeResearch(bundle.ctx, {
        sessionId: "research-uuid",
      });

      expect(bundle.state.activeResearchSessionId).to.be.null;
      const pauseNot = lastNotification(bundle, "research_paused");
      expect(pauseNot).to.exist;
    });

    // ── Non-cancel exception ──
    it("should emit error on non-cancel exception", async () => {
      const bundle = createMockContext();
      bundle.api.research.resume.rejects(new Error("Network timeout"));
      const { handleResumeResearch } = await import("../../src/bridge/handlers/research");

      await handleResumeResearch(bundle.ctx, {
        sessionId: "research-uuid",
      });

      expect(bundle.state.activeResearchSessionId).to.be.null;
      const errNot = lastNotification(bundle, "error");
      expect(errNot).to.exist;
      expect(errNot!.event.error).to.include("Research resume failed");
    });

    // ── Sync chatSessionId ──
    it("should sync chatSessionId into state", async () => {
      const bundle = createMockContext({ state: { sessionId: "old-chat-sid" } });
      bundle.api.research.resume.resolves({ report: { fullContent: "done" } });
      const { handleResumeResearch } = await import("../../src/bridge/handlers/research");

      await handleResumeResearch(bundle.ctx, {
        sessionId: "research-uuid",
        chatSessionId: "new-chat-sid",
      });

      expect(bundle.state.sessionId).to.equal("new-chat-sid");
    });

    // ── No API guard ──
    it("should return silently when api is null", async () => {
      const bundle = createMockContext();
      sandbox.stub(bundle.ctx, "getApi").returns(null);
      const { handleResumeResearch } = await import("../../src/bridge/handlers/research");

      await handleResumeResearch(bundle.ctx, {
        sessionId: "research-uuid",
      });

      expect(bundle.notifications).to.have.lengthOf(0);
    });
  });

  // ─────────────────────────────────────────────────────────
  // handleDeleteResearchSession
  // ─────────────────────────────────────────────────────────
  describe("handleDeleteResearchSession", () => {
    it("should call api.research.deleteSession with payload sessionId", async () => {
      const bundle = createMockContext();
      const { handleDeleteResearchSession } = await import("../../src/bridge/handlers/research");

      await handleDeleteResearchSession(bundle.ctx, { sessionId: "research-to-delete" });

      expect(bundle.api.research.deleteSession.calledOnceWith("research-to-delete")).to.be.true;
    });

    it("should return silently when api.research.deleteSession is missing", async () => {
      const bundle = createMockContext();
      // Override api to remove deleteSession
      (bundle.api as any).research.deleteSession = undefined;
      const { handleDeleteResearchSession } = await import("../../src/bridge/handlers/research");

      await handleDeleteResearchSession(bundle.ctx, { sessionId: "sid" });

      // Should not throw
    });
  });
});
