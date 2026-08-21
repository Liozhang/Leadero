/**
 * Memory Search — search user memory by keywords
 *
 * Extracted from memory-observer.ts — logic unchanged.
 */
import SemanticMemoryRetriever from "../../../memory/SemanticMemoryRetriever";
import MemoryManager from "../../../memory/MemoryManager";
import ProfileManager from "../../../memory/ProfileManager";
import { PROFILE_DIMENSIONS } from "../../../../types/memory";
import { textSimilarity } from "../../../memory/textSimilarity";

export interface MemorySearchResult {
  source: "fact" | "profile" | "summary" | "evidence";
  dimension?: string;
  id?: string;
  key?: string;
  content: string;
  score: number;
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

  const limit = options?.limit ?? 10;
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
  } catch (e) {
    Zotero.debug("[Leadero] src\core\tool\builtin\atomic\memory-search: " + e);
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
  const model = await ProfileManager.getModel();
  if (model) {
    for (const dim of PROFILE_DIMENSIONS) {
      if (targetDimension && dim !== targetDimension) continue;
      const obs = model.dimensions[dim]?.observations || [];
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
    } catch (e) {
      Zotero.debug("[Leadero] src\core\tool\builtin\atomic\memory-search: " + e);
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
