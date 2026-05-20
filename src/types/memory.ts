
export type MemoryTier = "facts" | "history" | "profile" | "rules" | "summary";
export type MemoryCategory = "user" | "project" | "reference" | "academic" | null;

export const PROFILE_DIMENSIONS = [
  "research_domain",
  "reading_style",
  "interaction_style",
  "output_preference",
  "tool_preference",
  "language_style",
] as const;

export type ProfileDimension = (typeof PROFILE_DIMENSIONS)[number];

export const DIMENSION_LABELS: Record<string, string> = {
  research_domain: "profile-dim-research-domain",
  reading_style: "profile-dim-reading-style",
  interaction_style: "profile-dim-interaction-style",
  output_preference: "profile-dim-output-preference",
  tool_preference: "profile-dim-tool-preference",
  language_style: "profile-dim-language-style",
};

export interface DimensionData {
  score: number;
  summary: string;
  observations: string[];
}

export interface UserModelResult {
  dimensions: Record<string, DimensionData>;
  facts: Array<{ key: string; value: string }>;
  overall_summary: string;
  extractedAt: number;
  sessionCount: number;
  chunkCount: number;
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
