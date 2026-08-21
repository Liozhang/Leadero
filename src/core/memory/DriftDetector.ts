/**
 * Drift Detector — Detect stale facts by comparing against recent conversation evidence.
 *
 * Periodically checks stored facts against recent user messages. Facts that show
 * low similarity to current conversation topics are marked as stale and given a
 * 30-day expiry TTL. Does NOT auto-delete — only auto-expires.
 */

import MemoryManager from "./MemoryManager";
import chatHistoryStore from "./ChatHistoryStore";
import { textSimilarity } from "./textSimilarity";

const MAX_SESSIONS_TO_CHECK = 10;
const DRIFT_THRESHOLD = 0.15;
const STALE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

class DriftDetector {
  /**
   * Check all facts against recent conversation evidence.
   * Returns stats about how many facts were checked and marked stale.
   */
  async detectDrift(): Promise<{
    checked: number;
    markedStale: number;
    alreadyStale: number;
  }> {
    const facts = await MemoryManager.getFacts();
    if (facts.length === 0) return { checked: 0, markedStale: 0, alreadyStale: 0 };

    // Gather evidence from recent sessions
    const sessions = await chatHistoryStore.listSessions();
    const recentSessions = sessions.slice(0, MAX_SESSIONS_TO_CHECK);

    const evidenceTexts: string[] = [];
    for (const session of recentSessions) {
      try {
        const messages = await chatHistoryStore.getMessages(session.id, 50);
        const userMessages = messages
          .filter(m => m.role === "user")
          .map(m => m.content || "")
          .filter(c => c.length > 10);
        if (userMessages.length > 0) {
          evidenceTexts.push(...userMessages);
        }
      } catch (e) {
        Zotero.debug("[Leadero] src\core\memory\DriftDetector: " + e);
        // Skip sessions that fail to load
      }
    }

    if (evidenceTexts.length === 0) {
      return { checked: facts.length, markedStale: 0, alreadyStale: 0 };
    }

    // For each fact, check if it matches any recent evidence.
    // Stale facts are accumulated and updated in one batched UPDATE (previously
    // one UPDATE per fact — an N+1 that scaled linearly with fact count).
    const staleIds: string[] = [];
    let alreadyStale = 0;
    const now = Date.now();

    for (const fact of facts) {
      // Skip facts that are already expiring soon or expired
      if (fact.expiresAt && fact.expiresAt <= now + STALE_TTL_MS) {
        alreadyStale++;
        continue;
      }

      // Skip recently updated facts (updated within last 7 days)
      if (fact.updatedAt > now - 7 * 24 * 60 * 60 * 1000) {
        continue;
      }

      // Calculate max similarity between fact and all evidence texts
      const factText = `${fact.key} ${fact.content}`;
      let maxSim = 0;
      for (const evidence of evidenceTexts.slice(0, 30)) {
        const sim = textSimilarity(factText, evidence);
        if (sim > maxSim) maxSim = sim;
      }

      // If no evidence matches, mark as potentially stale
      if (maxSim < DRIFT_THRESHOLD) {
        staleIds.push(fact.id);
      }
    }

    // Single batched UPDATE (chunked to respect SQLite's parameter limit).
    if (staleIds.length > 0) {
      const expiresAt = now + STALE_TTL_MS;
      const BATCH = 900; // SAFE_BATCH_SIZE
      for (let i = 0; i < staleIds.length; i += BATCH) {
        const chunk = staleIds.slice(i, i + BATCH);
        const placeholders = chunk.map(() => '?').join(',');
        try {
          await Zotero.DB.queryAsync(
            `UPDATE leadero_memory SET expires_at = ? WHERE id IN (${placeholders})`,
            [expiresAt, ...chunk],
          );
        } catch (e) {
          Zotero.debug("[Leadero] src\core\memory\DriftDetector: " + e);
          // Batch write failed — remaining stale facts keep their current expiry.
        }
      }
    }

    return {
      checked: facts.length,
      markedStale: staleIds.length,
      alreadyStale,
    };
  }
}

export default new DriftDetector();
