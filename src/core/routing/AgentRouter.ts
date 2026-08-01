/**
 * Agent Router - Context-based agent routing for Leadero
 *
 * Routes messages to different agents/souls based on:
 * 1. Command keyword match (highest priority)
 * 2. IM channel match
 * 3. Zotero UI context match
 * 4. Default agent (fallback)
 */

import type {
  AgentConfig,
  RouteBinding,
  RouteInput,
  ResolvedRoute,
} from "./types";
import * as AgentStore from "./AgentStore";
import SoulManager from "../soul/SoulManager";
import { getPrefDynamic } from "../../utils/prefs";
import providerHealthChecker from "../search/ProviderHealthChecker";

/**
 * Patent tools are injected when at least one patent provider has confirmed connectivity
 * (health = "ok"), or falls back to "any key configured" if health checks haven't run yet.
 */
function patentTools(): string[] {
  const hasOk = providerHealthChecker.getAvailablePatentProviders().length > 0;
  if (hasOk) return ["search-patents", "get-patent-details"];
  // Fallback: no health data yet, check raw key presence
  const hasKey =
    !!getPrefDynamic("apis.uspto.apiKey") ||
    !!getPrefDynamic("apis.epo.consumerKey") ||
    !!getPrefDynamic("apis.lens.token") ||
    !!getPrefDynamic("apis.pqai.token") ||
    !!getPrefDynamic("apis.jpo.apiKey") ||
    !!getPrefDynamic("apis.kipris.apiKey");
  return hasKey ? ["search-patents", "get-patent-details"] : [];
}

/**
 * Methodology fragment ids bound to each preset agent. Centralized so both
 * seedDefaults (new installs) and patchPresetMethodologyIds (existing installs)
 * read the same source of truth. Agents not listed here get no methodology.
 */
const PRESET_METHODOLOGY_MAP: Record<string, string[]> = {
  "writing-coach": [
    "writing-drafting",
    "polishing-core",
    "overclaim-checklist",
    "terminology-ledger",
  ],
  "peer-reviewer": ["review-core"],
  "rebuttal-strategist": ["response-rebuttal"],
};

/**
 * Reader Copilot tool whitelist — all single-paper operations.
 *
 * The sidebar serves EVERYTHING one can do with a single paper: reading,
 * annotation, note-building, citation/reference extraction, scoring, export.
 * Write tools are gated by ToolManager.isWriteTool() at execution time
 * (approval card shown automatically), so listing them here is safe.
 *
 * READER_GATED tools (mark-pdf-text, auto-annotate-sections) are only exposed
 * when the PDF is open in the Reader sidebar (setReaderSidebarMode), which is
 * exactly the sidebar context — they stay hidden in the standalone window.
 */
const READER_COPILOT_TOOLS: string[] = [
  // ── Content reading ──
  "read-section",
  "get-pdf-text",
  "get-pdf-body-text",
  "parse-pdf-to-markdown",
  "parse-paper-structure",
  "qa-paper-fulltext",
  "navigate-to-pdf",
  "summarize-paper",
  // ── Metadata & annotation reading ──
  "get-item",
  "get-annotations",
  "get-item-notes",
  "get-note-sections",
  "get-note-citations",
  "search-annotations",
  "detect-external-annotations",
  "get-reading-progress",
  "summarize-annotations",
  "sync-annotation-tags",
  "export-annotations-plain",
  "export-annotations-grouped",
  "export-annotations-structured",
  "export-annotated-images",
  // ── Text operations ──
  "explain-text",
  "summarize-section",
  "translate-text",
  "extract-paper-keywords",
  "analyze-image-deep",
  "analyze-pdf-structure",
  // ── Visual / structural analysis ──
  "extract-paper-images",
  "extract-pdf-tables",
  "analyze-paper-figures",
  // ── Note writing (single-paper notes) ──
  "create-note",
  "append-to-note",
  "replace-in-note",
  "replace-note-content",
  "insert-at-heading",
  "delete-note",
  "save-image-as-note",
  "add-citation-to-note",
  "export-notes",
  // ── Annotation writing (READER_GATED — sidebar-only) ──
  "mark-pdf-text",
  "update-annotation",
  "delete-annotation",
  "auto-annotate-sections",
  "batch-annotate-comments",
  // ── Single-paper metadata writing ──
  "update-item-field",
  "set-reading-status",
  "modify-tags",
  "suggest-tags",
  // ── Single-paper references / citations ──
  "extract-paper-references",
  "analyze-references",
  "link-citations",
  "import-missing-references",
  "resolve-references",
  "link-extracted-references",
  "find-inline-citations",
  "find-item-backlinks",
  // ── Single-paper attachments ──
  "download-and-attach-pdf",
  "download-pdf-from-url",
  "attach-web-snapshot",
  // ── Single-paper evaluation & export ──
  "score-paper",
  "format-review",
  "format-citation",
  "export-citations",
  "export-bibtex",
  "generate-bibliography",
  // ── Recommendation based on a single paper ──
  "recommend-papers",
  "discover-related-papers",
];

/**
 * Preset tool-whitelist patches for non-destructive migration. Maps preset agent
 * id → its canonical tools array. Used by patchPresetTools() to backfill tools
 * onto preset agents from installs that pre-date a whitelist expansion, WITHOUT
 * bumping AgentStore.SCHEMA_VERSION (which would DELETE all user customizations).
 */
const PRESET_TOOLS_MAP: Record<string, readonly string[]> = {
  "reader-copilot": READER_COPILOT_TOOLS,
};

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
    await this.patchPresetMethodologyIds();
    await this.patchPresetTools();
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

  /**
   * Minimal migration: backfill methodologyIds onto preset agents from an install
   * that pre-dates this field. Does NOT bump AgentStore.SCHEMA_VERSION (which would
   * DELETE all agents/routes and lose user customizations). Only adds the field
   * where missing; preserves every other field the user may have edited. Idempotent.
   */
  private async patchPresetMethodologyIds(): Promise<void> {
    for (const [id, agent] of this.agents) {
      if (agent.level !== "preset") continue;
      if (agent.methodologyIds !== undefined) continue;
      const ids = PRESET_METHODOLOGY_MAP[id];
      if (!ids || ids.length === 0) continue;
      await this.updateAgent(id, { methodologyIds: ids });
      Zotero.debug(
        `[Leadero] methodology patched onto preset agent "${id}": ${ids.join(", ")}`,
      );
    }
  }

  /**
   * Non-destructive tool-whitelist migration. Backfills the canonical tools array
   * onto preset agents whose whitelist has been expanded in a newer version. Only
   * updates when the stored tools array is missing any tool the canonical list
   * requires (additive-only — never removes tools the user may have added). Does
   * NOT bump AgentStore.SCHEMA_VERSION. Idempotent.
   */
  private async patchPresetTools(): Promise<void> {
    for (const [id, agent] of this.agents) {
      if (agent.level !== "preset") continue;
      const canonical = PRESET_TOOLS_MAP[id];
      if (!canonical || canonical.length === 0) continue;
      const current = agent.tools ?? [];
      // Additive: only patch if any canonical tool is absent from current
      const currentSet = new Set(current);
      const missing = canonical.filter((t) => !currentSet.has(t));
      if (missing.length === 0) continue;
      // Union: keep user-added tools, add any missing canonical tools
      const merged = [...new Set([...current, ...canonical])];
      await this.updateAgent(id, { tools: merged });
      Zotero.debug(
        `[Leadero] tools patched onto preset agent "${id}": added ${missing.length} (${missing.join(", ")})`,
      );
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

  async updateAgent(
    id: string,
    patch: Partial<AgentConfig>,
  ): Promise<AgentConfig | null> {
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

  // NOTE (2026-08 audit): resolve() is currently DEAD CODE — no production
  // caller invokes it. Runtime agent selection is hardcoded in
  // src/bridge/handlers/sendMessage.ts (resolveRoutingConfig), which only
  // auto-routes reader-copilot in sidebar-with-item mode; all other souls
  // require manual selection. The 6 seeded RouteBindings below are persisted
  // and exposed read-only via LeaderoAPI.listBindings() for display, but
  // their priority/command/context matching is never evaluated at runtime.
  //
  // Wiring resolve() into sendMessage is non-trivial: the command matcher
  // uses includes() on raw message text, which would mis-route any free-text
  // containing keywords like "tags"/"health"/"compare". Proper wiring needs
  // slash-command gating first. See research-lifecycle-audit.md §3.1 and
  // research-lifecycle-implementation-guide.md WS4.
  resolve(input: RouteInput): ResolvedRoute {
    // 1. Command keyword match (highest priority)
    if (input.command) {
      const cmd = input.command.toLowerCase().trim();
      for (const binding of this.bindings) {
        if (binding.match.command) {
          const keywords = binding.match.command
            .toLowerCase()
            .split(",")
            .map((k) => k.trim());
          if (keywords.some((kw) => cmd.startsWith(kw) || cmd.includes(kw))) {
            const agent = this.agents.get(binding.agentId);
            if (agent) {
              return { agentId: agent.id, agent, matchedBy: "binding.command" };
            }
          }
        }
      }
    }

    // 2. Context match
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

    // Patent tools injected conditionally (see patentTools() at top of file).
    const patentToolIds = patentTools();

    const teamAgentDefs: Array<{
      id: string;
      name: string;
      description: string;
      tools: string[];
      permissions: AgentConfig["permissions"];
    }> = [
      {
        id: "reader-copilot",
        name: "Reader Copilot",
        description:
          "PDF reading companion — explain text, summarize sections, define terms in paper context",
        tools: READER_COPILOT_TOOLS,
        permissions: {
          autoApprove: [
            "get-item",
            "get-annotations",
            "get-item-notes",
            "get-note-sections",
            "get-pdf-text",
            "read-section",
            "get-pdf-body-text",
            "extract-paper-images",
            "extract-pdf-tables",
            "translate-text",
          ],
        },
      },
      {
        id: "synthesis-agent",
        name: "Cross-Paper Analyst",
        description: "Cross-paper Q&A, comparison, and synthesis specialist",
        tools: [
          "qa-cross-papers",
          "search-library",
          "get-annotations",
          "get-item-notes",
          "get-item",
          "get-pdf-text",
          "extract-paper-images",
          "extract-pdf-tables",
          "get-pdf-body-text",
          "extract-paper-keywords",
          "extract-paper-references",
          "extract-user-profile",
          "get-user-memory",
          "search-user-memory",
          "remember-fact",
          ...patentToolIds,
        ],
        permissions: {
          autoApprove: [
            "search-library",
            "get-item",
            "get-annotations",
            "get-item-notes",
            "get-pdf-text",
          ],
        },
      },
      {
        id: "digest-agent",
        name: "Annotation Synthesizer",
        description:
          "Cluster annotations by topic and generate structured synthesis notes",
        tools: [
          "cluster-annotations",
          "synthesize-notes",
          "get-annotations",
          "get-item-notes",
          "create-note",
          "get-user-memory",
          "search-user-memory",
          "extract-user-profile",
        ],
        permissions: {
          autoApprove: [
            "get-annotations",
            "get-item-notes",
            "cluster-annotations",
          ],
          alwaysConfirm: ["synthesize-notes"],
        },
      },
      {
        id: "organization-master",
        name: "Organization Master",
        description:
          "Library organization specialist — duplicates, tags, collections, metadata, health checks",
        tools: [
          // Read-only diagnostics
          "get-item",
          "search-library",
          "list-collections",
          "get-annotations",
          "list-missing-pdfs",
          "find-duplicates",
          "batch-check-attachments",
          "get-reading-progress",
          "extract-paper-keywords",
          "suggest-tags",
          "analyze-domain-trends",
          "score-paper",
          "rank-items-by-relevance",
          // New diagnostic tools
          "analyze-tags",
          "get-library-stats",
          "library-health-report",
          // Modification tools
          "modify-tags",
          "merge-tags",
          "create-collection",
          "add-to-collection",
          "remove-from-collection",
          "move-items-to-collection",
          "delete-collection",
          "update-item-field",
          "batch-update-item-fields",
          "batch-normalize-metadata",
          "batch-format-creators",
          "merge-duplicates",
          "merge-duplicate-sets",
          "batch-merge-duplicates",
          "batch-rename-attachments",
          "batch-move-attachments",
          "download-and-attach-pdf",
          "scan-library-retractions",
          "check-item-retraction",
          "create-note",
          "append-to-note",
          "recommend-reading-list",
        ],
        permissions: {
          autoApprove: [
            "get-item",
            "search-library",
            "list-collections",
            "get-annotations",
            "list-missing-pdfs",
            "find-duplicates",
            "batch-check-attachments",
            "get-reading-progress",
            "extract-paper-keywords",
            "suggest-tags",
            "analyze-domain-trends",
            "score-paper",
            "rank-items-by-relevance",
            "analyze-tags",
            "get-library-stats",
            "library-health-report",
            "recommend-reading-list",
            "scan-library-retractions",
          ],
          alwaysConfirm: [
            "merge-duplicates",
            "merge-duplicate-sets",
            "batch-merge-duplicates",
            "delete-collection",
            "batch-move-attachments",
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
        tools: def.tools,
        permissions: def.permissions,
        createdAt: now,
        updatedAt: now,
      });
    }

    // === Preset agents with domain-scoped tools (level: "preset") ===
    const PRESET_BASE = [
      // Shared: read paper metadata, search library, notes, user memory
      "get-item",
      "get-annotations",
      "get-pdf-text",
      "search-library",
      "get-item-notes",
      "extract-paper-keywords",
      "extract-paper-references",
      "create-note",
      "append-to-note",
      "replace-note-content",
      "get-user-memory",
      "search-user-memory",
      "remember-fact",
      "record-profile-dimension",
    ];

    // Inject patent tools at the end of PRESET_BASE so all preset agents inherit them
    // when patent is enabled + configured.
    if (patentToolIds.length) PRESET_BASE.push(...patentToolIds);

    const presetAgentDefs: Array<{
      id: string;
      name: string;
      description: string;
      tools: readonly string[];
      permissions: AgentConfig["permissions"];
    }> = [
      {
        id: "peer-reviewer",
        name: "Peer Reviewer",
        description:
          "Rigorous yet constructive academic peer reviewer with actionable improvement suggestions",
        tools: [
          ...PRESET_BASE,
          "get-pdf-body-text",
          "parse-pdf-to-markdown",
          "parse-paper-structure",
          "analyze-pdf-structure",
          "extract-pdf-tables",
          "extract-paper-images",
          "analyze-paper-figures",
          "score-paper",
          "summarize-paper",
          "qa-paper-fulltext",
          "format-review",
          "list-format-templates",
          "check-citations",
          "suggest-citations",
          "get-note-sections",
          "recommend-papers",
          "search-online-papers",
        ],
        permissions: {
          autoApprove: [
            "get-item",
            "get-annotations",
            "get-pdf-text",
            "get-pdf-body-text",
            "extract-paper-images",
            "extract-pdf-tables",
            "extract-paper-keywords",
            "extract-paper-references",
            "get-user-memory",
            "search-user-memory",
            "get-item-notes",
            "search-library",
            "get-note-sections",
            "analyze-pdf-structure",
            "parse-paper-structure",
          ],
        },
      },
      {
        id: "writing-coach",
        name: "Writing Coach",
        description:
          "Patient academic writing coach who teaches through structured guidance, not rewriting",
        tools: [
          ...PRESET_BASE,
          "translate-text",
          "format-citation",
          "generate-bibliography",
          "export-docx",
          "export-formatted-docx",
          "export-notes",
          "export-bibtex",
          "insert-at-heading",
          "replace-in-note",
          "list-format-templates",
          "get-pdf-body-text",
          "parse-paper-structure",
          "get-note-sections",
        ],
        permissions: {
          autoApprove: [
            "get-item",
            "get-annotations",
            "get-pdf-text",
            "get-pdf-body-text",
            "extract-paper-keywords",
            "get-user-memory",
            "search-user-memory",
            "get-item-notes",
            "search-library",
            "get-note-sections",
          ],
        },
      },
      {
        id: "rebuttal-strategist",
        name: "Rebuttal Strategist",
        description:
          "Calm rebuttal specialist who crafts diplomatically effective peer review responses",
        tools: [
          ...PRESET_BASE,
          "get-pdf-body-text",
          "parse-paper-structure",
          "search-online-papers",
          "search-web",
          "visit-webpage",
          "find-item-backlinks",
          "trace-citation-chain",
          "cross-analyze-papers",
          "qa-cross-papers",
          "get-note-sections",
        ],
        permissions: {
          autoApprove: [
            "get-item",
            "get-annotations",
            "get-pdf-text",
            "get-pdf-body-text",
            "extract-paper-keywords",
            "extract-paper-references",
            "get-user-memory",
            "search-user-memory",
            "get-item-notes",
            "search-library",
            "get-note-sections",
          ],
        },
      },
      {
        id: "translation-bridge",
        name: "Translation Bridge",
        description:
          "Precise academic translation specialist maintaining terminology consistency across Chinese-English",
        tools: [
          ...PRESET_BASE,
          "translate-text",
          "read-clipboard",
          "search-web",
          "visit-webpage",
          "export-docx",
          "export-formatted-docx",
          "format-citation",
          "get-pdf-body-text",
        ],
        permissions: {
          autoApprove: [
            "get-item",
            "get-annotations",
            "get-pdf-text",
            "get-pdf-body-text",
            "extract-paper-keywords",
            "get-user-memory",
            "search-user-memory",
          ],
        },
      },
      {
        id: "lab-senior",
        name: "Lab Senior",
        description:
          "Friendly experienced lab senior sharing practical academic survival wisdom",
        tools: [
          ...PRESET_BASE,
          "get-pdf-body-text",
          "summarize-paper",
          "search-online-papers",
          "search-web",
          "visit-webpage",
          "recommend-papers",
          "recommend-journals",
          "analyze-journal-fit",
          "discover-related-papers",
          "rank-items-by-relevance",
          "get-reading-progress",
        ],
        permissions: {
          autoApprove: [
            "get-item",
            "get-annotations",
            "get-pdf-text",
            "get-pdf-body-text",
            "extract-paper-keywords",
            "get-user-memory",
            "search-user-memory",
            "get-item-notes",
            "search-library",
            "search-online-papers",
            "search-web",
            "recommend-papers",
            "recommend-journals",
            "rank-items-by-relevance",
            "get-reading-progress",
          ],
        },
      },
      {
        id: "devils-advocate",
        name: "Devil's Advocate",
        description:
          "Sharp intellectual challenger who systematically questions assumptions and identifies logical weaknesses",
        tools: [
          ...PRESET_BASE,
          "get-pdf-body-text",
          "parse-paper-structure",
          "qa-paper-fulltext",
          "cross-analyze-papers",
          "search-online-papers",
          "discover-related-papers",
          "recommend-papers",
          "check-citations",
          "suggest-citations",
          "find-research-gaps",
        ],
        permissions: {
          autoApprove: [
            "get-item",
            "get-annotations",
            "get-pdf-text",
            "get-pdf-body-text",
            "extract-paper-keywords",
            "extract-paper-references",
            "get-user-memory",
            "search-user-memory",
            "get-item-notes",
            "search-library",
            "search-online-papers",
            "recommend-papers",
            "check-citations",
            "suggest-citations",
          ],
        },
      },
      {
        id: "design-advisor",
        name: "Design Advisor",
        description:
          "Rigorous research design advisor who builds study designs through estimand-first constraint analysis",
        tools: [
          ...PRESET_BASE,
          "get-pdf-body-text",
          "parse-pdf-to-markdown",
          "parse-paper-structure",
          "extract-pdf-tables",
          "qa-paper-fulltext",
          "cross-analyze-papers",
          "search-online-papers",
          "recommend-papers",
          "check-citations",
          "score-paper",
          "summarize-paper",
        ],
        permissions: {
          autoApprove: [
            "get-item",
            "get-annotations",
            "search-library",
            "recommend-papers",
            "parse-paper-structure",
            "check-citations",
            "score-paper",
            "summarize-paper",
            "get-pdf-body-text",
            "parse-pdf-to-markdown",
            "qa-paper-fulltext",
            "cross-analyze-papers",
            "search-online-papers",
            "extract-pdf-tables",
          ],
        },
      },
    ];

    for (const def of presetAgentDefs) {
      const soul = SoulManager.buildEmbeddedSoul(def.id);
      if (!soul) continue;
      await AgentStore.saveAgent({
        id: def.id,
        name: def.name,
        description: def.description,
        soulId: def.id,
        level: "preset",
        soul,
        tools: [...def.tools],
        permissions: def.permissions,
        methodologyIds: PRESET_METHODOLOGY_MAP[def.id],
        createdAt: now,
        updatedAt: now,
      });
    }

    // === RouteBindings ===
    const defaultBindings: Array<{ binding: RouteBinding; priority: number }> =
      [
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
            comment:
              "digest/synthesize/cluster commands → annotation synthesizer",
            match: { command: "digest,synthesize,cluster" },
          },
          priority: 20,
        },
        {
          binding: {
            id: "route-command-organization",
            agentId: "organization-master",
            comment: "Organization keywords → Organization Master",
            match: { command: "organize,cleanup,health,duplicates,tags" },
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

    // === Datasource Manager preset agent ===
    // Registered last so its tool whitelist + permission matrix are defined in
    // isolation (presets/datasource-manager.ts). Dynamic import avoids a static
    // dependency cycle: the preset module imports routing/types only, but
    // keeping it dynamic matches the pattern used for other lazy-registered
    // modules and keeps seedDefaults' import surface minimal.
    try {
      const { datasourceManagerPreset } =
        await import("../agent/presets/datasource-manager");
      const soul = SoulManager.buildEmbeddedSoul(
        datasourceManagerPreset.soulId,
      );
      if (!soul) {
        Zotero.debug(
          "[Leadero] datasource-manager preset skipped: soul '" +
            datasourceManagerPreset.soulId +
            "' failed to load (check addon/content/souls/datasource-manager.md frontmatter)",
        );
      } else {
        await this.addAgent({
          ...datasourceManagerPreset,
          soul,
          createdAt: now,
          updatedAt: now,
        });
      }
    } catch (e) {
      // Don't let a preset registration failure abort the rest of seedDefaults.
      Zotero.debug(
        "[Leadero] datasource-manager preset registration error: " + e,
      );
    }
  }
}

export default new AgentRouter();
