
export type MemoryTier = "facts" | "history" | "profile" | "rules" | "summary";
export type MemoryCategory = "user" | "project" | "reference" | "feedback" | null;

export const PROFILE_DIMENSIONS = [
  "research_depth",
  "domain_breadth",
  "methodology",
  "tool_proficiency",
  "query_precision",
  "exploration_tendency",
  "reading_depth",
  "output_quality",
] as const;

export type ProfileDimension = (typeof PROFILE_DIMENSIONS)[number];

export const DIMENSION_LABELS: Record<string, string> = {
  research_depth: "研究深度",
  domain_breadth: "领域广度",
  methodology: "方法论",
  tool_proficiency: "工具熟练度",
  query_precision: "提问精确度",
  exploration_tendency: "探索倾向",
  reading_depth: "阅读深度",
  output_quality: "输出质量",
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
