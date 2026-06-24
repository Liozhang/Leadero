import type {
  ToolConfig,
  ToolExecutionResult,
  Workflow,
  ToolParameter,
} from "../../types/tool";
import undoStore from "../agent/UndoStore";
import type { AITool, AIToolCall } from "../../types/ai";
import { parseToolMarkdown, parseWorkflow, toolFromParsed, extractFrontmatter, parsePromptTool } from "./ToolParser";

import { executeTool, TOOL_FEATURE_MAP } from "./builtin/registry";
import { builtinToolDefinitions } from "./builtin/definitions";
import { getPref, setPref, getPrefDynamic } from "../../utils/prefs";
import { getCustomToolDir } from "./ToolPaths";
import progressTracker from "../progress/ProgressTracker";
import ConfigManager from "../../utils/config/ConfigManager";
import AIProviderRegistry from "../ai/AIProviderRegistry";
import type { AIFeature } from "../../types/config";
import { getString } from "../../utils/locale";
import { truncate } from "../../utils/truncate";
import toolResultCache from "../cache/ToolResultCache";
import providerHealthChecker from "../search/ProviderHealthChecker";
import type { ErrorType } from "../../types/experience";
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
      return { valid: false, error: `Missing required parameter: "${p.name}" (${p.description})`, errorType: "invalid_arguments" };
    }
    if (val === undefined || val === null) continue;

    if (p.type === "number" && typeof val !== "number") {
      return { valid: false, error: `Parameter "${p.name}" must be a number, got ${typeof val}: ${JSON.stringify(val)}`, errorType: "invalid_arguments" };
    }
    if (p.type === "boolean" && typeof val !== "boolean") {
      return { valid: false, error: `Parameter "${p.name}" must be a boolean, got ${typeof val}`, errorType: "invalid_arguments" };
    }
    if (p.type === "string" && typeof val !== "string") {
      return { valid: false, error: `Parameter "${p.name}" must be a string, got ${typeof val}`, errorType: "invalid_arguments" };
    }
    if (p.type === "array" && !Array.isArray(val)) {
      return { valid: false, error: `Parameter "${p.name}" must be an array, got ${typeof val}`, errorType: "invalid_arguments" };
    }

    if (p.enum && p.enum.length > 0 && !p.enum.includes(val)) {
      return { valid: false, error: `Parameter "${p.name}" must be one of [${p.enum.join(", ")}], got "${val}"`, errorType: "invalid_arguments" };
    }

    if (p.type === "number") {
      if (p.minimum !== undefined && val < p.minimum) {
        return { valid: false, error: `Parameter "${p.name}" must be >= ${p.minimum}, got ${val}`, errorType: "invalid_arguments" };
      }
      if (p.maximum !== undefined && val > p.maximum) {
        return { valid: false, error: `Parameter "${p.name}" must be <= ${p.maximum}, got ${val}`, errorType: "invalid_arguments" };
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

export class ToolManager {
  private tools: Map<string, ToolConfig> = new Map();
  private workflows: Map<string, Workflow> = new Map();
  private initialized = false;

  /** Return raw markdown content of a builtin workflow, or undefined if not builtin. */
  getBuiltinWorkflowContent(id: string): string | undefined {
    return ToolManager.BUILTIN_WORKFLOWS.find(s => s.id === id)?.content;
  }

  // Builtin workflow content (multi-step workflows)
  private static readonly BUILTIN_WORKFLOWS: Array<{ id: string; content: string }> = [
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

    // Load custom tools from user-configured directory
    const customDir = getCustomToolDir();
    if (customDir) {
      await this.loadCustomTools(customDir);
    }

    // Load builtin workflows (multi-step workflows)
    this.loadWorkflows();

    this.initialized = true;
  }

  private async loadCustomTools(dirPath: string): Promise<void> {
    try {
      const dir = Zotero.File.pathToFile(dirPath);
      if (!dir || !dir.isDirectory()) {
        return;
      }

      const entries = dir.directoryEntries;
      let count = 0;
      while (entries.hasMoreElements()) {
        const file = entries.getNext().QueryInterface(Components.interfaces.nsIFile) as any;
        if (file.isFile() && file.leafName.endsWith(".md")) {
          try {
            const filePath = file.path as string;
            const content = await Zotero.File.getContentsAsync(filePath);

            // === 1. Prompt tool (no id, has description) ===
            const fm = extractFrontmatter(content as string);
            if (fm && !fm.frontmatter.id && fm.frontmatter.description) {
              try {
                const parsed = parsePromptTool(content as string, file.leafName);
                const toolId = parsed.frontmatter.id;

                if (this.tools.has(toolId)) {
                  Zotero.debug?.(`[Leadero] Prompt tool "${toolId}" conflicts with existing tool, skipping`);
                  continue;
                }

                const tool = toolFromParsed(parsed, false);
                tool.format = "prompt";
                tool.category = "prompt";
                tool.rawFrontmatter = parsed.rawFrontmatter;
                tool.shell = parsed.shell;
                tool.argumentHint = parsed.argumentHint;
                tool.whenToUse = parsed.whenToUse;
                tool.allowedTools = parsed.allowedTools;
                tool.model = parsed.model;
                tool.promptBody = parsed.body;
                tool.argNames = parsed.argNames;
                tool.parameters = [{
                  name: "query",
                  type: "string",
                  description: parsed.argumentHint || "Input query for the tool",
                  required: true,
                }];

                this.tools.set(tool.id, tool);
                count++;
                continue;
              } catch (e) {
                // Not a valid prompt tool, fall through
              }
            }

            // === 2. Workflow (has allowed-tools) — original logic ===
            if (content.includes("allowed-tools")) {
              try {
                const doc = parseWorkflow(content as string, "custom");
                if (!this.workflows.has(doc.id)) {
                  this.workflows.set(doc.id, doc);
                }
                count++;
                continue;
              } catch {
                // Not a valid workflow — fall through to tool parsing
              }
            }

            // === 3. Code-based custom tool (has id) — original logic ===
            const parsed = parseToolMarkdown(content as string);
            if (parsed.frontmatter.id) {
              const toolId = parsed.frontmatter.id;

              // [ID conflict detection] Prevent custom tool ID from conflicting with existing tools (builtin/preset)
              if (this.tools.has(toolId)) {
                Zotero.debug?.(`[Leadero] Custom tool ID "${toolId}" conflicts with existing tool, skipping`);
                continue;
              }

              const tool = toolFromParsed(parsed, false);
              // Mark as custom (not preset, not builtin)
              tool.isPreset = false;
              tool.category = parsed.frontmatter.category || "custom";
              this.tools.set(tool.id, tool);
              count++;
            }
          } catch (e) {
            Zotero.debug("[Leadero] Tool file parse error: " + e);
          }
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] Custom tools dir read error: " + e);
    }
  }

  // ── Workflow (multi-step workflow) management ──

  private loadWorkflows(): void {
    for (const entry of ToolManager.BUILTIN_WORKFLOWS) {
      try {
        const doc = parseWorkflow(entry.content, "builtin");
        this.workflows.set(doc.id, doc);
      } catch {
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
            .map((a) => `${a.name}${a.required ? " (required)" : " (optional)"}`)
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
    const disabled: string[] = JSON.parse((getPref("tools.disabled") as string) || "[]");
    return !disabled.includes(toolId);
  }

  setToolEnabled(toolId: string, enabled: boolean): void {
    const disabled: string[] = JSON.parse((getPref("tools.disabled") as string) || "[]");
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
      tool.name = getString(`tool-${tool.id}-name` as any, { fallback: tool.name });
      tool.description = getString(`tool-${tool.id}-desc` as any, { fallback: tool.description });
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
   * Uses a whitelist approach: only tools in TOOLBAR_TOOL_IDS are shown,
   * plus any custom/user-defined tools (isPreset === false).
   */
  listToolbarTools(): ToolConfig[] {
    return Array.from(this.tools.values()).filter(
      (s) => ToolManager.TOOLBAR_TOOL_IDS.has(s.id) || !s.isPreset,
    );
  }

  private static readonly WRITE_TOOL_IDS = new Set([
    // ── Note operations ──
    "create-note",
    "replace-note-content", "delete-note", "delete-item", "append-to-note",
    "replace-in-note", "insert-at-heading",
    "add-citation-to-note",
    "synthesize-notes",
    "store-html",
    // ── Tag operations ──
    "modify-tags", "merge-tags",
    // ── Collection operations ──
    "create-collection", "delete-collection", "add-to-collection",
    "remove-from-collection", "move-items-to-collection",
    // ── Item field operations ──
    "update-item-field", "set-reading-status",
    // ── Citation linking ──
    "link-citations", "import-missing-references",
    // ── Import / download / attach ──
    "import-article",
    "download-and-attach-pdf", "download-pdf-from-url", "attach-web-snapshot",
    // ── Image generation ──
    "generate-image", "edit-image",
    // ── Annotation operations ──
    "mark-pdf-text", "update-annotation", "delete-annotation",
    "batch-annotate-comments", "auto-annotate-sections",
    // ── Duplicate merging ──
    "merge-duplicates", "merge-duplicate-sets",
    // ── Batch operations ──
    "batch-update-item-fields", "batch-replace-field",
    "batch-format-creators", "batch-normalize-metadata",
    "batch-rename-attachments", "batch-move-attachments",
    "batch-merge-duplicates",
    // ── Task management ──
    "task-create", "task-update", "task-delete",
    // ── Cron management ──
    "cron-create", "cron-update", "cron-delete", "cron-run",
    // ── Code / tool management ──
    "execute-code", "create-tool",
    "replace-tool-content", "delete-tool",
    // ── Memory writes ──
    "record-profile-dimension", "remember-fact", "forget-fact",
    "save-rule", "delete-rule", "record-knowledge",
    // ── RSS writes ──
    "rss-subscribe", "rss-update-feed",
    // ── Brain writes ──
    "brain-extract-concepts", "brain-extract-from-conversation",
    "brain-forget-concept", "brain-generate-digest",
  ]);

  /** Categories excluded from chat (read-only) mode to reduce tool definition overhead. */
  private static readonly CHAT_EXCLUDED_CATEGORIES = new Set([
    "maintenance", "feeds", "synthesis", "batch", "reader",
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
    "search-library", "search-online-papers", "search-web",
    "deep-search", "discover-related-papers", "generate-research-suggestions",
    // ── Analysis ──
    "summarize-paper", "qa-paper-fulltext", "score-paper",
    "recommend-papers", "recommend-journals", "analyze-journal-fit",
    "recommend-reading-list", "analyze-domain-trends",
    "find-item-backlinks", "build-relationship-graph",
    "list-format-templates",
    // ── Synthesis ──
    "cross-analyze-papers", "draft-review", "find-research-gaps",
    "qa-cross-papers", "cluster-annotations", "synthesize-notes",
    // ── Reader ──
    "explain-text", "summarize-section", "translate-text",
    // ── Write (select few) ──
    "create-note", "import-article", "download-and-attach-pdf",
    // ── Annotations (export/sync/user-friendly) ──
    "export-annotations-plain", "export-annotations-grouped",
    "export-annotations-structured", "sync-annotation-tags",
    "detect-external-annotations", "summarize-annotations",
    "auto-annotate-sections",
    // ── Export ──
    "export-notes", "export-docx", "export-bibtex",
    "export-formatted-docx", "format-citation", "generate-bibliography",
    // ── Maintenance (user-facing) ──
    "check-item-retraction", "scan-library-retractions", "find-duplicates",
    "get-library-stats", "library-health-report",
    // ── Read (select few) ──
    "extract-paper-keywords", "extract-paper-references",
    // ── Collections (select few) ──
    "analyze-tags",
    // ── Builtin workflows ──
    "translate-and-summarize", "deep-literature-review",
    "citation-chain-analysis", "batch-annotate",
    "paper-gap-analysis", "auto-tagging", "draft-peer-review",
    "format-review",
    // ── Brain ──
    "brain-extract-concepts", "brain-search-concepts",
    "brain-explain-concept", "brain-find-gaps",
    "brain-generate-digest", "brain-get-network",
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
   * Whether a tool requires code execution (builtin atomic tool or custom code-based tool).
   */
  private isCodeExecutionTool(tool: ToolConfig): boolean {
    if (tool.id === "execute-code") return true;
    // Custom code-based tools: have language+code but no registered handler
    if (tool.language && tool.code && !tool.handler) return true;
    return false;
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
   * Check whether translation feature is enabled and a provider is configured.
   */
  private isTranslationEnabled(): boolean {
    if (!getPrefDynamic("translate.enabled")) return false;
    return !!ConfigManager.getModelForFeature("translation");
  }

  /**
   * Return tools that should be visible to the AI.
   * Centralized gating shared by toAITools, toReadOnlyTools, and buildToolSummary.
   */
  getEnabledTools(): ToolConfig[] {
    const disabled: string[] = JSON.parse((getPref("tools.disabled") as string) || "[]");
    const codeExecEnabled = this.isCodeExecutionEnabled();
    const brainEnabled = this.isBrainEnabled();
    const visionAvailable = this.isVisionAvailable();
    const translationEnabled = this.isTranslationEnabled();

    return Array.from(this.tools.values())
      .filter((s) => !disabled.includes(s.id))
      .filter((s) => codeExecEnabled || !this.isCodeExecutionTool(s))
      .filter((s) => brainEnabled || !ToolManager.BRAIN_GATED_TOOL_IDS.has(s.id))
      .filter((s) => visionAvailable || !ToolManager.VISION_GATED_TOOL_IDS.has(s.id))
      .filter((s) => translationEnabled || !ToolManager.TRANSLATION_GATED_TOOL_IDS.has(s.id))
      .filter((s) => this._isReaderSidebar || !ToolManager.READER_GATED_TOOL_IDS.has(s.id));
  }

  /**
   * Convert enabled tools to AI tool definitions for function calling.
   * Disabled tools and feature-gated tools (when disabled) are filtered out.
   */
  toAITools(): AITool[] {
    const tools: AITool[] = this.getEnabledTools()
      .map((tool) => {
        // Prompt tools: enhance description with whenToUse context
        const desc = tool.format === "prompt" && tool.whenToUse
          ? `${tool.description}\n\nWhen to use: ${tool.whenToUse}`
          : tool.description;
        const description = tool.format === "prompt"
          ? `[Prompt Tool] ${desc}`
          : desc;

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
      .filter((s) =>
        !ToolManager.WRITE_TOOL_IDS.has(s.id)
        && !ToolManager.CHAT_EXCLUDED_CATEGORIES.has(s.category || "")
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
          required: tool.parameters.filter((p) => p.required).map((p) => p.name),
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
    "semantic-search-library",
    "qa-cross-papers",
    "cluster-annotations",
    "rank-items-by-relevance",
    "search-annotations",
    "rss-score-relevance",
    "find-inline-citations",
  ]);

  /**
   * Check whether an embedding model is available.
   */
  private isEmbeddingAvailable(): boolean {
    const mode = (getPrefDynamic("embedding.mode") as string) || "api";
    if (mode === "local") return true;
    if (mode === "ollama" || mode === "vllm" || mode === "llamacpp") return true;
    const modelId = ConfigManager.getModelForFeature("embedding");
    if (!modelId) return false;
    const config = ConfigManager.getModelFullConfig(modelId);
    return !!(config?.provider?.apiKey);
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
    const patentUnavailable = providerHealthChecker.getUnavailablePatentProviders();
    const academicUnavailable = providerHealthChecker.getUnavailableAcademicProviders();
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
      if (tool.function.name === "search-patents" && typeof tool.function.parameters === "object") {
        const sourcesParam = (tool.function.parameters as any).properties?.sources;
        if (sourcesParam?.enum && patentUnavailable.length > 0) {
          sourcesParam.enum = sourcesParam.enum.filter((s: string) => !patentUnavailable.includes(s));
        }
        if (patentAvailable.length > 0) {
          tool.function.description += `\n\nAvailable patent sources (prefer these): ${patentAvailable.join(", ")}`;
        }
      }
      if (tool.function.name === "search-online-papers" && typeof tool.function.parameters === "object") {
        const sourcesParam = (tool.function.parameters as any).properties?.sources;
        if (sourcesParam?.enum && academicUnavailable.length > 0) {
          sourcesParam.enum = sourcesParam.enum.filter((s: string) => !academicUnavailable.includes(s));
        }
      }
      if (ToolManager.EMBEDDING_ANNOTATED_TOOL_IDS.has(tool.function.name) && !embeddingReady) {
        tool.function.description += "\n\nNote: No embedding model configured. Results will use keyword-based fallback (lower quality). Configure an embedding model in Preferences for better results.";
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
  ): Promise<ToolExecutionResult> {
    const toolName = toolCall.function.name;
    const toolArgs = toolCall.function.arguments;
    const isWrite = ToolManager.isWriteTool(toolName);

    // Skip experience recording for cache hits — they were already recorded
    // when the original execution happened.
    if (!isWrite) {
      const cached = toolResultCache.get(toolName, toolArgs);
      if (cached) return cached;
    }

    const start = Date.now();
    const result = await this.executeToolCallInternal(toolCall, sessionId);
    const durationMs = Date.now() - start;
    this.recordExperience(toolName, toolArgs, result, durationMs, sessionId);
    return result;
  }

  /**
   * Internal execution logic — separated so experience recording wraps it cleanly.
   */
  private async executeToolCallInternal(
    toolCall: AIToolCall,
    sessionId?: string,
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
        const hasParam = (name: string) => tool.parameters?.some((p: any) => p.name === name);
        if ((args.itemId === undefined || args.itemId === null) && hasParam("itemId")) {
          const { resolve: resolveCtx } = await import("../context/CurrentContextResolver");
          const ctx = resolveCtx();
          if (ctx.primaryItemId) args.itemId = ctx.primaryItemId;
        }
        if ((!args.itemIds?.length) && hasParam("itemIds")) {
          const { resolve: resolveCtx } = await import("../context/CurrentContextResolver");
          const ctx = resolveCtx();
          if (ctx.selectedItemIds.length > 0) {
            args.itemIds = ctx.selectedItemIds;
          } else if (ctx.primaryItemId) {
            args.itemIds = [ctx.primaryItemId];
          }
        }
        // save-image-as-note: parentItemId must mirror the imaged item (semantically distinct
        // from create-note / discover-add-evidence, so whitelist rather than blanket-fill)
        if ((args.parentItemId === undefined || args.parentItemId === null) && tool.id === "save-image-as-note") {
          const { resolve: resolveCtx } = await import("../context/CurrentContextResolver");
          const ctx = resolveCtx();
          if (ctx.primaryItemId) args.parentItemId = ctx.primaryItemId;
        }
      } catch {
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

      if (tool.handler && (executeTool as any)[tool.handler]) {
        // === Feature-based provider switching ===
        // Determine which AI feature this tool belongs to
        const feature: AIFeature = TOOL_FEATURE_MAP[tool.id] || "chat";
        const modelId = ConfigManager.getModelForFeature(feature);
        const registry = AIProviderRegistry;
        const previousProviderId = registry.getActiveId();

        // Temporarily switch to the appropriate provider
        registry.setActive(modelId || "");

        try {
          // Capture pre-state BEFORE execution for undo support
          let preState: any = null;
          if (isWrite && sessionId && (executeTool as any).capturePreState) {
            try {
              preState = await (executeTool as any).capturePreState(toolName, args);
            } catch {
              // Pre-state capture failure should not break tool execution
            }
          }

          const result = await (executeTool as any)[tool.handler].call(executeTool, args);
          // Detect error-shaped handler returns (some handlers return { success: false, error })
          const isErrorResult = result && typeof result === "object" && result.success === false && result.error;
          const executionResult: ToolExecutionResult = isErrorResult
            ? (() => {
              const errMsg = typeof result.error === "string" ? result.error : JSON.stringify(result.error);
              // Classify: "not found" / "does not exist" → not_found, else execution_failed
              const errorType: ToolErrorType = /not found|does not exist/i.test(errMsg)
                ? "not_found"
                : "execution_failed";
              return {
                success: false as const,
                data: null as any,
                error: tagError(errMsg, errorType),
                _errorType: errorType,
              };
            })()
            : {
              success: true,
              data: result,
              // Attach preState for diff display (consumed by AgentEngine, not sent to AI)
              _preState: isWrite && preState ? this.sanitizePreState(toolName, preState) : undefined,
            };

          // Record undo entry for successful write operations
          if (isWrite && sessionId && (executeTool as any).captureUndo) {
            try {
              const undoEntry = await (executeTool as any).captureUndo(toolName, args, result, preState);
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
              Zotero.debug(`[Leadero] captureUndo failed for ${toolName}: ${e?.message || e}`);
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

      // === Prompt tool execution ===
      if (tool.format === "prompt") {
        const { executePromptTool } = await import("./PromptToolExecutor");
        const result = await executePromptTool(tool, args);
        return {
          success: result.success,
          data: result.data,
          error: result.error ? tagError(result.error, "execution_failed") : undefined,
          _errorType: result.error ? "execution_failed" : undefined,
        };
      }

      // === Code-based custom tool execution ===
      // If the tool has language + code but no registered handler,
      // execute via the code execution system (with permission check)
      if (!tool.handler && tool.language && tool.code) {
        const { executeCodeSkill } = await import("./builtin/atomic/code-executor");
        const result = await executeCodeSkill({
          language: tool.language,
          code: tool.code,
          inputArgs: args, // pass AI tool call arguments to the script
        });
        const executionResult: ToolExecutionResult = {
          success: result.success,
          data: result,
          error: result.success ? undefined : tagError(result.stderr || "unknown error", "execution_failed"),
          _errorType: result.success ? undefined : "execution_failed",
        };
        return executionResult;
      }

      return {
        success: false,
        data: null,
        error: tagError("No handler for tool: " + tool.id, "unknown_tool"),
        _errorType: "unknown_tool",
      };
    } catch (e: any) {
      const errMsg = e.message || String(e);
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

  // ── Experience recording ─────────────────────────────

  /**
   * Record tool execution to experience_log and update tool_metrics.
   * Fire-and-forget: errors here must not propagate to the caller.
   */
  private async recordExperience(
    toolName: string,
    toolArgs: string,
    result: ToolExecutionResult,
    durationMs: number,
    sessionId?: string,
  ): Promise<void> {
    try {
      const { default: experienceStore } = await import("../experience/ExperienceStore");
      const { default: toolMetricsManager } = await import("../experience/ToolMetricsManager");

      const errorType = this.classifyError(result);
      const resultData = result.data;
      const resultSize = typeof resultData === "string"
        ? resultData.length
        : resultData ? JSON.stringify(resultData).length : 0;

      // Truncate input summary to avoid flooding the DB
      let inputSummary = "";
      try {
        inputSummary = truncate(toolArgs, 200);
      } catch { /* ignore */ }

      await experienceStore.record({
        sessionId: sessionId || "",
        soulId: "__global__",
        toolId: toolName,
        inputSummary,
        success: result.success,
        errorType: result.success ? undefined : errorType,
        errorDetail: result.success ? undefined : (result.error || "").slice(0, 500),
        durationMs,
        tokensUsed: 0,
        resultSize,
      });

      await toolMetricsManager.recordCall({
        toolId: toolName,
        success: result.success,
        durationMs,
        errorType: result.success ? undefined : errorType,
        resultSize,
      });
    } catch {
      // Experience recording must never propagate to the caller
    }
  }

  /**
   * Classify execution errors into the ErrorType taxonomy.
   */
  private classifyError(result: ToolExecutionResult): ErrorType {
    if (result.success) return "unknown"; // shouldn't be called for successes
    const msg = (result.error || "").toLowerCase();

    if (msg.includes("validation") || msg.includes("missing required") || msg.includes("must be")) return "validation";
    if (msg.includes("timeout") || msg.includes("timed out")) return "timeout";
    if (msg.includes("rate limit") || msg.includes("too many requests") || msg.includes("429")) return "rate_limit";
    if (msg.includes("unauthorized") || msg.includes("auth") || msg.includes("permission") || msg.includes("403") || msg.includes("401")) return "auth_error";
    if (msg.includes("no result") || msg.includes("empty") || msg.includes("not found") || msg.includes("no item")) return "empty_result";
    if (msg.includes("api") || msg.includes("network") || msg.includes("fetch") || msg.includes("request failed")) return "api_error";

    return "unknown";
  }

  /**
   * Sanitize preState for diff display — truncate large content
   * (full note HTML) to keep timeline metadata compact.
   */
  private sanitizePreState(toolName: string, preState: any): any {
    if (preState === null || preState === undefined) return preState;

    // Note content: truncate to 500 chars for diff display
    if (typeof preState === 'string') {
      return truncate(preState, 500);
    }

    // Annotation preState objects — keep as-is (small)
    if (typeof preState === 'object' && !Array.isArray(preState)) {
      return preState;
    }

    // Arrays (tags, collections, etc.) — keep as-is
    return preState;
  }

  /**
   * Get effectiveness stats for a tool from the experience system.
   */
  async getEffectiveness(toolId: string): Promise<{ successRate: number; avgDurationMs: number; totalCalls: number } | null> {
    try {
      const { default: toolMetricsManager } = await import("../experience/ToolMetricsManager");
      return await toolMetricsManager.getEffectiveness(toolId);
    } catch {
      return null;
    }
  }
}

export default new ToolManager();
