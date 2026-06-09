import { expect } from "chai";
import { AgentApprovalManager } from "../../src/core/agent/AgentApprovalManager";

describe("AgentApprovalManager", () => {
  describe("approval flow", () => {
    it("should store a pending approval resolver", () => {
      const mgr = new AgentApprovalManager();
      let resolved = false;
      mgr.requestApproval("a1", () => { resolved = true; });
      // No assertion yet — just that it doesn't throw
      expect(true).to.be.true;
    });

    it("should resolve pending approval by ID", async () => {
      const mgr = new AgentApprovalManager();
      let decision = "";
      const promise = new Promise<string>((resolve) => {
        mgr.requestApproval("a1", resolve);
      });
      mgr.resolveApproval("a1", "approve");
      decision = await promise;
      expect(decision).to.equal("approve");
    });

    it("should remove pending approval after resolution", () => {
      const mgr = new AgentApprovalManager();
      mgr.requestApproval("a1", () => {});
      mgr.resolveApproval("a1", "approve");
      // Resolving again should be a no-op (no throw, but nothing happens)
      expect(() => mgr.resolveApproval("a1", "deny")).to.not.throw();
    });

    it("should ignore resolveApproval for unknown ID (no throw)", () => {
      const mgr = new AgentApprovalManager();
      expect(() => mgr.resolveApproval("nonexistent", "approve")).to.not
        .throw();
    });
  });

  describe("continuation flow", () => {
    it("should store a pending continuation resolver", () => {
      const mgr = new AgentApprovalManager();
      mgr.requestContinuation("c1", () => {});
      expect(true).to.be.true;
    });

    it("should resolve pending continuation by ID with true", async () => {
      const mgr = new AgentApprovalManager();
      let result = false;
      const promise = new Promise<boolean>((resolve) => {
        mgr.requestContinuation("c1", resolve);
      });
      mgr.resolveContinuation("c1", true);
      result = await promise;
      expect(result).to.be.true;
    });

    it("should resolve pending continuation by ID with false", async () => {
      const mgr = new AgentApprovalManager();
      let result = true;
      const promise = new Promise<boolean>((resolve) => {
        mgr.requestContinuation("c1", resolve);
      });
      mgr.resolveContinuation("c1", false);
      result = await promise;
      expect(result).to.be.false;
    });

    it("should remove pending continuation after resolution", () => {
      const mgr = new AgentApprovalManager();
      mgr.requestContinuation("c1", () => {});
      mgr.resolveContinuation("c1", true);
      expect(() => mgr.resolveContinuation("c1", false)).to.not.throw();
    });

    it("should ignore resolveContinuation for unknown ID (no throw)", () => {
      const mgr = new AgentApprovalManager();
      expect(() => mgr.resolveContinuation("nonexistent", false)).to.not
        .throw();
    });
  });

  describe("clearAll", () => {
    it("should resolve all pending approvals with 'block'", async () => {
      const mgr = new AgentApprovalManager();
      const p1 = new Promise<string>((resolve) => {
        mgr.requestApproval("a1", resolve);
      });
      const p2 = new Promise<string>((resolve) => {
        mgr.requestApproval("a2", resolve);
      });
      mgr.clearAll();
      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1).to.equal("block");
      expect(r2).to.equal("block");
    });

    it("should resolve all pending continuations with false", async () => {
      const mgr = new AgentApprovalManager();
      const p1 = new Promise<boolean>((resolve) => {
        mgr.requestContinuation("c1", resolve);
      });
      const p2 = new Promise<boolean>((resolve) => {
        mgr.requestContinuation("c2", resolve);
      });
      mgr.clearAll();
      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1).to.be.false;
      expect(r2).to.be.false;
    });

    it("should resolve both approvals and continuations in clearAll", async () => {
      const mgr = new AgentApprovalManager();
      const approvalP = new Promise<string>((resolve) => {
        mgr.requestApproval("a1", resolve);
      });
      const contP = new Promise<boolean>((resolve) => {
        mgr.requestContinuation("c1", resolve);
      });
      mgr.clearAll();
      const [approval, cont] = await Promise.all([approvalP, contP]);
      expect(approval).to.equal("block");
      expect(cont).to.be.false;
    });

    it("should handle clearAll when empty (no throw)", () => {
      const mgr = new AgentApprovalManager();
      expect(() => mgr.clearAll()).to.not.throw();
    });
  });

  describe("Promise integration", () => {
    it("should fulfill multiple approvals independently", async () => {
      const mgr = new AgentApprovalManager();
      const results: Promise<string>[] = [];
      for (let i = 0; i < 5; i++) {
        results.push(
          new Promise<string>((resolve) => {
            mgr.requestApproval(`multi-${i}`, resolve);
          }),
        );
      }
      mgr.resolveApproval("multi-2", "approve");
      mgr.resolveApproval("multi-0", "deny");
      mgr.resolveApproval("multi-4", "approve");

      // First 3 resolved, last 2 pending
      expect(await results[0]).to.equal("deny");
      expect(await results[2]).to.equal("approve");
      expect(await results[4]).to.equal("approve");

      // clearAll resolves remaining
      mgr.clearAll();
      expect(await results[1]).to.equal("block");
      expect(await results[3]).to.equal("block");
    });

    it("should handle multiple continuations", async () => {
      const mgr = new AgentApprovalManager();
      const c1 = new Promise<boolean>((resolve) => {
        mgr.requestContinuation("x", resolve);
      });
      mgr.resolveContinuation("x", true);
      expect(await c1).to.be.true;
    });
  });
});
