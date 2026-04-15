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
   * Build system prompt as a string (for non-Anthropic providers).
   */
  async buildSystemPrompt(soulId?: string, mode?: AgentMode, customInstructions?: string): Promise<string> {
    const parts = await this.buildSystemPromptParts(soulId, mode, customInstructions);
    return Object.values(parts).filter(Boolean).join("\n\n");
  }

  /**
   * Build system prompt parts separated into stable and dynamic zones.
   * For Anthropic providers, these become separate content blocks with cache_control.
   */
  async buildSystemPromptStructured(soulId?: string, mode?: AgentMode, customInstructions?: string): Promise<string | Array<{ type: string; text: string; cache_control?: { type: string } }>> {
    const parts = await this.buildSystemPromptParts(soulId, mode, customInstructions);

    const isAnthropic = AIProviderRegistry.getActiveProviderType() === "anthropic";
    if (!isAnthropic) {
      return Object.values(parts).filter(Boolean).join("\n\n");
    }

    // Anthropic: stable zone gets cache_control breakpoint
    const stableBlock = [parts.soul, parts.userModel, parts.rules, parts.profile, parts.recentSessions]
      .filter(Boolean).join("\n\n");
    const dynamicBlock = [parts.memoryReminder, parts.skillSummary, parts.citationFormat, parts.skillContext, parts.customInstructions]
      .filter(Boolean).join("\n\n");

    const blocks: Array<{ type: string; text: string; cache_control?: { type: string } }> = [];
    if (stableBlock) {
      blocks.push({ type: "text", text: stableBlock, cache_control: { type: "ephemeral" } });
    }
    if (dynamicBlock) {
      blocks.push({ type: "text", text: dynamicBlock });
    }
    return blocks;
  }

  private async buildSystemPromptParts(soulId?: string, mode?: AgentMode, customInstructions?: string): Promise<Record<string, string>> {
    const soulPrompt = SoulManager.buildSystemPrompt(soulId);
    const rulesContext = await MemoryManager.buildRulesContext();
    const profileSummary = await ProfileManager.buildProfileSummary();
    const recentSessions = await memoryPrefetcher.buildRecentSessionsBlock();
    const skillSummary = this.buildSkillSummary(mode || "chat");
    const skillContext = skillManager.toSkillContext();

    const citationFormat = mode === "agent"
      ? "## Citation Format\nWhen referencing Zotero library items in your response, use the format [[itemId:{id}]] where {id} is the numeric item ID. This creates clickable links for the user."
      : "";

    return {
      soul: soulPrompt,
      userModel: `## User Model\n${USER_MODEL_FRAMEWORK}`,
      rules: rulesContext,
      profile: profileSummary,
      recentSessions,
      memoryReminder: MEMORY_TOOLS_REMINDER,
      skillSummary: skillSummary ? `## Tools\n${skillSummary}` : "",
      citationFormat,
      skillContext: skillContext ? `## Available Skills (Multi-Step Workflows)\nWhen the user's request matches a skill below, follow its steps to orchestrate the appropriate tools:\n\n${skillContext}` : "",
      customInstructions: customInstructions ? `## Additional Instructions\n${customInstructions}` : "",
    };
  }

  async buildMessages(
    soulId?: string,
    conversationHistory?: AIMessage[],
    options?: { maxRounds?: number; mode?: AgentMode; customInstructions?: string },
  ): Promise<AIMessage[]> {
    const mode = options?.mode || "chat";
    const systemContent = await this.buildSystemPromptStructured(soulId, mode, options?.customInstructions);
    const messages: AIMessage[] = [
      {
        role: "system",
        content: typeof systemContent === "string" ? systemContent : JSON.stringify(systemContent),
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

    return messages;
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
}

export default new ContextBuilder();
