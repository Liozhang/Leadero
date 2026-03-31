/**
 * Agent Router - Context-based agent routing for Zotero Claw
 *
 * Routes messages to different agents/souls based on:
 * 1. Command keyword match (highest priority)
 * 2. IM channel match
 * 3. Zotero UI context match
 * 4. Default agent (fallback)
 */

import type { AgentConfig, RouteBinding, RouteInput, ResolvedRoute } from "./types";
import * as AgentStore from "./AgentStore";
import { getPref } from "../../utils/prefs";
import { log, logError } from "../../utils/logger";

class AgentRouter {
  private agents: Map<string, AgentConfig> = new Map();
  private bindings: RouteBinding[] = [];
  private defaultAgent: AgentConfig | null = null;
  private initialized = false;

  /**
   * Initialize router - load agents and bindings from DB
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    await AgentStore.initialize();

    // Seed default agents if none exist
    const count = await AgentStore.getAgentCount();
    if (count === 0) {
      await this.seedDefaults();
    }

    await this.reload();
    this.initialized = true;
    log(`AgentRouter initialized (${this.agents.size} agents, ${this.bindings.length} routes)`);
  }

  /**
   * Reload agents and bindings from DB
   */
  async reload(): Promise<void> {
    const agents = await AgentStore.listAgents();
    this.agents.clear();
    for (const agent of agents) {
      this.agents.set(agent.id, agent);
      if (agent.default) {
        this.defaultAgent = agent;
      }
    }

    this.bindings = await AgentStore.listBindings();

    // Fallback: first agent becomes default if none marked
    if (!this.defaultAgent && this.agents.size > 0) {
      this.defaultAgent = this.agents.values().next().value!;
    }
  }

  destroy(): void {
    this.agents.clear();
    this.bindings = [];
    this.defaultAgent = null;
    this.initialized = false;
  }

  // ==================== Agent CRUD ====================

  async addAgent(config: AgentConfig): Promise<void> {
    await AgentStore.saveAgent(config);
    this.agents.set(config.id, config);
    if (config.default) {
      // Clear previous default
      for (const [id, agent] of this.agents) {
        if (id !== config.id && agent.default) {
          agent.default = false;
          await AgentStore.saveAgent(agent);
        }
      }
      this.defaultAgent = config;
    }
    log(`Agent added: ${config.id} (${config.name})`);
  }

  async removeAgent(id: string): Promise<void> {
    await AgentStore.removeAgent(id);
    this.agents.delete(id);
    if (this.defaultAgent?.id === id) {
      this.defaultAgent = this.agents.values().next().value ?? null;
    }
    log(`Agent removed: ${id}`);
  }

  async updateAgent(id: string, patch: Partial<AgentConfig>): Promise<AgentConfig | null> {
    const existing = this.agents.get(id);
    if (!existing) return null;

    const updated = { ...existing, ...patch, id };
    await AgentStore.saveAgent(updated);
    this.agents.set(id, updated);

    if (patch.default) {
      for (const [aid, agent] of this.agents) {
        if (aid !== id && agent.default) {
          agent.default = false;
          await AgentStore.saveAgent(agent);
        }
      }
      this.defaultAgent = updated;
    }

    return updated;
  }

  getAgent(id: string): AgentConfig | undefined {
    return this.agents.get(id);
  }

  listAgents(): AgentConfig[] {
    return Array.from(this.agents.values());
  }

  // ==================== Binding CRUD ====================

  async addBinding(binding: RouteBinding, priority?: number): Promise<void> {
    await AgentStore.saveBinding(binding, priority);
    await this.reload();
    log(`Route binding added: ${binding.id} → ${binding.agentId}`);
  }

  async removeBinding(id: string): Promise<void> {
    await AgentStore.removeBinding(id);
    this.bindings = this.bindings.filter((b) => b.id !== id);
    log(`Route binding removed: ${id}`);
  }

  listBindings(): RouteBinding[] {
    return [...this.bindings];
  }

  // ==================== Route Resolution ====================

  /**
   * Resolve the best agent for a given input
   */
  resolve(input: RouteInput): ResolvedRoute {
    // 1. Command keyword match (highest priority)
    if (input.command) {
      const cmd = input.command.toLowerCase().trim();
      for (const binding of this.bindings) {
        if (binding.match.command) {
          const keywords = binding.match.command.toLowerCase().split(",").map((k) => k.trim());
          if (keywords.some((kw) => cmd.startsWith(kw) || cmd.includes(kw))) {
            const agent = this.agents.get(binding.agentId);
            if (agent) {
              return { agentId: agent.id, agent, matchedBy: "binding.command" };
            }
          }
        }
      }
    }

    // 2. Channel match
    if (input.channel) {
      for (const binding of this.bindings) {
        if (binding.match.channel === input.channel) {
          const agent = this.agents.get(binding.agentId);
          if (agent) {
            return { agentId: agent.id, agent, matchedBy: "binding.channel" };
          }
        }
      }
    }

    // 3. Context match
    if (input.context) {
      for (const binding of this.bindings) {
        if (binding.match.context === input.context) {
          const agent = this.agents.get(binding.agentId);
          if (agent) {
            return { agentId: agent.id, agent, matchedBy: "binding.context" };
          }
        }
      }
    }

    // 4. Default agent
    if (this.defaultAgent) {
      return {
        agentId: this.defaultAgent.id,
        agent: this.defaultAgent,
        matchedBy: "default",
      };
    }

    // Should never reach here if properly initialized
    throw new Error("No agent available - router not initialized");
  }

  // ==================== Private ====================

  /**
   * Seed default agents based on existing souls
   */
  private async seedDefaults(): Promise<void> {
    log("Seeding default agents from SoulManager...");

    try {
      const SoulManager = (await import("../soul/SoulManager")).default;
      await SoulManager.initialize();
      const souls = SoulManager.listSouls();

      for (const soul of souls) {
        const agent: AgentConfig = {
          id: soul.id,
          name: soul.name || soul.id,
          description: soul.personality,
          soulId: soul.id,
          default: soul.id === "default",
        };
        await AgentStore.saveAgent(agent);
      }
    } catch (e) {
      logError("Failed to seed agents from SoulManager:", e);
      // Fallback: create a single default agent
      await AgentStore.saveAgent({
        id: "default",
        name: "Claw Assistant",
        description: "Default Zotero Claw assistant",
        soulId: "default",
        default: true,
      });
    }

    // === Seed specialized team agents ===
    const teamAgents: AgentConfig[] = [
      {
        id: "reader-copilot",
        name: "Reader Copilot",
        description: "PDF reading companion — explain text, summarize sections, define terms in paper context",
        soulId: "reader-copilot",
        skills: ["explain-text", "summarize-section", "get-item", "get-annotations", "get-pdf-text", "create-note"],
      },
      {
        id: "synthesis-agent",
        name: "Cross-Paper Analyst",
        description: "Cross-paper Q&A, comparison, and synthesis specialist",
        soulId: "synthesis-agent",
        skills: ["cross-paper-qa", "compare-papers", "search-items", "get-annotations", "get-notes", "get-item"],
      },
      {
        id: "digest-agent",
        name: "Annotation Synthesizer",
        description: "Cluster annotations by topic and generate structured synthesis notes",
        soulId: "digest-agent",
        skills: ["cluster-annotations", "synthesize-notes", "get-annotations", "get-notes", "create-note"],
      },
    ];
    for (const agent of teamAgents) {
      await AgentStore.saveAgent(agent);
    }

    // Seed default route bindings
    const defaultBindings: Array<{ binding: RouteBinding; priority: number }> = [
      {
        binding: {
          id: "route-reader",
          agentId: "reader-copilot",
          comment: "Reader context → reader copilot agent",
          match: { context: "reader" },
        },
        priority: 20,
      },
      {
        binding: {
          id: "route-collection",
          agentId: "synthesis-agent",
          comment: "Collection context → cross-paper analyst",
          match: { context: "collection" },
        },
        priority: 15,
      },
      {
        binding: {
          id: "route-command-synthesis",
          agentId: "synthesis-agent",
          comment: "qa/compare commands → cross-paper analyst",
          match: { command: "qa,compare,cross-paper" },
        },
        priority: 20,
      },
      {
        binding: {
          id: "route-command-digest",
          agentId: "digest-agent",
          comment: "digest/synthesize/cluster commands → annotation synthesizer",
          match: { command: "digest,synthesize,cluster" },
        },
        priority: 20,
      },
      {
        binding: {
          id: "route-command",
          agentId: "default",
          comment: "Command mode → default soul",
          match: { context: "command" },
        },
        priority: 5,
      },
      {
        binding: {
          id: "route-chat",
          agentId: "default",
          comment: "Chat panel → default soul",
          match: { context: "chat" },
        },
        priority: 5,
      },
    ];

    for (const { binding, priority } of defaultBindings) {
      await AgentStore.saveBinding(binding, priority);
    }

    log("Default agents and routes seeded");
  }
}

// Singleton
export default new AgentRouter();
