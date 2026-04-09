import MemoryStore from "./MemoryStore";
import chatHistoryStore from "./ChatHistoryStore";
import MemoryManager from "./MemoryManager";
import type { ProfileData, ProfileDimension, UserProfile, MemoryEntry } from "../../types/memory";

const MAX_OBSERVATIONS_PER_DIMENSION = 10;
const DEDUP_SIMILARITY_THRESHOLD = 0.8;

class ProfileManager {
  private extractionLocks: Map<string, Promise<void>> = new Map();

  async addObservation(
    soulId: string,
    dimension: ProfileDimension,
    observation: string,
  ): Promise<void> {
    if (!observation || observation.trim().length === 0) return;

    const existing = await this.getDimensionData(soulId, dimension);
    const merged = this.mergeObservations(existing.observations, [observation]);

    const data: ProfileData = {
      observations: merged,
      sourceCount: existing.sourceCount + 1,
      lastObserved: Date.now(),
      summary: existing.summary,
    };

    await this.saveDimensionData(soulId, dimension, data);
  }

  async extractFromSession(
    sessionId: string,
    soulId: string,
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
    if (dialogMessages.length < 3) return;

    const prevLock = this.extractionLocks.get(soulId);
    if (prevLock) await prevLock;

    const lock = this.doExtract(sessionId, soulId, dialogMessages).finally(() => {
      if (this.extractionLocks.get(soulId) === lock) {
        this.extractionLocks.delete(soulId);
      }
    });
    this.extractionLocks.set(soulId, lock);
  }

  async getProfile(soulId: string): Promise<UserProfile | null> {
    const entries = await MemoryStore.query({ soulId, tier: "profile" });
    if (entries.length === 0) return null;

    const profile: UserProfile = {
      soulId,
      preferences: this.emptyProfileData(),
      interests: this.emptyProfileData(),
      emotions: this.emptyProfileData(),
      comprehension: this.emptyProfileData(),
      ideas: this.emptyProfileData(),
      updatedAt: 0,
    };

    for (const entry of entries) {
      try {
        const data = JSON.parse(entry.content) as ProfileData;
        const dim = entry.key as ProfileDimension;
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

  async buildProfileContext(soulId: string): Promise<string> {
    const profile = await this.getProfile(soulId);
    if (!profile) return "";

    const parts: string[] = [];
    const dimensions: Array<{
      key: ProfileDimension;
      label: string;
      data: ProfileData;
    }> = [
      { key: "preferences", label: "Preferences", data: profile.preferences },
      { key: "interests", label: "Research Interests", data: profile.interests },
      { key: "emotions", label: "Emotional Patterns", data: profile.emotions },
      {
        key: "comprehension",
        label: "Comprehension Level",
        data: profile.comprehension,
      },
      { key: "ideas", label: "Research Ideas", data: profile.ideas },
    ];

    for (const dim of dimensions) {
      if (dim.data.observations.length === 0) continue;

      const obsList = dim.data.observations
        .slice(0, 5)
        .map((o) => `- ${o}`)
        .join("\n");
      const summary = dim.data.summary
        ? ` Summary: ${dim.data.summary}`
        : "";
      parts.push(`### ${dim.label}\n${obsList}${summary}`);
    }

    if (parts.length === 0) return "";

    return `\n\n## User Profile\nThe following insights were learned from previous conversations. Adapt your responses accordingly.\n\n${parts.join("\n\n")}`;
  }

  async clearProfile(soulId: string): Promise<void> {
    const entries = await MemoryStore.query({ soulId, tier: "profile" });
    for (const entry of entries) {
      await MemoryStore.delete(entry.id);
    }
  }

  // --- Private methods ---

  private async doExtract(
    sessionId: string,
    soulId: string,
    messages: Array<{ role: string; content: string }>,
  ): Promise<void> {
    try {
      const { ProfileExtractor } = await import("./ProfileExtractor");
      const transcript = messages
        .map(
          (m) =>
            `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 500)}`,
        )
        .join("\n");

      const extraction = await ProfileExtractor.extract(transcript);
      await this.mergeAndSave(soulId, extraction.dimensions, extraction.facts);

      await chatHistoryStore.updateSessionContext(sessionId, {
        profileExtracted: true,
      });
    } catch {
      // Graceful degradation: profile extraction is best-effort
    }
  }

  private async mergeAndSave(
    soulId: string,
    extraction: Record<ProfileDimension, { observations: string[]; summary?: string }>,
    facts: Array<{ key: string; value: string }> = [],
  ): Promise<void> {
    const dimensions: ProfileDimension[] = [
      "preferences",
      "interests",
      "emotions",
      "comprehension",
      "ideas",
    ];

    for (const dim of dimensions) {
      const newObs = extraction[dim]?.observations || [];
      if (newObs.length === 0) continue;

      const existing = await this.getDimensionData(soulId, dim);
      const merged = this.mergeObservations(existing.observations, newObs);

      const data: ProfileData = {
        observations: merged,
        sourceCount: existing.sourceCount + 1,
        lastObserved: Date.now(),
        summary: extraction[dim]?.summary || existing.summary,
      };

      await this.saveDimensionData(soulId, dim, data);
    }

    // Save extracted facts to MemoryStore
    if (facts.length > 0) {
      for (const fact of facts.slice(0, 10)) {
        if (!fact.key || !fact.value) continue;
        await MemoryManager.addFact(soulId, fact.key, fact.value);
      }
    }
  }

  private async getDimensionData(
    soulId: string,
    dimension: ProfileDimension,
  ): Promise<ProfileData> {
    const entries = await MemoryStore.query({
      soulId,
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
    soulId: string,
    dimension: ProfileDimension,
    data: ProfileData,
  ): Promise<void> {
    const entryId = `profile_${soulId}_${dimension}`;

    const existing = await MemoryStore.get(entryId);
    if (existing) {
      await MemoryStore.update(entryId, {
        content: JSON.stringify(data),
      });
    } else {
      await MemoryStore.create({
        id: entryId,
        soulId,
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
    const setA = new Set(a.toLowerCase().split(""));
    const setB = new Set(b.toLowerCase().split(""));
    let intersection = 0;
    for (const ch of setA) {
      if (setB.has(ch)) intersection++;
    }
    return intersection / Math.max(setA.size, setB.size);
  }

  private emptyProfileData(): ProfileData {
    return { observations: [], sourceCount: 0, lastObserved: 0 };
  }
}

export default new ProfileManager();
