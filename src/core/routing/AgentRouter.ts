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
import { getPref } from "../../utils/prefs";

class AgentRouter {
  private agents: Map<string, AgentConfig> = new Map();
  private bindings: RouteBinding[] = [];
  private defaultAgent: AgentConfig | null = null;
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    await AgentStore.initialize();

    // Seed default agents if none exist
    const count = await AgentStore.getAgentCount();
    if (count === 0) {
      await this.seedDefaults();
    } else {
      // Create agents for newly added souls (for existing users upgrading)
      await this.seedMissingSoulAgents();
      // Merge updated skills into existing team agents (for upgrades)
      await this.mergeTeamAgentUpdates();
      // Sync agent name from soul definitions
      await this.syncAgentMetadata();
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

  /**
   * Merge updated skills/permissions into existing team agents on upgrade.
   * Only adds new skills — never removes skills the user may have added manually.
   */
  private async mergeTeamAgentUpdates(): Promise<void> {
    // Get the latest team agent definitions from seedDefaults logic
    const updates: Record<string, { name?: string; description?: string; skills?: string[]; permissions?: AgentConfig["permissions"] }> = {};

    // Reuse the same definitions as seedDefaults for consistency
    updates["reader-copilot"] = {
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
    };
    updates["synthesis-agent"] = {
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
    };
    updates["digest-agent"] = {
      name: "Annotation Synthesizer",
      description: "Cluster annotations by topic and generate structured synthesis notes",
      skills: ["cluster-annotations", "synthesize-notes", "get-annotations", "list-item-notes", "create-note",
        "get-user-memory", "search-user-memory", "extract-user-profile"],
      permissions: {
        autoApprove: ["get-annotations", "list-item-notes", "cluster-annotations"],
        alwaysConfirm: ["synthesize-notes"],
      },
    };
    updates["organization-master"] = {
      name: "Organization Master",
      description: "Library organization specialist — duplicates, tags, collections, metadata, health checks",
      skills: [
        "get-item", "search-library", "list-collections", "get-annotations",
        "check-missing-pdfs", "find-duplicates", "batch-validate-attachments",
        "get-reading-progress", "extract-paper-keywords", "suggest-tags",
        "analyze-domain-trends", "score-paper", "rank-items-by-relevance",
        "analyze-tags", "get-library-stats", "library-health-report",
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
    };

    for (const [agentId, patch] of Object.entries(updates)) {
      const existing = this.agents.get(agentId);
      if (!existing) continue;

      let changed = false;

      // Sync name/description from latest definitions
      if (patch.name && existing.name !== patch.name) {
        existing.name = patch.name;
        changed = true;
      }
      if (patch.description && existing.description !== patch.description) {
        existing.description = patch.description;
        changed = true;
      }

      // Merge skills: add new ones without removing existing
      if (patch.skills) {
        const currentSkills = new Set(existing.skills || []);
        for (const skill of patch.skills) {
          if (!currentSkills.has(skill)) {
            currentSkills.add(skill);
            changed = true;
          }
        }
        if (changed) {
          existing.skills = [...currentSkills];
        }
      }

      // Update permissions: replace with latest defaults
      if (patch.permissions && changed) {
        existing.permissions = patch.permissions;
      }

      if (changed) {
        await AgentStore.saveAgent(existing);
      }
    }
  }

  /**
   * Create agents for souls that were added after initial DB seeding.
   * Uses the same logic as the first loop in seedDefaults().
   */
  private async seedMissingSoulAgents(): Promise<void> {
    try {
      const SoulManager = (await import("../soul/SoulManager")).default;
      await SoulManager.initialize();
      const souls = SoulManager.listSouls();

      const existingIds = new Set((await AgentStore.listAgents()).map(a => a.id));

      for (const soul of souls) {
        if (existingIds.has(soul.id)) continue;
        const agent: AgentConfig = {
          id: soul.id,
          name: soul.name || soul.id,
          description: soul.personality,
          soulId: soul.id,
          default: soul.id === "default",
        };
        await AgentStore.saveAgent(agent);
      }
    } catch {
      // SoulManager unavailable — skip silently
    }
  }

  /**
   * Sync agent name from soul definitions so DB stays in sync after updates.
   * Only syncs name — description is managed by seedDefaults/mergeTeamAgentUpdates
   * and should not be overwritten by soul.personality.
   */
  private async syncAgentMetadata(): Promise<void> {
    try {
      const SoulManager = (await import("../soul/SoulManager")).default;
      await SoulManager.initialize();
      const souls = SoulManager.listSouls();
      const soulMap = new Map(souls.map(s => [s.id, s]));

      for (const [agentId, agent] of this.agents) {
        const soul = soulMap.get(agent.soulId || agentId);
        if (!soul) continue;
        let changed = false;
        if (soul.name && agent.name !== soul.name) {
          agent.name = soul.name;
          changed = true;
        }
        if (changed) {
          await AgentStore.saveAgent(agent);
        }
      }
    } catch {
      // SoulManager unavailable — skip silently
    }
  }

  private async seedDefaults(): Promise<void> {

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
      // Fallback: create a single default agent
      await AgentStore.saveAgent({
        id: "default",
        name: "Leadero Assistant",
        description: "Default Leadero assistant",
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
        soulId: "synthesis-agent",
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
        soulId: "digest-agent",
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
        soulId: "organization-master",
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
    for (const agent of teamAgents) {
      await AgentStore.saveAgent(agent);
    }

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
