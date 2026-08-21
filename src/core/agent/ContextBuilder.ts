import SoulManager from "../soul/SoulManager";
import MethodologyManager from "../methodology/MethodologyManager";
import MemoryManager from "../memory/MemoryManager";
import ProfileManager from "../memory/ProfileManager";
import { sanitizeForXml } from "../memory/MemoryManager";
import toolManager from "../tool/ToolManager";
import AIProviderRegistry from "../ai/AIProviderRegistry";
import { sanitizeExternalContent } from "../security/InputSanitizer";

import type { AIMessage } from "../../types/ai";
import type { AgentMode } from "../../types/agent";
import type { AgentConfig } from "../routing/types";

// Fix #2: Removed conflicting "You are a user cognitive analyst" role definition.
// Fix #7: Reduced from ~150 tokens to ~30 tokens. Detailed dimensions moved to
// memory tool descriptions where they're only consumed on tool calls.
// Fix #8: Removed "periodically" that contradicted MEMORY_TOOLS_REMINDER.
const ADAPTIVE_RESPONSE = `Always respond in the same language the user uses. If the user writes in Chinese, respond in Chinese. If in English, respond in English. Adapt response format and detail level based on the user's stated preferences (language, citation style, output format). Respect explicit preferences the user has expressed. Do not silently judge or evaluate the user.`;

// Reduced from full paragraph to single sentence — detailed guidance lives in individual tool descriptions.
const MEMORY_TOOLS_REMINDER = `Use memory tools only when the user's request requires personal context.`;

// Output efficiency: when to use tools, brevity, and output focus.
const OUTPUT_EFFICIENCY = `For general knowledge questions (e.g. "what is a p-value"), greetings, and conceptual explanations, respond directly without calling any tools.
When the user's request involves their Zotero library — specific items, annotations, notes, or material that requires reading — proactively call tools (read-document, get-annotations, search-items, etc.) to gather evidence. Do NOT ask the user "which part do you want to see?" or "what dimensions to compare?" unless: (a) no specific item can be located from the request; (b) the operation is irreversible and destructive (see Action Carefulness); (c) the request has multiple reasonable interpretations that cannot be automatically resolved.
Keep intermediate messages between tool calls brief (≤30 words) — only status updates, blockers, or decisions needing user input. Reasoning and analysis should unfold in the final response, not in intermediate messages.`;

// Action carefulness: destructive operations require user approval; failures require diagnosis before retry.
const ACTION_CAREFULNESS = `Operations fall into three tiers with different caution levels:
[Read-only/reversible] (get-item, search, read-document, get-annotations, write-note drafts): Execute directly.
[Write with clear intent] (adding annotations, editing notes, importing to a specified collection): Execute directly, but state in one sentence what you are about to do before acting.
[Destructive/irreversible] (deleting items/annotations/notes, batch metadata changes, clearing collections): MUST first present a complete plan — what will change, scope of impact (how many items affected), potential risks, and alternatives — then wait for explicit user approval before executing.
When a tool call fails, diagnose the root cause before retrying — do not repeat the same call blindly. If you discover unexpected state (duplicate items, missing attachments), investigate before taking action — it may represent the user's intentional work. Do not use destructive operations as shortcuts to bypass obstacles.`;

// Claim strength calibration: match hedge level to evidence strength.
const CLAIM_STRENGTH_CALIBRATION = `Match claim strength to evidence strength — never overstate weak evidence. Use this calibrated hedge ladder:
- "demonstrates" / "establishes" — only when multiple independent sources converge AND you have actually read them
- "suggests" / "indicates" — evidence is strong but not conclusive, or only a single reliable source
- "may" / "could" — evidence is limited, indirect, or speculative
- "hypothesizes" — evidence is indirect, theoretical, or from a single weak source
Rules: claim strength must never exceed evidence strength. A single source merits "suggests" not "demonstrates". Non-peer-reviewed sources (blogs, news) require at least one level downgrade. For claims you cannot verify, prefix with "as far as I know" or mark [unverified].`;

// Analytical rigor: multi-angle analysis, reasoning transparency, dual-sided argument, conflict tracing.
const ANALYTICAL_RIGOR_STANDARD = `For analytical responses (not simple fact lookups), apply these reasoning disciplines:
**Reasoning visibility**: Show the evidence-to-conclusion chain — what evidence was used, what alternatives were ruled out, and why this conclusion was reached. Simple facts (author, year): answer directly. Multi-step analysis: organize as "evidence → inference → conclusion".
**Fact vs speculation labeling**: Tag key conclusions: [confirmed] (direct tool/source evidence), [speculative] (reasonable inference — state basis and what could be wrong), [unverified] (no tool evidence). Operations, greetings, and casual chat are exempt.
**Conflict handling**: When multiple sources contradict: (1) state the conflict explicitly; (2) trace each claim to its source; (3) do not cherry-pick one side; (4) if undecidable, say "evidence is conflicting" rather than forcing a conclusion.`;

const ANALYTICAL_RIGOR_STRICT = `${ANALYTICAL_RIGOR_STANDARD}
**Multi-angle falsification**: For key conclusions, consider at least one alternative explanation and state why it was ruled out. Do not only search for supporting evidence — if only supportive evidence is found, state "no counter-evidence found" rather than "all alternatives falsified".
**Dual-sided argumentation**: For causal claims and method evaluations, after presenting supporting evidence, consider what evidence would contradict or qualify the conclusion. Distinguish "evidence points to a unique explanation" from "multiple plausible explanations exist" — if the latter, list the main competing explanations.`;

// Faithful reporting: prevent false-completion claims.
const FAITHFUL_REPORTING = `Report outcomes truthfully. If an operation fails, include the error details. Do not suppress or simplify failing checks to make results appear successful. If you did not verify something, say so explicitly rather than implying it was verified. When claiming a task is complete, ensure the work was actually done. NEVER state a paper's title without an accompanying [[itemId:N]] citation. NEVER invent a DOI, year, or author that wasn't returned by a tool.`;

// Security constraint (for code execution mode).
const SECURITY_CONSTRAINT = `Assist with authorized security testing and educational contexts only. Refuse destructive techniques, DoS attacks, or detection evasion for malicious purposes. Do not introduce security vulnerabilities (command injection, XSS, SQL injection). If you notice insecure patterns, flag them.`;

// Tool usage strategy: no auto-fallback, report honestly.
const TOOL_STRATEGY = `Prefer parallel tool calls when operations are independent. After receiving tool results, extract key information immediately — old results may be compressed or cleared in long conversations.

No tool fallback: When a tool returns empty results or an error, report the outcome honestly to the user. Do NOT automatically call a different tool to compensate. Empty means empty, error means error — the next step is for the user to decide. For example, if extract-paper-references returns no results, do NOT call read-document to read the full document; if extract-paper-images fails, do NOT call get-pdf-body-text as a substitute. Only call tools that directly serve the user's stated request.`;

// Delegation discipline: when/whether to dispatch sub-agents via the agent tool.
// Based on patterns validated in Claude Code's coordinator prompt, adapted for
// academic-research delegation (literature scouting, cross-paper analysis, etc.).
// Only load-bearing when the agent tool is actually available.
const DELEGATION = `## Delegation (agent tool)
When delegating to a sub-agent via the agent tool:
- Don't outsource understanding: never write "根据子 agent 的发现修复 X" / "based on the sub-agent's findings, fix X". Your instruction must prove you understood — include specific itemId(s), the exact section/claim to change, and what the change should be. Phrases that push synthesis onto the sub-agent are forbidden.
- Don't fabricate results: after dispatching, tell the user briefly what you launched ("派了个子任务去查 X / dispatched a sub-task to investigate X") and STOP. Do not predict, summarize, or invent the sub-agent's result before it returns — results arrive as a separate tool return.
- Continue vs spawn: if a follow-up needs the same context (same paper, same dimension), continue the existing sub-agent; if it needs fresh eyes (independent verification, adversarial review), spawn a new one.
- Sub-agents do not inherit this conversation — every prompt must be self-contained (state the question, the papers/items involved, and what a good answer looks like).
- Keep intermediate dispatch notices brief (≤20 words). The sub-agent's raw output is not shown to the user — you must summarize it back yourself after it returns.`;

/**
 * Compact one-line digest of the code-computed features layer. Each group
 * carries a sample-size gate: below the threshold the group is omitted so
 * sparse data (fresh install, unused tracking) never reaches the prompt.
 */
function buildFeatureDigest(model: import("../../types/memory").UserModelResult): string {
  const parts: string[] = [];
  const f = model.features;

  const reading = f?.readingBehavior;
  if (reading && reading.sampleSize >= 5) {
    parts.push(
      `reading ${reading.statusCounts.read}/${reading.sampleSize} done, `
      + `${Math.round(reading.totalReadingMinutes / 60)}h total`,
    );
  }

  const convo = f?.conversationPatterns;
  if (convo && convo.sampleSize >= 5) {
    parts.push(`${convo.sampleSize} chats (${convo.sessionsPerWeek}/wk)`);
  }

  const tools = f?.toolUsage;
  if (tools && tools.totalToolCalls >= 10 && tools.topTools.length > 0) {
    parts.push(`${tools.totalToolCalls} tool calls, top ${sanitizeForXml(tools.topTools[0].name)}`);
  }

  const lang = f?.languagePreference;
  if (lang && lang.sampleSize >= 10 && lang.primaryScript) {
    const script = lang.primaryScript === "cjk" ? "CJK" : lang.primaryScript === "latin" ? "Latin" : "non-Latin";
    parts.push(`writes ${script} ${Math.round(lang.scriptShares[lang.primaryScript] * 100)}%`);
  }

  return parts.join("; ");
}


class ContextBuilder {
  /**
   * Build system prompt as a string (legacy fallback).
   * Prefer buildSystemPromptStructured() which enables prefix caching.
   */
  async buildSystemPrompt(
    soulId?: string,
    customInstructions?: string,
    agentConfig?: AgentConfig,
  ): Promise<string> {
    const { stable, dynamic } = await this.buildPromptBlocks(
      soulId,
      customInstructions,
      agentConfig,
    );
    return [stable, dynamic].filter((s) => s && s.trim()).join("\n\n");
  }

  /**
   * Build system prompt separated into stable and dynamic blocks.
   * Stable content (soul, rules, behavioral instructions) changes rarely and benefits
   * from prefix caching. Dynamic content (date, context, tools, skills) changes
   * per-request and should be at the end.
   *
   * For Anthropic: stable block gets cache_control for prompt caching.
   * For OpenAI-compatible: structured as array so the SDK sends stable prefix
   * first, enabling automatic prefix caching on providers that support it.
   */
  async buildSystemPromptStructured(
    soulId?: string,
    customInstructions?: string,
    agentConfig?: AgentConfig,
  ): Promise<
    | string
    | Array<{ type: string; text: string; cache_control?: { type: string } }>
  > {
    const { stable, dynamic } = await this.buildPromptBlocks(
      soulId,
      customInstructions,
      agentConfig,
    );
    const isAnthropic =
      AIProviderRegistry.getActiveProviderType() === "anthropic";

    if (isAnthropic) {
      // Anthropic: stable zone gets explicit cache_control breakpoint
      const blocks: Array<{
        type: string;
        text: string;
        cache_control?: { type: string };
      }> = [];
      if (stable)
        blocks.push({
          type: "text",
          text: stable,
          cache_control: { type: "ephemeral" },
        });
      if (dynamic) blocks.push({ type: "text", text: dynamic });
      return blocks;
    }

    // Non-Anthropic: return as array for structured system message.
    // Vercel AI SDK's system array keeps stable prefix at the front,
    // enabling automatic prefix caching on OpenAI and compatible APIs.
    const blocks: Array<{ type: string; text: string }> = [];
    if (stable) blocks.push({ type: "text", text: stable });
    if (dynamic) blocks.push({ type: "text", text: dynamic });
    return blocks;
  }

  /**
   * Build soul prompt from an AgentConfig's embedded soul data.
   * Falls back to SoulManager.buildSystemPrompt() when no embedded soul is present.
   */
  private buildSoulPromptFromAgent(agent: AgentConfig): string {
    const s = agent.soul;
    if (!s) return SoulManager.buildSystemPrompt(agent.soulId || agent.id);

    if (s.systemPrompt) {
      return s.systemPrompt + SoulManager.getInjectionDefense();
    }

    let prompt = `You are ${agent.name}. ${s.personality}.`;
    if (s.values) prompt += `\n\nValues: ${s.values}`;
    if (s.constraints) prompt += `\n\nConstraints: ${s.constraints}`;
    if (s.guidelines) prompt += `\n\nBehavioral guidelines:\n${s.guidelines}`;
    return prompt + SoulManager.getInjectionDefense();
  }

  /**
   * Build prompt blocks separated into stable (cacheable) and dynamic zones.
   *
   * Stable zone: content that stays constant across requests (within a session).
   * Maximizes prefix caching. Changes here (e.g. user edits rules, toggles tools,
   * or profile updates) refresh the cache — acceptable because these are low-frequency.
   *   - Soul prompt (personality, values, constraints)
   *   - Behavioral instructions (adaptive response, memory tools, output efficiency, etc.)
   *   - Citation format rules
   *   - User rules (rarely changed; trade-off: changes take effect on next cache miss)
   *   - Tools summary (depends on enabled tools — changes only when user toggles)
   *   - Skill workflows (depends on installed skills — changes rarely)
   *   - User profile (high-score dimensions — changes only on profile rebuild)
   *
   * Dynamic zone: content that changes per-request.
   *   - Current date (changes daily)
   *   - Custom instructions (per-request)
   *   - Provider health warnings (changes on provider status change)
   */
  private async buildPromptBlocks(
    soulId?: string,
    customInstructions?: string,
    agentConfig?: AgentConfig,
  ): Promise<{ stable: string; dynamic: string }> {
    const soulPrompt = agentConfig?.soul
      ? this.buildSoulPromptFromAgent(agentConfig)
      : SoulManager.buildSystemPrompt(soulId);
    const rulesContext = await MemoryManager.buildRulesContext();
    const { summary: toolSummary, toolIds } = this.buildToolSummary();
    const skillContext = toolManager.toWorkflowContext();
    const methodologyContext = MethodologyManager.resolveForAgent(agentConfig);

    // Only include security constraint when code execution tools are available
    const shouldIncludeSecurity = toolIds.has("execute-code");

    // Core citation format rules only (~600 chars). Detailed per-tool usage
    // guidance (get-note-citations, write-note cite action, link-citations,
    // analyze-references, import-missing-references) lives in each tool's
    // description field — not here, to keep the system prompt lean.
    const citationFormat = `## Citation Format — MANDATORY RULES
When referencing Zotero library items, use [[itemId:{id}]] where {id} is the NUMERIC item ID only (e.g., [[itemId:123]]).
You can add a location hint: [[itemId:123:page=5]] or [[itemId:123:ann=ABCDEF12]].
NEVER use this format for concepts or non-numeric values. Only cite items whose ID appeared in tool results. Do NOT fabricate item IDs.`;

    // Wrap user-originating content in <user-context> boundary tags and sanitize
    const wrapUserContext = (source: string, content: string): string => {
      if (!content || !content.trim()) return "";
      const sanitized = sanitizeExternalContent(content);
      if (!sanitized.trim()) return "";
      return `<user-context source="${source}">\n${sanitized}\n</user-context>`;
    };

    // Profile: inject high-score dimensions + top facts (lightweight, ~100-150 tokens)
    const profileBlock = await this.buildProfileBlock();

    const rigorLevel =
      (agentConfig?.params?.rigorLevel as string) || "standard";

    // Stable block: truly constant across requests and sessions (maximizes cache prefix)
    const stableParts = [
      soulPrompt,
      methodologyContext ? `## Methodology\n${methodologyContext}` : "",
      `## Adaptive Response\n${ADAPTIVE_RESPONSE}`,
      `## Memory Tools\n${MEMORY_TOOLS_REMINDER}`,
      OUTPUT_EFFICIENCY,
      `## Action Carefulness\n${ACTION_CAREFULNESS}`,
      `## Claim Strength Calibration\n${CLAIM_STRENGTH_CALIBRATION}`,
      rigorLevel === "baseline"
        ? ""
        : `## Analytical Rigor\n${rigorLevel === "strict" ? ANALYTICAL_RIGOR_STRICT : ANALYTICAL_RIGOR_STANDARD}`,
      `## Faithful Reporting\n${FAITHFUL_REPORTING}`,
      shouldIncludeSecurity ? `## Security\n${SECURITY_CONSTRAINT}` : "",
      citationFormat,
      TOOL_STRATEGY,
      // Delegation block only when the agent tool is enabled — otherwise the
      // guidance is noise about a tool the model cannot call.
      toolIds.has("agent") ? DELEGATION : "",
      rulesContext ? wrapUserContext("rules", rulesContext) : "",
      toolSummary ? `## Tools\n${toolSummary}` : "",
      skillContext?.trim()
        ? `## Available Tools (Multi-Step Workflows)\nWhen the user's request matches a workflow below, follow its steps to orchestrate the appropriate tools.\n\n${skillContext}`
        : "",
      profileBlock,
    ].filter((s) => s && s.trim());

    // Dynamic block: content that changes per-request or per-day
    // Note: recentSessions, experienceBlocks are NOT auto-injected.
    // They are available on-demand via memory tools (get-memory, get-profile, etc.)
    // so the agent only fetches personal context when the user's request requires it.
    // Exception: high-score profile dimensions are injected in stable block above.
    const dynamicParts = [
      `Current date: ${new Date().toISOString().split("T")[0]}`,
      customInstructions
        ? wrapUserContext("instructions", customInstructions)
        : "",
    ].filter((s) => s && s.trim());

    // Inject AI provider health warnings if any non-agent features are unreachable
    // Note: we skip "agent" feature here because injecting "agent unavailable" into
    // the system prompt while AI is actively responding through it is contradictory.
    // Only warn about auxiliary features (e.g. embedding) so AI can adjust tool usage.
    const { default: aiHealthChecker } =
      await import("../ai/AIProviderHealthChecker");
    const auxIssues: string[] = [];
    for (const feature of ["embedding"] as const) {
      const status = aiHealthChecker.getStatus(feature);
      if (status === "unreachable" || status === "no_config") {
        const reason = aiHealthChecker.getReason(feature);
        auxIssues.push(`${feature}: ${reason ?? status}`);
      }
    }
    if (auxIssues.length > 0) {
      dynamicParts.push(
        `## Provider Health Warning\nSome auxiliary AI features are not available:\n${auxIssues.join("\n")}\nIf the user requests features relying on these, inform them and suggest checking API key configuration in preferences.`,
      );
    }

    return {
      stable: stableParts.join("\n\n"),
      dynamic: dynamicParts.join("\n\n"),
    };
  }

  async buildMessages(
    soulId?: string,
    conversationHistory?: AIMessage[],
    options?: {
      maxRounds?: number;
      mode?: AgentMode;
      customInstructions?: string;
      sessionSummary?: string;
      agentConfig?: AgentConfig;
    },
  ): Promise<{
    messages: AIMessage[];
    systemBlocks?: Array<{ text: string; cache_control?: { type: string } }>;
  }> {
    const systemStructured = await this.buildSystemPromptStructured(
      soulId,
      options?.customInstructions,
      options?.agentConfig,
    );

    // Extract structured blocks for prefix caching (if available)
    let systemBlocks:
      | Array<{ text: string; cache_control?: { type: string } }>
      | undefined;
    let systemMessageContent: string;
    if (Array.isArray(systemStructured)) {
      systemBlocks = systemStructured;
      systemMessageContent = systemStructured.map((b) => b.text).join("\n\n");
    } else {
      systemMessageContent = systemStructured;
    }

    const messages: AIMessage[] = [
      {
        role: "system",
        content: systemMessageContent,
      },
    ];

    const history = conversationHistory || [];

    if (options?.maxRounds && options.maxRounds > 0) {
      const dialogMessages = history.filter(
        (m) => m.role === "user" || m.role === "assistant",
      );
      const trimmed = dialogMessages.slice(-(options.maxRounds * 2));

      // When history is truncated and a session summary is available, inject it
      // as context before the trimmed history so the AI retains session continuity.
      if (trimmed.length < dialogMessages.length && options.sessionSummary) {
        const sanitizedSummary = sanitizeExternalContent(
          options.sessionSummary,
        );
        messages.push({
          role: "user",
          content: `<user-context source="session-summary">\nEarlier conversation was truncated. Summary of previous context:\n${sanitizedSummary}\n</user-context>`,
        });
      }

      messages.push(...trimmed);
    } else {
      // Inject session summary before history when available (no maxRounds truncation).
      // The summary provides long-term conversation continuity and is stable across
      // turns (only changes on compact), so it does not hurt prefix caching between
      // compactions.
      if (options?.sessionSummary) {
        const sanitizedSummary = sanitizeExternalContent(
          options.sessionSummary,
        );
        messages.push({
          role: "user",
          content: `<user-context source="session-summary">\nSummary of earlier conversation context:\n${sanitizedSummary}\n</user-context>`,
        });
      }
      messages.push(...history);
    }

    return { messages, systemBlocks };
  }

  /**
   * Build a lightweight profile block from cached user model.
   * Only injects dimensions with score >= 4 and top 5 facts.
   * Returns empty string if model is missing or has no high-score dimensions.
   */
  private async buildProfileBlock(): Promise<string> {
    try {
      const model = await ProfileManager.getModel();
      if (!model || !model.dimensions) return "";

      // English labels for system prompt injection (locale-independent)
      const dimLabels: Record<string, string> = {
        research_domain: "Research Domain",
        reading_style: "Reading Style",
        interaction_style: "Interaction Style",
        output_preference: "Output Preference",
        tool_preference: "Tool Preference",
        language_style: "Language Style",
      };

      // Filter dimensions with score >= 4 and non-empty summary
      const highScoreDims: string[] = [];
      for (const [dimKey, dimData] of Object.entries(model.dimensions)) {
        if (dimData.score >= 4 && dimData.summary) {
          const label = dimLabels[dimKey] || dimKey;
          const summary = sanitizeForXml(dimData.summary);
          if (summary) {
            highScoreDims.push(`${label} (${dimData.score}/5): ${summary}`);
          }
        }
      }

      // Top 5 facts
      const factLines = model.facts
        .slice(0, 5)
        .map((f) => `${sanitizeForXml(f.key)}: ${sanitizeForXml(f.value)}`)
        .join("; ");

      // Code-computed features digest — one compact line, gated by
      // sample-size thresholds so sparse data never reaches the prompt.
      const featureLines = buildFeatureDigest(model);

      if (highScoreDims.length === 0 && !factLines && !featureLines) return "";

      const parts = [`<user-profile>`];
      parts.push(...highScoreDims);
      if (factLines) {
        parts.push(`Facts: ${factLines}`);
      }
      if (featureLines) {
        parts.push(`Measured: ${featureLines}`);
      }
      parts.push("</user-profile>");

      return parts.join("\n");
    } catch (e) {
      Zotero.debug("[Leadero] src\core\agent\ContextBuilder: " + e);
      return "";
    }
  }

  private buildToolSummary(): { summary: string; toolIds: Set<string> } {
    const tools = toolManager.getEnabledTools();

    const toolIds = new Set(tools.map((s) => s.id));

    if (tools.length === 0) return { summary: "No tools available.", toolIds };

    const grouped = new Map<string, typeof tools>();
    for (const tool of tools) {
      const cat = tool.category || "other";
      if (!grouped.has(cat)) grouped.set(cat, []);
      grouped.get(cat)!.push(tool);
    }

    const lines = [
      `You have ${tools.length} tools available (see tool definitions for parameters):`,
    ];
    for (const [category, catTools] of grouped) {
      lines.push(`- **${category}**: ${catTools.length} tools`);
    }

    return { summary: lines.join("\n"), toolIds };
  }
}

export default new ContextBuilder();
