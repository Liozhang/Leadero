/**
 * Message CRUD operations for ChatHistoryStore.
 *
 * Stateless functions operating on Zotero.DB. addMessage/deleteMessage/updateMessage
 * accept an updateSessionTimestamp callback to recompute the parent session's
 * message_count + updated_at within the same transaction.
 */

import type { ChatMessage } from "../../../types/chat";
import { ChatMessageRow, rowToMessage, generateDefaultTitle } from "./types";

export async function addMessage(
  sessionId: string,
  soulId: string,
  role: "user" | "assistant" | "system" | "error",
  content: string,
  metadata: any,
  updateSessionTimestampFn: (id: string) => Promise<void>,
): Promise<ChatMessage> {
  const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const now = Date.now();

  // Sanitize malformed citation markers: [[itemId:non-digit]] → plain text
  if (role === "assistant") {
    content = content.replace(/\[\[itemId:([^\]\d][^\]]*)\]\]/g, "$1");
  }

  await Zotero.DB.executeTransaction(async () => {
    // Ensure session exists to avoid FK constraint failure when
    // ensureSessionPersisted() hasn't completed yet (race condition)
    const sessionRows = (await Zotero.DB.queryAsync(
      "SELECT id FROM leadero_chat_sessions WHERE id = ?",
      [sessionId],
    )) as Array<{ id: string }>;
    if (!sessionRows || sessionRows.length === 0) {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_chat_sessions
         (id, soul_id, title, created_at, updated_at, message_count, pinned, context)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [sessionId, soulId, generateDefaultTitle(), now, now, 0, 0, null],
      );
    }

    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_chat_messages
        (id, session_id, soul_id, role, content, metadata, timestamp, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        sessionId,
        soulId,
        role,
        content,
        metadata ? JSON.stringify(metadata) : null,
        now,
        now,
      ],
    );

    // Update session timestamp and message count
    await updateSessionTimestampFn(sessionId);
  });

  return {
    id,
    sessionId,
    soulId,
    role,
    content,
    timestamp: now,
    metadata,
  };
}

export async function getMessages(
  sessionId: string,
  limit: number = 50,
): Promise<ChatMessage[]> {
  // Fetch the most recent `limit` messages (DESC), then reverse to ASC order.
  // This ensures long conversations retain their latest context rather than
  // the earliest 50 messages. Uses id as a tiebreaker so messages with equal
  // timestamps (rare race condition during rapid sends) keep a stable order.
  const sql =
    "SELECT * FROM (SELECT * FROM leadero_chat_messages WHERE session_id = ? ORDER BY timestamp DESC, id DESC LIMIT ?) ORDER BY timestamp ASC, id ASC";
  const params: any[] = [sessionId, limit];

  const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatMessageRow[];
  return (rows || []).map((r) => rowToMessage(r));
}

export async function getMessage(id: string): Promise<ChatMessage | null> {
  const rows = (await Zotero.DB.queryAsync(
    "SELECT * FROM leadero_chat_messages WHERE id = ?",
    [id],
  )) as ChatMessageRow[];

  if (!rows || rows.length === 0) return null;
  return rowToMessage(rows[0]);
}

/**
 * Get messages around a specific timestamp in a session.
 * Returns up to `beforeCount` messages before and `afterCount` messages after
 * the center timestamp, plus the center message itself if it exists.
 */
export async function getMessagesAround(
  sessionId: string,
  centerTimestamp: number,
  beforeCount: number = 3,
  afterCount: number = 3,
): Promise<{
  before: ChatMessage[];
  center: ChatMessage | null;
  after: ChatMessage[];
}> {
  const beforeSql = `
    SELECT * FROM leadero_chat_messages
    WHERE session_id = ? AND timestamp < ?
    ORDER BY timestamp DESC LIMIT ?
  `;
  const beforeRows = (await Zotero.DB.queryAsync(beforeSql, [
    sessionId,
    centerTimestamp,
    beforeCount,
  ])) as ChatMessageRow[];

  const centerSql = `
    SELECT * FROM leadero_chat_messages
    WHERE session_id = ? AND timestamp = ?
    LIMIT 1
  `;
  const centerRows = (await Zotero.DB.queryAsync(centerSql, [
    sessionId,
    centerTimestamp,
  ])) as ChatMessageRow[];
  const center = centerRows?.length > 0 ? rowToMessage(centerRows[0]) : null;

  const afterSql = `
    SELECT * FROM leadero_chat_messages
    WHERE session_id = ? AND timestamp > ?
    ORDER BY timestamp ASC LIMIT ?
  `;
  const afterRows = (await Zotero.DB.queryAsync(afterSql, [
    sessionId,
    centerTimestamp,
    afterCount,
  ])) as ChatMessageRow[];

  return {
    before: (beforeRows || []).map((r) => rowToMessage(r)).reverse(),
    center,
    after: (afterRows || []).map((r) => rowToMessage(r)),
  };
}

export async function deleteMessage(
  id: string,
  getMessageFn: (id: string) => Promise<ChatMessage | null>,
  updateSessionTimestampFn: (id: string) => Promise<void>,
): Promise<void> {
  const message = await getMessageFn(id);
  if (!message) return;

  await Zotero.DB.executeTransaction(async () => {
    await Zotero.DB.queryAsync(
      "DELETE FROM leadero_chat_messages WHERE id = ?",
      [id],
    );

    // Update session timestamp and message count
    await updateSessionTimestampFn(message.sessionId);
  });
}

export async function updateMessage(
  id: string,
  newContent: string,
  getMessageFn: (id: string) => Promise<ChatMessage | null>,
  updateSessionTimestampFn: (id: string) => Promise<void>,
): Promise<ChatMessage | null> {
  const message = await getMessageFn(id);
  if (!message) {
    return null;
  }

  const now = Date.now();

  await Zotero.DB.executeTransaction(async () => {
    await Zotero.DB.queryAsync(
      `UPDATE leadero_chat_messages
       SET content = ?, timestamp = ?
       WHERE id = ?`,
      [newContent, now, id],
    );

    await updateSessionTimestampFn(message.sessionId);
  });

  return {
    ...message,
    content: newContent,
    timestamp: now,
  };
}

export async function clearSessionMessages(
  sessionId: string,
  updateSessionTimestampFn: (id: string) => Promise<void>,
): Promise<void> {
  await Zotero.DB.executeTransaction(async () => {
    await Zotero.DB.queryAsync(
      "DELETE FROM leadero_chat_messages WHERE session_id = ?",
      [sessionId],
    );

    await updateSessionTimestampFn(sessionId);
  });
}

/**
 * Delete messages from a specific message onwards (inclusive).
 * Used for message regeneration - deletes the target message and all
 * subsequent messages in the same session.
 */
export async function deleteMessagesFrom(
  sessionId: string,
  messageId: string,
  updateSessionTimestampFn: (id: string) => Promise<void>,
): Promise<void> {
  await Zotero.DB.executeTransaction(async () => {
    // Use id string comparison (IDs are time-sortable) + timestamp as tiebreaker
    // to avoid deleting extra messages when timestamps collide
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_chat_messages
       WHERE session_id = ? AND (
         timestamp > (SELECT timestamp FROM leadero_chat_messages WHERE id = ?)
         OR (timestamp = (SELECT timestamp FROM leadero_chat_messages WHERE id = ?) AND id >= ?)
       )`,
      [sessionId, messageId, messageId, messageId],
    );

    // Update session timestamp and message count
    await updateSessionTimestampFn(sessionId);
  });
}
