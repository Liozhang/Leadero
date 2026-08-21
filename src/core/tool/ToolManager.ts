import type {
  ToolConfig,
  ToolExecutionResult,
  Workflow,
  ToolParameter,
} from "../../types/tool";
import undoStore from "../agent/UndoStore";
import type { AITool, AIToolCall } from "../../types/ai";
import { parseWorkflow } from "./ToolParser";

import { builtinToolDefinitions } from "./builtin/definitions";
import { getPref, setPref, getPrefDynamic } from "../../utils/prefs";
import _progressTracker from "../progress/ProgressTracker";
import ConfigManager from "../../utils/config/ConfigManager";
import AIProviderRegistry from "../ai/AIProviderRegistry";
import {
  checkFeatureReadiness,
  createDefaultReadinessContext,
} from "../config/FeatureReadiness";
import type { AIFeature } from "../../types/config";
import { getString } from "../../utils/locale";
import { truncate } from "../../utils/truncate";
import { toErrorMessage } from "../../utils/error";
import toolResultCache from "../cache/ToolResultCache";
import providerHealthChecker from "../search/ProviderHealthChecker";
import {
  translateAndSummarize,
  deepLiteratureReview,
  citationChainAnalysis,
  batchAnnotate,
  paperGapAnalysis,
  autoTagging,
  draftPeerReview,
  formatReview,
} from "./builtin/workflows";

// ── Parameter validation ──────────────────────────────

import type { ToolErrorType } from "../../types/tool";

export function validateToolArgs(
  params: ToolParameter[],
  args: Record<string, any>,
): { valid: boolean; error?: string; errorType?: ToolErrorType } {
  for (const p of params) {
    const val = args[p.name];

    if (p.required && (val === undefined || val === null || val === "")) {
      return {
        valid: false,
        error: `Missing required parameter: "${p.name}" (${p.description})`,
        errorType: "invalid_arguments",
      };
    }
    if (val === undefined || val === null) continue;

    if (p.type === "number" && typeof val !== "number") {
      return {
        valid: false,
        error: `Parameter "${p.name}" must be a number, got ${typeof val}: ${JSON.stringify(val)}`,
        errorType: "invalid_arguments",
      };
    }
    if (p.type === "boolean" && typeof val !== "boolean") {
      return {
        valid: false,
        error: `Parameter "${p.name}" must be a boolean, got ${typeof val}`,
        errorType: "invalid_arguments",
      };
    }
    if (p.type === "string" && typeof val !== "string") {
      return {
        valid: false,
        error: `Parameter "${p.name}" must be a string, got ${typeof val}`,
        errorType: "invalid_arguments",
      };
    }
    if (p.type === "array" && !Array.isArray(val)) {
      return {
        valid: false,
        error: `Parameter "${p.name}" must be an array, got ${typeof val}`,
        errorType: "invalid_arguments",
      };
    }

    if (p.enum && p.enum.length > 0 && !p.enum.includes(val)) {
      return {
        valid: false,
        error: `Parameter "${p.name}" must be one of [${p.enum.join(", ")}], got "${val}"`,
        errorType: "invalid_arguments",
      };
    }

    if (p.type === "number") {
      if (p.minimum !== undefined && val < p.minimum) {
        return {
          valid: false,
          error: `Parameter "${p.name}" must be >= ${p.minimum}, got ${val}`,
          errorType: "invalid_arguments",
        };
      }
      if (p.maximum !== undefined && val > p.maximum) {
        return {
          valid: false,
          error: `Parameter "${p.name}" must be <= ${p.maximum}, got ${val}`,
          errorType: "invalid_arguments",
        };
      }
    }
  }
  return { valid: true };
}

/**
 * Prefix an error message with [errorType], avoiding double-prefix.
 * Handlers may already return bracketed prefixes; this ensures consistency.
 */
function tagError(msg: string, type: ToolErrorType): string {
  if (msg.startsWith("[")) return msg; // already tagged
  return `[${type}] ${msg}`;
}

// ── Lazy-loaded registry types (breaks circular ToolManager ↔ registry) ──
// Note: capturePreState / captureUndo are NOT declared here because the interface
// is reused across modules that do not all provide undo hooks. ToolManager accesses
// them via `(this._resolveExecTool() as any)` at the call sites below.

interface ToolExecute {
  [handler: string]: (...args: any[]) => Promise<any> | undefined;
}

interface ToolFeatureMap {
  [skillId: string]: AIFeature;
}

// ── ToolManager class ──────────────────────────────────────────────────

export class ToolManager {
  private tools: Map<string, ToolConfig> = new Map();
  private workflows: Map<string, Workflow> = new Map();
  private initialized = false;

  // Lazy-loaded registry (breaks circular ToolManager ↔ registry.ts).
  // registry.ts statically imports handler modules; some handlers dynamically
  // import AgentEngine / CitationNetwork / etc., which transitively import
  // ToolManager. Deferring the registry load until first tool dispatch lets
  // ToolManager finish construction before any handler module resolves.
  private _lazyExecTool: ToolExecute | null = null;
  private _lazyFeatureMap: ToolFeatureMap | null = null;

  // Cached embedding availability (null = not yet checked).
  // Updated asynchronously during initialize(); read synchronously by
  // isEmbeddingAvailable() which is called from _applyProviderHealth().
  private _embeddingAvailable: boolean | null = null;

  private _resolveExecTool(): ToolExecute {
    if (!this._lazyExecTool) {
      // require() to avoid circular dep with registry module.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require("./builtin/registry") as {
        executeTool: ToolExecute;
        TOOL_FEATURE_MAP: ToolFeatureMap;
      };
      this._lazyExecTool = mod.executeTool;
      this._lazyFeatureMap = mod.TOOL_FEATURE_MAP;
    }
    return this._lazyExecTool;
  }

  private _resolveFeatureMap(): ToolFeatureMap {
    if (!this._lazyFeatureMap) {
      this._resolveExecTool();
    }
    return this._lazyFeatureMap!;
  }

  // Builtin workflow content (multi-step workflows)
  private static readonly BUILTIN_WORKFLOWS: Array<{
    id: string;
    content: string;
  }> = [
    { id: "translate-and-summarize", content: translateAndSummarize },
    { id: "deep-literature-review", content: deepLiteratureReview },
    { id: "citation-chain-analysis", content: citationChainAnalysis },
    { id: "batch-annotate", content: batchAnnotate },
    { id: "paper-gap-analysis", content: paperGapAnalysis },
    { id: "auto-tagging", content: autoTagging },
    { id: "draft-peer-review", content: draftPeerReview },
    { id: "format-review", content: formatReview },
  ];

  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Register builtin tools
    this.registerBuiltinTools();

    // Load builtin workflows (multi-step workflows)
    this.loadWorkflows();

    this.initialized = true;

    // Fire-and-forget embedding availability check.
    // Failures are cached as false so tools annotated with
    // EMBEDDING_ANNOTATED_TOOL_IDS pick up the fallback notice.
    this._checkEmbeddingAvailable().catch(() => {
      this._embeddingAvailable = false;
    });
  }

  // ── Workflow (multi-step workflow) management ──

  private loadWorkflows(): void {
    for (const entry of ToolManager.BUILTIN_WORKFLOWS) {
      try {
        const doc = parseWorkflow(entry.content, "builtin");
        this.workflows.set(doc.id, doc);
      } catch (e) {
        Zotero.debug("[Leadero] src\core\tool\ToolManager: " + e);
        // Malformed builtin workflow — skip
      }
    }
  }

  getWorkflow(id: string): Workflow | undefined {
    return this.workflows.get(id);
  }

  /**
   * Generate workflow descriptions for injection into the AI system prompt.
   */
  toWorkflowContext(): string {
    const docs = Array.from(this.workflows.values());
    if (docs.length === 0) return "";

    // Compact format: whenToUse + allowedTools only.
    // Full step-by-step body is omitted — tool definitions (sent via function
    // calling) already contain parameter details, and the AI can follow
    // the workflow by calling the listed tools in sequence.
    return docs
      .map((s) => {
        let section = `- **${s.id}**: ${s.description}`;
        if (s.whenToUse) {
          section += `\n  When: ${s.whenToUse}`;
        }
        if (s.arguments && s.arguments.length > 0) {
          const args = s.arguments
            .map(
              (a) => `${a.name}${a.required ? " (required)" : " (optional)"}`,
            )
            .join(", ");
          section += `\n  Args: ${args}`;
        }
        section += `\n  Tools: ${s.allowedTools.join(", ")}`;
        return section;
      })
      .join("\n");
  }

  async reload(): Promise<void> {
    this.tools.clear();
    this.workflows.clear();
    this.initialized = false;
    await this.initialize();
  }

  // Load all tools (used after importing from external config)
  async loadTools(): Promise<void> {
    await this.reload();
  }

  isToolEnabled(toolId: string): boolean {
    const disabled: string[] = JSON.parse(
      (getPref("tools.disabled") as string) || "[]",
    );
    return !disabled.includes(toolId);
  }

  setToolEnabled(toolId: string, enabled: boolean): void {
    const disabled: string[] = JSON.parse(
      (getPref("tools.disabled") as string) || "[]",
    );
    if (enabled) {
      const idx = disabled.indexOf(toolId);
      if (idx >= 0) disabled.splice(idx, 1);
    } else {
      if (!disabled.includes(toolId)) disabled.push(toolId);
    }
    setPref("tools.disabled", JSON.stringify(disabled));
  }

  private registerBuiltinTools(): void {
    for (const tool of builtinToolDefinitions) {
      // Apply i18n: use localized name/desc with fallback to English originals
      tool.name = getString(`tool-${tool.id}-name` as any, {
        fallback: tool.name,
      });
      tool.description = getString(`tool-${tool.id}-desc` as any, {
        fallback: tool.description,
      });
      this.tools.set(tool.id, tool);
    }
  }

  getTool(id: string): ToolConfig | undefined {
    return this.tools.get(id);
  }

  listTools(): ToolConfig[] {
    return Array.from(this.tools.values());
  }

  listToolsByCategory(category: string): ToolConfig[] {
    return Array.from(this.tools.values()).filter(
      (s) => s.category === category,
    );
  }

  /**
   * List tools suitable for the Toolbar UI dropdown.
   * Uses a whitelist approach: only tools in TOOLBAR_TOOL_IDS are shown.
   */
  listToolbarTools(): ToolConfig[] {
    return Array.from(this.tools.values()).filter((s) =>
      ToolManager.TOOLBAR_TOOL_IDS.has(s.id),
    );
  }

  private static readonly WRITE_TOOL_IDS = new Set([
    // ── Note operations ──
    // write-note absorbs create-note / replace-note-content / append-to-note /
    // replace-in-note / insert-at-heading / add-citation-to-note
    "write-note",
    "synthesize-notes",
    "store-html",
    // ── Trash lifecycle (absorbed delete-item/delete-note/delete-collection) ──
    // Tool-level write classification: list/restore also pass through approval,
    // matching the session-cache semantics of the previous split tools.
    "trash",
    // ── Curation flagship (absorbs update-item-field, batch-update-item-fields,
    //     batch-replace-field, batch-format-creators, batch-normalize-metadata,
    //     set-reading-status, add/remove/move-to-collection, modify-tags) ──
    "modify-items",
    // ── Tag vocabulary lifecycle (absorbs merge-tags; analyze-tags was read-only) ──
    "manage-tags",
    // ── Collection operations ──
    // manage-collections absorbs create-collection (delete-collection moved to trash)
    "manage-collections",
    // ── Citation linking ──
    // resolve-references / link-extracted-references write leadero:cites and
    // dc:relation data (see builtin/handlers/items/citations/resolve.ts) —
    // they must never pass as read-only (agent approval + MCP write gate).
    "link-citations",
    "import-missing-references",
    "resolve-references",
    "link-extracted-references",
    // ── Import / download / attach ──
    "create-item",
    "download-and-attach-pdf",
    // manage-attachments absorbs download-pdf-from-url / attach-web-snapshot /
    // batch-rename / batch-move / batch-deduplicate-pdfs; check is read-only
    // but the tool is write-classified (session-cache semantics)
    "manage-attachments",
    // ── Image generation ──
    "generate-image",
    "edit-image",
    // ── Annotation operations ──
    "mark-pdf-text",
    "update-annotation",
    "delete-annotation",
    "batch-annotate-comments",
    "auto-annotate-sections",
    // ── Duplicate merging (manage-duplicates absorbs the merge trio;
    //     find-duplicates was read-only and lives in the same tool now) ──
    "manage-duplicates",
    // ── Batch operations ──
    // (attachment batch tools merged into manage-attachments above)
    // ── Task management ──
    "task-create",
    "task-update",
    "task-delete",
    // ── Cron management ──
    "cron-create",
    "cron-update",
    "cron-delete",
    "cron-run",
    // ── Code / tool management ──
    "execute-code",
    // ── Memory writes ──
    "record-profile-dimension",
    "remember-fact",
    "forget-fact",
    "save-rule",
    "delete-rule",
    "record-knowledge",
    // ── RSS writes (manage-feeds absorbs rss-subscribe/rss-update-feed) ──
    "manage-feeds",
    // ── Brain writes ──
    "brain-extract-concepts",
    "brain-extract-from-conversation",
    "brain-forget-concept",
    "brain-generate-digest",
    "brain-extract-arguments",
    // ── Saved searches (create/rename/delete mutate; list/run read) ──
    "manage-saved-searches",
    // ── Generic related-items writes ──
    "relate-items",
    // ── Destructive reset ──
    "reset-data",
    // ── Entity-graph mutations (M-Tool-1: were ungated, executable without
    //     approval on hallucination) ──
    "discover-add-entity",
    "discover-add-relation",
    "discover-add-evidence",
    "discover-update-entity",
    // ── Datasource bulk clears (C-1: previously zero-approval table wipes;
    //     the preset's alwaysConfirm was dead config — this gate is what
    //     actually routes them through checkToolApproval, and
    //     PermissionManager.ALWAYS_CONFIRM_PATTERNS keeps every invocation
    //     confirming, immune to the per-tool session cache) ──
    "jcr-clear",
    "cass-clear",
    "warning-clear",
    "bealls-journals-clear",
    "bealls-publishers-clear",
    "bealls-metrics-clear",
    "bealls-clear-all",
    // ── Arbitrary-path file reads (H-8: read-file/parse-csv/parse-json
    //     accept ANY absolute path with no whitelist; a prompt-injected
    //     agent could exfiltrate ~/.aws/credentials into the conversation.
    //     First-use approval, session-cacheable — capability is preserved,
    //     the user just gets a say before the first read.) ──
    "read-file",
    "parse-csv",
    "parse-json",
  ]);

  /** Categories excluded from chat (read-only) mode to reduce tool definition overhead. */
  private static readonly CHAT_EXCLUDED_CATEGORIES = new Set([
    "maintenance",
    "feeds",
    "synthesis",
    "batch",
    "reader",
  ]);

  /**
   * Whitelist of tool IDs shown in the Toolbar dropdown.
   *
   * Only user-facing, high-value tools are included. Internal AI tools,
   * batch operations, diagnostic/maintenance tools, and low-level CRUD
   * operations are excluded to keep the Toolbar concise (~50 items).
   *
   * Custom tools (isPreset === false) are always shown.
   */
  private static readonly TOOLBAR_TOOL_IDS = new Set([
    // ── Search ──
    "search-items",
    "search-online-papers",
    "search-web",
    "deep-search",
    "discover-related-papers",
    "generate-research-suggestions",
    // ── Analysis ──
    "summarize-paper",
    "qa-paper-fulltext",
    "score-paper",
    "recommend-papers",
    "recommend-journals",
    "analyze-journal-fit",
    "recommend-reading-list",
    "analyze-domain-trends",
    "find-item-backlinks",
    "build-relationship-graph",
    "list-format-templates",
    // ── Synthesis ──
    "cross-analyze-papers",
    "draft-review",
    "find-research-gaps",
    "qa-cross-papers",
    "cluster-annotations",
    "synthesize-notes",
    // ── Reader ──
    "explain-text",
    "summarize-section",
    "translate-text",
    // ── Write (select few) ──
    "write-note",
    "create-item",
    "download-and-attach-pdf",
    // ── Annotations (export/sync/user-friendly) ──
    "export-annotations-plain",
    "export-annotations-grouped",
    "export-annotations-structured",
    "sync-annotation-tags",
    "detect-external-annotations",
    "summarize-annotations",
    "auto-annotate-sections",
    // ── Export ──
    "export-notes",
    // ── Maintenance (user-facing) ──
    "check-retractions",
    "manage-duplicates",
    "inspect-library",
    // ── Read (select few) ──
    "extract-paper-keywords",
    "extract-paper-references",
    // ── Collections (select few) ──
    "manage-tags",
    // ── Builtin workflows ──
    "translate-and-summarize",
    "deep-literature-review",
    "citation-chain-analysis",
    "batch-annotate",
    "paper-gap-analysis",
    "auto-tagging",
    "draft-peer-review",
    "format-review",
    // ── Brain ──
    "brain-extract-concepts",
    "brain-search-concepts",
    "brain-explain-concept",
    "brain-find-gaps",
    "brain-generate-digest",
    "brain-get-network",
  ]);

  /**
   * Check if a tool is a write/modify operation.
   * Used to filter tools in chat mode (read-only).
   */
  static isWriteTool(toolId: string): boolean {
    return ToolManager.WRITE_TOOL_IDS.has(toolId);
  }

  /**
   * Check whether code execution is globally enabled.
   * Used to hide code-execution tools from the agent when disabled.
   */
  private isCodeExecutionEnabled(): boolean {
    return !!getPref("security.codeExec.enabled");
  }

  /**
   * Whether a tool requires code execution (builtin atomic tool).
   */
  private isCodeExecutionTool(tool: ToolConfig): boolean {
    return tool.id === "execute-code";
  }

  /**
   * Brain tools that consume AI (extraction, network expansion, gap analysis).
   * Gated by brain.enabled — hidden from agent when the Academic Brain is disabled.
   * Read-only brain tools (search, explain) are intentionally NOT in this set.
   */
  private static readonly BRAIN_GATED_TOOL_IDS = new Set([
    "brain-extract-concepts",
    "brain-get-network",
    "brain-extract-from-conversation",
    "brain-forget-concept",
    "brain-find-gaps",
    "brain-generate-digest",
  ]);

  /**
   * Vision tools that require a vision-capable provider.
   * Gated by vision.enabled + ai.selection.vision — hidden when no vision provider configured.
   */
  private static readonly VISION_GATED_TOOL_IDS = new Set([
    "analyze-image-deep",
    "analyze-paper-figures",
  ]);

  /**
   * Translation tool. Gated by translate.enabled + ai.selection.translation.
   */
  private static readonly TRANSLATION_GATED_TOOL_IDS = new Set([
    "translate-text",
  ]);

  /**
   * Reader-only tools that require the PDF to be open in the Zotero Reader (iframe/sidebar).
   * Hidden from agent when running in standalone chat window.
   */
  private static readonly READER_GATED_TOOL_IDS = new Set([
    "mark-pdf-text",
    "auto-annotate-sections",
  ]);

  /** Whether the current execution context is a Reader sidebar (iframe mode). */
  private _isReaderSidebar = false;

  /**
   * Feature-gate report for settings UI: which tools are currently filtered
   * out by a capability gate (NOT the user's own disable list), and why.
   * Uses the exact predicates getEnabledTools() applies — one truth. The
   * tools list renders these as "needs X first" hints instead of letting a
   * tool silently sit inactive while shown as enabled.
   */
  getFeatureGates(): Record<string, { gate: string; active: boolean }> {
    const report: Record<string, { gate: string; active: boolean }> = {};
    const codeExecEnabled = this.isCodeExecutionEnabled();
    const brainEnabled = this.isBrainEnabled();
    const visionAvailable = this.isVisionAvailable();
    const translationEnabled = this.isTranslationEnabled();
    for (const tool of this.tools.values()) {
      const inCodeExec = this.isCodeExecutionTool(tool);
      const inBrain = ToolManager.BRAIN_GATED_TOOL_IDS.has(tool.id);
      const inVision = ToolManager.VISION_GATED_TOOL_IDS.has(tool.id);
      const inTranslation = ToolManager.TRANSLATION_GATED_TOOL_IDS.has(tool.id);
      const inReader = ToolManager.READER_GATED_TOOL_IDS.has(tool.id);
      if (!inCodeExec && !inBrain && !inVision && !inTranslation && !inReader) {
        continue;
      }
      if (inCodeExec && !codeExecEnabled) {
        report[tool.id] = { gate: "codeExec", active: false };
      } else if (inBrain && !brainEnabled) {
        report[tool.id] = { gate: "brain", active: false };
      } else if (inVision && !visionAvailable) {
        report[tool.id] = { gate: "vision", active: false };
      } else if (inTranslation && !translationEnabled) {
        report[tool.id] = { gate: "translation", active: false };
      } else if (inReader && !this._isReaderSidebar) {
        report[tool.id] = { gate: "reader", active: false };
      } else {
        report[tool.id] = { gate: "none", active: true };
      }
    }
    return report;
  }

  /**
   * Set the execution context. Called by AgentEngine before toAITools().
   */
  setReaderSidebarMode(is: boolean): void {
    this._isReaderSidebar = is;
  }

  private isBrainEnabled(): boolean {
    return !!getPrefDynamic("brain.enabled");
  }

  /**
   * Check whether a vision-capable provider is configured.
   */
  private isVisionAvailable(): boolean {
    if (!getPrefDynamic("vision.enabled")) return false;
    return !!AIProviderRegistry.getProviderForFeature("vision");
  }

  /**
   * Check whether translation is enabled and usable.
   *
   * Engine-aware via FeatureReadiness: the translate-text tool goes through
   * translationEngines.createTranslator, so Google/Bing/DeepL/custom engines
   * with a configured key enable it too — the old check demanded an AI
   * translation model even when a keyed engine was selected.
   */
  private isTranslationEnabled(): boolean {
    if (!getPrefDynamic("translate.enabled")) return false;
    return checkFeatureReadiness("translation", createDefaultReadinessContext())
      .ready;
  }

  /**
   * Return tools that should be visible to the AI.
   * Centralized gating shared by toAITools, toReadOnlyTools, and buildToolSummary.
   */
  getEnabledTools(): ToolConfig[] {
    const disabled: string[] = JSON.parse(
      (getPref("tools.disabled") as string) || "[]",
    );
    const codeExecEnabled = this.isCodeExecutionEnabled();
    const brainEnabled = this.isBrainEnabled();
    const visionAvailable = this.isVisionAvailable();
    const translationEnabled = this.isTranslationEnabled();

    return Array.from(this.tools.values())
      .filter((s) => !disabled.includes(s.id))
      .filter((s) => codeExecEnabled || !this.isCodeExecutionTool(s))
      .filter(
        (s) => brainEnabled || !ToolManager.BRAIN_GATED_TOOL_IDS.has(s.id),
      )
      .filter(
        (s) => visionAvailable || !ToolManager.VISION_GATED_TOOL_IDS.has(s.id),
      )
      .filter(
        (s) =>
          translationEnabled ||
          !ToolManager.TRANSLATION_GATED_TOOL_IDS.has(s.id),
      )
      .filter(
        (s) =>
          this._isReaderSidebar || !ToolManager.READER_GATED_TOOL_IDS.has(s.id),
      );
  }

  /**
   * Convert enabled tools to AI tool definitions for function calling.
   * Disabled tools and feature-gated tools (when disabled) are filtered out.
   */
  toAITools(): AITool[] {
    const tools: AITool[] = this.getEnabledTools().map((tool) => {
      const description = tool.description;

      const schema = {
        type: "object" as const,
        properties: Object.fromEntries(
          tool.parameters.map((p) => [
            p.name,
            {
              type: p.type,
              description: p.description,
              ...(p.enum ? { enum: p.enum } : {}),
            },
          ]),
        ),
        required: tool.parameters.filter((p) => p.required).map((p) => p.name),
      };
      return {
        type: "function" as const,
        function: {
          name: tool.id,
          description,
          parameters: schema,
          inputSchema: schema,
        },
      };
    });

    return this._applyProviderHealth(tools);
  }

  /**
   * Convert enabled read-only tools to AI tool definitions.
   * Excludes all write/modify tools — safe for chat mode.
   */
  toReadOnlyTools(): AITool[] {
    const tools: AITool[] = this.getEnabledTools()
      .filter(
        (s) =>
          !ToolManager.WRITE_TOOL_IDS.has(s.id) &&
          !ToolManager.CHAT_EXCLUDED_CATEGORIES.has(s.category || ""),
      )
      .map((tool) => {
        const schema = {
          type: "object" as const,
          properties: Object.fromEntries(
            tool.parameters.map((p) => [
              p.name,
              {
                type: p.type,
                description: p.description,
                ...(p.enum ? { enum: p.enum } : {}),
              },
            ]),
          ),
          required: tool.parameters
            .filter((p) => p.required)
            .map((p) => p.name),
        };
        return {
          type: "function" as const,
          function: {
            name: tool.id,
            description: tool.description,
            parameters: schema,
            inputSchema: schema,
          },
        };
      });

    return this._applyProviderHealth(tools);
  }

  /**
   * Embedding-annotated tool IDs. When embedding is unavailable,
   * their descriptions are annotated with a fallback notice.
   */
  private static readonly EMBEDDING_ANNOTATED_TOOL_IDS = new Set([
    // search-items absorbs semantic-search-library + rank-items-by-relevance;
    // the annotation is generic ("keyword fallback") and harmless for its
    // keyword/list shapes.
    "search-items",
    "qa-cross-papers",
    "cluster-annotations",
    "search-annotations",
    "rss-score-relevance",
    "find-inline-citations",
  ]);

  /**
   * Check whether an embedding model is available.
   * Returns a cached result; null means the async check has not completed yet
   * and is treated as false (safe default — tools get fallback notice).
   */
  private isEmbeddingAvailable(): boolean {
    return this._embeddingAvailable ?? false;
  }

  /**
   * Asynchronously verify that the configured local embedding model is
   * actually downloaded and usable. Called from initialize() so the result
   * is available shortly after startup; subsequent toAITools() / toReadOnlyTools()
   * calls pick up the cached value.
   */
  private async _checkEmbeddingAvailable(): Promise<boolean> {
    const mode = (getPrefDynamic("embedding.mode") as string) || "local";
    if (mode === "api") {
      // API embedding: available when an embedding model is configured with
      // an OpenAI-compatible provider that has an API key.
      try {
        const { default: ConfigManager } =
          await import("../../utils/config/ConfigManager");
        const modelId = ConfigManager.getModelForFeature("embedding");
        if (!modelId) {
          this._embeddingAvailable = false;
          return false;
        }
        const config = ConfigManager.getModelFullConfig(modelId);
        this._embeddingAvailable = !!(
          config?.provider &&
          config.provider.adapter === "openai" &&
          config.provider.apiKey
        );
      } catch (e) {
        Zotero.debug("[Leadero] src\core\tool\ToolManager: " + e);
        this._embeddingAvailable = false;
      }
      return this._embeddingAvailable;
    }
    if (mode !== "local") {
      this._embeddingAvailable = false;
      return false;
    }
    try {
      const { default: downloadMgr } =
        await import("../embedding/ModelDownloadManager");
      const { DEFAULT_LOCAL_MODEL } =
        await import("../embedding/EmbeddingProvider");
      const modelName =
        (getPrefDynamic("embedding.local.model") as string) ||
        DEFAULT_LOCAL_MODEL;
      this._embeddingAvailable = await downloadMgr.isModelDownloaded(modelName);
    } catch (e) {
      Zotero.debug("[Leadero] src\core\tool\ToolManager: " + e);
      this._embeddingAvailable = false;
    }
    return this._embeddingAvailable;
  }

  /**
   * Apply provider health status to tool definitions.
   * Appends available/unreachable provider info to search-web description,
   * filters unreachable sources from patent and academic tool enums,
   * and annotates embedding-dependent tools when embedding is unavailable.
   */
  private _applyProviderHealth(tools: AITool[]): AITool[] {
    const available = providerHealthChecker.getAvailableWebProviders();
    const unavailable = providerHealthChecker.getUnavailableWebProviders();
    const patentAvailable = providerHealthChecker.getAvailablePatentProviders();
    const patentUnavailable =
      providerHealthChecker.getUnavailablePatentProviders();
    const academicUnavailable =
      providerHealthChecker.getUnavailableAcademicProviders();
    const embeddingReady = this.isEmbeddingAvailable();
    for (const tool of tools) {
      if (tool.function.name === "search-web") {
        let hint = "";
        if (available.length > 0) {
          hint += `\n\nAvailable providers with confirmed connectivity (prefer these): ${available.join(", ")}`;
        }
        if (unavailable.length > 0) {
          hint += `\nCurrently unreachable providers (do not use): ${unavailable.join(", ")}`;
        }
        if (hint) tool.function.description += hint;
      }
      if (
        tool.function.name === "search-patents" &&
        typeof tool.function.parameters === "object"
      ) {
        const sourcesParam = (tool.function.parameters as any).properties
          ?.sources;
        if (sourcesParam?.enum && patentUnavailable.length > 0) {
          sourcesParam.enum = sourcesParam.enum.filter(
            (s: string) => !patentUnavailable.includes(s),
          );
        }
        if (patentAvailable.length > 0) {
          tool.function.description += `\n\nAvailable patent sources (prefer these): ${patentAvailable.join(", ")}`;
        }
      }
      if (
        tool.function.name === "search-online-papers" &&
        typeof tool.function.parameters === "object"
      ) {
        const sourcesParam = (tool.function.parameters as any).properties
          ?.sources;
        if (sourcesParam?.enum && academicUnavailable.length > 0) {
          sourcesParam.enum = sourcesParam.enum.filter(
            (s: string) => !academicUnavailable.includes(s),
          );
        }
      }
      if (
        ToolManager.EMBEDDING_ANNOTATED_TOOL_IDS.has(tool.function.name) &&
        !embeddingReady
      ) {
        tool.function.description +=
          "\n\nNote: No embedding model configured. Results will use keyword-based fallback (lower quality). Configure an embedding model in Preferences for better results.";
      }
    }
    return tools;
  }

  /**
   * Execute a tool by tool call.
   *
   * Note: Progress tracking is handled at the AgentEngine level.
   * The progress for "executing tool X" is created by AgentEngine before
   * calling this method. If more granular progress is needed within a tool
   * (e.g., for multi-step operations), the tool handler can use ProgressTracker
   * directly to create sub-progress entries.
   *
   * Provider switching: This method temporarily switches the active AI provider
   * based on TOOL_FEATURE_MAP before executing the tool, then restores the
   * previous provider. This ensures each tool uses the correct provider without
   * modifying tool implementations.
   */
  async executeToolCall(
    toolCall: AIToolCall,
    sessionId?: string,
    signal?: AbortSignal,
  ): Promise<ToolExecutionResult> {
    const toolName = toolCall.function.name;
    const toolArgs = toolCall.function.arguments;
    const isWrite = ToolManager.isWriteTool(toolName);

    // Read tools: return cached result if available (write tools bypass cache)
    if (!isWrite) {
      const cached = toolResultCache.get(toolName, toolArgs);
      if (cached) return cached;
    }

    const result = await this.executeToolCallInternal(toolCall, sessionId, signal);
    return result;
  }

  private async executeToolCallInternal(
    toolCall: AIToolCall,
    sessionId?: string,
    signal?: AbortSignal,
  ): Promise<ToolExecutionResult> {
    const toolName = toolCall.function.name;
    const toolArgs = toolCall.function.arguments;
    const isWrite = ToolManager.isWriteTool(toolName);

    // 1. Check cache for non-write tools
    if (!isWrite) {
      const cached = toolResultCache.get(toolName, toolArgs);
      if (cached) return cached;
    }

    const tool = this.tools.get(toolName);
    if (!tool) {
      return {
        success: false,
        data: null,
        error: tagError("Unknown tool: " + toolName, "unknown_tool"),
        _errorType: "unknown_tool",
      };
    }

    try {
      const args = JSON.parse(toolArgs);

      // Auto-fill itemId/itemIds from current environment if AI omitted them
      try {
        const hasParam = (name: string) =>
          tool.parameters?.some((p: any) => p.name === name);
        if (
          (args.itemId === undefined || args.itemId === null) &&
          hasParam("itemId")
        ) {
          const { resolve: resolveCtx } =
            await import("../context/CurrentContextResolver");
          const ctx = resolveCtx();
          if (ctx.primaryItemId) args.itemId = ctx.primaryItemId;
        }
        if (!args.itemIds?.length && hasParam("itemIds")) {
          const { resolve: resolveCtx } =
            await import("../context/CurrentContextResolver");
          const ctx = resolveCtx();
          if (ctx.selectedItemIds.length > 0) {
            args.itemIds = ctx.selectedItemIds;
          } else if (ctx.primaryItemId) {
            args.itemIds = [ctx.primaryItemId];
          }
        }
        // save-image-as-note: parentItemId must mirror the imaged item (semantically distinct
        // from create-note / discover-add-evidence, so whitelist rather than blanket-fill)
        if (
          (args.parentItemId === undefined || args.parentItemId === null) &&
          tool.id === "save-image-as-note"
        ) {
          const { resolve: resolveCtx } =
            await import("../context/CurrentContextResolver");
          const ctx = resolveCtx();
          if (ctx.primaryItemId) args.parentItemId = ctx.primaryItemId;
        }
      } catch (e) {
        Zotero.debug("[Leadero] src\core\tool\ToolManager: " + e);
        // Auto-fill is best-effort; let validation catch missing params
      }

      // Validate parameters before dispatching handler
      const validation = validateToolArgs(tool.parameters, args);
      if (!validation.valid) {
        const errorType = validation.errorType || "invalid_arguments";
        return {
          success: false,
          data: null,
          error: tagError(validation.error!, errorType),
          _errorType: errorType,
        };
      }

      if (tool.handler && (this._resolveExecTool() as any)[tool.handler]) {
        // === Feature-based provider switching ===
        // Determine which AI feature this tool belongs to
        let feature: AIFeature = this._resolveFeatureMap()[tool.id] || "chat";
        // Mode-aware downgrade: search-items maps to "embedding" for its
        // semantic/rank shapes, but keyword/list/missingPdfOnly calls must
        // not switch away from the chat provider.
        if (
          tool.id === "search-items" &&
          !(args?.mode === "semantic" || (Array.isArray(args?.itemIds) && args.itemIds.length > 0))
        ) {
          feature = "chat";
        }
        const modelId = ConfigManager.getModelForFeature(feature);
        const registry = AIProviderRegistry;
        const previousProviderId = registry.getActiveId();

        // Temporarily switch to the appropriate provider
        registry.setActive(modelId || "");

        try {
          // Capture pre-state BEFORE execution for undo support
          let preState: any = null;
          if (
            isWrite &&
            sessionId &&
            (this._resolveExecTool() as any).capturePreState
          ) {
            try {
              preState = await (this._resolveExecTool() as any).capturePreState(
                toolName,
                args,
              );
            } catch (e) {
              Zotero.debug("[Leadero] src\core\tool\ToolManager: " + e);
              // Pre-state capture failure should not break tool execution
            }
          }

          const result = await (this._resolveExecTool() as any)[
            tool.handler
          ].call(this._resolveExecTool(), args, signal);
          // Detect error-shaped handler returns (some handlers return { success: false, error })
          const isErrorResult =
            result &&
            typeof result === "object" &&
            result.success === false &&
            result.error;
          const executionResult: ToolExecutionResult = isErrorResult
            ? (() => {
                const errMsg =
                  typeof result.error === "string"
                    ? result.error
                    : JSON.stringify(result.error);
                // Classify: "not found" / "does not exist" → not_found, else execution_failed
                const errorType: ToolErrorType =
                  /not found|does not exist/i.test(errMsg)
                    ? "not_found"
                    : "execution_failed";
                return {
                  success: false as const,
                  data: null as any,
                  error: tagError(errMsg, errorType),
                  _errorType: errorType,
                  // Sub-agent timeline (consumed by AgentEngine for nested UI, not sent to AI)
                  _subTimeline: (result as any)?._subTimeline,
                };
              })()
            : {
                success: true,
                data: result,
                // Attach preState for diff display (consumed by AgentEngine, not sent to AI)
                _preState:
                  isWrite && preState
                    ? this.sanitizePreState(toolName, preState)
                    : undefined,
                // Sub-agent timeline (consumed by AgentEngine for nested UI, not sent to AI)
                _subTimeline: (result as any)?._subTimeline,
              };

          // Record undo entry for successful write operations
          if (
            isWrite &&
            sessionId &&
            (this._resolveExecTool() as any).captureUndo
          ) {
            try {
              const undoEntry = await (
                this._resolveExecTool() as any
              ).captureUndo(toolName, args, result, preState);
              if (undoEntry) {
                undoStore.push(sessionId, {
                  toolCallId: toolCall.id || `tc-${Date.now()}`,
                  toolName,
                  description: undoEntry.description || toolName,
                  timestamp: Date.now(),
                  undoAction: undoEntry.revert,
                });
              }
            } catch (e: any) {
              // Undo capture failure — log but don't break tool execution
              Zotero.debug(
                `[Leadero] captureUndo failed for ${toolName}: ${e?.message || e}`,
              );
            }
          }

          // 2. Cache successful non-write results
          if (!isWrite) {
            toolResultCache.set(toolName, toolArgs, executionResult, false);
          }

          return executionResult;
        } finally {
          // Restore previous provider
          registry.setActive(previousProviderId || "");
        }
      }

      return {
        success: false,
        data: null,
        error: tagError("No handler for tool: " + tool.id, "unknown_tool"),
        _errorType: "unknown_tool",
      };
    } catch (e: any) {
      const errMsg = toErrorMessage(e);
      const errorType: ToolErrorType = /not found|does not exist/i.test(errMsg)
        ? "not_found"
        : "execution_failed";
      return {
        success: false,
        data: null,
        error: tagError("Execution error: " + errMsg, errorType),
        _errorType: errorType,
      };
    }
  }

  /**
   * Sanitize preState for diff display — truncate large content
   * (full note HTML) to keep timeline metadata compact.
   */
  private sanitizePreState(toolName: string, preState: any): any {
    if (preState === null || preState === undefined) return preState;

    // Note content: truncate to 500 chars for diff display
    if (typeof preState === "string") {
      return truncate(preState, 500);
    }

    // Annotation preState objects — keep as-is (small)
    if (typeof preState === "object" && !Array.isArray(preState)) {
      return preState;
    }

    // Arrays (tags, collections, etc.) — keep as-is
    return preState;
  }
}

export default new ToolManager();
