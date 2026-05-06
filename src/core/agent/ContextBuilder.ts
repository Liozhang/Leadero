import SoulManager from "../soul/SoulManager";
import MemoryManager from "../memory/MemoryManager";
import ProfileManager from "../memory/ProfileManager";
import skillManager from "../skill/SkillManager";
import { SkillManager } from "../skill/SkillManager";
import AIProviderRegistry from "../ai/AIProviderRegistry";
import memoryPrefetcher from "./MemoryPrefetcher";

import type { AIMessage } from "../../types/ai";
import type { AgentMode } from "../../types/agent";
import { getPref } from "../../utils/prefs";

const USER_MODEL_FRAMEWORK = `You are a user cognitive analyst. Implicitly infer and update a user model from the following dimensions without revealing your analysis process. Only record positive or neutral observations.

[Cognitive] Research focus (topic distribution/depth preference), domain knowledge level (terminology accuracy/concept breadth), technical ability (tool familiarity/practical skill), cognitive style (theoretical vs practical, detail vs big-picture)

[Psychological] Openness (receptiveness to new methods/tools), emotional stability (patience with complex tasks), attention pattern (deep focus vs broad browsing)

[Behavioral] Interaction habits (pace/language style/question construction), workflow preferences (common operation sequences/tool combinations), learning tendency (exploration vs step-by-step guidance)

Output: Only adjust your response strategy to match user characteristics (complexity, tone, format). Do not expose analysis conclusions. Update internal user model via memory tools periodically. Do not record any negative evaluations or inferences the user might find objectionable.`;

const MEMORY_TOOLS_REMINDER = `You have memory tools to retrieve detailed user facts, profile observations, and past session summaries. Call them when relevant to the current conversation to personalize your response.`;

class ContextBuilder {
  /**
   * Build system prompt as a string (legacy fallback).
   * Prefer buildSystemPromptStructured() which enables prefix caching.
   */
  async buildSystemPrompt(soulId?: string, mode?: AgentMode, customInstructions?: string): Promise<string> {
    const { stable, dynamic } = await this.buildPromptBlocks(soulId, mode, customInstructions);
    return [stable, dynamic].filter(Boolean).join("\n\n");
  }

  /**
   * Build system prompt separated into stable and dynamic blocks.
   * Stable content (soul, user model, rules, etc.) changes rarely and benefits
   * from prefix caching. Dynamic content (skill workflows, custom instructions)
   * changes per-request and should be at the end.
   *
   * For Anthropic: stable block gets cache_control for prompt caching.
   * For OpenAI-compatible: structured as array so the SDK sends stable prefix
   * first, enabling automatic prefix caching on providers that support it.
   */
  async buildSystemPromptStructured(soulId?: string, mode?: AgentMode, customInstructions?: string): Promise<string | Array<{ type: string; text: string; cache_control?: { type: string } }>> {
    const { stable, dynamic } = await this.buildPromptBlocks(soulId, mode, customInstructions);
    const isAnthropic = AIProviderRegistry.getActiveProviderType() === "anthropic";

    if (isAnthropic) {
      // Anthropic: stable zone gets explicit cache_control breakpoint
      const blocks: Array<{ type: string; text: string; cache_control?: { type: string } }> = [];
      if (stable) blocks.push({ type: "text", text: stable, cache_control: { type: "ephemeral" } });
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
   * Build prompt blocks separated into stable (cacheable) and dynamic zones.
   * Stable zone: content that rarely changes between requests.
   * Dynamic zone: content that may change per-request.
   */
  private async buildPromptBlocks(soulId?: string, mode?: AgentMode, customInstructions?: string): Promise<{ stable: string; dynamic: string }> {
    const soulPrompt = SoulManager.buildSystemPrompt(soulId);
    const rulesContext = await MemoryManager.buildRulesContext();
    const profileSummary = await ProfileManager.buildProfileSummary();
    const recentSessions = await memoryPrefetcher.buildRecentSessionsBlock();
    const skillSummary = this.buildSkillSummary(mode || "chat");
    const skillContext = skillManager.toSkillContext();

    const citationFormat = mode === "agent"
      ? `## Citation Format
When referencing Zotero library items, use [[itemId:{id}]] where {id} is the NUMERIC item ID only (e.g., [[itemId:123]]). This creates clickable links for the user.
NEVER use this format for concepts, topics, or non-numeric values. For example, NEVER write [[itemId:概念]] or [[itemId:some text]] — only digits are valid inside the brackets.`
      : "";

    // Stable block: content that stays constant across requests (maximizes cache prefix)
    const stableParts = [
      soulPrompt,
      `## User Model\n${USER_MODEL_FRAMEWORK}`,
      `## Memory Tools\n${MEMORY_TOOLS_REMINDER}`,
      citationFormat,
      rulesContext,
      profileSummary,
      recentSessions,
      await this.buildExperienceBlocks(),
    ].filter(Boolean);

    // Dynamic block: content that may change per-request (appended after cache prefix)
    const dynamicParts = [
      skillSummary ? `## Tools\n${skillSummary}` : "",
      skillContext ? `## Available Skills (Multi-Step Workflows)\nWhen the user's request matches a skill below, follow its steps to orchestrate the appropriate tools:\n\n${skillContext}` : "",
      customInstructions ? `## Additional Instructions\n${customInstructions}` : "",
    ].filter(Boolean);

    return {
      stable: stableParts.join("\n\n"),
      dynamic: dynamicParts.join("\n\n"),
    };
  }

  async buildMessages(
    soulId?: string,
    conversationHistory?: AIMessage[],
    options?: { maxRounds?: number; mode?: AgentMode; customInstructions?: string },
  ): Promise<{ messages: AIMessage[]; systemBlocks?: Array<{ text: string; cache_control?: { type: string } }> }> {
    const mode = options?.mode || "chat";
    const systemStructured = await this.buildSystemPromptStructured(soulId, mode, options?.customInstructions);

    // Extract structured blocks for prefix caching (if available)
    let systemBlocks: Array<{ text: string; cache_control?: { type: string } }> | undefined;
    let systemMessageContent: string;
    if (Array.isArray(systemStructured)) {
      systemBlocks = systemStructured;
      systemMessageContent = systemStructured.map(b => b.text).join("\n\n");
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
      messages.push(...trimmed);
    } else {
      messages.push(...history);
    }

    return { messages, systemBlocks };
  }

  private buildSkillSummary(mode: AgentMode): string {
    const disabled: string[] = JSON.parse((getPref("skills.disabled") as string) || "[]");
    const isReadOnly = mode === "chat";
    const skills = skillManager.listSkills().filter((s) => {
      if (disabled.includes(s.id)) return false;
      if (isReadOnly && SkillManager.isWriteSkill(s.id)) return false;
      return true;
    });

    if (skills.length === 0) return "No tools available.";

    const grouped = new Map<string, typeof skills>();
    for (const skill of skills) {
      const cat = skill.category || "other";
      if (!grouped.has(cat)) grouped.set(cat, []);
      grouped.get(cat)!.push(skill);
    }

    const lines = [`You have ${skills.length} tools available (see tool definitions for parameters):`];
    for (const [category, catSkills] of grouped) {
      const ids = catSkills.map((s) => s.id).join(", ");
      lines.push(`- **${category}**: ${ids}`);
    }

    return lines.join("\n");
  }

  /**
   * Build experience-driven context blocks: strategy hints + failure patterns.
   * These change slowly (cross-session) so they live in the stable zone.
   */
  private async buildExperienceBlocks(): Promise<string> {
    try {
      const { default: strategyLearner } = await import("../experience/StrategyLearner");
      const { default: failurePatterns } = await import("../experience/FailurePatternAnalyzer");

      const [strategyHints, patternsBlock] = await Promise.all([
        strategyLearner.buildStrategyHintsBlock(),
        failurePatterns.buildPatternsBlock(),
      ]);

      return [strategyHints, patternsBlock].filter(Boolean).join("\n\n");
    } catch {
      return ""; // Experience system unavailable — skip silently
    }
  }
}

export default new ContextBuilder();
