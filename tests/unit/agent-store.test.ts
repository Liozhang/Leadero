import "../setup";
import { expect } from "chai";
import * as AgentStore from "../../src/core/routing/AgentStore";
import type { AgentConfig, RouteBinding } from "../../src/core/routing/types";

function makeAgent(overrides: Partial<AgentConfig> = {}): AgentConfig {
  return {
    id: overrides.id ?? "agent-1",
    name: overrides.name ?? "Test Agent",
    description: overrides.description ?? "A test agent",
    soulId: overrides.soulId ?? "default",
    default: overrides.default ?? false,
    ...overrides,
  };
}

function makeBinding(overrides: Partial<RouteBinding> = {}): RouteBinding {
  return {
    id: overrides.id ?? "route-1",
    type: overrides.type ?? "command",
    value: overrides.value ?? "search",
    agentId: overrides.agentId ?? "agent-1",
    priority: overrides.priority ?? 100,
    ...overrides,
  };
}

describe("AgentStore", () => {
  beforeEach(async () => {
    testUtils.resetStores();
    // Reset schema version
    Zotero.Prefs.clear("extensions.zotero.leadero.agentSchemaVersion");
  });

  describe("initialize", () => {
    it("should create tables without error", async () => {
      await AgentStore.initialize();
      // Should not throw — tables created successfully
    });
  });

  describe("saveAgent / getAgent", () => {
    it("should save and retrieve an agent config", async () => {
      const agent = makeAgent();
      await AgentStore.saveAgent(agent);
      const retrieved = await AgentStore.getAgent(agent.id);
      expect(retrieved).to.not.be.null;
      expect(retrieved!.id).to.equal(agent.id);
      expect(retrieved!.name).to.equal(agent.name);
    });

    it("should return null for non-existent agent", async () => {
      const result = await AgentStore.getAgent("nonexistent");
      expect(result).to.be.null;
    });

    it("should persist is_default flag correctly", async () => {
      const agent = makeAgent({ id: "default-agent", default: true });
      await AgentStore.saveAgent(agent);
      const retrieved = await AgentStore.getAgent("default-agent");
      expect(retrieved!.default).to.be.true;
    });

    it("should handle JSON serialization/deserialization", async () => {
      const agent = makeAgent({
        id: "complex",
        name: "Complex Agent",
        description: "With special chars: \"quotes\" & <tags>",
      });
      await AgentStore.saveAgent(agent);
      const retrieved = await AgentStore.getAgent("complex");
      expect(retrieved!.description).to.equal(agent.description);
    });
  });

  describe("listAgents", () => {
    it("should return all agents", async () => {
      await AgentStore.saveAgent(makeAgent({ id: "a", default: false }));
      await AgentStore.saveAgent(makeAgent({ id: "b", default: false }));
      const agents = await AgentStore.listAgents();
      expect(agents).to.have.length(2);
    });

    it("should return empty when no agents", async () => {
      const agents = await AgentStore.listAgents();
      expect(agents).to.have.length(0);
    });

    it("should sort default agent first", async () => {
      await AgentStore.saveAgent(makeAgent({ id: "normal", default: false }));
      await AgentStore.saveAgent(makeAgent({ id: "default-one", default: true }));
      const agents = await AgentStore.listAgents();
      expect(agents[0].id).to.equal("default-one");
    });
  });

  describe("getDefaultAgent", () => {
    it("should return agent with default=true", async () => {
      await AgentStore.saveAgent(makeAgent({ id: "the-default", default: true }));
      await AgentStore.saveAgent(makeAgent({ id: "not-default", default: false }));
      const def = await AgentStore.getDefaultAgent();
      expect(def).to.not.be.null;
      expect(def!.id).to.equal("the-default");
    });

    it("should return null when no default set", async () => {
      await AgentStore.saveAgent(makeAgent({ id: "no-default", default: false }));
      const def = await AgentStore.getDefaultAgent();
      expect(def).to.be.null;
    });
  });

  describe("removeAgent", () => {
    it("should delete agent by ID", async () => {
      await AgentStore.saveAgent(makeAgent({ id: "to-remove" }));
      await AgentStore.removeAgent("to-remove");
      const result = await AgentStore.getAgent("to-remove");
      expect(result).to.be.null;
    });
  });

  describe("getAgentCount", () => {
    it("should return correct count", async () => {
      await AgentStore.saveAgent(makeAgent({ id: "a" }));
      await AgentStore.saveAgent(makeAgent({ id: "b" }));
      await AgentStore.saveAgent(makeAgent({ id: "c" }));
      const count = await AgentStore.getAgentCount();
      expect(count).to.equal(3);
    });
  });

  describe("saveBinding / getBinding", () => {
    it("should save and retrieve a route binding", async () => {
      const binding = makeBinding();
      await AgentStore.saveBinding(binding, 100);
      const retrieved = await AgentStore.getBinding(binding.id);
      expect(retrieved).to.not.be.null;
      expect(retrieved!.id).to.equal(binding.id);
      expect(retrieved!.agentId).to.equal("agent-1");
    });

    it("should return null for non-existent binding", async () => {
      const result = await AgentStore.getBinding("nonexistent");
      expect(result).to.be.null;
    });
  });

  describe("listBindings", () => {
    it("should return all bindings", async () => {
      await AgentStore.saveBinding(makeBinding({ id: "r1", priority: 10 }));
      await AgentStore.saveBinding(makeBinding({ id: "r2", priority: 20 }));
      const bindings = await AgentStore.listBindings();
      expect(bindings).to.have.length(2);
    });

    it("should sort by priority descending", async () => {
      await AgentStore.saveBinding(makeBinding({ id: "low", priority: 10 }), 10);
      await AgentStore.saveBinding(makeBinding({ id: "high", priority: 200 }), 200);
      const bindings = await AgentStore.listBindings();
      expect(bindings[0].id).to.equal("high");
    });
  });

  describe("removeBinding", () => {
    it("should delete binding by ID", async () => {
      await AgentStore.saveBinding(makeBinding({ id: "to-remove" }));
      await AgentStore.removeBinding("to-remove");
      const result = await AgentStore.getBinding("to-remove");
      expect(result).to.be.null;
    });
  });
});
