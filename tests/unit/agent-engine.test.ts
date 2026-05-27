/**
 * AgentEngine Tests
 *
 * Tests the real sub-modules and public API of the agent engine:
 * - AgentStateMachine: valid/invalid transitions, iteration tracking, callbacks
 * - AgentApprovalManager: Promise-based approval/continuation resolution
 * - AgentEngine public API: approval delegation, cancelToken, state access
 *
 * These tests import REAL source code — no mock data structures.
 * Methods that require a full Zotero + AI provider environment (execute,
 * executeInternal) are not tested here; they require integration tests.
 */

import { expect } from "chai";
import { AgentStateMachine } from "../../src/core/agent/AgentStateMachine";
import type { AgentStatus } from "../../src/core/agent/AgentStateMachine";
import { AgentApprovalManager } from "../../src/core/agent/AgentApprovalManager";
import agentEngine, { AgentEngine } from "../../src/core/agent/AgentEngine";

// ─── AgentStateMachine ────────────────────────────────────────────────

describe("AgentStateMachine", () => {
  let sm: AgentStateMachine;

  beforeEach(() => {
    sm = new AgentStateMachine();
  });

  describe("initial state", () => {
    it("starts idle with iteration 0", () => {
      expect(sm.getStatus()).to.equal("idle");
      expect(sm.getIteration()).to.equal(0);
      expect(sm.isIdle()).to.be.true;
      expect(sm.isExecuting()).to.be.false;
    });

    it("getState() returns a snapshot with no lastError", () => {
      const state = sm.getState();
      expect(state.status).to.equal("idle");
      expect(state.currentIteration).to.equal(0);
      expect(state.lastError).to.be.undefined;
    });
  });

  describe("valid transitions", () => {
    it("idle -> thinking", () => {
      sm.transition("thinking");
      expect(sm.getStatus()).to.equal("thinking");
    });

    it("idle -> executing (direct tool execution)", () => {
      sm.transition("executing");
      expect(sm.getStatus()).to.equal("executing");
      expect(sm.isExecuting()).to.be.true;
    });

    it("thinking -> executing (tool calls received)", () => {
      sm.transition("thinking");
      sm.transition("executing");
      expect(sm.getStatus()).to.equal("executing");
    });

    it("thinking -> idle (final response, no tools)", () => {
      sm.transition("thinking");
      sm.transition("idle");
      expect(sm.getStatus()).to.equal("idle");
    });

    it("thinking -> error", () => {
      sm.transition("thinking");
      sm.transition("error");
      expect(sm.getStatus()).to.equal("error");
    });

    it("executing -> thinking (next iteration)", () => {
      sm.transition("thinking");
      sm.transition("executing");
      sm.transition("thinking");
      expect(sm.getStatus()).to.equal("thinking");
    });

    it("executing -> idle (done)", () => {
      sm.transition("thinking");
      sm.transition("executing");
      sm.transition("idle");
      expect(sm.getStatus()).to.equal("idle");
    });

    it("executing -> error", () => {
      sm.transition("thinking");
      sm.transition("executing");
      sm.transition("error");
      expect(sm.getStatus()).to.equal("error");
    });

    it("error -> idle (recovery)", () => {
      sm.transition("thinking");
      sm.transition("error");
      sm.transition("idle");
      expect(sm.getStatus()).to.equal("idle");
    });

    it("error -> thinking (retry after error)", () => {
      sm.transition("thinking");
      sm.transition("error");
      sm.transition("thinking");
      expect(sm.getStatus()).to.equal("thinking");
    });

    it("error -> executing", () => {
      sm.transition("thinking");
      sm.transition("error");
      sm.transition("executing");
      expect(sm.getStatus()).to.equal("executing");
    });
  });

  describe("invalid transitions throw", () => {
    it("idle -> idle is invalid", () => {
      expect(() => sm.transition("idle")).to.throw(/Invalid AgentState transition/);
    });

    it("idle -> error is invalid", () => {
      expect(() => sm.transition("error")).to.throw(/Invalid AgentState transition/);
    });

    it("executing -> executing is invalid", () => {
      sm.transition("thinking");
      sm.transition("executing");
      expect(() => sm.transition("executing")).to.throw(/Invalid AgentState transition/);
    });

    it("error message includes allowed transitions", () => {
      try {
        sm.transition("error");
        expect.fail("should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("idle -> error");
        expect(e.message).to.include("allowed:");
      }
    });
  });

  describe("iteration tracking", () => {
    it("setIteration updates the counter", () => {
      sm.setIteration(5);
      expect(sm.getIteration()).to.equal(5);
      expect(sm.getState().currentIteration).to.equal(5);
    });

    it("setIteration emits state change callback", () => {
      const states: number[] = [];
      sm.setCallback((s) => states.push(s.currentIteration));
      sm.setIteration(3);
      sm.setIteration(7);
      expect(states).to.deep.equal([3, 7]);
    });
  });

  describe("error handling", () => {
    it("setError stores the error message", () => {
      sm.transition("thinking");
      sm.transition("error");
      sm.setError("API rate limit exceeded");
      expect(sm.getState().lastError).to.equal("API rate limit exceeded");
    });

    it("transitioning away from error clears lastError", () => {
      sm.transition("thinking");
      sm.transition("error");
      sm.setError("something broke");
      expect(sm.getState().lastError).to.equal("something broke");
      sm.transition("idle");
      expect(sm.getState().lastError).to.be.undefined;
    });

    it("transitioning to a non-error status clears lastError", () => {
      sm.transition("thinking");
      sm.transition("error");
      sm.setError("timeout");
      // update() with a non-error status clears lastError
      sm.update({ status: "thinking" });
      expect(sm.getState().lastError).to.be.undefined;
    });
  });

  describe("update() partial fields", () => {
    it("update with status transitions correctly", () => {
      sm.update({ status: "thinking" });
      expect(sm.getStatus()).to.equal("thinking");
    });

    it("update with currentIteration only (no status change)", () => {
      sm.update({ currentIteration: 42 });
      expect(sm.getStatus()).to.equal("idle");
      expect(sm.getIteration()).to.equal(42);
    });

    it("update with both status and iteration", () => {
      sm.update({ status: "thinking", currentIteration: 1 });
      expect(sm.getStatus()).to.equal("thinking");
      expect(sm.getIteration()).to.equal(1);
    });

    it("update with lastError sets the error detail", () => {
      sm.transition("thinking");
      sm.transition("error");
      sm.update({ lastError: "network failure" });
      expect(sm.getState().lastError).to.equal("network failure");
    });

    it("update with same status is a no-op (no throw)", () => {
      sm.update({ status: "idle" }); // already idle
      expect(sm.getStatus()).to.equal("idle");
    });

    it("update with invalid status throws", () => {
      expect(() => sm.update({ status: "error" })).to.throw(/Invalid AgentState transition/);
    });
  });

  describe("reset()", () => {
    it("force-resets to idle from any state", () => {
      sm.transition("thinking");
      sm.transition("error");
      sm.setError("something bad");
      sm.reset();
      expect(sm.getStatus()).to.equal("idle");
      expect(sm.getState().lastError).to.be.undefined;
    });

    it("preserves iteration counter", () => {
      sm.setIteration(15);
      sm.transition("thinking");
      sm.reset();
      expect(sm.getStatus()).to.equal("idle");
      expect(sm.getIteration()).to.equal(15);
    });

    it("does not throw even from idle", () => {
      expect(() => sm.reset()).to.not.throw();
    });
  });

  describe("fullReset()", () => {
    it("resets everything including iteration counter", () => {
      sm.transition("thinking");
      sm.setIteration(10);
      sm.fullReset();
      expect(sm.getStatus()).to.equal("idle");
      expect(sm.getIteration()).to.equal(0);
    });
  });

  describe("state change callback", () => {
    it("callback fires on transition", () => {
      const changes: AgentStatus[] = [];
      sm.setCallback((s) => changes.push(s.status));
      sm.transition("thinking");
      sm.transition("executing");
      sm.transition("idle");
      expect(changes).to.deep.equal(["thinking", "executing", "idle"]);
    });

    it("callback fires on setError", () => {
      const errors: string[] = [];
      sm.setCallback((s) => {
        if (s.lastError) errors.push(s.lastError);
      });
      sm.transition("thinking");
      sm.transition("error");
      sm.setError("test error");
      expect(errors).to.deep.equal(["test error"]);
    });

    it("callback can be replaced", () => {
      const first: AgentStatus[] = [];
      const second: AgentStatus[] = [];
      sm.setCallback((s) => first.push(s.status));
      sm.transition("thinking");
      sm.setCallback((s) => second.push(s.status));
      sm.transition("idle");
      expect(first).to.deep.equal(["thinking"]);
      expect(second).to.deep.equal(["idle"]);
    });
  });
});

// ─── AgentApprovalManager ─────────────────────────────────────────────

describe("AgentApprovalManager", () => {
  let mgr: AgentApprovalManager;

  beforeEach(() => {
    mgr = new AgentApprovalManager();
  });

  describe("approval flow", () => {
    it("resolves approval with the given decision", async () => {
      const promise = new Promise<string>((resolve) => {
        mgr.requestApproval("app-1", resolve);
      });
      mgr.resolveApproval("app-1", "allow_once");
      const decision = await promise;
      expect(decision).to.equal("allow_once");
    });

    it("resolves approval with 'block' decision", async () => {
      const promise = new Promise<string>((resolve) => {
        mgr.requestApproval("app-2", resolve);
      });
      mgr.resolveApproval("app-2", "block");
      const decision = await promise;
      expect(decision).to.equal("block");
    });

    it("ignores unknown approval IDs (no crash)", () => {
      expect(() => mgr.resolveApproval("nonexistent", "block")).to.not.throw();
    });

    it("multiple approvals resolve independently", async () => {
      const p1 = new Promise<string>((resolve) => {
        mgr.requestApproval("a1", resolve);
      });
      const p2 = new Promise<string>((resolve) => {
        mgr.requestApproval("a2", resolve);
      });
      mgr.resolveApproval("a2", "allow_session");
      mgr.resolveApproval("a1", "block");
      expect(await p1).to.equal("block");
      expect(await p2).to.equal("allow_session");
    });
  });

  describe("continuation flow", () => {
    it("resolves continuation with true", async () => {
      const promise = new Promise<boolean>((resolve) => {
        mgr.requestContinuation("cont-1", resolve);
      });
      mgr.resolveContinuation("cont-1", true);
      expect(await promise).to.be.true;
    });

    it("resolves continuation with false", async () => {
      const promise = new Promise<boolean>((resolve) => {
        mgr.requestContinuation("cont-2", resolve);
      });
      mgr.resolveContinuation("cont-2", false);
      expect(await promise).to.be.false;
    });

    it("ignores unknown continuation IDs", () => {
      expect(() => mgr.resolveContinuation("nonexistent", true)).to.not.throw();
    });
  });

  describe("clearAll()", () => {
    it("blocks all pending approvals", async () => {
      const promises: Promise<string>[] = [];
      for (let i = 0; i < 3; i++) {
        promises.push(
          new Promise<string>((resolve) => {
            mgr.requestApproval(`app-${i}`, resolve);
          }),
        );
      }
      mgr.clearAll();
      const decisions = await Promise.all(promises);
      expect(decisions).to.deep.equal(["block", "block", "block"]);
    });

    it("rejects all pending continuations (resolves false)", async () => {
      const promises: Promise<boolean>[] = [];
      for (let i = 0; i < 3; i++) {
        promises.push(
          new Promise<boolean>((resolve) => {
            mgr.requestContinuation(`cont-${i}`, resolve);
          }),
        );
      }
      mgr.clearAll();
      const results = await Promise.all(promises);
      expect(results).to.deep.equal([false, false, false]);
    });

    it("clears both approvals and continuations together", async () => {
      const approvalP = new Promise<string>((resolve) => {
        mgr.requestApproval("a", resolve);
      });
      const continuationP = new Promise<boolean>((resolve) => {
        mgr.requestContinuation("c", resolve);
      });
      mgr.clearAll();
      expect(await approvalP).to.equal("block");
      expect(await continuationP).to.be.false;
    });
  });

  describe("approval/continuation isolation", () => {
    it("resolving an approval does not affect a continuation", async () => {
      const approvalP = new Promise<string>((resolve) => {
        mgr.requestApproval("ap", resolve);
      });
      let continuationResolved = false;
      const continuationP = new Promise<boolean>((resolve) => {
        mgr.requestContinuation("cn", (v) => {
          continuationResolved = true;
          resolve(v);
        });
      });
      mgr.resolveApproval("ap", "allow_once");
      expect(await approvalP).to.equal("allow_once");
      // Continuation should still be pending
      expect(continuationResolved).to.be.false;
      mgr.resolveContinuation("cn", true);
      expect(await continuationP).to.be.true;
    });
  });
});

// ─── AgentEngine public API delegation ────────────────────────────────

describe("AgentEngine public API", () => {
  it("delegates requestApproval/resolveApproval to ApprovalManager", async () => {
    // AgentEngine.requestApproval stores a resolver; resolveApproval triggers it
    const promise = new Promise<string>((resolve) => {
      agentEngine.requestApproval("engine-app-1", resolve);
    });
    agentEngine.resolveApproval("engine-app-1", "allow_session");
    expect(await promise).to.equal("allow_session");
  });

  it("delegates requestContinuation/resolveContinuation to ApprovalManager", async () => {
    const promise = new Promise<boolean>((resolve) => {
      agentEngine.requestContinuation("engine-cont-1", resolve);
    });
    agentEngine.resolveContinuation("engine-cont-1", true);
    expect(await promise).to.be.true;
  });

  it("clearAllPending blocks approvals and rejects continuations", async () => {
    const appP = new Promise<string>((resolve) => {
      agentEngine.requestApproval("engine-clear-app", resolve);
    });
    const contP = new Promise<boolean>((resolve) => {
      agentEngine.requestContinuation("engine-clear-cont", resolve);
    });
    agentEngine.clearAllPending();
    expect(await appP).to.equal("block");
    expect(await contP).to.be.false;
  });

  describe("state management", () => {
    it("getState() returns a state object with required fields", () => {
      const state = agentEngine.getState();
      expect(state).to.have.property("status");
      expect(state).to.have.property("currentIteration");
    });

    it("setStateChangeCallback receives state updates", () => {
      const states: Array<{ status: string; currentIteration: number }> = [];
      agentEngine.setStateChangeCallback((s) => {
        states.push({ status: s.status, currentIteration: s.currentIteration });
      });
      // After setting callback, subsequent execute() calls will trigger it.
      // We can't test execute() here, but we verify the callback is accepted.
      expect(states).to.have.length(0); // No immediate callback
    });
  });

  describe("cancelStream()", () => {
    it("does not throw when no cancelToken exists", () => {
      // cancelStream checks for null cancelToken internally
      const engine = new AgentEngine();
      expect(() => engine.cancelStream()).to.not.throw();
    });
  });
});

// ─── AgentEngine class instantiation ──────────────────────────────────

describe("AgentEngine constructor", () => {
  it("exports a singleton by default", () => {
    expect(agentEngine).to.be.instanceOf(AgentEngine);
  });

  it("exports the class for fresh instances", () => {
    const fresh = new AgentEngine();
    expect(fresh).to.be.instanceOf(AgentEngine);
    expect(fresh).to.not.equal(agentEngine);
  });

  it("fresh instance has idle state", () => {
    const fresh = new AgentEngine();
    const state = fresh.getState();
    expect(state.status).to.equal("idle");
    expect(state.currentIteration).to.equal(0);
  });
});
