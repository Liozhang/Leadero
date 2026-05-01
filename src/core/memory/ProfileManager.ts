import MemoryStore from "./MemoryStore";
import chatHistoryStore from "./ChatHistoryStore";
import MemoryManager from "./MemoryManager";
import SoulManager from "../soul/SoulManager";
import { textSimilarity } from "./textSimilarity";
import type { ProfileData, ProfileDimension, UserProfile, MemoryEntry } from "../../types/memory";

const MAX_OBSERVATIONS_PER_DIMENSION = 10;
const DEDUP_SIMILARITY_THRESHOLD = 0.8;
const GLOBAL_SOUL_ID = "__global__";
const RULE_PROMOTION_THRESHOLD = 3;

const DIMENSIONS: ProfileDimension[] = [
  "research_context",
  "cognitive_profile",
  "psychological_traits",
  "behavioral_patterns",
  "workflow_preferences",
];

const DIMENSION_LABELS: Record<ProfileDimension, string> = {
  research_context: "Research Context",
  cognitive_profile: "Cognitive Profile",
  psychological_traits: "Psychological Traits",
  behavioral_patterns: "Behavioral Patterns",
  workflow_preferences: "Workflow Preferences",
};

// Map old dimension keys to new ones for backward compat
const OLD_TO_NEW_DIM: Record<string, ProfileDimension> = {
  interests: "research_context",
  comprehension: "cognitive_profile",
  emotions: "psychological_traits",
  ideas: "behavioral_patterns",
  preferences: "workflow_preferences",
};

class ProfileManager {
  private extractionLocks: Map<string, Promise<void>> = new Map();

  async addObservation(
    dimension: ProfileDimension,
    observation: string,
  ): Promise<void> {
    if (!observation || observation.trim().length === 0) return;

    const existing = await this.getDimensionData(dimension);
    const merged = this.mergeObservations(existing.observations, [observation]);

    const data: ProfileData = {
      observations: merged,
      sourceCount: existing.sourceCount + 1,
      lastObserved: Date.now(),
      summary: existing.summary,
    };

    await this.saveDimensionData(dimension, data);
  }

  async extractFromSession(
    sessionId: string,
  ): Promise<void> {
    const { getPrefDynamic } = await import("../../utils/prefs");
    const enabled = getPrefDynamic("memory.profile.enabled") as boolean;
    if (enabled === false) return;

    const session = await chatHistoryStore.getSession(sessionId);
    if (session?.context?.profileExtracted) return;

    const messages = await chatHistoryStore.getMessages(sessionId, 200);
    const dialogMessages = messages.filter(
      (m) => m.role === "user" || m.role === "assistant",
    );
    if (dialogMessages.length < 15) return;
    const sessionDuration = session ? (session.updatedAt - session.createdAt) : 0;
    if (sessionDuration < 60_000) return;

    const prevLock = this.extractionLocks.get(sessionId);
    if (prevLock) await prevLock;

    const lock = this.doExtract(sessionId, dialogMessages).finally(() => {
      if (this.extractionLocks.get(sessionId) === lock) {
        this.extractionLocks.delete(sessionId);
      }
    });
    this.extractionLocks.set(sessionId, lock);
  }

  async getProfile(): Promise<UserProfile | null> {
    const entries = await MemoryStore.query({ soulId: GLOBAL_SOUL_ID, tier: "profile" });
    if (entries.length === 0) return null;

    const profile: UserProfile = {
      soulId: GLOBAL_SOUL_ID,
      preferences: this.emptyProfileData(),
      interests: this.emptyProfileData(),
      emotions: this.emptyProfileData(),
      comprehension: this.emptyProfileData(),
      ideas: this.emptyProfileData(),
      research_context: this.emptyProfileData(),
      cognitive_profile: this.emptyProfileData(),
      psychological_traits: this.emptyProfileData(),
      behavioral_patterns: this.emptyProfileData(),
      workflow_preferences: this.emptyProfileData(),
      updatedAt: 0,
    };

    for (const entry of entries) {
      try {
        const data = JSON.parse(entry.content) as ProfileData;
        const rawKey = entry.key;
        // Map old dimension keys to new ones; keep new keys as-is
        const dim = OLD_TO_NEW_DIM[rawKey] || (rawKey as ProfileDimension);
        if (dim in profile) {
          (profile as any)[dim] = data;
        }
        if (data.lastObserved > profile.updatedAt) {
          profile.updatedAt = data.lastObserved;
        }
      } catch {
        // Skip malformed entries
      }
    }

    return profile;
  }

  async buildProfileSummary(): Promise<string> {
    const profile = await this.getProfile();
    if (!profile) return "";

    const parts: string[] = [];
    for (const dim of DIMENSIONS) {
      const data = (profile as any)[dim] as ProfileData;
      if (!data || data.observations.length === 0) continue;
      const summary = data.summary || data.observations[0];
      parts.push(`- ${DIMENSION_LABELS[dim]}: ${summary}`);
    }

    if (parts.length === 0) return "";

    return `\n\n<user-profile-summary>\nKey observations about the user (use memory tools for details):\n${parts.join("\n")}\n</user-profile-summary>`;
  }

  async clearProfile(): Promise<void> {
    const entries = await MemoryStore.query({ soulId: GLOBAL_SOUL_ID, tier: "profile" });
    for (const entry of entries) {
      await MemoryStore.delete(entry.id);
    }
  }

  // --- Private methods ---

  private async doExtract(
    sessionId: string,
    messages: Array<{ role: string; content: string }>,
  ): Promise<void> {
    try {
      // Context filtering: only include user messages and relevant assistant content
      const filtered = this.filterExtractionContext(messages);

      // Check user input threshold
      const totalUserChars = filtered
        .filter((m) => m.role === "user")
        .reduce((sum, m) => sum + m.content.length, 0);
      if (totalUserChars < 200) return;

      const { ProfileExtractor } = await import("./ProfileExtractor");
      const transcript = filtered
        .map(
          (m) =>
            `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 500)}`,
        )
        .join("\n");

      // Use user-memory soul for extraction prompt
      const systemPrompt = SoulManager.buildSystemPrompt("user-memory");
      const extraction = await ProfileExtractor.extract(transcript, systemPrompt);
      await this.mergeAndSave(extraction.dimensions, extraction.facts);

      // Generate session summary
      try {
        const { SessionSummarizer } = await import("./SessionSummarizer");
        const summaryResult = await SessionSummarizer.summarize(transcript);
        if (summaryResult.summary) {
          const MemoryManager = (await import("./MemoryManager")).default;
          await MemoryManager.addSummary(
            sessionId,
            summaryResult.summary,
            summaryResult.topics,
            summaryResult.structured,
          );

          // Auto-extract user preferences as facts (from structured summary)
          if (summaryResult.structured?.userPreferences?.length) {
            for (const pref of summaryResult.structured.userPreferences) {
              const key = `auto_${Date.now()}_${pref.slice(0, 20).replace(/\s+/g, "_").toLowerCase()}`;
              try {
                const existing = await MemoryManager.getFactByKey(key);
                if (!existing) {
                  await MemoryManager.addFact(key, pref, undefined, "user");
                }
              } catch {
                // Individual fact extraction is best-effort
              }
            }
          }
        }
      } catch {
        // Summary generation is best-effort
      }

      await chatHistoryStore.updateSessionContext(sessionId, {
        profileExtracted: true,
      });
    } catch {
      // Graceful degradation: profile extraction is best-effort
    }
  }

  /**
   * Filter messages for profile extraction context.
   * INCLUDE: user messages, assistant replies mentioning user-related content
   * EXCLUDE: tool results, code blocks, system messages, pure confirmations
   */
  private filterExtractionContext(messages: Array<{ role: string; content: string }>): Array<{ role: string; content: string }> {
    return messages.filter((m) => {
      if (m.role !== "user" && m.role !== "assistant") return false;
      const content = m.content.trim();
      // Skip empty or very short messages
      if (content.length < 5) return false;
      // Skip pure confirmations
      if (/^(thanks|thank you|ok|okay|sure|yes|no|great|good|perfect|got it|understood)[\s!.?]*$/i.test(content)) return false;
      // Skip tool results (typically JSON-heavy or error messages)
      if (m.role === "assistant" && /^(error|failed|result|output)[:\s]/i.test(content.slice(0, 30))) return false;
      // Skip messages that are predominantly code
      const codeBlockCount = (content.match(/```/g) || []).length;
      if (codeBlockCount >= 2 && content.split("```").length > 3) return false;
      return true;
    });
  }

  private async mergeAndSave(
    extraction: Record<ProfileDimension, { observations: string[]; summary?: string }>,
    facts: Array<{ key: string; value: string }> = [],
  ): Promise<void> {
    for (const dim of DIMENSIONS) {
      const newObs = extraction[dim]?.observations || [];
      if (newObs.length === 0) continue;

      const existing = await this.getDimensionData(dim);
      const merged = this.mergeObservations(existing.observations, newObs);
      const newSourceCount = existing.sourceCount + 1;

      const data: ProfileData = {
        observations: merged,
        sourceCount: newSourceCount,
        lastObserved: Date.now(),
        summary: extraction[dim]?.summary || existing.summary,
      };

      await this.saveDimensionData(dim, data);

      // Rule promotion: when sourceCount reaches threshold, promote summary to a rule
      if (newSourceCount >= RULE_PROMOTION_THRESHOLD && data.summary) {
        try {
          const result = await MemoryManager.addRule(data.summary);
          if (!result.success && result.warning === "rules_exceeded") {
            // Rules full — skip promotion silently
          }
        } catch {
          // Best-effort promotion
        }
      }
    }

    if (facts.length > 0) {
      for (const fact of facts.slice(0, 10)) {
        if (!fact.key || !fact.value) continue;
        await MemoryManager.addFact(fact.key, fact.value);
      }
    }
  }

  private async getDimensionData(
    dimension: ProfileDimension,
  ): Promise<ProfileData> {
    const entries = await MemoryStore.query({
      soulId: GLOBAL_SOUL_ID,
      tier: "profile",
      key: dimension,
      limit: 1,
    });

    if (entries.length === 0) return this.emptyProfileData();

    try {
      return JSON.parse(entries[0].content) as ProfileData;
    } catch {
      return this.emptyProfileData();
    }
  }

  private async saveDimensionData(
    dimension: ProfileDimension,
    data: ProfileData,
  ): Promise<void> {
    const entryId = `profile_${GLOBAL_SOUL_ID}_${dimension}`;

    const existing = await MemoryStore.get(entryId);
    if (existing) {
      await MemoryStore.update(entryId, {
        content: JSON.stringify(data),
      });
    } else {
      await MemoryStore.create({
        id: entryId,
        soulId: GLOBAL_SOUL_ID,
        tier: "profile",
        key: dimension,
        content: JSON.stringify(data),
        timestamp: Date.now(),
      });
    }
  }

  private mergeObservations(
    existing: string[],
    newObservations: string[],
  ): string[] {
    const merged = [...existing];
    for (const obs of newObservations) {
      const isDuplicate = merged.some(
        (e) => this.similarity(e, obs) > DEDUP_SIMILARITY_THRESHOLD,
      );
      if (!isDuplicate) {
        merged.push(obs);
      }
    }

    if (merged.length > MAX_OBSERVATIONS_PER_DIMENSION) {
      return merged.slice(-MAX_OBSERVATIONS_PER_DIMENSION);
    }

    return merged;
  }

  private similarity(a: string, b: string): number {
    return textSimilarity(a, b);
  }

  private emptyProfileData(): ProfileData {
    return { observations: [], sourceCount: 0, lastObserved: 0 };
  }
}

export default new ProfileManager();
