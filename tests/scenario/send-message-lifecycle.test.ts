/**
 * Send Message Lifecycle — scenario tests.
 *
 * Tests the core message sending flow:
 * - Pure functions: buildTimeline (covered in approval test), requestApproval, requestContinuation
 * - executeAgent: wires up callbacks correctly
 * - handleSendMessage: session sync, user message save, agent execution, result save, error handling
 * - handleRegenerateMessage: history truncation and re-execution
 * - handleSteeringMessage: queue management (covered in approval test)
 */

import { expect } from "chai";
import sinon from "sinon";
import { createMockContext, findNotifications, type MockContextBundle } from "../helpers/mockBridgeContext";

let handleSendMessage: any;
let handleRegenerateMessage: any;
let executeAgent: any;
let requestApproval: any;
let requestContinuation: any;
let agentEngine: any;
let PermissionManager: any;
let agentRouter: any;

describe("Scenario: Send Message Lifecycle", () => {
  let bundle: MockContextBundle;
  let sandbox: sinon.SinonSandbox;

  before(async () => {
    const mod = await import("../../src/bridge/handlers/sendMessage");
    handleSendMessage = mod.handleSendMessage;
    handleRegenerateMessage = mod.handleRegenerateMessage;
    executeAgent = mod.executeAgent;
    requestApproval = mod.requestApproval;
    requestContinuation = mod.requestContinuation;

    agentEngine = (await import("../../src/core/agent/AgentEngine")).default;
    PermissionManager = (await import("../../src/core/security/PermissionManager")).default;
    agentRouter = (await import("../../src/core/routing/AgentRouter")).default;
  });

  beforeEach(() => {
    bundle = createMockContext();
    sandbox = sinon.createSandbox();
  });

  afterEach(() => {
    sandbox.restore();
  });

  // ── requestApproval / requestContinuation ──

  describe("requestApproval", () => {
    it("should send approval_request notification with correct fields", () => {
      requestApproval(bundle.ctx, "searchItems", "search for 'ML'", "appr-1", "sid-1");

      const reqs = findNotifications(bundle, "approval_request");
      expect(reqs).to.have.length(1);
      expect(reqs[0].event).to.deep.include({
        sessionId: "sid-1",
        approvalId: "appr-1",
        skillId: "searchItems",
        argsSummary: "search for 'ML'",
      });
    });
  });

  describe("requestContinuation", () => {
    it("should send continuation_request notification", () => {
      requestContinuation(bundle.ctx, 5, "cont-1", "sid-1");

      const reqs = findNotifications(bundle, "continuation_request");
      expect(reqs).to.have.length(1);
      expect(reqs[0].event).to.deep.include({
        sessionId: "sid-1",
        continuationId: "cont-1",
        iterations: 5,
      });
    });
  });

  // ── executeAgent ──

  describe("executeAgent", () => {
    it("should call api.agent.execute with correct parameters", async () => {
      const result = await executeAgent(
        bundle.ctx, "sid-1", "hello",
        [{ role: "user", content: "hi" }],
        { itemId: 123 },
        [{ type: "image_url", dataUrl: "data:image/png;base64,abc" }],
        "Be concise",
        ["searchItems"],
        ["getItem"],
        ["deleteItem"],
        "academic",
        0.5,
      );

      expect(bundle.api.agent.execute.calledOnce).to.be.true;
      const call = bundle.api.agent.execute.firstCall.args[0];
      expect(call.message).to.equal("hello");
      expect(call.soulId).to.equal("academic");
      expect(call.context).to.deep.equal({ sessionId: "sid-1", itemId: 123 });
      expect(call.images).to.have.length(1);
      expect(call.allowedTools).to.deep.equal(["searchItems"]);
      expect(call.agentAutoApprove).to.deep.equal(["getItem"]);
      expect(call.agentAlwaysConfirm).to.deep.equal(["deleteItem"]);
      expect(call.agentTemperature).to.equal(0.5);
    });

    it("should use state soulId when routedSoulId not provided", async () => {
      await executeAgent(bundle.ctx, "sid-1", "test", []);

      const call = bundle.api.agent.execute.firstCall.args[0];
      expect(call.soulId).to.equal("default");
    });

    it("should wire onToolApproval callback", async () => {
      await executeAgent(bundle.ctx, "sid-1", "test", []);

      const call = bundle.api.agent.execute.firstCall.args[0];
      call.onToolApproval("search", "search query", "appr-1");

      const reqs = findNotifications(bundle, "approval_request");
      expect(reqs).to.have.length(1);
    });

    it("should wire onStream callback", async () => {
      await executeAgent(bundle.ctx, "sid-1", "test", []);

      const call = bundle.api.agent.execute.firstCall.args[0];
      call.onStream({ type: "content_delta", token: "hello" });

      const streams = bundle.notifications.filter((n) => n.channel === "stream");
      expect(streams).to.have.length(1);
    });

    it("should return null when API unavailable", async () => {
      const emptyCtx = { ...bundle.ctx, getApi: () => null };
      const result = await executeAgent(emptyCtx, "sid-1", "test", []);
      expect(result).to.be.null;
    });
  });

  // ── handleSendMessage ──

  describe("handleSendMessage", () => {

    it("should save user message, execute agent, save response, and notify lifecycle", async () => {
      sandbox.stub(agentEngine, "getState").returns({ status: "idle" });
      sandbox.stub(agentRouter, "getAgent").returns(null);
      sandbox.stub(PermissionManager, "setAgentPermissions").returns(undefined);
      sandbox.stub(PermissionManager, "clearAgentPermissions").returns(undefined);
      sandbox.stub(PermissionManager, "clearSessionCache").returns(undefined);

      await handleSendMessage(bundle.ctx, {
        content: "What is machine learning?",
        sessionId: "test-session-1",
      });

      // User message saved
      expect(bundle.api.chat.addMessage.getCalls().some((c: any) => c.args[2] === "user")).to.be.true;

      // execution_start and execution_end
      expect(findNotifications(bundle, "execution_start")).to.have.length(1);
      expect(findNotifications(bundle, "execution_end")).to.have.length(1);

      // Assistant message saved
      expect(bundle.api.chat.addMessage.getCalls().some((c: any) => c.args[2] === "assistant")).to.be.true;
    });

    it("should reject when agent is busy but still save user message", async () => {
      sandbox.stub(agentEngine, "getState").returns({ status: "executing" });
      sandbox.stub(agentRouter, "getAgent").returns(null);

      await handleSendMessage(bundle.ctx, {
        content: "Another message while busy",
        sessionId: "test-session-1",
      });

      // User message still saved
      expect(bundle.api.chat.addMessage.getCalls().some((c: any) => c.args[2] === "user")).to.be.true;

      // Error notification about busy
      const errors = findNotifications(bundle, "error");
      expect(errors.some((e) => e.event.error.includes("busy"))).to.be.true;

      // No execution started
      expect(findNotifications(bundle, "execution_start")).to.have.length(0);
    });

    it("should handle agent execution error gracefully", async () => {
      sandbox.stub(agentEngine, "getState").returns({ status: "idle" });
      sandbox.stub(PermissionManager, "setAgentPermissions").returns(undefined);
      sandbox.stub(PermissionManager, "clearAgentPermissions").returns(undefined);
      sandbox.stub(PermissionManager, "clearSessionCache").returns(undefined);
      bundle.api.agent.execute.rejects(new Error("API rate limit exceeded"));
      sandbox.stub(agentRouter, "getAgent").returns(null);

      await handleSendMessage(bundle.ctx, {
        content: "test",
        sessionId: "test-session-1",
      });

      // Error notification
      const errors = findNotifications(bundle, "error");
      expect(errors.some((e) => e.event.error.includes("rate limit"))).to.be.true;

      // Error message saved to DB
      expect(bundle.api.chat.addMessage.getCalls().some((c: any) => c.args[2] === "error")).to.be.true;
    });

    it("should handle abort/cancel as execution_end", async () => {
      sandbox.stub(agentEngine, "getState").returns({ status: "idle" });
      sandbox.stub(PermissionManager, "setAgentPermissions").returns(undefined);
      sandbox.stub(PermissionManager, "clearAgentPermissions").returns(undefined);
      sandbox.stub(PermissionManager, "clearSessionCache").returns(undefined);
      bundle.api.agent.execute.rejects(new Error("User abort"));
      sandbox.stub(agentRouter, "getAgent").returns(null);

      await handleSendMessage(bundle.ctx, {
        content: "test",
        sessionId: "test-session-1",
      });

      expect(findNotifications(bundle, "execution_end")).to.have.length(1);
      expect(findNotifications(bundle, "error")).to.have.length(0);
    });

    it("should apply agent config from agentRouter when agentId provided", async () => {
      sandbox.stub(agentEngine, "getState").returns({ status: "idle" });
      sandbox.stub(PermissionManager, "setAgentPermissions").returns(undefined);
      sandbox.stub(PermissionManager, "clearAgentPermissions").returns(undefined);
      sandbox.stub(PermissionManager, "clearSessionCache").returns(undefined);
      sandbox.stub(agentRouter, "getAgent").returns({
        skills: ["searchItems", "getItem"],
        permissions: { autoApprove: ["searchItems"], alwaysConfirm: ["deleteItem"] },
        soulId: "academic",
        temperature: 0.7,
      });

      await handleSendMessage(bundle.ctx, {
        content: "search for papers",
        sessionId: "test-session-1",
        agentId: "research-agent",
      });

      const call = bundle.api.agent.execute.firstCall.args[0];
      expect(call.allowedTools).to.deep.equal(["searchItems", "getItem"]);
      expect(call.agentAutoApprove).to.deep.equal(["searchItems"]);
      expect(call.agentAlwaysConfirm).to.deep.equal(["deleteItem"]);
      expect(call.soulId).to.equal("academic");
      expect(call.agentTemperature).to.equal(0.7);
    });

    it("should clear agent permissions in finally block", async () => {
      sandbox.stub(agentEngine, "getState").returns({ status: "idle" });
      sandbox.stub(PermissionManager, "setAgentPermissions").returns(undefined);
      sandbox.stub(PermissionManager, "clearAgentPermissions").returns(undefined);
      sandbox.stub(PermissionManager, "clearSessionCache").returns(undefined);
      bundle.api.agent.execute.rejects(new Error("fail"));
      sandbox.stub(agentRouter, "getAgent").returns(null);

      await handleSendMessage(bundle.ctx, {
        content: "test",
        sessionId: "test-session-1",
      });

      expect(PermissionManager.clearAgentPermissions.called).to.be.true;
    });
  });

  // ── handleRegenerateMessage ──

  describe("handleRegenerateMessage", () => {

    it("should find user message, truncate history, and re-execute", async () => {
      sandbox.stub(agentEngine, "getState").returns({ status: "idle" });
      sandbox.stub(PermissionManager, "clearAgentPermissions").returns(undefined);
      sandbox.stub(PermissionManager, "clearSessionCache").returns(undefined);
      sandbox.stub(agentRouter, "getAgent").returns(null);
      bundle.api.chat.getMessages.resolves([
        { id: "m1", role: "user", content: "original question" },
        { id: "m2", role: "assistant", content: "old answer" },
      ]);

      await handleRegenerateMessage(bundle.ctx, {
        messageId: "m2",
        sessionId: "test-session-1",
      });

      // execution started
      expect(findNotifications(bundle, "execution_start")).to.have.length(1);

      // Agent executed with original question
      const call = bundle.api.agent.execute.firstCall.args[0];
      expect(call.message).to.equal("original question");
    });

    it("should return early when messageId not found", async () => {
      sandbox.stub(agentEngine, "getState").returns({ status: "idle" });
      sandbox.stub(PermissionManager, "clearAgentPermissions").returns(undefined);
      sandbox.stub(PermissionManager, "clearSessionCache").returns(undefined);
      sandbox.stub(agentRouter, "getAgent").returns(null);
      bundle.api.chat.getMessages.resolves([
        { id: "m1", role: "user", content: "question" },
      ]);

      await handleRegenerateMessage(bundle.ctx, {
        messageId: "non-existent",
        sessionId: "test-session-1",
      });

      // No execution started
      expect(findNotifications(bundle, "execution_start")).to.have.length(0);
    });

    it("should return early when no user message found before target", async () => {
      sandbox.stub(agentEngine, "getState").returns({ status: "idle" });
      sandbox.stub(PermissionManager, "clearAgentPermissions").returns(undefined);
      sandbox.stub(PermissionManager, "clearSessionCache").returns(undefined);
      sandbox.stub(agentRouter, "getAgent").returns(null);
      bundle.api.chat.getMessages.resolves([
        { id: "m1", role: "system", content: "welcome" },
        { id: "m2", role: "assistant", content: "answer" },
      ]);

      await handleRegenerateMessage(bundle.ctx, {
        messageId: "m2",
        sessionId: "test-session-1",
      });

      expect(findNotifications(bundle, "execution_start")).to.have.length(0);
    });

    it("should sync sessionId from payload", async () => {
      sandbox.stub(agentEngine, "getState").returns({ status: "idle" });
      sandbox.stub(PermissionManager, "clearAgentPermissions").returns(undefined);
      sandbox.stub(PermissionManager, "clearSessionCache").returns(undefined);
      sandbox.stub(agentRouter, "getAgent").returns(null);
      bundle.api.chat.getMessages.resolves([
        { id: "m1", role: "user", content: "q" },
        { id: "m2", role: "assistant", content: "a" },
      ]);

      await handleRegenerateMessage(bundle.ctx, {
        messageId: "m2",
        sessionId: "different-session",
      });

      expect(bundle.state.sessionId).to.equal("different-session");
    });
  });
});
