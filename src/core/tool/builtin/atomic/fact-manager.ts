/**
 * Fact Manager — remember / get / forget user facts
 *
 * Extracted from memory-observer.ts — logic unchanged.
 */
import MemoryManager from "../../../memory/MemoryManager";
import { agentEvents } from "../../../agent/AgentEventBus";
import type { MemoryCategory } from "../../../../types/memory";
import { textSimilarity } from "../../../memory/textSimilarity";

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

export async function rememberFact(
  key: string,
  content: string,
  ttl?: string,
  category?: string,
): Promise<{ id: string; rejected?: string; autoRenamed?: boolean; newKey?: string }> {
  if (isEphemeralFact(key, content)) {
    return { id: "", rejected: "Ephemeral data (counts, current state, quantitative snapshots) should not be memorized — look it up live instead." };
  }

  const expiresAt = ttl ? (Date.now() + (parseTTL(ttl) ?? 0)) : undefined;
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
  } catch (e) {
    Zotero.debug("[Leadero] src\core\tool\builtin\atomic\fact-manager: " + e);
    return false;
  }
}
