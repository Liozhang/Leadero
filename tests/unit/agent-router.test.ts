import "../setup";
import { expect } from "chai";
import router from "../../src/core/routing/AgentRouter";
import * as AgentStore from "../../src/core/routing/AgentStore";
import type { AgentConfig, RouteBinding } from "../../src/core/routing/types";

function makeAgent(overrides: Partial<AgentConfig> = {}): AgentConfig {
  return {
    id: overrides.id ?? "agent-1",
    name: overrides.name ?? "Test Agent",
    soulId: overrides.soulId ?? "default",
    ...overrides,
  };
}

describe("AgentRouter", () => {
  beforeEach(() => {
    router.destroy();
    testUtils.resetStores();
  });

  // ==================== resolve ====================

  describe("resolve — command keyword", () => {
    it("exact match on command keyword", () => {
      const r = router as any;
      r.agents.set("cmd-agent", makeAgent({ id: "cmd-agent" }));
      r.bindings.push({ id: "b1", agentId: "cmd-agent", match: { command: "qa" } });

      const result = router.resolve({ command: "qa" });
      expect(result.agentId).to.equal("cmd-agent");
      expect(result.matchedBy).to.equal("binding.command");
    });

    it("case-insensitive match", () => {
      const r = router as any;
      r.agents.set("cmd-agent", makeAgent({ id: "cmd-agent" }));
      r.bindings.push({ id: "b1", agentId: "cmd-agent", match: { command: "QA,Compare" } });

      expect(router.resolve({ command: "qa" }).agentId).to.equal("cmd-agent");
      expect(router.resolve({ command: "COMPARE" }).agentId).to.equal("cmd-agent");
    });

    it("startsWith and includes partial match", () => {
      const r = router as any;
      r.agents.set("cmd-agent", makeAgent({ id: "cmd-agent" }));
      // "qa" should match "qa compare" (startsWith) and "do qa now" (includes)
      r.bindings.push({ id: "b1", agentId: "cmd-agent", match: { command: "qa" } });

      expect(router.resolve({ command: "qa compare papers" }).agentId).to.equal("cmd-agent");
      expect(router.resolve({ command: "do qa now" }).agentId).to.equal("cmd-agent");
    });

    it("Chinese keyword match", () => {
      const r = router as any;
      r.agents.set("org-agent", makeAgent({ id: "org-agent" }));
      r.bindings.push({ id: "b1", agentId: "org-agent", match: { command: "去重,标签" } });

      expect(router.resolve({ command: "去重" }).agentId).to.equal("org-agent");
      expect(router.resolve({ command: "帮我整理标签" }).agentId).to.equal("org-agent");
    });

    it("multi-keyword binding matches any keyword", () => {
      const r = router as any;
      r.agents.set("cmd-agent", makeAgent({ id: "cmd-agent" }));
      r.bindings.push({ id: "b1", agentId: "cmd-agent", match: { command: "digest,cluster" } });

      expect(router.resolve({ command: "digest" }).agentId).to.equal("cmd-agent");
      expect(router.resolve({ command: "cluster annotations" }).agentId).to.equal("cmd-agent");
    });
  });

  describe("resolve — channel", () => {
    it("exact channel match", () => {
      const r = router as any;
      r.agents.set("tg-agent", makeAgent({ id: "tg-agent" }));
      r.bindings.push({ id: "b1", agentId: "tg-agent", match: { channel: "telegram" } });

      const result = router.resolve({ channel: "telegram" });
      expect(result.agentId).to.equal("tg-agent");
      expect(result.matchedBy).to.equal("binding.channel");
    });
  });

  describe("resolve — context", () => {
    it("exact context match", () => {
      const r = router as any;
      r.agents.set("reader-agent", makeAgent({ id: "reader-agent" }));
      r.bindings.push({ id: "b1", agentId: "reader-agent", match: { context: "reader" } });

      const result = router.resolve({ context: "reader" });
      expect(result.agentId).to.equal("reader-agent");
      expect(result.matchedBy).to.equal("binding.context");
    });
  });

  describe("resolve — priority chain", () => {
    it("command beats channel beats context beats default", () => {
      const r = router as any;
      r.agents.set("default", makeAgent({ id: "default", default: true }));
      r.agents.set("ctx-agent", makeAgent({ id: "ctx-agent" }));
      r.agents.set("ch-agent", makeAgent({ id: "ch-agent" }));
      r.agents.set("cmd-agent", makeAgent({ id: "cmd-agent" }));
      r.defaultAgent = r.agents.get("default");

      r.bindings.push({ id: "b-ctx", agentId: "ctx-agent", match: { context: "library" } });
      r.bindings.push({ id: "b-ch", agentId: "ch-agent", match: { channel: "telegram" } });
      r.bindings.push({ id: "b-cmd", agentId: "cmd-agent", match: { command: "qa" } });

      // Only command provided → command wins
      expect(router.resolve({ command: "qa" }).agentId).to.equal("cmd-agent");
      // No command, channel provided → channel wins
      expect(router.resolve({ channel: "telegram", context: "library" }).agentId).to.equal("ch-agent");
      // No command/channel, context only → context wins
      expect(router.resolve({ context: "library" }).agentId).to.equal("ctx-agent");
      // Nothing matched → default
      expect(router.resolve({}).agentId).to.equal("default");
    });
  });

  describe("resolve — error cases", () => {
    it("throws when no agents and no default", () => {
      expect(() => router.resolve({})).to.throw("No agent available");
    });
  });

  // ==================== addAgent ====================

  describe("addAgent", () => {
    it("new default agent clears old default", async () => {
      await AgentStore.initialize();

      await router.addAgent(makeAgent({ id: "old", default: true }));
      await router.addAgent(makeAgent({ id: "new", default: true }));

      const old = (router as any).agents.get("old");
      const newAgent = (router as any).agents.get("new");
      expect(old.default).to.be.false;
      expect(newAgent.default).to.be.true;
      expect((router as any).defaultAgent.id).to.equal("new");
    });
  });

  // ==================== removeAgent ====================

  describe("removeAgent", () => {
    it("reassigns default to next available agent", async () => {
      await AgentStore.initialize();

      await router.addAgent(makeAgent({ id: "alpha", default: true }));
      await router.addAgent(makeAgent({ id: "beta" }));
      await router.addAgent(makeAgent({ id: "gamma" }));

      await router.removeAgent("alpha");

      expect((router as any).defaultAgent).to.not.be.null;
      expect((router as any).agents.has("alpha")).to.be.false;
      // Default reassigned to first remaining (Map iteration order)
      const newDefault = (router as any).defaultAgent;
      expect(["beta", "gamma"]).to.include(newDefault.id);
    });

    it("default becomes null when all agents removed", async () => {
      await AgentStore.initialize();

      await router.addAgent(makeAgent({ id: "solo", default: true }));
      await router.removeAgent("solo");

      expect((router as any).defaultAgent).to.be.null;
      expect(() => router.resolve({})).to.throw("No agent available");
    });
  });

  // ==================== destroy ====================

  describe("destroy", () => {
    it("clears all state", () => {
      const r = router as any;
      r.agents.set("a", makeAgent({ id: "a" }));
      r.bindings.push({ id: "b1", agentId: "a", match: { command: "qa" } });
      r.defaultAgent = r.agents.get("a");
      r.initialized = true;

      router.destroy();

      expect(r.agents.size).to.equal(0);
      expect(r.bindings).to.have.length(0);
      expect(r.defaultAgent).to.be.null;
      expect(r.initialized).to.be.false;
    });
  });
});
