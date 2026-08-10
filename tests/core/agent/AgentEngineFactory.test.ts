/**
 * AgentEngineFactory — cancelSession / cancelAll 单元测试
 *
 * 验证 Phase 0（cancel 路由修复）的核心逻辑：
 * cancel 必须路由到正在执行的 per-session factory 实例，
 * 而非与执行实例无关的 default export 单例。
 *
 * AgentEngine 被整体 mock，避免 Zotero 环境依赖。
 */
import { describe, it, expect, vi } from "vitest";

// vi.mock factories are hoisted to the top of the file and CANNOT reference
// outer-scope variables directly. Use vi.hoisted to define the mock class and
// instance tracker so they exist at hoist time.
const { MockEngine, createdInstances } = vi.hoisted(() => {
  const createdInstances: any[] = [];
  class MockEngine {
    cancelExecution = vi.fn();
    clearAllPending = vi.fn();
    resolveApproval = vi.fn();
    resolveContinuation = vi.fn();
    forceReset = vi.fn();
    getState = vi.fn(() => ({ status: "idle" }));
    constructor() {
      createdInstances.push(this);
    }
  }
  return { MockEngine, createdInstances };
});

// Mock the AgentEngine module. The factory imports { AgentEngine } and calls
// `new AgentEngine()` — this redirect avoids pulling in Zotero env dependencies.
vi.mock("../../../src/core/agent/AgentEngine", () => ({
  AgentEngine: MockEngine,
}));

// Import AFTER mock is registered.
import agentEngineFactory from "../../../src/core/agent/AgentEngineFactory";

describe("AgentEngineFactory cancel routing", () => {
  describe("cancelSession", () => {
    it("cancels an existing per-session instance and returns true", () => {
      const sid = "sess-cancel-1";
      const engine = agentEngineFactory.create(sid) as unknown as MockEngine;
      expect(engine).toBeDefined();

      const result = agentEngineFactory.cancelSession(sid);

      expect(result).toBe(true);
      expect(engine.cancelExecution).toHaveBeenCalledTimes(1);
      expect(engine.clearAllPending).toHaveBeenCalledTimes(1);
    });

    it("returns false for a session with no engine instance", () => {
      const result = agentEngineFactory.cancelSession("nonexistent-sid");
      expect(result).toBe(false);
    });

    it("does not cancel other sessions' engines", () => {
      const sidA = "sess-isolation-a";
      const sidB = "sess-isolation-b";
      const engineA = agentEngineFactory.create(sidA) as unknown as MockEngine;
      const engineB = agentEngineFactory.create(sidB) as unknown as MockEngine;

      agentEngineFactory.cancelSession(sidA);

      expect(engineA.cancelExecution).toHaveBeenCalledTimes(1);
      expect(engineB.cancelExecution).not.toHaveBeenCalled();
    });

    it("returns the same instance for repeated create() on same sid", () => {
      const sid = "sess-stable";
      const first = agentEngineFactory.create(sid);
      const second = agentEngineFactory.create(sid);
      expect(first).toBe(second);
    });
  });

  describe("cancelAll", () => {
    it("cancels all known per-session instances", () => {
      // Use unique sids per test to avoid interference with other tests
      // (factory is a module-level singleton).
      const sidA = "sess-cancelall-a";
      const sidB = "sess-cancelall-b";
      const sidC = "sess-cancelall-c";
      const engineA = agentEngineFactory.create(sidA) as unknown as MockEngine;
      const engineB = agentEngineFactory.create(sidB) as unknown as MockEngine;
      const engineC = agentEngineFactory.create(sidC) as unknown as MockEngine;

      agentEngineFactory.cancelAll();

      expect(engineA.cancelExecution).toHaveBeenCalledTimes(1);
      expect(engineB.cancelExecution).toHaveBeenCalledTimes(1);
      expect(engineC.cancelExecution).toHaveBeenCalledTimes(1);
      expect(engineA.clearAllPending).toHaveBeenCalledTimes(1);
      expect(engineB.clearAllPending).toHaveBeenCalledTimes(1);
      expect(engineC.clearAllPending).toHaveBeenCalledTimes(1);
    });

    it("is safe to call when no instances exist", () => {
      // Should not throw
      expect(() => agentEngineFactory.cancelAll()).not.toThrow();
    });
  });

  describe("get (no-create lookup)", () => {
    it("returns existing instance without creating a new one", () => {
      const sid = "sess-get-1";
      const created = agentEngineFactory.create(sid);
      const looked = agentEngineFactory.get(sid);
      expect(looked).toBe(created);
    });

    it("returns undefined for unknown session (does NOT create)", () => {
      const beforeCount = createdInstances.length;
      const result = agentEngineFactory.get("sess-get-nonexistent");
      expect(result).toBeUndefined();
      // No new instance should have been created
      expect(createdInstances.length).toBe(beforeCount);
    });
  });
});
