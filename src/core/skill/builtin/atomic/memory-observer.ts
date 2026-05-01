/**
 * Memory Observer Atomic Capability
 *
 * Read/write/search user memory (facts, profile observations, summaries).
 * Called by skill handlers to let the AI actively manage user memory.
 *
 * Architecture: Atomic Capability → Used by skill handlers
 */
import MemoryManager from "../../../memory/MemoryManager";
import ProfileManager from "../../../memory/ProfileManager";
import SemanticMemoryRetriever from "../../../memory/SemanticMemoryRetriever";
import { agentEvents } from "../../../agent/AgentEventBus";
import type { MemoryCategory, ProfileDimension } from "../../../../types/memory";
import { textSimilarity } from "../../../memory/textSimilarity";

export interface MemorySearchResult {
  source: "fact" | "profile" | "summary";
  dimension?: string;
  id?: string;
  key?: string;
  content: string;
  score: number;
}

/**
 * Patterns that indicate ephemeral/snapshot facts likely to become outdated.
 */
const EPHEMERAL_PATTERNS = [
  /\b\d+\s*(篇|个|条|项|本|份|人|次|篇文献|个收藏|个集合|个标注|条笔记)/,
  /\b(count|total|number|size)\s*[:=]\s*\d+/i,
  /\b(has|have|contains?|owns?)\s+\d+/i,
  /(?:当前|目前|现在|最近|currently|now|recently|at present)\s/,
  /\b(library|collection|folder|item|paper|annotation|note)\s*(size|count|total)/i,
];

function isEphemeralFact(key: string, content: string): boolean {
  const text = `${key} ${content}`;
  return EPHEMERAL_PATTERNS.some(p => p.test(text));
}

const TTL_MAP: Record<string, number> = {
  "30d": 30 * 24 * 60 * 60 * 1000,
  "90d": 90 * 24 * 60 * 60 * 1000,
  "1y": 365 * 24 * 60 * 60 * 1000,
};

function parseTTL(ttl: string): number | undefined {
  return TTL_MAP[ttl];
}

const SIMILARITY_THRESHOLD = 0.5;

const DIMENSIONS: ProfileDimension[] = [
  "research_context",
  "cognitive_profile",
  "psychological_traits",
  "behavioral_patterns",
  "workflow_preferences",
];

export async function rememberFact(
  key: string,
  content: string,
  ttl?: string,
  category?: string,
): Promise<{ id: string; rejected?: string; autoRenamed?: boolean; newKey?: string }> {
  if (isEphemeralFact(key, content)) {
    return { id: "", rejected: "Ephemeral data (counts, current state, quantitative snapshots) should not be memorized — look it up live instead." };
  }

  const expiresAt = ttl ? (Date.now() + parseTTL(ttl)) : undefined;
  const validCategory = category as MemoryCategory || undefined;

  // Check for existing fact with same key
  const existing = await MemoryManager.getFactByKey(key);
  if (existing) {
    const similarity = textSimilarity(content, existing.content);
    if (similarity >= SIMILARITY_THRESHOLD) {
      // Similar content → silent update
      await MemoryManager.updateFact(existing.id, content);
      return { id: existing.id };
    } else {
      // Different content → auto-rename with suffix
      let newKey = `${key}-2`;
      let counter = 2;
      while (await MemoryManager.getFactByKey(newKey)) {
        counter++;
        newKey = `${key}-${counter}`;
      }
      const entry = await MemoryManager.addFact(newKey, content, expiresAt, validCategory);
      return { id: entry.id, autoRenamed: true, newKey };
    }
  }

  const entry = await MemoryManager.addFact(key, content, expiresAt, validCategory);

  agentEvents.emit("memory:fact-remembered", { id: entry.id, key, content, category: validCategory });

  return { id: entry.id };
}

export async function getFacts(): Promise<Array<{ id: string; key: string; content: string }>> {
  const entries = await MemoryManager.getFacts();
  return entries.map((e) => ({ id: e.id, key: e.key, content: e.content }));
}

export async function forgetFact(id: string): Promise<boolean> {
  try {
    return await MemoryManager.removeFact(id);
  } catch {
    return false;
  }
}

export async function getProfileSummary(): Promise<Record<string, string[]>> {
  const profile = await ProfileManager.getProfile();
  if (!profile) return {};

  const result: Record<string, string[]> = {};
  for (const dim of DIMENSIONS) {
    const obs = (profile as any)[dim]?.observations;
    if (obs && obs.length > 0) {
      result[dim] = obs;
    }
  }
  return result;
}

/**
 * Search user memory by multiple keywords.
 * Tries semantic search first (if embedding available), falls back to keyword search.
 * Searches facts (key + content), profile observations, and session summaries.
 * Returns results ranked by max similarity across all keywords.
 */
export async function searchMemory(
  keywords: string[],
  options?: { limit?: number; dimension?: string },
): Promise<MemorySearchResult[]> {
  if (!keywords || keywords.length === 0 || keywords.every(k => !k || k.trim().length === 0)) return [];

  const limit = options?.limit || 10;
  const query = keywords.join(" ");

  // Try semantic search first (better for natural language queries)
  try {
    const semanticResults = await SemanticMemoryRetriever.search(query, {
      limit,
      dimension: options?.dimension,
    });
    if (semanticResults.length > 0 && semanticResults[0].semantic) {
      return semanticResults.map(r => ({
        source: r.source,
        dimension: r.dimension,
        id: r.id,
        key: r.key,
        content: r.content,
        score: r.score,
      }));
    }
  } catch {
    // Fallback to keyword search
  }

  // Keyword-only fallback
  return keywordSearch(keywords, limit, options?.dimension);
}

/**
 * Pure keyword search across facts, profile observations, and session summaries.
 */
async function keywordSearch(
  keywords: string[],
  limit: number,
  targetDimension?: string,
): Promise<MemorySearchResult[]> {
  const results: MemorySearchResult[] = [];
  const facts = await MemoryManager.getFacts();
  for (const fact of facts) {
    const text = `${fact.key} ${fact.content}`;
    const score = maxSimilarity(keywords, text);
    if (score > 0) {
      results.push({
        source: "fact",
        id: fact.id,
        key: fact.key,
        content: fact.content,
        score,
      });
    }
  }

  // Search profile observations
  const profile = await ProfileManager.getProfile();
  if (profile) {
    for (const dim of DIMENSIONS) {
      if (targetDimension && dim !== targetDimension) continue;
      const obs = (profile as any)[dim]?.observations || [];
      for (const o of obs) {
        const score = maxSimilarity(keywords, o);
        if (score > 0) {
          results.push({
            source: "profile",
            dimension: dim,
            content: o,
            score,
          });
        }
      }
    }
  }

  // Search session summaries
  const summaries = await MemoryManager.getRecentSummaries(20);
  for (const entry of summaries) {
    try {
      const parsed = JSON.parse(entry.content);
      const text = `${parsed.summary || ""} ${(parsed.topics || []).join(" ")}`;
      const score = maxSimilarity(keywords, text);
      if (score > 0) {
        results.push({
          source: "summary",
          id: entry.id,
          key: entry.key,
          content: parsed.summary || text,
          score,
        });
      }
    } catch {
      // Skip malformed summary entries
    }
  }

  // Sort by score descending, return top N
  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit);
}

function maxSimilarity(keywords: string[], text: string): number {
  let maxScore = 0;
  for (const kw of keywords) {
    if (!kw || kw.trim().length === 0) continue;
    const score = textSimilarity(kw, text);
    if (score > maxScore) maxScore = score;
  }
  return maxScore;
}
