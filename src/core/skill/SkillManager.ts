import type {
  SkillConfig,
  SkillExecutionResult,
  Skill,
  SkillParameter,
} from "../../types/skill";
import undoStore from "../agent/UndoStore";
import type { AITool, AIToolCall } from "../../types/ai";
import { parseSkillMarkdown, parseSkillDoc, skillFromParsed, extractFrontmatter, parsePromptSkill } from "./SkillParser";

import { executeSkill, SKILL_FEATURE_MAP } from "./builtin/registry";
import { builtinToolDefinitions } from "./builtin/definitions";
import { getPref, setPref, getPrefDynamic } from "../../utils/prefs";
import { getCustomSkillDir } from "./SkillPaths";
import progressTracker from "../progress/ProgressTracker";
import ConfigManager from "../../utils/config/ConfigManager";
import AIProviderRegistry from "../ai/AIProviderRegistry";
import type { AIFeature } from "../../types/config";
import { getString } from "../../utils/locale";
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
} from "./builtin/skills";

// ── Parameter validation ──────────────────────────────

import type { ToolErrorType } from "../../types/skill";

export function validateToolArgs(
  params: SkillParameter[],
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

export class SkillManager {
  private skills: Map<string, SkillConfig> = new Map();
  private skills_docs: Map<string, Skill> = new Map();
  private initialized = false;

  /** Return raw markdown content of a builtin skill, or undefined if not builtin. */
  getBuiltinSkillContent(id: string): string | undefined {
    return SkillManager.BUILTIN_SKILLS.find(s => s.id === id)?.content;
  }

  // Builtin skill content (multi-step workflows)
  private static readonly BUILTIN_SKILLS: Array<{ id: string; content: string }> = [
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

    // Register builtin skills
    this.registerBuiltinSkills();

    // Load custom skills from user-configured directory
    const customDir = getCustomSkillDir();
    if (customDir) {
      await this.loadCustomSkills(customDir);
    }

    // Load builtin skills (multi-step workflows)
    this.loadSkillDocs();

    this.initialized = true;
  }

  private async loadCustomSkills(dirPath: string): Promise<void> {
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

            // === 1. Prompt skill (no id, has description) ===
            const fm = extractFrontmatter(content as string);
            if (fm && !fm.frontmatter.id && fm.frontmatter.description) {
              try {
                const parsed = parsePromptSkill(content as string, file.leafName);
                const skillId = parsed.frontmatter.id;

                if (this.skills.has(skillId)) {
                  Zotero.debug?.(`[Leadero] Prompt skill "${skillId}" conflicts with existing skill, skipping`);
                  continue;
                }

                const skill = skillFromParsed(parsed, false);
                skill.format = "prompt";
                skill.category = "prompt";
                skill.rawFrontmatter = parsed.rawFrontmatter;
                skill.shell = parsed.shell;
                skill.argumentHint = parsed.argumentHint;
                skill.whenToUse = parsed.whenToUse;
                skill.allowedTools = parsed.allowedTools;
                skill.model = parsed.model;
                skill.promptBody = parsed.body;
                skill.argNames = parsed.argNames;
                skill.parameters = [{
                  name: "query",
                  type: "string",
                  description: parsed.argumentHint || "Input query for the skill",
                  required: true,
                }];

                this.skills.set(skill.id, skill);
                count++;
                continue;
              } catch (e) {
                // Not a valid prompt skill, fall through
              }
            }

            // === 2. Workflow skill (has allowed-tools) — original logic ===
            if (content.includes("allowed-tools")) {
              try {
                const doc = parseSkillDoc(content as string, "custom");
                if (!this.skills_docs.has(doc.id)) {
                  this.skills_docs.set(doc.id, doc);
                }
                count++;
                continue;
              } catch {
                // Not a valid workflow skill — fall through to tool parsing
              }
            }

            // === 3. Code-based custom skill (has id) — original logic ===
            const parsed = parseSkillMarkdown(content as string);
            if (parsed.frontmatter.id) {
              const skillId = parsed.frontmatter.id;

              // [ID conflict detection] Prevent custom skill ID from conflicting with existing skills (builtin/preset)
              if (this.skills.has(skillId)) {
                Zotero.debug?.(`[Leadero] Custom skill ID "${skillId}" conflicts with existing skill, skipping`);
                continue;
              }

              const skill = skillFromParsed(parsed, false);
              // Mark as custom (not preset, not builtin)
              skill.isPreset = false;
              skill.category = parsed.frontmatter.category || "custom";
              this.skills.set(skill.id, skill);
              count++;
            }
          } catch (e) {
            Zotero.debug("[Leadero] Skill file parse error: " + e);
          }
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] Custom skills dir read error: " + e);
    }
  }

  // ── Skill (multi-step workflow) management ──

  private loadSkillDocs(): void {
    for (const entry of SkillManager.BUILTIN_SKILLS) {
      try {
        const doc = parseSkillDoc(entry.content, "builtin");
        this.skills_docs.set(doc.id, doc);
      } catch {
        // Malformed builtin skill — skip
      }
    }
  }

  getSkillDoc(id: string): Skill | undefined {
    return this.skills_docs.get(id);
  }

  /**
   * Generate skill descriptions for injection into the AI system prompt.
   */
  toSkillContext(): string {
    const docs = Array.from(this.skills_docs.values());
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
    this.skills.clear();
    this.skills_docs.clear();
    this.initialized = false;
    await this.initialize();
  }

  // Load all skills (used after importing from external config)
  async loadSkills(): Promise<void> {
    await this.reload();
  }

  isSkillEnabled(skillId: string): boolean {
    const disabled: string[] = JSON.parse((getPref("skills.disabled") as string) || "[]");
    return !disabled.includes(skillId);
  }

  setSkillEnabled(skillId: string, enabled: boolean): void {
    const disabled: string[] = JSON.parse((getPref("skills.disabled") as string) || "[]");
    if (enabled) {
      const idx = disabled.indexOf(skillId);
      if (idx >= 0) disabled.splice(idx, 1);
    } else {
      if (!disabled.includes(skillId)) disabled.push(skillId);
    }
    setPref("skills.disabled", JSON.stringify(disabled));
  }

  private registerBuiltinSkills(): void {
    for (const skill of builtinToolDefinitions) {
      // Apply i18n: use localized name/desc with fallback to English originals
      skill.name = getString(`skill-${skill.id}-name` as any, { fallback: skill.name });
      skill.description = getString(`skill-${skill.id}-desc` as any, { fallback: skill.description });
      this.skills.set(skill.id, skill);
    }
  }

  getSkill(id: string): SkillConfig | undefined {
    return this.skills.get(id);
  }

  listSkills(): SkillConfig[] {
    return Array.from(this.skills.values());
  }

  listSkillsByCategory(category: string): SkillConfig[] {
    return Array.from(this.skills.values()).filter(
      (s) => s.category === category,
    );
  }

  /**
   * List skills suitable for the Toolbar UI dropdown.
   * Uses a whitelist approach: only skills in TOOLBAR_SKILL_IDS are shown,
   * plus any custom/user-defined skills (isPreset === false).
   */
  listToolbarSkills(): SkillConfig[] {
    return Array.from(this.skills.values()).filter(
      (s) => SkillManager.TOOLBAR_SKILL_IDS.has(s.id) || !s.isPreset,
    );
  }

  private static readonly WRITE_SKILL_IDS = new Set([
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
    "create-annotation", "update-annotation", "delete-annotation",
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
    // ── Code / skill management ──
    "execute-code", "create-skill",
    "replace-skill-content", "delete-skill",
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
   * Whitelist of skill IDs shown in the Toolbar dropdown.
   *
   * Only user-facing, high-value skills are included. Internal AI tools,
   * batch operations, diagnostic/maintenance tools, and low-level CRUD
   * operations are excluded to keep the Toolbar concise (~50 items).
   *
   * Custom skills (isPreset === false) are always shown.
   */
  private static readonly TOOLBAR_SKILL_IDS = new Set([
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
    // ── Builtin workflow skills ──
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
   * Check if a skill is a write/modify operation.
   * Used to filter tools in chat mode (read-only).
   */
  static isWriteSkill(skillId: string): boolean {
    return SkillManager.WRITE_SKILL_IDS.has(skillId);
  }

  /**
   * Check whether code execution is globally enabled.
   * Used to hide code-execution tools from the agent when disabled.
   */
  private isCodeExecutionEnabled(): boolean {
    return !!getPref("security.codeExec.enabled");
  }

  /**
   * Whether a skill requires code execution (builtin atomic tool or custom code-based skill).
   */
  private isCodeExecutionSkill(skill: SkillConfig): boolean {
    if (skill.id === "execute-code") return true;
    // Custom code-based skills: have language+code but no registered handler
    if (skill.language && skill.code && !skill.handler) return true;
    return false;
  }

  /**
   * Brain tools that consume AI (extraction, network expansion, gap analysis).
   * Gated by brain.enabled — hidden from agent when the Academic Brain is disabled.
   * Read-only brain tools (search, explain) are intentionally NOT in this set.
   */
  private static readonly BRAIN_GATED_SKILL_IDS = new Set([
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
  private static readonly VISION_GATED_SKILL_IDS = new Set([
    "analyze-image-deep",
    "analyze-paper-figures",
  ]);

  /**
   * Translation tool. Gated by translate.enabled + ai.selection.translation.
   */
  private static readonly TRANSLATION_GATED_SKILL_IDS = new Set([
    "translate-text",
  ]);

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
   * Return skills that should be visible to the AI.
   * Centralized gating shared by toAITools, toReadOnlyTools, and buildSkillSummary.
   */
  getEnabledSkills(): SkillConfig[] {
    const disabled: string[] = JSON.parse((getPref("skills.disabled") as string) || "[]");
    const codeExecEnabled = this.isCodeExecutionEnabled();
    const brainEnabled = this.isBrainEnabled();
    const visionAvailable = this.isVisionAvailable();
    const translationEnabled = this.isTranslationEnabled();

    return Array.from(this.skills.values())
      .filter((s) => !disabled.includes(s.id))
      .filter((s) => codeExecEnabled || !this.isCodeExecutionSkill(s))
      .filter((s) => brainEnabled || !SkillManager.BRAIN_GATED_SKILL_IDS.has(s.id))
      .filter((s) => visionAvailable || !SkillManager.VISION_GATED_SKILL_IDS.has(s.id))
      .filter((s) => translationEnabled || !SkillManager.TRANSLATION_GATED_SKILL_IDS.has(s.id));
  }

  /**
   * Convert enabled skills to AI tool definitions for function calling.
   * Disabled skills and feature-gated skills (when disabled) are filtered out.
   */
  toAITools(): AITool[] {
    const tools: AITool[] = this.getEnabledSkills()
      .map((skill) => {
        // Prompt skills: enhance description with whenToUse context
        const desc = skill.format === "prompt" && skill.whenToUse
          ? `${skill.description}\n\nWhen to use: ${skill.whenToUse}`
          : skill.description;
        const description = skill.format === "prompt"
          ? `[Prompt Skill] ${desc}`
          : desc;

        const schema = {
          type: "object" as const,
          properties: Object.fromEntries(
            skill.parameters.map((p) => [
              p.name,
              {
                type: p.type,
                description: p.description,
                ...(p.enum ? { enum: p.enum } : {}),
              },
            ]),
          ),
          required: skill.parameters.filter((p) => p.required).map((p) => p.name),
        };
        return {
          type: "function" as const,
          function: {
            name: skill.id,
            description,
            parameters: schema,
            inputSchema: schema,
          },
        };
      });

    return this._applyProviderHealth(tools);
  }

  /**
   * Convert enabled read-only skills to AI tool definitions.
   * Excludes all write/modify skills — safe for chat mode.
   */
  toReadOnlyTools(): AITool[] {
    const tools: AITool[] = this.getEnabledSkills()
      .filter((s) =>
        !SkillManager.WRITE_SKILL_IDS.has(s.id)
        && !SkillManager.CHAT_EXCLUDED_CATEGORIES.has(s.category || "")
      )
      .map((skill) => {
        const schema = {
          type: "object" as const,
          properties: Object.fromEntries(
            skill.parameters.map((p) => [
              p.name,
              {
                type: p.type,
                description: p.description,
                ...(p.enum ? { enum: p.enum } : {}),
              },
            ]),
          ),
          required: skill.parameters.filter((p) => p.required).map((p) => p.name),
        };
        return {
          type: "function" as const,
          function: {
            name: skill.id,
            description: skill.description,
            parameters: schema,
            inputSchema: schema,
          },
        };
      });

    return this._applyProviderHealth(tools);
  }

  /**
   * Embedding-annotated skill IDs. When embedding is unavailable,
   * their descriptions are annotated with a fallback notice.
   */
  private static readonly EMBEDDING_ANNOTATED_SKILL_IDS = new Set([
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
   * filters dimensions from search-academic-literature sources enum,
   * and annotates embedding-dependent tools when embedding is unavailable.
   */
  private _applyProviderHealth(tools: AITool[]): AITool[] {
    const available = providerHealthChecker.getAvailableWebProviders();
    const unavailable = providerHealthChecker.getUnavailableWebProviders();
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
      if (tool.function.name === "search-online-papers" && typeof tool.function.parameters === "object") {
        const sourcesParam = (tool.function.parameters as any).properties?.sources;
        if (sourcesParam?.enum && providerHealthChecker.getStatus("dimensions") === "unreachable") {
          sourcesParam.enum = sourcesParam.enum.filter((s: string) => s !== "dimensions");
        }
      }
      if (SkillManager.EMBEDDING_ANNOTATED_SKILL_IDS.has(tool.function.name) && !embeddingReady) {
        tool.function.description += "\n\nNote: No embedding model configured. Results will use keyword-based fallback (lower quality). Configure an embedding model in Preferences for better results.";
      }
    }
    return tools;
  }

  /**
   * Execute a skill by tool call.
   *
   * Note: Progress tracking is handled at the AgentEngine level.
   * The progress for "executing skill X" is created by AgentEngine before
   * calling this method. If more granular progress is needed within a skill
   * (e.g., for multi-step operations), the skill handler can use ProgressTracker
   * directly to create sub-progress entries.
   *
   * Provider switching: This method temporarily switches the active AI provider
   * based on SKILL_FEATURE_MAP before executing the skill, then restores the
   * previous provider. This ensures each skill uses the correct provider without
   * modifying skill implementations.
   */
  async executeToolCall(
    toolCall: AIToolCall,
    sessionId?: string,
  ): Promise<SkillExecutionResult> {
    const toolName = toolCall.function.name;
    const toolArgs = toolCall.function.arguments;
    const isWrite = SkillManager.isWriteSkill(toolName);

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
  ): Promise<SkillExecutionResult> {
    const toolName = toolCall.function.name;
    const toolArgs = toolCall.function.arguments;
    const isWrite = SkillManager.isWriteSkill(toolName);

    // 1. Check cache for non-write tools
    if (!isWrite) {
      const cached = toolResultCache.get(toolName, toolArgs);
      if (cached) return cached;
    }

    const skill = this.skills.get(toolName);
    if (!skill) {
      return {
        success: false,
        data: null,
        error: tagError("Unknown skill: " + toolName, "unknown_skill"),
        _errorType: "unknown_skill",
      };
    }

    try {
      const args = JSON.parse(toolArgs);

      // Auto-fill itemId/itemIds from current environment if AI omitted them
      try {
        const hasParam = (name: string) => skill.parameters?.some((p: any) => p.name === name);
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
      } catch {
        // Auto-fill is best-effort; let validation catch missing params
      }

      // Validate parameters before dispatching handler
      const validation = validateToolArgs(skill.parameters, args);
      if (!validation.valid) {
        const errorType = validation.errorType || "invalid_arguments";
        return {
          success: false,
          data: null,
          error: tagError(validation.error!, errorType),
          _errorType: errorType,
        };
      }

      if (skill.handler && (executeSkill as any)[skill.handler]) {
        // === Feature-based provider switching ===
        // Determine which AI feature this skill belongs to
        const feature: AIFeature = SKILL_FEATURE_MAP[skill.id] || "chat";
        const modelId = ConfigManager.getModelForFeature(feature);
        const registry = AIProviderRegistry;
        const previousProviderId = registry.getActiveId();

        // Temporarily switch to the appropriate provider
        registry.setActive(modelId || "");

        try {
          // Capture pre-state BEFORE execution for undo support
          let preState: any = null;
          if (isWrite && sessionId && (executeSkill as any).capturePreState) {
            try {
              preState = await (executeSkill as any).capturePreState(toolName, args);
            } catch {
              // Pre-state capture failure should not break tool execution
            }
          }

          const result = await (executeSkill as any)[skill.handler].call(executeSkill, args);
          // Detect error-shaped handler returns (some handlers return { success: false, error })
          const isErrorResult = result && typeof result === "object" && result.success === false && result.error;
          const executionResult: SkillExecutionResult = isErrorResult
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
          if (isWrite && sessionId && (executeSkill as any).captureUndo) {
            try {
              const undoEntry = await (executeSkill as any).captureUndo(toolName, args, result, preState);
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

      // === Prompt skill execution ===
      if (skill.format === "prompt") {
        const { executePromptSkill } = await import("./PromptSkillExecutor");
        const result = await executePromptSkill(skill, args);
        return {
          success: result.success,
          data: result.data,
          error: result.error ? tagError(result.error, "execution_failed") : undefined,
          _errorType: result.error ? "execution_failed" : undefined,
        };
      }

      // === Code-based custom skill execution ===
      // If the skill has language + code but no registered handler,
      // execute via the code execution system (with permission check)
      if (!skill.handler && skill.language && skill.code) {
        const { executeCodeSkill } = await import("./builtin/atomic/code-executor");
        const result = await executeCodeSkill({
          language: skill.language,
          code: skill.code,
          inputArgs: args, // pass AI tool call arguments to the script
        });
        const executionResult: SkillExecutionResult = {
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
        error: tagError("No handler for skill: " + skill.id, "unknown_skill"),
        _errorType: "unknown_skill",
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
   * Record tool execution to experience_log and update skill_metrics.
   * Fire-and-forget: errors here must not propagate to the caller.
   */
  private async recordExperience(
    toolName: string,
    toolArgs: string,
    result: SkillExecutionResult,
    durationMs: number,
    sessionId?: string,
  ): Promise<void> {
    try {
      const { default: experienceStore } = await import("../experience/ExperienceStore");
      const { default: skillMetricsManager } = await import("../experience/SkillMetricsManager");

      const errorType = this.classifyError(result);
      const resultData = result.data;
      const resultSize = typeof resultData === "string"
        ? resultData.length
        : resultData ? JSON.stringify(resultData).length : 0;

      // Truncate input summary to avoid flooding the DB
      let inputSummary = "";
      try {
        inputSummary = toolArgs.length > 200 ? toolArgs.slice(0, 200) + "..." : toolArgs;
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

      await skillMetricsManager.recordCall({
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
  private classifyError(result: SkillExecutionResult): ErrorType {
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
      return preState.length > 500 ? preState.slice(0, 500) + '...' : preState;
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
      const { default: skillMetricsManager } = await import("../experience/SkillMetricsManager");
      return await skillMetricsManager.getEffectiveness(toolId);
    } catch {
      return null;
    }
  }
}

export default new SkillManager();
