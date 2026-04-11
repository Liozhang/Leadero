/**
 * Memory Observer Atomic Capability
 *
 * Read/write/search user memory (facts, profile observations).
 * Called by skill handlers to let the AI actively manage user memory.
 *
 * Architecture: Atomic Capability → Used by skill handlers
 */
import MemoryManager from "../../../memory/MemoryManager";
import ProfileManager from "../../../memory/ProfileManager";
import type { ProfileDimension } from "../../../../types/memory";

// --- Common English/Chinese stopwords ---
const STOPWORDS = new Set([
  "a","an","the","and","or","but","in","on","at","to","for","of","with","by",
  "from","as","is","was","are","were","be","been","being","have","has","had",
  "do","does","did","will","would","should","could","may","might","must",
  "this","that","these","those","i","you","he","she","it","we","they",
  "what","which","who","whom","whose","where","when","why","how",
  "all","each","every","both","few","more","most","other","some","such",
  "no","nor","not","only","own","same","so","than","too","very","just",
  "can","now","also","thus","however","about","into","over","after",
  "的","了","在","是","和","与","等","这","那","其","我们","用户","一个",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(w => w.length > 1 && !STOPWORDS.has(w));
}

/**
 * Compute relevance score between a query and a text.
 * Uses token overlap ratio: |query_tokens ∩ text_tokens| / |query_tokens|
 */
function relevanceScore(query: string, text: string): number {
  const qTokens = new Set(tokenize(query));
  if (qTokens.size === 0) return 0;
  const tTokens = new Set(tokenize(text));
  let hits = 0;
  for (const t of qTokens) {
    if (tTokens.has(t)) hits++;
    // Partial match: query token is a substring of a text token
    if (!tTokens.has(t)) {
      for (const tt of tTokens) {
        if (tt.includes(t) || t.includes(tt)) { hits += 0.6; break; }
      }
    }
  }
  return Math.min(hits / qTokens.size, 1);
}

export interface MemorySearchResult {
  source: "fact" | "profile";
  dimension?: string;
  id?: string;
  key?: string;
  content: string;
  score: number;
}

export async function rememberFact(
  key: string,
  content: string,
): Promise<{ id: string }> {
  const entry = await MemoryManager.addFact(key, content);
  return { id: entry.id };
}

export async function getFacts(): Promise<Array<{ id: string; key: string; content: string }>> {
  const entries = await MemoryManager.getFacts();
  return entries.map((e) => ({ id: e.id, key: e.key, content: e.content }));
}

export async function forgetFact(id: string): Promise<boolean> {
  try {
    await MemoryManager.removeFact(id);
    return true;
  } catch {
    return false;
  }
}

export async function getProfileSummary(): Promise<Record<string, string[]>> {
  const profile = await ProfileManager.getProfile();
  if (!profile) return {};

  const result: Record<string, string[]> = {};
  const dimensions: ProfileDimension[] = [
    "preferences", "interests", "emotions", "comprehension", "ideas",
  ];
  for (const dim of dimensions) {
    const obs = profile[dim].observations;
    if (obs.length > 0) {
      result[dim] = obs;
    }
  }
  return result;
}

/**
 * Search user memory by query.
 * Searches both facts (key + content) and profile observations, returns ranked results.
 */
export async function searchMemory(
  query: string,
  options?: { limit?: number; dimension?: string },
): Promise<MemorySearchResult[]> {
  if (!query || query.trim().length === 0) return [];

  const limit = options?.limit || 10;
  const targetDimension = options?.dimension;
  const results: MemorySearchResult[] = [];

  // Search facts
  const facts = await MemoryManager.getFacts();
  for (const fact of facts) {
    const text = `${fact.key} ${fact.content}`;
    const score = relevanceScore(query, text);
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
    const dimensions: ProfileDimension[] = [
      "preferences", "interests", "emotions", "comprehension", "ideas",
    ];
    for (const dim of dimensions) {
      if (targetDimension && dim !== targetDimension) continue;
      for (const obs of profile[dim].observations) {
        const score = relevanceScore(query, obs);
        if (score > 0) {
          results.push({
            source: "profile",
            dimension: dim,
            content: obs,
            score,
          });
        }
      }
    }
  }

  // Sort by score descending, return top N
  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit);
}
