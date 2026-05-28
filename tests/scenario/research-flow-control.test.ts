/**
 * Research Flow Control — scenario tests.
 *
 * Tests research lifecycle: start, cancel, resume, action, delete.
 * Validates handler → API interaction and notification sequence.
 */

import { expect } from "chai";
import sinon from "sinon";
import { createMockContext, findNotifications, lastNotification, type MockContextBundle } from "../helpers/mockBridgeContext";

let handleResearchStart: any;
let handleResearchCancel: any;
let handleResearchAction: any;
let handleResumeResearch: any;
let handleDeleteResearchSession: any;

describe("Scenario: Research Flow Control", () => {
  let bundle: MockContextBundle;
  let stubs: sinon.SinonStub[] = [];

  before(async () => {
    const mod = await import("../../src/bridge/handlers/research");
    handleResearchStart = mod.handleResearchStart;
    handleResearchCancel = mod.handleResearchCancel;
    handleResearchAction = mod.handleResearchAction;
    handleResumeResearch = mod.handleResumeResearch;
    handleDeleteResearchSession = mod.handleDeleteResearchSession;
  });

  beforeEach(() => {
    bundle = createMockContext();
    stubs = [];
  });

  afterEach(() => {
    stubs.forEach((s) => s.restore());
  });

  // ── handleResearchStart ──

  describe("handleResearchStart", () => {
    it("should start research and save report as assistant message", async () => {
      bundle.api.research.start.resolves({
        report: { fullContent: "Full research report content", summary: "Summary" },
      });

      await handleResearchStart(bundle.ctx, { config: { query: "test" }, sessionId: "test-session-1" });

      // execution_start should fire first
      const starts = findNotifications(bundle, "execution_start");
      expect(starts).to.have.length(1);

      // Research result saved as assistant message
      expect(bundle.api.chat.addMessage.called).to.be.true;
      const addMsgCall = bundle.api.chat.addMessage.getCalls().find((c: any) => c.args[2] === "assistant");
      expect(addMsgCall).to.exist;

      // execution_end should fire
      const ends = findNotifications(bundle, "execution_end");
      expect(ends).to.have.length(1);

      // activeResearchSessionId cleared
      expect(bundle.state.activeResearchSessionId).to.be.null;
    });

    it("should emit research_paused when result is paused", async () => {
      bundle.api.research.start.resolves({
        paused: true,
        sessionId: "research-456",
      });

      await handleResearchStart(bundle.ctx, { config: {}, sessionId: "test-session-1" });

      const paused = findNotifications(bundle, "research_paused");
      expect(paused).to.have.length(1);
      expect(paused[0].event.info.sessionId).to.equal("research-456");
      expect(bundle.state.activeResearchSessionId).to.be.null;
    });

    it("should emit research_paused when result is cancelled", async () => {
      bundle.api.research.start.resolves({
        cancelled: true,
        sessionId: "research-789",
      });

      await handleResearchStart(bundle.ctx, { config: {}, sessionId: "test-session-1" });

      const paused = findNotifications(bundle, "research_paused");
      expect(paused).to.have.length(1);
    });

    it("should add system message when phaseStateLost", async () => {
      bundle.api.research.start.resolves({
        report: { fullContent: "partial" },
        phaseStateLost: true,
      });

      await handleResearchStart(bundle.ctx, { config: {}, sessionId: "test-session-1" });

      // addSystemMessage should have been called
      const sysCalls = bundle.api.chat.addMessage.getCalls().filter((c: any) => c.args[2] === "system");
      expect(sysCalls.length).to.be.greaterThan(0);
    });

    it("should handle abort error gracefully", async () => {
      bundle.api.research.start.rejects(new Error("User abort requested"));

      bundle.state.activeResearchSessionId = "rs-1";

      await handleResearchStart(bundle.ctx, { config: {}, sessionId: "test-session-1" });

      // Should emit research_paused since activeResearchSessionId was set
      const paused = findNotifications(bundle, "research_paused");
      expect(paused).to.have.length(1);
      expect(bundle.state.activeResearchSessionId).to.be.null;
    });

    it("should emit error notification for real errors", async () => {
      bundle.api.research.start.rejects(new Error("Network timeout"));

      await handleResearchStart(bundle.ctx, { config: {}, sessionId: "test-session-1" });

      const errors = findNotifications(bundle, "error");
      expect(errors).to.have.length(1);
      expect(errors[0].event.error).to.include("Network timeout");
    });

    it("should set activeResearchSessionId from progress callback", async () => {
      bundle.api.research.start.callsFake(async (_config: any, onProgress: any) => {
        onProgress({ sessionId: "dynamic-rs-1" });
        return { report: { fullContent: "done" } };
      });

      await handleResearchStart(bundle.ctx, { config: {}, sessionId: "test-session-1" });

      // During execution, activeResearchSessionId was set
      // After completion, it should be cleared
      expect(bundle.state.activeResearchSessionId).to.be.null;

      const progress = findNotifications(bundle, "research_progress");
      expect(progress).to.have.length(1);
    });

    it("should sync sessionId from payload", async () => {
      bundle.api.research.start.resolves({ report: { fullContent: "done" } });

      await handleResearchStart(bundle.ctx, { config: {}, sessionId: "different-session" });

      expect(bundle.state.sessionId).to.equal("different-session");
    });
  });

  // ── handleResearchCancel ──

  describe("handleResearchCancel", () => {
    it("should call research.cancel with active research session ID", () => {
      bundle.state.activeResearchSessionId = "rs-active";

      handleResearchCancel(bundle.ctx);

      expect(bundle.api.research.cancel.calledWith("rs-active")).to.be.true;
    });

    it("should call research.cancel with undefined when no active session", () => {
      bundle.state.activeResearchSessionId = null;

      handleResearchCancel(bundle.ctx);

      expect(bundle.api.research.cancel.calledWith(undefined)).to.be.true;
    });

    it("should NOT clear activeResearchSessionId (orchestrator handles it)", () => {
      bundle.state.activeResearchSessionId = "rs-keep";

      handleResearchCancel(bundle.ctx);

      expect(bundle.state.activeResearchSessionId).to.equal("rs-keep");
    });
  });

  // ── handleResearchAction ──

  describe("handleResearchAction", () => {
    it("should forward action to UI via notification", () => {
      handleResearchAction(bundle.ctx, { action: "edit", sectionIndex: 0 });

      const actions = findNotifications(bundle, "research_action");
      expect(actions).to.have.length(1);
      expect(actions[0].event.info.action).to.equal("edit");
      expect(actions[0].event.info.sectionIndex).to.equal(0);
    });
  });

  // ── handleResumeResearch ──

  describe("handleResumeResearch", () => {
    it("should resume research and save report", async () => {
      bundle.api.research.resume.resolves({
        report: { fullContent: "Resumed report", summary: "Summary" },
      });

      await handleResumeResearch(bundle.ctx, {
        sessionId: "research-1",
        chatSessionId: "test-session-1",
      });

      // execution_start and execution_end
      expect(findNotifications(bundle, "execution_start")).to.have.length(1);
      expect(findNotifications(bundle, "execution_end")).to.have.length(1);

      // activeResearchSessionId cleared
      expect(bundle.state.activeResearchSessionId).to.be.null;
    });

    it("should handle cancelled resume", async () => {
      bundle.api.research.resume.resolves({ cancelled: true });

      await handleResumeResearch(bundle.ctx, {
        sessionId: "research-1",
        chatSessionId: "test-session-1",
      });

      const paused = findNotifications(bundle, "research_paused");
      expect(paused).to.have.length(1);
    });

    it("should handle abort error on resume", async () => {
      bundle.api.research.resume.rejects(new Error("abort by user"));

      await handleResumeResearch(bundle.ctx, {
        sessionId: "research-1",
        chatSessionId: "test-session-1",
      });

      const paused = findNotifications(bundle, "research_paused");
      expect(paused).to.have.length(1);
    });
  });

  // ── handleDeleteResearchSession ──

  describe("handleDeleteResearchSession", () => {
    it("should delete research session via API", async () => {
      await handleDeleteResearchSession(bundle.ctx, { sessionId: "rs-1" });

      expect(bundle.api.research.deleteSession.calledWith("rs-1")).to.be.true;
    });

    it("should do nothing when deleteSession is not available", async () => {
      const ctx = bundle.ctx;
      const origApi = ctx.getApi();
      origApi.research.deleteSession = undefined;

      await handleDeleteResearchSession(ctx, { sessionId: "rs-1" });
      // No error thrown
    });
  });
});
