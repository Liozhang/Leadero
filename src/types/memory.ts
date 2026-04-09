
export type MemoryTier = "facts" | "history" | "profile";

export type ProfileDimension = "preferences" | "interests" | "emotions" | "comprehension" | "ideas";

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
  bySoul: Record<string, { facts: number; history: number; profile: number }>;
}
