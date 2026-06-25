/**
 * Statistics aggregation for chat history.
 *
 * Stateless function operating on Zotero.DB. Returns counts grouped
 * by soul_id plus the oldest/newest session timestamps.
 */

import type { ChatHistoryStats } from "../../../types/chat";

export async function getStats(): Promise<ChatHistoryStats> {
  const sessionRows = (await Zotero.DB.queryAsync(
    "SELECT soul_id, COUNT(*) as count FROM leadero_chat_sessions GROUP BY soul_id",
  )) as Array<{ soul_id: string; count: number }>;

  const messageRows = (await Zotero.DB.queryAsync(
    "SELECT soul_id, COUNT(*) as count FROM leadero_chat_messages GROUP BY soul_id",
  )) as Array<{ soul_id: string; count: number }>;

  const timeRange = (await Zotero.DB.queryAsync(
    "SELECT MIN(created_at) as oldest, MAX(created_at) as newest FROM leadero_chat_sessions",
  )) as Array<{ oldest: number; newest: number }>;

  const stats: ChatHistoryStats = {
    totalSessions: 0,
    totalMessages: 0,
    bySoul: {},
    oldestSession: timeRange[0]?.oldest ?? 0,
    newestSession: timeRange[0]?.newest ?? 0,
  };

  for (const row of sessionRows || []) {
    stats.totalSessions += row.count;
    if (!stats.bySoul[row.soul_id]) {
      stats.bySoul[row.soul_id] = { sessions: 0, messages: 0 };
    }
    stats.bySoul[row.soul_id].sessions = row.count;
  }

  for (const row of messageRows || []) {
    stats.totalMessages += row.count;
    if (!stats.bySoul[row.soul_id]) {
      stats.bySoul[row.soul_id] = { sessions: 0, messages: 0 };
    }
    stats.bySoul[row.soul_id].messages = row.count;
  }

  return stats;
}
