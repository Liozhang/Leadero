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
 * Context is stored as JSON; queries via json_extract (backed by an expression
 * index) instead of the former full-table `context LIKE` scan.
 */
export async function findLatestSessionByItemId(
  itemId: number,
  soulId?: string,
): Promise<ChatSession | null> {
  let sql = `SELECT s.*,
    (SELECT SUBSTR(m.content, 1, 80) FROM leadero_chat_messages m
     WHERE m.session_id = s.id
     ORDER BY m.timestamp DESC LIMIT 1) as last_message_content
    FROM leadero_chat_sessions s
    WHERE json_extract(s.context, '$.itemId') = ?`;
  const params: any[] = [itemId];

  if (soulId) {
    sql += ` AND s.soul_id = ?`;
    params.push(soulId);
  }
  sql += ` ORDER BY s.updated_at DESC LIMIT 1`;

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

  // Hard cap raised from 200 → 5000 so backend consumers (DriftDetector,
  // ProfileManager, ChatExport, agent tools) no longer silently drop sessions
  // beyond 200. The UI uses the paginated listSessionsPaged() instead.
  sql += " ORDER BY s.pinned DESC, s.updated_at DESC LIMIT 5000";

  const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatSessionRow[];
  return (rows || []).map((r) => rowToSession(r));
}

/**
 * Paginated session listing for the UI. Returns one page plus the total count
 * (under the same optional soul filter) so the client can drive a "load more"
 * flow without loading the entire collection into memory.
 *
 * Ordering matches listSessions (pinned DESC, updated_at DESC) and is served by
 * the idx_chat_sessions_pinned index, so LIMIT/OFFSET is index-efficient.
 */
export async function listSessionsPaged(
  soulId?: string,
  opts?: { limit?: number; offset?: number },
): Promise<{ items: ChatSession[]; total: number }> {
  const limit = Math.min(opts?.limit ?? 200, 500);
  const offset = Math.max(opts?.offset ?? 0, 0);
  const where = soulId ? "WHERE s.soul_id = ?" : "";
  const params: any[] = soulId ? [soulId] : [];

  // Total count under the same filter (cheap; uses the soul index if filtered).
  const totalRow = await Zotero.DB.columnQueryAsync(
    `SELECT COUNT(*) FROM leadero_chat_sessions s${where ? " " + where : ""}`,
    params,
  );
  const total = Number(totalRow) || 0;

  const sql = `SELECT s.*,
    (SELECT SUBSTR(m.content, 1, 80) FROM leadero_chat_messages m
     WHERE m.session_id = s.id
     ORDER BY m.timestamp DESC LIMIT 1) as last_message_content
    FROM leadero_chat_sessions s
    ${where}
    ORDER BY s.pinned DESC, s.updated_at DESC
    LIMIT ? OFFSET ?`;
  const rows = (await Zotero.DB.queryAsync(sql, [...params, limit, offset])) as ChatSessionRow[];
  return { items: (rows || []).map((r) => rowToSession(r)), total };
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

    // Build OR of `json_extract(context, '$.field') IN (...)` per field.
    // Uses the expression index on json_extract(context, '$.itemId') etc.,
    // replacing the former full-table OR-of-LIKEs scan.
    if (ids.length === 0 || fields.length === 0) return;

    // Chunk ids to respect SQLite's parameter limit (SAFE_BATCH_SIZE = 900).
    const BATCH = 900;
    const allRows: Array<{ id: string; context: string | null }> = [];
    for (let i = 0; i < ids.length; i += BATCH) {
      const idChunk = ids.slice(i, i + BATCH);
      const placeholders = idChunk.map(() => '?').join(',');
      const orParts = fields.map(
        (f) => `json_extract(context, '$.${f}') IN (${placeholders})`,
      );
      const whereClause = orParts.join(' OR ');
      // Each field's IN(...) needs its own copy of the id params.
      const fullParams: number[] = [];
      for (const _f of fields) fullParams.push(...idChunk);
      const rows = (await Zotero.DB.queryAsync(
        `SELECT id, context FROM leadero_chat_sessions WHERE ${whereClause}`,
        fullParams,
      )) as Array<{ id: string; context: string | null }>;
      if (rows) allRows.push(...rows);
    }
    const rows = allRows;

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
      } catch (e) {
        Zotero.debug("[Leadero] src\core\memory\chat\SessionRepo: " + e);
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
