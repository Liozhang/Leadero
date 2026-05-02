
export type MemoryTier = "facts" | "history" | "profile" | "rules" | "summary";
export type MemoryCategory = "user" | "project" | "reference" | "feedback" | null;

export type ProfileDimension = "research_context" | "cognitive_profile" | "psychological_traits" | "behavioral_patterns" | "workflow_preferences";

export interface ProfileData {
  observations: string[];
  sourceCount: number;
  lastObserved: number;
  summary?: string;
}

export interface UserProfile {
  soulId: string;
  preferences: ProfileData;
  interests: ProfileData;
  emotions: ProfileData;
  comprehension: ProfileData;
  ideas: ProfileData;
  research_context: ProfileData;
  cognitive_profile: ProfileData;
  psychological_traits: ProfileData;
  behavioral_patterns: ProfileData;
  workflow_preferences: ProfileData;
  updatedAt: number;
}

export interface MemoryEntry {
  id: string;
  soulId: string;
  tier: MemoryTier;
  key: string;
  content: string;
  timestamp: number;
  updatedAt: number;
  expiresAt?: number;
  category?: MemoryCategory;
}

export interface MemoryQuery {
  soulId: string;
  tier?: MemoryTier;
  key?: string;
  limit?: number;
  offset?: number;
}

export interface MemoryStats {
  totalFacts: number;
  totalHistory: number;
  totalProfile: number;
  totalRules: number;
  totalSummary: number;
  bySoul: Record<string, { facts: number; history: number; profile: number; rules: number; summary: number }>;
}

// ── Memory quality tracking (experience system) ────────

export interface MemoryQualityEntry {
  id: string;
  memoryId: string;
  sessionId: string;
  wasUsed: boolean;
  wasRelevant: number;  // -1=unknown, 0=no, 1=yes
  relevanceScore?: number;
  retrievalRank?: number;
  createdAt: number;
}
