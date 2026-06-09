import { expect } from "chai";
import { AgentStateMachine } from "../../src/core/agent/AgentStateMachine";

describe("AgentStateMachine", () => {
  describe("constructor", () => {
    it("should initialize with idle status", () => {
      const sm = new AgentStateMachine();
      expect(sm.getStatus()).to.equal("idle");
    });

    it("should initialize with iteration 0", () => {
      const sm = new AgentStateMachine();
      expect(sm.getIteration()).to.equal(0);
    });

    it("should accept optional onChange callback", () => {
      const states: any[] = [];
      const sm = new AgentStateMachine((s) => states.push(s));
      sm.setIteration(1);
      expect(states).to.have.lengthOf(1);
      expect(states[0].currentIteration).to.equal(1);
    });
  });

  describe("transition", () => {
    it("should allow idle -> thinking", () => {
      const sm = new AgentStateMachine();
      sm.transition("thinking");
      expect(sm.getStatus()).to.equal("thinking");
    });

    it("should allow idle -> executing", () => {
      const sm = new AgentStateMachine();
      sm.transition("executing");
      expect(sm.getStatus()).to.equal("executing");
    });

    it("should allow thinking -> idle", () => {
      const sm = new AgentStateMachine();
      sm.transition("thinking");
      sm.transition("idle");
      expect(sm.getStatus()).to.equal("idle");
    });

    it("should allow thinking -> executing", () => {
      const sm = new AgentStateMachine();
      sm.transition("thinking");
      sm.transition("executing");
      expect(sm.getStatus()).to.equal("executing");
    });

    it("should allow thinking -> error", () => {
      const sm = new AgentStateMachine();
      sm.transition("thinking");
      sm.transition("error");
      expect(sm.getStatus()).to.equal("error");
    });

    it("should allow executing -> idle", () => {
      const sm = new AgentStateMachine();
      sm.transition("executing");
      sm.transition("idle");
      expect(sm.getStatus()).to.equal("idle");
    });

    it("should allow executing -> thinking", () => {
      const sm = new AgentStateMachine();
      sm.transition("executing");
      sm.transition("thinking");
      expect(sm.getStatus()).to.equal("thinking");
    });

    it("should allow executing -> error", () => {
      const sm = new AgentStateMachine();
      sm.transition("executing");
      sm.transition("error");
      expect(sm.getStatus()).to.equal("error");
    });

    it("should allow error -> idle", () => {
      const sm = new AgentStateMachine();
      sm.transition("thinking");
      sm.transition("error");
      sm.transition("idle");
      expect(sm.getStatus()).to.equal("idle");
    });

    it("should allow error -> thinking", () => {
      const sm = new AgentStateMachine();
      sm.transition("thinking");
      sm.transition("error");
      sm.transition("thinking");
      expect(sm.getStatus()).to.equal("thinking");
    });

    it("should allow error -> executing", () => {
      const sm = new AgentStateMachine();
      sm.transition("thinking");
      sm.transition("error");
      sm.transition("executing");
      expect(sm.getStatus()).to.equal("executing");
    });

    it("should throw on idle -> error (not in valid transitions)", () => {
      const sm = new AgentStateMachine();
      expect(() => sm.transition("error")).to.throw(
        /Invalid AgentState transition: idle -> error/,
      );
    });

    it("should throw on thinking -> thinking (same-state not allowed)", () => {
      const sm = new AgentStateMachine();
      sm.transition("thinking");
      expect(() => sm.transition("thinking")).to.throw(
        /Invalid AgentState transition: thinking -> thinking/,
      );
    });

    it("should throw on idle -> idle (same-state not allowed)", () => {
      const sm = new AgentStateMachine();
      expect(() => sm.transition("idle")).to.throw(
        /Invalid AgentState transition: idle -> idle/,
      );
    });

    it("should throw on executing -> executing (same-state not allowed)", () => {
      const sm = new AgentStateMachine();
      sm.transition("executing");
      expect(() => sm.transition("executing")).to.throw(
        /Invalid AgentState transition: executing -> executing/,
      );
    });

    it("should throw on error -> error (same-state not allowed)", () => {
      const sm = new AgentStateMachine();
      sm.transition("thinking");
      sm.transition("error");
      expect(() => sm.transition("error")).to.throw(
        /Invalid AgentState transition: error -> error/,
      );
    });

    it("should clear lastError when transitioning away from error", () => {
      const sm = new AgentStateMachine();
      sm.transition("thinking");
      sm.transition("error");
      sm.setError("test error");
      expect(sm.getState().lastError).to.equal("test error");

      sm.transition("idle");
      expect(sm.getState().lastError).to.be.undefined;
    });

    it("should emit onChange callback on each transition", () => {
      const states: any[] = [];
      const sm = new AgentStateMachine((s) => states.push(s));
      sm.transition("thinking");
      sm.transition("executing");
      sm.transition("idle");
      expect(states).to.have.lengthOf(3);
      expect(states[0].status).to.equal("thinking");
      expect(states[1].status).to.equal("executing");
      expect(states[2].status).to.equal("idle");
    });
  });

  describe("setIteration", () => {
    it("should update iteration counter", () => {
      const sm = new AgentStateMachine();
      sm.setIteration(5);
      expect(sm.getIteration()).to.equal(5);
    });

    it("should emit onChange with new iteration value", () => {
      const states: any[] = [];
      const sm = new AgentStateMachine((s) => states.push(s));
      sm.setIteration(3);
      expect(states).to.have.lengthOf(1);
      expect(states[0].currentIteration).to.equal(3);
    });
  });

  describe("setError", () => {
    it("should set error message", () => {
      const sm = new AgentStateMachine();
      sm.setError("something went wrong");
      expect(sm.getState().lastError).to.equal("something went wrong");
    });

    it("should emit onChange with error message", () => {
      const states: any[] = [];
      const sm = new AgentStateMachine((s) => states.push(s));
      sm.setError("err");
      expect(states).to.have.lengthOf(1);
      expect(states[0].lastError).to.equal("err");
    });
  });

  describe("query methods", () => {
    it("getStatus() returns current status", () => {
      const sm = new AgentStateMachine();
      sm.transition("thinking");
      expect(sm.getStatus()).to.equal("thinking");
    });

    it("getIteration() returns current iteration", () => {
      const sm = new AgentStateMachine();
      sm.setIteration(42);
      expect(sm.getIteration()).to.equal(42);
    });

    it("isIdle() returns true only when idle", () => {
      const sm = new AgentStateMachine();
      expect(sm.isIdle()).to.be.true;
      sm.transition("thinking");
      expect(sm.isIdle()).to.be.false;
      sm.transition("idle");
      expect(sm.isIdle()).to.be.true;
    });

    it("isExecuting() returns true only when executing", () => {
      const sm = new AgentStateMachine();
      expect(sm.isExecuting()).to.be.false;
      sm.transition("executing");
      expect(sm.isExecuting()).to.be.true;
      sm.transition("idle");
      expect(sm.isExecuting()).to.be.false;
    });
  });

  describe("update (atomic)", () => {
    it("should transition status and set iteration in single emit", () => {
      const states: any[] = [];
      const sm = new AgentStateMachine((s) => states.push(s));
      sm.update({ status: "thinking", currentIteration: 2 });
      expect(sm.getStatus()).to.equal("thinking");
      expect(sm.getIteration()).to.equal(2);
      // Only one emit for the atomic update
      expect(states).to.have.lengthOf(1);
      expect(states[0].status).to.equal("thinking");
      expect(states[0].currentIteration).to.equal(2);
    });

    it("should throw on invalid status transition in update", () => {
      const sm = new AgentStateMachine();
      expect(() => sm.update({ status: "error" })).to.throw(
        /Invalid AgentState transition: idle -> error/,
      );
    });

    it("should allow updating only iteration without status change", () => {
      const sm = new AgentStateMachine();
      sm.update({ currentIteration: 7 });
      expect(sm.getStatus()).to.equal("idle");
      expect(sm.getIteration()).to.equal(7);
    });

    it("should allow updating only lastError without status change", () => {
      const sm = new AgentStateMachine();
      sm.update({ lastError: "test" });
      expect(sm.getState().lastError).to.equal("test");
      expect(sm.getStatus()).to.equal("idle");
    });

    it("should clear lastError when updating to non-error status", () => {
      const sm = new AgentStateMachine();
      sm.transition("thinking");
      sm.transition("error");
      sm.setError("err");
      sm.update({ status: "idle" });
      expect(sm.getState().lastError).to.be.undefined;
    });
  });

  describe("setCallback", () => {
    it("should replace the onChange callback", () => {
      const states1: any[] = [];
      const states2: any[] = [];
      const sm = new AgentStateMachine((s) => states1.push(s));
      sm.setIteration(1);
      sm.setCallback((s) => states2.push(s));
      sm.setIteration(2);
      expect(states1).to.have.lengthOf(1);
      expect(states2).to.have.lengthOf(1);
      expect(states2[0].currentIteration).to.equal(2);
    });
  });

  describe("reset", () => {
    it("should force status to idle regardless of current state", () => {
      const sm = new AgentStateMachine();
      sm.transition("thinking");
      sm.transition("executing");
      sm.reset();
      expect(sm.getStatus()).to.equal("idle");
    });

    it("should clear lastError", () => {
      const sm = new AgentStateMachine();
      sm.transition("thinking");
      sm.transition("error");
      sm.setError("err");
      sm.reset();
      expect(sm.getState().lastError).to.be.undefined;
    });

    it("should preserve iteration counter", () => {
      const sm = new AgentStateMachine();
      sm.setIteration(5);
      sm.transition("thinking");
      sm.reset();
      expect(sm.getIteration()).to.equal(5);
    });

    it("should emit onChange", () => {
      const states: any[] = [];
      const sm = new AgentStateMachine((s) => states.push(s));
      sm.transition("thinking");
      sm.reset();
      expect(states[states.length - 1].status).to.equal("idle");
    });
  });

  describe("fullReset", () => {
    it("should reset status, iteration, and lastError", () => {
      const sm = new AgentStateMachine();
      sm.setIteration(10);
      sm.transition("thinking");
      sm.setError("err");
      sm.fullReset();
      expect(sm.getStatus()).to.equal("idle");
      expect(sm.getIteration()).to.equal(0);
      expect(sm.getState().lastError).to.be.undefined;
    });

    it("should emit onChange", () => {
      const states: any[] = [];
      const sm = new AgentStateMachine((s) => states.push(s));
      sm.setIteration(3);
      sm.fullReset();
      const lastState = states[states.length - 1];
      expect(lastState.status).to.equal("idle");
      expect(lastState.currentIteration).to.equal(0);
    });
  });

  describe("getState", () => {
    it("should return snapshot with status, iteration, lastError", () => {
      const sm = new AgentStateMachine();
      sm.setIteration(3);
      sm.setError("err");
      const state = sm.getState();
      expect(state.status).to.equal("idle");
      expect(state.currentIteration).to.equal(3);
      expect(state.lastError).to.equal("err");
    });

    it("should not return internal references (snapshot isolation)", () => {
      const sm = new AgentStateMachine();
      const snap1 = sm.getState();
      sm.setIteration(5);
      const snap2 = sm.getState();
      // snap1 should not be affected by later changes
      expect(snap1.currentIteration).to.equal(0);
      expect(snap2.currentIteration).to.equal(5);
    });
  });
});
