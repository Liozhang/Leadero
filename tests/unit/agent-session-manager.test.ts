/**
 * AgentSessionManager Tests
 *
 * Tests for the agent session context manager that handles:
 * - Singleton pattern
 * - Leader ID getter/setter
 * - Initialization (DB + stale session cancellation)
 * - Destroy (cleanup interval)
 * - cleanupOldSessions delegation
 */

import { expect } from "chai";
import sinon from "sinon";

// We need to test the class, not the singleton instance
import { AgentSessionManager } from "../../src/core/agent/AgentSessionManager";
import AgentSessionStore from "../../src/core/agent/AgentSessionStore";

// ─── AgentSessionManager ────────────────────────────────────────────

describe("AgentSessionManager", () => {
  let manager: InstanceType<typeof AgentSessionManager>;

  // Reset the singleton between tests
  beforeEach(() => {
    // @ts-ignore — reset static instance for isolation
    AgentSessionManager.instance = undefined;
    manager = AgentSessionManager.getInstance();
  });

  afterEach(() => {
    manager.destroy();
    sinon.restore();
    // @ts-ignore — reset static instance
    AgentSessionManager.instance = undefined;
  });

  // ─── Singleton ──────────────────────────────────────────────────

  describe("getInstance", () => {
    it("should return the same instance on repeated calls", () => {
      const a = AgentSessionManager.getInstance();
      const b = AgentSessionManager.getInstance();
      expect(a).to.equal(b);
    });
  });

  // ─── Leader ID getter/setter ────────────────────────────────────

  describe("setCurrentLeaderId / getCurrentLeaderId", () => {
    it("should return null initially", () => {
      expect(manager.getCurrentLeaderId()).to.be.null;
    });

    it("should store and retrieve a leader ID", () => {
      manager.setCurrentLeaderId("session-123");
      expect(manager.getCurrentLeaderId()).to.equal("session-123");
    });

    it("should allow resetting to null", () => {
      manager.setCurrentLeaderId("session-456");
      expect(manager.getCurrentLeaderId()).to.equal("session-456");

      manager.setCurrentLeaderId(null);
      expect(manager.getCurrentLeaderId()).to.be.null;
    });

    it("should overwrite previous value", () => {
      manager.setCurrentLeaderId("first");
      manager.setCurrentLeaderId("second");
      expect(manager.getCurrentLeaderId()).to.equal("second");
    });
  });

  // ─── initialize ─────────────────────────────────────────────────

  describe("initialize", () => {
    it("should initialize AgentSessionStore", async () => {
      const storeInitStub = sinon.stub(AgentSessionStore, "initialize").resolves();
      sinon.stub(AgentSessionStore, "getSessionsByStatus").resolves([]);
      sinon.stub(AgentSessionStore, "updateSessionStatus").resolves();
      sinon.stub(AgentSessionStore, "cleanupExpiredPermissions").resolves();

      await manager.initialize();
      expect(storeInitStub.calledOnce).to.be.true;
    });

    it("should cancel stale sessions with queued/waiting/running status", async () => {
      sinon.stub(AgentSessionStore, "initialize").resolves();
      const storeCancelStub = sinon.stub(AgentSessionStore, "getSessionsByStatus").resolves([]);
      sinon.stub(AgentSessionStore, "updateSessionStatus").resolves();
      sinon.stub(AgentSessionStore, "cleanupExpiredPermissions").resolves();

      await manager.initialize();

      expect(storeCancelStub.callCount).to.equal(3);
      const statuses = storeCancelStub.getCalls().map((c: any) => c.args[0]);
      expect(statuses).to.include("queued");
      expect(statuses).to.include("waiting");
      expect(statuses).to.include("running");
    });

    it("should only initialize once (idempotent)", async () => {
      const storeInitStub = sinon.stub(AgentSessionStore, "initialize").resolves();
      sinon.stub(AgentSessionStore, "getSessionsByStatus").resolves([]);
      sinon.stub(AgentSessionStore, "updateSessionStatus").resolves();
      sinon.stub(AgentSessionStore, "cleanupExpiredPermissions").resolves();

      await manager.initialize();
      await manager.initialize();
      expect(storeInitStub.calledOnce).to.be.true;
    });

    it("should start a cleanup interval", async () => {
      sinon.stub(AgentSessionStore, "initialize").resolves();
      sinon.stub(AgentSessionStore, "getSessionsByStatus").resolves([]);
      sinon.stub(AgentSessionStore, "updateSessionStatus").resolves();
      sinon.stub(AgentSessionStore, "cleanupExpiredPermissions").resolves();

      const setIntervalSpy = sinon.spy(globalThis, "setInterval");
      await manager.initialize();

      expect(setIntervalSpy.calledOnce).to.be.true;
      const intervalMs = setIntervalSpy.firstCall.args[1];
      expect(intervalMs).to.equal(60 * 60 * 1000);

      setIntervalSpy.restore();
    });

    it("should tolerate errors during stale session cancellation", async () => {
      sinon.stub(AgentSessionStore, "initialize").resolves();
      const storeCancelStub = sinon.stub(AgentSessionStore, "getSessionsByStatus");
      storeCancelStub.onFirstCall().resolves([{ id: "stale-1" }]);
      storeCancelStub.onSecondCall().resolves([]);
      storeCancelStub.onThirdCall().resolves([]);
      const updateStub = sinon.stub(AgentSessionStore, "updateSessionStatus");
      updateStub.onFirstCall().rejects(new Error("DB error"));
      updateStub.resolves();
      sinon.stub(AgentSessionStore, "cleanupExpiredPermissions").resolves();

      // Should not throw
      await manager.initialize();
    });
  });

  // ─── destroy ────────────────────────────────────────────────────

  describe("destroy", () => {
    it("should clear the cleanup interval", async () => {
      sinon.stub(AgentSessionStore, "initialize").resolves();
      sinon.stub(AgentSessionStore, "getSessionsByStatus").resolves([]);
      sinon.stub(AgentSessionStore, "updateSessionStatus").resolves();
      sinon.stub(AgentSessionStore, "cleanupExpiredPermissions").resolves();

      const clearIntervalSpy = sinon.spy(globalThis, "clearInterval");

      await manager.initialize();
      manager.destroy();

      expect(clearIntervalSpy.calledOnce).to.be.true;
      clearIntervalSpy.restore();
    });

    it("should be safe to call destroy when not initialized", () => {
      manager.destroy();
    });

    it("should be safe to call destroy multiple times", async () => {
      sinon.stub(AgentSessionStore, "initialize").resolves();
      sinon.stub(AgentSessionStore, "getSessionsByStatus").resolves([]);
      sinon.stub(AgentSessionStore, "updateSessionStatus").resolves();
      sinon.stub(AgentSessionStore, "cleanupExpiredPermissions").resolves();

      await manager.initialize();
      manager.destroy();
      manager.destroy(); // Second call should be a no-op
    });
  });

  // ─── cleanupOldSessions delegation ──────────────────────────────

  describe("cleanupOldSessions", () => {
    it("should delegate to AgentSessionStore.cleanupOldSessions with default limit", async () => {
      const stub = sinon.stub(AgentSessionStore, "cleanupOldSessions").resolves(3);

      const count = await manager.cleanupOldSessions();
      expect(count).to.equal(3);
      expect(stub.calledOnceWith(50)).to.be.true;

      sinon.restore();
    });

    it("should pass custom limit to AgentSessionStore", async () => {
      const stub = sinon.stub(AgentSessionStore, "cleanupOldSessions").resolves(0);

      await manager.cleanupOldSessions(100);
      expect(stub.calledOnceWith(100)).to.be.true;

      sinon.restore();
    });
  });
});
