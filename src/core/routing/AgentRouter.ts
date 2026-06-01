/**
 * Agent Router - Context-based agent routing for Leadero
 *
 * Routes messages to different agents/souls based on:
 * 1. Command keyword match (highest priority)
 * 2. IM channel match
 * 3. Zotero UI context match
 * 4. Default agent (fallback)
 */

import type { AgentConfig, RouteBinding, RouteInput, ResolvedRoute } from "./types";
import * as AgentStore from "./AgentStore";
import SoulManager from "../soul/SoulManager";
import { getPref } from "../../utils/prefs";

class AgentRouter {
  private agents: Map<string, AgentConfig> = new Map();
  private bindings: RouteBinding[] = [];
  private defaultAgent: AgentConfig | null = null;
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    await AgentStore.initialize();

    // Seed default agents if none exist (fresh install or schema upgrade cleared tables)
    const count = await AgentStore.getAgentCount();
    if (count === 0) {
      await this.seedDefaults();
    }

    await this.reload();
    this.initialized = true;
  }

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
      for (const [id, agent] of this.agents) {
        if (id !== config.id && agent.default) {
          agent.default = false;
          await AgentStore.saveAgent(agent);
        }
      }
      this.defaultAgent = config;
    }
  }

  async removeAgent(id: string): Promise<void> {
    await AgentStore.removeAgent(id);
    this.agents.delete(id);
    if (this.defaultAgent?.id === id) {
      this.defaultAgent = this.agents.values().next().value ?? null;
    }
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

  /** List agents visible to users (excludes system-level agents like default, user-memory). */
  listUserAgents(): AgentConfig[] {
    return Array.from(this.agents.values()).filter((a) => a.level !== "system");
  }

  // ==================== Binding CRUD ====================

  async addBinding(binding: RouteBinding, priority?: number): Promise<void> {
    await AgentStore.saveBinding(binding, priority);
    await this.reload();
  }

  async removeBinding(id: string): Promise<void> {
    await AgentStore.removeBinding(id);
    this.bindings = this.bindings.filter((b) => b.id !== id);
  }

  listBindings(): RouteBinding[] {
    return [...this.bindings];
  }

  // ==================== Route Resolution ====================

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

  private async seedDefaults(): Promise<void> {
    await SoulManager.initialize();
    const now = Date.now();

    // === System agents (level: "system") ===
    const systemAgentDefs = [
      { id: "default", name: "Leadero Assistant", isDefault: true },
      { id: "user-memory", name: "Memory Assistant", isDefault: false },
    ];

    for (const def of systemAgentDefs) {
      const soul = SoulManager.buildEmbeddedSoul(def.id);
      if (!soul) continue;
      const soulObj = SoulManager.getSoul(def.id);
      await AgentStore.saveAgent({
        id: def.id,
        name: def.name,
        description: soulObj?.personality,
        soulId: def.id,
        level: "system",
        soul,
        default: def.isDefault,
        createdAt: now,
        updatedAt: now,
      });
    }

    // === Preset agents with team config (level: "preset") ===
    const teamAgentDefs: Array<{
      id: string; name: string; description: string;
      skills: string[]; permissions: AgentConfig["permissions"];
    }> = [
      {
        id: "reader-copilot",
        name: "Reader Copilot",
        description: "PDF reading companion — explain text, summarize sections, define terms in paper context",
        skills: [
          "explain-text", "summarize-section", "get-item", "get-annotations", "get-pdf-text", "create-note",
          "extract-paper-images", "extract-pdf-tables", "analyze-pdf-structure", "parse-paper-structure",
          "get-pdf-body-text", "analyze-paper-figures", "extract-paper-keywords", "extract-paper-references",
          "extract-user-profile", "get-user-memory", "search-user-memory", "remember-fact",
          "record-profile-dimension", "forget-fact",
        ],
        permissions: {
          autoApprove: ["get-item", "get-annotations", "get-pdf-text", "extract-paper-images", "extract-pdf-tables", "get-pdf-body-text", "get-user-memory"],
        },
      },
      {
        id: "synthesis-agent",
        name: "Cross-Paper Analyst",
        description: "Cross-paper Q&A, comparison, and synthesis specialist",
        skills: [
          "qa-cross-papers", "search-library", "get-annotations", "list-item-notes", "get-item",
          "get-pdf-text", "extract-paper-images", "extract-pdf-tables", "get-pdf-body-text",
          "extract-paper-keywords", "extract-paper-references",
          "extract-user-profile", "get-user-memory", "search-user-memory", "remember-fact",
        ],
        permissions: {
          autoApprove: ["search-library", "get-item", "get-annotations", "list-item-notes", "get-pdf-text"],
        },
      },
      {
        id: "digest-agent",
        name: "Annotation Synthesizer",
        description: "Cluster annotations by topic and generate structured synthesis notes",
        skills: ["cluster-annotations", "synthesize-notes", "get-annotations", "list-item-notes", "create-note",
          "get-user-memory", "search-user-memory", "extract-user-profile"],
        permissions: {
          autoApprove: ["get-annotations", "list-item-notes", "cluster-annotations"],
          alwaysConfirm: ["synthesize-notes"],
        },
      },
      {
        id: "organization-master",
        name: "Organization Master",
        description: "Library organization specialist — duplicates, tags, collections, metadata, health checks",
        skills: [
          // Read-only diagnostics
          "get-item", "search-library", "list-collections", "get-annotations",
          "check-missing-pdfs", "find-duplicates", "batch-validate-attachments",
          "get-reading-progress", "extract-paper-keywords", "suggest-tags",
          "analyze-domain-trends", "score-paper", "rank-items-by-relevance",
          // New diagnostic skills
          "analyze-tags", "get-library-stats", "library-health-report",
          // Modification tools
          "modify-tags", "merge-tags",
          "create-collection", "add-to-collection", "remove-from-collection",
          "move-to-collection", "delete-collection",
          "update-item-field", "batch-update-item-fields",
          "batch-normalize-metadata", "batch-format-creators",
          "merge-duplicates", "merge-duplicate-sets", "batch-merge-duplicates",
          "batch-rename-attachments", "batch-move-attachments",
          "download-and-attach-pdf",
          "scan-retractions", "check-retraction",
          "create-note", "append-to-note",
          "recommend-reading-list",
        ],
        permissions: {
          autoApprove: [
            "get-item", "search-library", "list-collections", "get-annotations",
            "check-missing-pdfs", "find-duplicates", "batch-validate-attachments",
            "get-reading-progress", "extract-paper-keywords", "suggest-tags",
            "analyze-domain-trends", "score-paper", "rank-items-by-relevance",
            "analyze-tags", "get-library-stats", "library-health-report",
            "recommend-reading-list", "scan-retractions",
          ],
          alwaysConfirm: [
            "merge-duplicates", "merge-duplicate-sets", "batch-merge-duplicates",
            "delete-collection", "batch-move-attachments",
          ],
        },
      },
    ];

    for (const def of teamAgentDefs) {
      const soul = SoulManager.buildEmbeddedSoul(def.id);
      if (!soul) continue;
      await AgentStore.saveAgent({
        id: def.id,
        name: def.name,
        description: def.description,
        soulId: def.id,
        level: "preset",
        soul,
        skills: def.skills,
        permissions: def.permissions,
        createdAt: now,
        updatedAt: now,
      });
    }

    // === Preset agents without team config (level: "preset") ===
    const presetSoulIds = [
      "peer-reviewer", "writing-coach", "rebuttal-strategist",
      "translation-bridge", "methodology-consultant", "lab-senior",
      "devils-advocate",
    ];

    for (const id of presetSoulIds) {
      const soul = SoulManager.buildEmbeddedSoul(id);
      if (!soul) continue;
      const soulObj = SoulManager.getSoul(id);
      await AgentStore.saveAgent({
        id,
        name: soulObj?.name || id,
        description: soulObj?.personality,
        soulId: id,
        level: "preset",
        soul,
        createdAt: now,
        updatedAt: now,
      });
    }

    // === RouteBindings ===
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
          id: "route-command-organization",
          agentId: "organization-master",
          comment: "Organization keywords → Organization Master",
          match: { command: "organize,cleanup,health,duplicates,tags,去重,标签,分类,体检,整理" },
        },
        priority: 20,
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
  }
}

export default new AgentRouter();
