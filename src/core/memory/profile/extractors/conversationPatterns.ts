/**
 * Conversation pattern extractor — pure-code quantification over
 * leadero_chat_sessions and leadero_chat_messages.
 *
 * The collector selects only aggregate columns (COUNT/AVG/LENGTH/SUM), never
 * message content, so scanning history stays cheap even at 50k messages.
 * contextMix is mutually exclusive by priority item > collection > freeform,
 * computed in SQL, so the three shares always sum to 100.
 */

import type { ConversationPatternFeatures } from "../../../../types/memory";

export interface ConversationPatternInput {
  sessionCount: number;
  distinctSouls: number;
  avgMessagesPerSession: number | null;
  firstSessionAt: number | null;
  lastSessionAt: number | null;
  userMessages: number;
  assistantMessages: number;
  avgUserMessageChars: number | null;
  itemContextSessions: number;
  collectionContextSessions: number;
}

const WEEK_MS = 7 * 86400000;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeConversationPatterns(
  input: ConversationPatternInput,
): ConversationPatternFeatures {
  const n = input.sessionCount;
  if (n === 0) {
    return {
      sampleSize: 0,
      sessionsPerWeek: 0,
      avgMessagesPerSession: 0,
      avgUserMessageChars: 0,
      userAssistantRatio: 0,
      contextMix: { item: 0, collection: 0, freeform: 0 },
      distinctSouls: 0,
    };
  }

  // Rate over observed span, floored at one week so single-day bursts
  // don't inflate sessionsPerWeek toward infinity.
  const spanMs = (input.lastSessionAt ?? 0) - (input.firstSessionAt ?? 0);
  const weeks = Math.max(1, spanMs / WEEK_MS);

  const user = input.userMessages;
  const assistant = input.assistantMessages;
  const userAssistantRatio = assistant > 0
    ? round2(user / assistant)
    : user > 0 ? round2(user) : 0;

  const itemPct = Math.min(100, Math.round((input.itemContextSessions / n) * 100));
  const collectionPct = Math.min(
    100 - itemPct,
    Math.round((input.collectionContextSessions / n) * 100),
  );

  return {
    sampleSize: n,
    sessionsPerWeek: round2(n / weeks),
    avgMessagesPerSession: round2(input.avgMessagesPerSession ?? 0),
    avgUserMessageChars: round2(input.avgUserMessageChars ?? 0),
    userAssistantRatio,
    contextMix: {
      item: itemPct,
      collection: collectionPct,
      freeform: Math.max(0, 100 - itemPct - collectionPct),
    },
    distinctSouls: input.distinctSouls,
  };
}

/** SQL adapter — safe when chat tables are absent or empty. */
export async function collectConversationPatternInput(): Promise<ConversationPatternInput> {
  const input: ConversationPatternInput = {
    sessionCount: 0,
    distinctSouls: 0,
    avgMessagesPerSession: null,
    firstSessionAt: null,
    lastSessionAt: null,
    userMessages: 0,
    assistantMessages: 0,
    avgUserMessageChars: null,
    itemContextSessions: 0,
    collectionContextSessions: 0,
  };

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS n, COUNT(DISTINCT soul_id) AS souls,
              AVG(message_count) AS avgMsgs, MIN(created_at) AS firstAt, MAX(updated_at) AS lastAt
       FROM leadero_chat_sessions`,
    )) as unknown as Array<Record<string, unknown>>;
    const r = rows[0];
    if (r) {
      input.sessionCount = Number(r.n) || 0;
      input.distinctSouls = Number(r.souls) || 0;
      input.avgMessagesPerSession = r.avgMsgs == null ? null : Number(r.avgMsgs);
      input.firstSessionAt = r.firstAt == null ? null : Number(r.firstAt);
      input.lastSessionAt = r.lastAt == null ? null : Number(r.lastAt);
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\conversationPatterns: " + e);
    // Chat history table absent.
  }

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT role, COUNT(*) AS n, AVG(LENGTH(content)) AS avgChars
       FROM leadero_chat_messages WHERE role IN ('user','assistant') GROUP BY role`,
    )) as unknown as Array<Record<string, unknown>>;
    for (const r of rows) {
      if (r.role === "user") {
        input.userMessages = Number(r.n) || 0;
        input.avgUserMessageChars = r.avgChars == null ? null : Number(r.avgChars);
      } else if (r.role === "assistant") {
        input.assistantMessages = Number(r.n) || 0;
      }
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\conversationPatterns: " + e);
    // Chat messages table absent.
  }

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT
         SUM(CASE WHEN json_extract(context, '$.itemId') IS NOT NULL
                    OR json_extract(context, '$.paperItemId') IS NOT NULL
                  THEN 1 ELSE 0 END) AS itemCtx,
         SUM(CASE WHEN json_extract(context, '$.itemId') IS NULL
                    AND json_extract(context, '$.paperItemId') IS NULL
                    AND json_extract(context, '$.collectionId') IS NOT NULL
                  THEN 1 ELSE 0 END) AS collectionCtx
       FROM leadero_chat_sessions`,
    )) as unknown as Array<Record<string, unknown>>;
    const r = rows[0];
    if (r) {
      input.itemContextSessions = Number(r.itemCtx) || 0;
      input.collectionContextSessions = Number(r.collectionCtx) || 0;
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\conversationPatterns: " + e);
    // json_extract unavailable on very old SQLite — mix degrades to freeform.
  }

  return input;
}
