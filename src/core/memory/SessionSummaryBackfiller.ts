/**
 * Background Extractor — Lightweight session summary extraction for missed sessions.
 *
 * Complements ProfileManager.onSessionEnd() (triggered by session deletion
 * via handleDeleteSession). This extractor catches sessions that were missed
 * by the on-session-end path (e.g., browser crash, plugin restart, sessions
 * skipped because they were too short at deletion time) by scanning recent
 * sessions that lack a summaryExtracted flag.
 *
 * Designed to be called periodically (e.g., on startup or idle).
 */

import chatHistoryStore from "./ChatHistoryStore";
import MemoryManager from "./MemoryManager";
import { SessionSummarizer } from "./SessionSummarizer";

const MIN_MESSAGES_FOR_SUMMARY = 5;
const MAX_SESSIONS_TO_SCAN = 20;

class BackgroundExtractor {
  /**
   * Scan recent sessions and extract summaries for any that are missing them.
   * Returns the number of new summaries extracted.
   */
  async extractMissingSummaries(): Promise<number> {
    const sessions = await chatHistoryStore.listSessions();
    const recent = sessions.slice(0, MAX_SESSIONS_TO_SCAN);

    let extracted = 0;

    for (const session of recent) {
      // Skip sessions already marked as extracted
      if (session.context?.summaryExtracted) continue;

      // Skip sessions with too few messages
      if (session.messageCount < MIN_MESSAGES_FOR_SUMMARY) {
        // Mark as extracted to avoid re-checking
        await chatHistoryStore.updateSessionContext(session.id, {
          summaryExtracted: true,
          skipReason: "too_few_messages",
        });
        continue;
      }

      try {
        const messages = await chatHistoryStore.getMessages(session.id, 100);

        // Build transcript from messages (user + assistant only)
        const transcript = messages
          .filter(m => m.role === "user" || m.role === "assistant")
          .map(m => `[${m.role}]: ${(m.content || "").slice(0, 500)}`)
          .join("\n");

        if (transcript.length < 50) {
          await chatHistoryStore.updateSessionContext(session.id, {
            summaryExtracted: true,
            skipReason: "too_short",
          });
          continue;
        }

        const summary = await SessionSummarizer.summarize(transcript);
        if (summary.summary && summary.summary.length > 10) {
          await MemoryManager.addSummary(
            session.id,
            summary.summary,
            summary.topics,
            summary.structured,
          );
          extracted++;
        }

        // Mark as extracted regardless of success
        await chatHistoryStore.updateSessionContext(session.id, {
          summaryExtracted: true,
        });
      } catch (e) {
        Zotero.debug("[Leadero] src\core\memory\SessionSummaryBackfiller: " + e);
        // Don't mark as extracted on error — retry next time
      }
    }

    return extracted;
  }
}

export default new BackgroundExtractor();
