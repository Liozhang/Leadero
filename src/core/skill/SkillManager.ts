import type {
  SkillConfig,
  SkillExecutionResult,
  Skill,
  SkillParameter,
} from "../../types/skill";
import undoStore from "../agent/UndoStore";
import type { AITool, AIToolCall } from "../../types/ai";
import { parseSkillMarkdown, parseSkillDoc, skillFromParsed, extractFrontmatter, parseClaudeSkill } from "./SkillParser";

import { executeSkill, SKILL_FEATURE_MAP } from "./builtin/registry";
import { builtinToolDefinitions } from "./builtin/definitions";
import { getPref, setPref } from "../../utils/prefs";
import { resolveHomeDir } from "../../utils/path";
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
} from "./builtin/skills";

// ── Parameter validation ──────────────────────────────

function validateToolArgs(
  params: SkillParameter[],
  args: Record<string, any>,
): { valid: boolean; error?: string } {
  for (const p of params) {
    const val = args[p.name];

    if (p.required && (val === undefined || val === null || val === "")) {
      return { valid: false, error: `Missing required parameter: "${p.name}" (${p.description})` };
    }
    if (val === undefined || val === null) continue;

    if (p.type === "number" && typeof val !== "number") {
      return { valid: false, error: `Parameter "${p.name}" must be a number, got ${typeof val}: ${JSON.stringify(val)}` };
    }
    if (p.type === "boolean" && typeof val !== "boolean") {
      return { valid: false, error: `Parameter "${p.name}" must be a boolean, got ${typeof val}` };
    }
    if (p.type === "string" && typeof val !== "string") {
      return { valid: false, error: `Parameter "${p.name}" must be a string, got ${typeof val}` };
    }
    if (p.type === "array" && !Array.isArray(val)) {
      return { valid: false, error: `Parameter "${p.name}" must be an array, got ${typeof val}` };
    }

    if (p.enum && p.enum.length > 0 && !p.enum.includes(val)) {
      return { valid: false, error: `Parameter "${p.name}" must be one of [${p.enum.join(", ")}], got "${val}"` };
    }

    if (p.type === "number") {
      if (p.minimum !== undefined && val < p.minimum) {
        return { valid: false, error: `Parameter "${p.name}" must be >= ${p.minimum}, got ${val}` };
      }
      if (p.maximum !== undefined && val > p.maximum) {
        return { valid: false, error: `Parameter "${p.name}" must be <= ${p.maximum}, got ${val}` };
      }
    }
  }
  return { valid: true };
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
  ];

  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Preset skills (addon/content/skills/*.md) are deprecated.
    // They are superseded by builtin skills (registerBuiltinSkills) with identical IDs.
    // The preset markdown files have been moved to docs/skill-templates/ for reference.
    // await this.loadPresetSkills();

    // Register builtin skills (must be called explicitly now that loadPresetSkills is disabled)
    this.registerBuiltinSkills();

    // Load custom skills from user-configured directory
    let customDir = getPref("skills.customDir") as string;
    if (!customDir) {
      // Default to ~/.claude/skills/ if not configured
      customDir = resolveHomeDir() + "/.claude/skills";
      setPref("skills.customDir", customDir);
    }
    if (customDir) {
      await this.loadCustomSkills(resolveHomeDir(customDir));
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

            // === 1. Claude Code compatible prompt skill (no id, has description) ===
            const fm = extractFrontmatter(content as string);
            if (fm && !fm.frontmatter.id && fm.frontmatter.description) {
              try {
                const parsed = parseClaudeSkill(content as string, file.leafName);
                const skillId = parsed.frontmatter.id;

                if (this.skills.has(skillId)) {
                  Zotero.debug?.(`[Leadero] Prompt skill "${skillId}" conflicts with existing skill, skipping`);
                  continue;
                }

                const skill = skillFromParsed(parsed, false);
                skill.format = "prompt";
                skill.category = "claude";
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
                // Not a valid Claude skill, fall through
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

              // 【ID 冲突检测】禁止自定义技能 ID 与已存在的技能（内置/预设）冲突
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
          }
        }
      }
    } catch (e) {
    }
  }

  // ── Skill（多步工作流）管理 ──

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
    // One-time migration: rename old skill IDs in skills.disabled preference
    try {
      const raw = (getPref("skills.disabled") as string) || "[]";
      const old: string[] = JSON.parse(raw);
      const mapping: Record<string, string> = {
        "search-items": "search-library",
        "smart-summary": "summarize-paper",
        "smart-recommend": "recommend-papers",
        "list-items-without-pdf": "list-missing-pdfs",
        "sort-by-relevance": "sort-items-by-relevance",
      };
      const migrated = old.map((id) => mapping[id] || id);
      if (migrated.some((id, i) => id !== old[i])) {
        setPref("skills.disabled", JSON.stringify(migrated));
      }
    } catch {
      // Ignore parse errors — the preference will be reset on next write
    }

    this.skills.clear();
    this.skills_docs.clear();
    this.initialized = false;
    await this.initialize();
  }

  // Load all skills (used after importing from claude-code)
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

  /**
   * @deprecated Preset skills are superseded by builtin skills.
   * The markdown files have been moved to docs/skill-templates/ for reference.
   * This method is no longer called during initialization.
   */
  private async loadPresetSkills(): Promise<void> {
    const presetFiles = [
      "search-library.md",
      "explain-text.md",
      "summarize-section.md",
      "cross-paper-qa.md",
      "compare-papers.md",
      "cluster-annotations.md",
      "synthesize-notes.md",
    ];

    for (const filename of presetFiles) {
      try {
        const url = `chrome://leadero/content/skills/${filename}`;
        const response = await Zotero.HTTP.request("GET", url, {
          responseType: "text",
        });
        const content = response.response as string;
        const parsed = parseSkillMarkdown(content);
        const skill = skillFromParsed(parsed, true);
        this.skills.set(skill.id, skill);
      } catch (e) {
      }
    }

    // Preset skills are deprecated; builtin skills are registered directly from initialize()
    // this.registerBuiltinSkills();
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

  private static readonly WRITE_SKILL_IDS = new Set([
    "create-note",
    "update-note", "delete-note", "delete-item", "append-to-note",
    "update-tags",
    "create-collection", "delete-collection", "add-to-collection",
    "remove-from-collection", "move-to-collection",
    "update-item-field", "export-notes", "export-docx", "import-article",
    "find-and-attach-pdf", "download-pdf-from-url", "attach-web-snapshot",
    "generate-image",
    "synthesize-notes", "task-create", "task-update", "task-delete",
    "execute-code", "create-skill",
    "edit-skill", "delete-skill",
  ]);

  /** Categories excluded from chat (read-only) mode to reduce tool definition overhead. */
  private static readonly CHAT_EXCLUDED_CATEGORIES = new Set([
    "maintenance", "feeds", "synthesis", "batch", "reader",
  ]);

  /**
   * Check if a skill is a write/modify operation.
   * Used to filter tools in chat mode (read-only).
   */
  static isWriteSkill(skillId: string): boolean {
    return SkillManager.WRITE_SKILL_IDS.has(skillId);
  }

  /**
   * Convert enabled skills to AI tool definitions for function calling.
   * Disabled skills are filtered out.
   */
  toAITools(): AITool[] {
    const disabled: string[] = JSON.parse((getPref("skills.disabled") as string) || "[]");
    const tools: AITool[] = Array.from(this.skills.values())
      .filter((s) => !disabled.includes(s.id))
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
    const disabled: string[] = JSON.parse((getPref("skills.disabled") as string) || "[]");
    const tools: AITool[] = Array.from(this.skills.values())
      .filter((s) =>
        !disabled.includes(s.id)
        && !SkillManager.WRITE_SKILL_IDS.has(s.id)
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
   * Apply provider health status to tool definitions.
   * Appends available/unreachable provider info to search-web description,
   * and filters dimensions from search-academic-literature sources enum.
   */
  private _applyProviderHealth(tools: AITool[]): AITool[] {
    const available = providerHealthChecker.getAvailableWebProviders();
    const unavailable = providerHealthChecker.getUnavailableWebProviders();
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
      if (tool.function.name === "search-academic-literature" && typeof tool.function.parameters === "object") {
        const sourcesParam = (tool.function.parameters as any).properties?.sources;
        if (sourcesParam?.enum && providerHealthChecker.getStatus("dimensions") === "unreachable") {
          sourcesParam.enum = sourcesParam.enum.filter((s: string) => s !== "dimensions");
        }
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
        error: `Unknown skill: ${toolName}`,
      };
    }

    try {
      const args = JSON.parse(toolArgs);

      // Validate parameters before dispatching handler
      const validation = validateToolArgs(skill.parameters, args);
      if (!validation.valid) {
        return { success: false, data: null, error: validation.error };
      }

      if (skill.handler && (executeSkill as any)[skill.handler]) {
        // === Feature-based provider switching ===
        // Determine which AI feature this skill belongs to
        const feature: AIFeature = SKILL_FEATURE_MAP[skill.id] || "chat";
        const modelId = ConfigManager.getModelForFeature(feature);
        const registry = AIProviderRegistry;
        const previousProviderId = registry.getActiveId();

        // Temporarily switch to the appropriate provider
        registry.setActiveProvider(modelId);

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
          const executionResult: SkillExecutionResult = { success: true, data: result };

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
            } catch {
              // Undo capture failure should not break tool execution
            }
          }

          // 2. Cache successful non-write results
          if (!isWrite) {
            toolResultCache.set(toolName, toolArgs, executionResult, false);
          }

          return executionResult;
        } finally {
          // Restore previous provider
          registry.setActiveProvider(previousProviderId);
        }
      }

      // === Claude prompt skill execution ===
      if (skill.format === "prompt") {
        const { executeClaudeSkill } = await import("./ClaudeSkillExecutor");
        const result = await executeClaudeSkill(skill, args);
        return {
          success: result.success,
          data: result.data,
          error: result.error,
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
          error: result.success ? undefined : result.stderr,
        };
        return executionResult;
      }

      return {
        success: false,
        data: null,
        error: `No handler for skill: ${skill.id}`,
      };
    } catch (e: any) {
      return {
        success: false,
        data: null,
        error: `Execution error: ${e.message || String(e)}`,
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

      // Trigger quick heuristic reflection on failure (fire-and-forget)
      if (!result.success && errorType) {
        this.triggerFailureReflection(toolName, errorType, result.error, sessionId);
      }
    } catch {
      // Experience recording must never propagate to the caller
    }
  }

  /**
   * Quick heuristic reflection on tool failure — fire-and-forget.
   */
  private triggerFailureReflection(
    toolName: string,
    errorType: ErrorType,
    errorDetail: string | undefined,
    sessionId: string | undefined,
  ): void {
    if (!sessionId) return;
    (async () => {
      try {
        const { default: reflectionEngine } = await import("../experience/ReflectionEngine");
        await reflectionEngine.evaluateToolFailure({
          toolId: toolName,
          errorType,
          errorDetail,
          sessionId,
        });
      } catch {
        // Reflection is best-effort
      }
    })();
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
