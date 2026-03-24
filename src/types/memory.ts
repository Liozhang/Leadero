/**
 * Memory type definitions.
 */

export interface MemoryEntry {
  id: string;
  soulId: string;
  tier: "facts" | "history";
  key: string;
  content: string;
  timestamp: number;
  updatedAt: number;
}

export interface MemoryQuery {
  soulId: string;
  tier?: "facts" | "history";
  key?: string;
  limit?: number;
  offset?: number;
}

export interface MemoryStats {
  totalFacts: number;
  totalHistory: number;
  bySoul: Record<string, { facts: number; history: number }>;
}
