import SoulManager from "../soul/SoulManager";
import MemoryManager from "../memory/MemoryManager";
import ProfileManager from "../memory/ProfileManager";
import skillManager from "../skill/SkillManager";
import { SkillManager } from "../skill/SkillManager";

import type { AIMessage } from "../../types/ai";
import type { AgentMode } from "../../types/agent";
import { getPref } from "../../utils/prefs";

class ContextBuilder {
  /**
   * Build the complete system prompt combining soul, memory, and skill summary.
   * Skill details (name, description, parameters) are provided via the `tools`
   * parameter in the API call, so the system prompt only needs a compact summary.
   */
  async buildSystemPrompt(soulId?: string, mode?: AgentMode, customInstructions?: string): Promise<string> {
    const soulPrompt = SoulManager.buildSystemPrompt(soulId);
    const activeSoulId = soulId || SoulManager.getActiveSoulId();
    const memoryContext = await MemoryManager.buildMemoryContext();
    const profileContext = await ProfileManager.buildProfileContext();
    const skillSummary = this.buildSkillSummary(mode || "chat");
    const skillContext = skillManager.toSkillContext();

    let prompt = `${soulPrompt}${memoryContext}${profileContext}\n\n${skillSummary}`;

    // Citation format instruction for agent mode
    if (mode === "agent") {
      prompt += "\n\n## Citation Format\nWhen referencing Zotero library items in your response, use the format [[itemId:{id}]] where {id} is the numeric item ID. This creates clickable links for the user.";
    }

    if (skillContext) {
      prompt += `\n\n## Available Skills (Multi-Step Workflows)\nWhen the user's request matches a skill below, follow its steps to orchestrate the appropriate tools:\n\n${skillContext}`;
    }

    if (customInstructions) {
      prompt += `\n\n## Additional Instructions\n${customInstructions}`;
    }

    return prompt;
  }

  async buildMessages(
    soulId?: string,
    conversationHistory?: AIMessage[],
    options?: { maxRounds?: number; mode?: AgentMode; customInstructions?: string },
  ): Promise<AIMessage[]> {
    const mode = options?.mode || "chat";
    const messages: AIMessage[] = [
      {
        role: "system",
        content: await this.buildSystemPrompt(soulId, mode, options?.customInstructions),
      },
    ];

    let history: AIMessage[];
    if (!conversationHistory || conversationHistory.length === 0) {
      const memHistory = await MemoryManager.getRecentHistory(
        10,
      );
      history = memHistory
        .filter((entry) => entry.key === "user" || entry.key === "assistant")
        .map((entry) => ({ role: entry.key as "user" | "assistant", content: entry.content }));
    } else {
      history = conversationHistory;
    }

    // Apply round limit for chat mode (1 round = 1 user + 1 assistant)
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

  /**
   * Build a compact skill summary grouped by category.
   * Filters out disabled skills and write-only skills in chat mode.
   * Full tool schemas are provided via the `tools` API parameter.
   */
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
