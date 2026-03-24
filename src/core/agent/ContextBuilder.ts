import SoulManager from "../soul/SoulManager";
import MemoryManager from "../memory/MemoryManager";
import SkillManager from "../skill/SkillManager";
import { log } from "../../utils/logger";
import type { AIMessage } from "../../types/ai";

/**
 * Builds the system prompt and conversation context for the agent.
 */
class ContextBuilder {
  /**
   * Build the complete system prompt combining soul, memory, and skill descriptions.
   */
  async buildSystemPrompt(soulId?: string): Promise<string> {
    const soulPrompt = SoulManager.buildSystemPrompt(soulId);
    const memoryContext = await MemoryManager.buildMemoryContext(
      soulId || SoulManager.getActiveSoulId(),
    );
    const skillDescriptions = this.buildSkillDescriptions();

    return `${soulPrompt}${memoryContext}\n\n## Available Tools\n${skillDescriptions}`;
  }

  /**
   * Build the initial messages array for an agent conversation.
   */
  async buildMessages(
    soulId?: string,
    conversationHistory?: AIMessage[],
  ): Promise<AIMessage[]> {
    const messages: AIMessage[] = [
      {
        role: "system",
        content: await this.buildSystemPrompt(soulId),
      },
    ];

    // Add recent history from memory if no conversation history provided
    if (!conversationHistory || conversationHistory.length === 0) {
      const history = await MemoryManager.getRecentHistory(
        soulId || SoulManager.getActiveSoulId(),
        10,
      );

      for (const entry of history) {
        const role = entry.key as "user" | "assistant";
        if (role === "user" || role === "assistant") {
          messages.push({
            role,
            content: entry.content,
          });
        }
      }
    } else {
      messages.push(...conversationHistory);
    }

    return messages;
  }

  /**
   * Build skill descriptions for the system prompt.
   */
  private buildSkillDescriptions(): string {
    const skills = SkillManager.listSkills();
    if (skills.length === 0) return "No tools available.";

    return skills
      .map((skill) => {
        const params = skill.parameters
          .map((p) => `  - ${p.name} (${p.type}${p.required ? ", required" : ""}): ${p.description}`)
          .join("\n");
        return `### ${skill.name} (${skill.id})\n${skill.description}\nParameters:\n${params}`;
      })
      .join("\n\n");
  }
}

export default new ContextBuilder();
