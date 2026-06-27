/**
 * Session CRUD operations for ChatHistoryStore.
 *
 * Stateless functions that operate directly on Zotero.DB. The ChatHistoryStore
 * class delegates to these for all session-level operations.
 */

import type { ChatSession, ChatSessionContext } from "../../../types/chat";
import {
  ChatSessionRow,
  generateDefaultTitle,
  rowToSession,
} from "./types";

/**
 * Find the most recent session associated with a specific PDF item.
 * Context is stored as JSON; uses LIKE for SQLite compatibility.
 */
export async function findLatestSessionByItemId(
  itemId: number,
  soulId?: string,
): Promise<ChatSession | null> {
  const likePattern = `%"itemId":${itemId}%`;
  let sql = `SELECT s.*,
    (SELECT SUBSTR(m.content, 1, 80) FROM leadero_chat_messages m
     WHERE m.session_id = s.id
     ORDER BY m.timestamp DESC LIMIT 1) as last_message_content
    FROM leadero_chat_sessions s
    WHERE s.context LIKE ?`;
  const params: any[] = [likePattern];

  if (soulId) {
    sql += ` AND soul_id = ?`;
    params.push(soulId);
  }
  sql += ` ORDER BY updated_at DESC LIMIT 1`;

  const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatSessionRow[];
  if (!rows || rows.length === 0) return null;
  return rowToSession(rows[0]);
}

export async function createSession(
  soulId: string,
  title?: string,
  context?: ChatSessionContext,
  id?: string,
): Promise<ChatSession> {
  const sessionId = id || `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const now = Date.now();

  // Generate default title if not provided
  const sessionTitle = title || generateDefaultTitle();

  await Zotero.DB.queryAsync(
    `INSERT INTO leadero_chat_sessions
      (id, soul_id, title, created_at, updated_at, message_count, pinned, context)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      sessionId,
      soulId,
      sessionTitle,
      now,
      now,
      0,
      0,
      context ? JSON.stringify(context) : null,
    ],
  );

  return {
    id: sessionId,
    soulId,
    title: sessionTitle,
    createdAt: now,
    updatedAt: now,
    messageCount: 0,
    pinned: false,
    context,
  };
}

export async function getSession(id: string): Promise<ChatSession | null> {
  const rows = (await Zotero.DB.queryAsync(
    `SELECT s.*,
      (SELECT SUBSTR(m.content, 1, 80) FROM leadero_chat_messages m
       WHERE m.session_id = s.id
       ORDER BY m.timestamp DESC LIMIT 1) as last_message_content
     FROM leadero_chat_sessions s WHERE s.id = ?`,
    [id],
  )) as ChatSessionRow[];

  if (!rows || rows.length === 0) return null;
  return rowToSession(rows[0]);
}

export async function listSessions(soulId?: string): Promise<ChatSession[]> {
  let sql = `SELECT s.*,
    (SELECT SUBSTR(m.content, 1, 80) FROM leadero_chat_messages m
     WHERE m.session_id = s.id
     ORDER BY m.timestamp DESC LIMIT 1) as last_message_content
    FROM leadero_chat_sessions s`;
  const params: any[] = [];

  if (soulId) {
    sql += " WHERE s.soul_id = ?";
    params.push(soulId);
  }

  sql += " ORDER BY s.pinned DESC, s.updated_at DESC LIMIT 200";

  const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatSessionRow[];
  return (rows || []).map((r) => rowToSession(r));
}

export async function updateSessionTitle(
  id: string,
  title: string,
): Promise<void> {
  const now = Date.now();
  await Zotero.DB.queryAsync(
    "UPDATE leadero_chat_sessions SET title = ?, updated_at = ? WHERE id = ?",
    [title, now, id],
  );
}

export async function updateSessionSummary(
  id: string,
  summary: string,
): Promise<void> {
  await Zotero.DB.queryAsync(
    "UPDATE leadero_chat_sessions SET summary = ? WHERE id = ?",
    [summary, id],
  );
}

export async function updateSessionContext(
  id: string,
  partial: Record<string, any>,
  getSessionFn: (id: string) => Promise<ChatSession | null>,
): Promise<void> {
  await Zotero.DB.executeTransaction(async () => {
    const session = await getSessionFn(id);
    if (!session) return;
    const updated = { ...(session.context || {}), ...partial };
    const now = Date.now();
    await Zotero.DB.queryAsync(
      "UPDATE leadero_chat_sessions SET context = ?, updated_at = ? WHERE id = ?",
      [JSON.stringify(updated), now, id],
    );
  });
}

export async function toggleSessionPin(
  id: string,
  getSessionFn: (id: string) => Promise<ChatSession | null>,
): Promise<boolean> {
  let newPinnedState = false;
  await Zotero.DB.executeTransaction(async () => {
    const session = await getSessionFn(id);
    if (!session) return;
    newPinnedState = !session.pinned;
    const now = Date.now();
    await Zotero.DB.queryAsync(
      "UPDATE leadero_chat_sessions SET pinned = ?, updated_at = ? WHERE id = ?",
      [newPinnedState ? 1 : 0, now, id],
    );
  });
  return newPinnedState;
}

export async function pinSession(
  id: string,
  pinned: boolean,
): Promise<void> {
  const now = Date.now();
  await Zotero.DB.queryAsync(
    "UPDATE leadero_chat_sessions SET pinned = ?, updated_at = ? WHERE id = ?",
    [pinned ? 1 : 0, now, id],
  );
}

export async function updateSessionTimestamp(id: string): Promise<void> {
  const now = Date.now();

  // Count messages for this session
  const countRows = (await Zotero.DB.queryAsync(
    "SELECT COUNT(*) as count FROM leadero_chat_messages WHERE session_id = ?",
    [id],
  )) as Array<{ count: number }>;

  const messageCount = countRows[0]?.count ?? 0;

  await Zotero.DB.queryAsync(
    "UPDATE leadero_chat_sessions SET updated_at = ?, message_count = ? WHERE id = ?",
    [now, messageCount, id],
  );
}

// ─── Item/Collection delete cleanup ────────────────────────────────
//
// When a Zotero item or collection is deleted, scrub its ID from chat
// session context JSON. We delete only the specific field(s) — context
// as a whole is preserved (selectedText, customInstructions, etc.).
//
// Strategy:
//   1. Construct OR-of-LIKEs across (field x id) combinations — cheap prefilter
//      on TEXT column, narrows candidate rows before JSON parse
//   2. Application-layer JSON parse + delete specific field
//   3. UPDATE only changed rows in a transaction
//   4. Corrupted JSON rows are skipped (we don't try to fix user data)

const CONTEXT_ITEM_FIELDS = ['itemId', 'paperItemId'] as const;
const CONTEXT_COLLECTION_FIELDS = ['collectionId'] as const;

/**
 * Remove any of the given item IDs from chat session context.
 * Deletes `itemId` and `paperItemId` fields if they match.
 */
export async function removeItemFromContext(itemIds: number[]): Promise<void> {
  if (itemIds.length === 0) return;
  await _scrubContextFields(itemIds, CONTEXT_ITEM_FIELDS);
}

/**
 * Remove any of the given collection IDs from chat session context.
 * Deletes `collectionId` field if it matches.
 */
export async function removeCollectionFromContext(collectionIds: number[]): Promise<void> {
  if (collectionIds.length === 0) return;
  await _scrubContextFields(collectionIds, CONTEXT_COLLECTION_FIELDS);
}

async function _scrubContextFields(
  ids: number[],
  fields: readonly string[],
): Promise<void> {
  try {
    const idSet = new Set(ids);

    // Construct OR-of-LIKEs across (field x id) combinations.
    // For typical small batches (1-10 items), this is fast.
    const conditions: string[] = [];
    const params: string[] = [];
    for (const field of fields) {
      for (const id of ids) {
        conditions.push('context LIKE ?');
        params.push(`%"${field}":${id}%`);
      }
    }
    if (conditions.length === 0) return;

    const whereClause = conditions.join(' OR ');
    const rows = (await Zotero.DB.queryAsync(
      `SELECT id, context FROM leadero_chat_sessions WHERE ${whereClause}`,
      params,
    )) as Array<{ id: string; context: string | null }>;

    const updates: Array<{ id: string; newContext: string | null }> = [];
    const processedIds = new Set<string>();
    for (const row of rows) {
      if (processedIds.has(row.id)) continue; // avoid double-update if multiple LIKEs matched
      if (!row.context) continue;
      try {
        const ctx = JSON.parse(row.context);
        if (!ctx || typeof ctx !== 'object') continue;
        let changed = false;
        for (const f of fields) {
          if (ctx[f] !== undefined && idSet.has(ctx[f])) {
            delete ctx[f];
            changed = true;
          }
        }
        if (changed) {
          processedIds.add(row.id);
          updates.push({
            id: row.id,
            newContext: JSON.stringify(ctx),
          });
        }
      } catch {
        // Corrupted JSON — skip
      }
    }

    if (updates.length === 0) return;

    await Zotero.DB.executeTransaction(async () => {
      for (const u of updates) {
        await Zotero.DB.queryAsync(
          `UPDATE leadero_chat_sessions SET context = ? WHERE id = ?`,
          [u.newContext, u.id],
        );
      }
    });
  } catch (e) {
    Zotero.debug(`[Leadero] SessionRepo._scrubContextFields failed: ${e}`);
  }
}
