/**
 * Agent Approval & Control Flow — scenario tests.
 *
 * Tests the complete approval/continuation/steering/cancel lifecycle:
 * - handleApproval resolves pending approval via AgentEngine
 * - handleContinuation resolves pending continuation
 * - handleCancelExecution clears all state and notifies UI
 * - handleSteeringMessage queues user input for mid-execution injection
 * - requestSteering dequeues in FIFO order
 * - buildTimeline interleaves thinking steps with tool actions
 */

import { expect } from "chai";
import sinon from "sinon";
import { createMockContext, findNotifications, type MockContextBundle } from "../helpers/mockBridgeContext";

// Top-level imports (ESM caches these)
let AgentEngine: any;
let handleApproval: any;
let handleContinuation: any;
let handleCancelExecution: any;
let requestSteering: any;
let handleSteeringMessage: any;
let buildTimeline: any;

describe("Scenario: Agent Approval Control Flow", () => {
  let bundle: MockContextBundle;
  let clock: sinon.SinonFakeTimers;
  let stubs: sinon.SinonStub[] = [];

  before(async () => {
    const approvalMod = await import("../../src/bridge/handlers/approval");
    handleApproval = approvalMod.handleApproval;
    handleContinuation = approvalMod.handleContinuation;
    handleCancelExecution = approvalMod.handleCancelExecution;

    const sendMod = await import("../../src/bridge/handlers/sendMessage");
    requestSteering = sendMod.requestSteering;
    handleSteeringMessage = sendMod.handleSteeringMessage;
    buildTimeline = sendMod.buildTimeline;

    AgentEngine = (await import("../../src/core/agent/AgentEngine")).default;
  });

  beforeEach(() => {
    bundle = createMockContext();
    clock = sinon.useFakeTimers();
    stubs = [];
  });

  afterEach(() => {
    clock.restore();
    stubs.forEach((s) => s.restore());
  });

  function stubAgentEngine(methods: Record<string, any>) {
    for (const [method, impl] of Object.entries(methods)) {
      const s = sinon.stub(AgentEngine, method as any).callsFake(impl);
      stubs.push(s);
    }
  }

  // ── handleApproval ──

  describe("handleApproval", () => {
    it("should resolve approval via AgentEngine and notify UI", async () => {
      stubAgentEngine({ resolveApproval: () => {} });

      await handleApproval(bundle.ctx, {
        approvalId: "appr-1",
        decision: "allow_once",
      });

      expect(AgentEngine.resolveApproval.calledWith("appr-1", "allow_once")).to.be.true;

      const resolved = findNotifications(bundle, "approval_resolved");
      expect(resolved).to.have.length(1);
      expect(resolved[0].event.sessionId).to.equal("test-session-1");
    });

    it("should default decision to allow_once when not provided", async () => {
      stubAgentEngine({ resolveApproval: () => {} });

      await handleApproval(bundle.ctx, { approvalId: "appr-2" });

      expect(AgentEngine.resolveApproval.calledWith("appr-2", "allow_once")).to.be.true;
    });
  });

  // ── handleContinuation ──

  describe("handleContinuation", () => {
    it("should resolve continuation with true", async () => {
      stubAgentEngine({ resolveContinuation: () => {} });

      await handleContinuation(bundle.ctx, {
        continuationId: "cont-1",
        shouldContinue: true,
      });

      expect(AgentEngine.resolveContinuation.calledWith("cont-1", true)).to.be.true;

      const resolved = findNotifications(bundle, "continuation_resolved");
      expect(resolved).to.have.length(1);
    });

    it("should coerce shouldContinue to boolean", async () => {
      stubAgentEngine({ resolveContinuation: () => {} });

      await handleContinuation(bundle.ctx, {
        continuationId: "cont-2",
        shouldContinue: 0,
      });

      expect(AgentEngine.resolveContinuation.calledWith("cont-2", false)).to.be.true;
    });
  });

  // ── handleCancelExecution ──

  describe("handleCancelExecution", () => {
    it("should cancel stream, clear pending, clear steering queue, and notify UI", () => {
      bundle.state.steeringQueue = ["pending-steer-1", "pending-steer-2"];
      stubAgentEngine({
        cancelStream: () => {},
        clearAllPending: () => {},
        getState: () => ({ status: "idle" }),
      });

      handleCancelExecution(bundle.ctx);

      expect(AgentEngine.cancelStream.calledOnce).to.be.true;
      expect(AgentEngine.clearAllPending.calledOnce).to.be.true;
      expect(bundle.state.steeringQueue).to.deep.equal([]);

      expect(findNotifications(bundle, "approval_resolved")).to.have.length(1);
      expect(findNotifications(bundle, "continuation_resolved")).to.have.length(1);
    });

    it("should NOT fire execution_end safety net when agent becomes idle within 3s", () => {
      stubAgentEngine({
        cancelStream: () => {},
        clearAllPending: () => {},
        getState: () => ({ status: "idle" }),
      });

      handleCancelExecution(bundle.ctx);
      clock.tick(3100);

      expect(findNotifications(bundle, "execution_end")).to.have.length(0);
    });

    it("should fire execution_end safety net when agent is still not idle after 3s", () => {
      stubAgentEngine({
        cancelStream: () => {},
        clearAllPending: () => {},
        getState: () => ({ status: "executing" }),
      });

      handleCancelExecution(bundle.ctx);
      clock.tick(3100);

      const ends = findNotifications(bundle, "execution_end");
      expect(ends).to.have.length(1);
      expect(ends[0].event.sessionId).to.equal("test-session-1");
    });

    it("should fire research_paused instead of execution_end when activeResearchSessionId is set", () => {
      bundle.state.activeResearchSessionId = "research-123";
      stubAgentEngine({
        cancelStream: () => {},
        clearAllPending: () => {},
        getState: () => ({ status: "executing" }),
      });

      handleCancelExecution(bundle.ctx);
      clock.tick(3100);

      const paused = findNotifications(bundle, "research_paused");
      expect(paused).to.have.length(1);
      expect(paused[0].event.info.sessionId).to.equal("research-123");
      expect(bundle.state.activeResearchSessionId).to.be.null;
      expect(findNotifications(bundle, "execution_end")).to.have.length(0);
    });
  });

  // ── requestSteering ──

  describe("requestSteering", () => {
    it("should return null when steering queue is empty", () => {
      expect(requestSteering(bundle.ctx)).to.be.null;
    });

    it("should dequeue first item from steering queue (FIFO)", () => {
      bundle.state.steeringQueue = ["first", "second", "third"];

      expect(requestSteering(bundle.ctx)).to.equal("first");
      expect(bundle.state.steeringQueue).to.deep.equal(["second", "third"]);
    });

    it("should handle sequential dequeues", () => {
      bundle.state.steeringQueue = ["a", "b"];

      expect(requestSteering(bundle.ctx)).to.equal("a");
      expect(requestSteering(bundle.ctx)).to.equal("b");
      expect(requestSteering(bundle.ctx)).to.be.null;
    });
  });

  // ── handleSteeringMessage ──

  describe("handleSteeringMessage", () => {
    it("should ignore empty content", async () => {
      await handleSteeringMessage(bundle.ctx, { content: "   ", sessionId: "test-session-1" });

      expect(bundle.api.chat.addMessage.called).to.be.false;
      expect(bundle.state.steeringQueue).to.deep.equal([]);
    });

    it("should save user message to DB and enqueue in steering queue", async () => {
      await handleSteeringMessage(bundle.ctx, { content: "change approach", sessionId: "test-session-1" });

      expect(bundle.api.chat.addMessage.calledOnce).to.be.true;
      expect(bundle.api.chat.addMessage.firstCall.args[2]).to.equal("user");
      expect(bundle.api.chat.addMessage.firstCall.args[3]).to.equal("change approach");
      expect(bundle.state.steeringQueue).to.deep.equal(["change approach"]);

      expect(findNotifications(bundle, "user_message_added")).to.have.length(1);
    });

    it("should enqueue multiple steering messages in order", async () => {
      await handleSteeringMessage(bundle.ctx, { content: "first steer", sessionId: "test-session-1" });
      await handleSteeringMessage(bundle.ctx, { content: "second steer", sessionId: "test-session-1" });

      expect(bundle.state.steeringQueue).to.deep.equal(["first steer", "second steer"]);
    });

    it("should sync sessionId from payload", async () => {
      await handleSteeringMessage(bundle.ctx, { content: "steer", sessionId: "other-session" });

      expect(bundle.state.sessionId).to.equal("other-session");
    });
  });

  // ── buildTimeline ──

  describe("buildTimeline", () => {
    it("should interleave thinking steps with tool actions by iteration", () => {
      const actions = [
        { iteration: 1, toolCallId: "tc1", toolName: "search", arguments: {}, result: "found", success: true },
        { iteration: 1, toolCallId: "tc2", toolName: "getItem", arguments: {}, result: "item", success: true },
        { iteration: 2, toolCallId: "tc3", toolName: "createNote", arguments: {}, result: "created", success: true },
      ];
      const thinkingSteps = ["thinking step 1", "thinking step 2"];

      const timeline = buildTimeline(actions, thinkingSteps);

      expect(timeline[0]).to.deep.equal({ type: "thinking", content: "thinking step 1" });
      expect(timeline[1].type).to.equal("tool");
      expect(timeline[1].name).to.equal("search");
      expect(timeline[2].type).to.equal("tool");
      expect(timeline[2].name).to.equal("getItem");
      expect(timeline[3]).to.deep.equal({ type: "thinking", content: "thinking step 2" });
      expect(timeline[4].type).to.equal("tool");
      expect(timeline[4].name).to.equal("createNote");
    });

    it("should handle empty inputs", () => {
      expect(buildTimeline([], [])).to.deep.equal([]);
      expect(buildTimeline([], ["think 1"])).to.deep.equal([{ type: "thinking", content: "think 1" }]);
      expect(buildTimeline([{ iteration: 1, toolCallId: "tc1", toolName: "t", arguments: {}, result: "r", success: true }], [])).to.have.length(1);
    });

    it("should sort iterations numerically", () => {
      const actions = [
        { iteration: 3, toolCallId: "tc3", toolName: "c", arguments: {}, result: "r", success: true },
        { iteration: 1, toolCallId: "tc1", toolName: "a", arguments: {}, result: "r", success: true },
        { iteration: 2, toolCallId: "tc2", toolName: "b", arguments: {}, result: "r", success: true },
      ];
      const timeline = buildTimeline(actions, ["t1", "t2", "t3"]);

      expect(timeline[1].name).to.equal("a");
      expect(timeline[3].name).to.equal("b");
      expect(timeline[5].name).to.equal("c");
    });
  });
});
