/**
 * Full-text search operations for ChatHistoryStore.
 *
 * Stateless functions operating on Zotero.DB. Escapes LIKE wildcards
 * (%, _, \) to avoid SQL injection / unintended wildcard matching.
 */

import type { ChatMessage, ChatSession, SessionSearchResult } from "../../../types/chat";
import { ChatMessageRow, ChatSessionRow, rowToMessage, rowToSession } from "./types";
import { truncate } from "../../../utils/truncate";

/** Escape LIKE wildcards in a query string. */
function escapeLike(query: string): string {
  return query
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");
}

/** Cached check for the FTS5 message index (avoids repeated sqlite_master lookups). */
let _ftsReady: boolean | null = null;
async function ftsReady(): Promise<boolean> {
  if (_ftsReady !== null) return _ftsReady;
  try {
    const rows = await Zotero.DB.queryAsync(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='leadero_chat_messages_fts'`,
    );
    _ftsReady = !!(rows && rows.length > 0);
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\chat\ChatSearch: " + e);
    _ftsReady = false;
  }
  return _ftsReady;
}

/**
 * Build a safe FTS5 MATCH query from arbitrary user input. The trigram
 * tokenizer treats the bare phrase as a substring constraint, so we wrap it in
 * double quotes and escape embedded quotes to avoid FTS query-syntax errors.
 */
function ftsMatchPhrase(query: string): string {
  // Collapse internal double-quotes (FTS5 phrase delimiter) by doubling them.
  const escaped = query.replace(/"/g, '""');
  return `"${escaped}"`;
}

export async function searchMessages(
  query: string,
  soulId?: string,
  limit: number = 50,
): Promise<ChatMessage[]> {
  // FTS5 path: indexed MATCH (trigram tokenizer → substring match, incl. CJK).
  if (query && (await ftsReady())) {
    let sql = `
      SELECT m.* FROM leadero_chat_messages m
      JOIN leadero_chat_messages_fts f ON f.rowid = m.rowid
      WHERE leadero_chat_messages_fts MATCH ?
    `;
    const params: any[] = [ftsMatchPhrase(query)];
    if (soulId) {
      sql += " AND m.soul_id = ?";
      params.push(soulId);
    }
    sql += " ORDER BY m.timestamp DESC LIMIT ?";
    params.push(limit);
    const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatMessageRow[];
    return (rows || []).map((r) => rowToMessage(r));
  }

  // Fallback: LIKE scan (FTS unavailable or empty query).
  let sql = "SELECT * FROM leadero_chat_messages WHERE content LIKE ? ESCAPE '\\'";
  const escapedQuery = escapeLike(query);
  const params: any[] = [`%${escapedQuery}%`];

  if (soulId) {
    sql += " AND soul_id = ?";
    params.push(soulId);
  }

  sql += " ORDER BY timestamp DESC LIMIT ?";
  params.push(limit);

  const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatMessageRow[];
  return (rows || []).map((r) => rowToMessage(r));
}

export async function searchMessagesAdvanced(options: {
  query: string;
  soulId?: string;
  sessionId?: string;
  role?: "user" | "assistant" | "system" | "error";
  startTime?: number;
  endTime?: number;
  limit?: number;
}): Promise<ChatMessage[]> {
  const {
    query,
    soulId,
    sessionId,
    role,
    startTime,
    endTime,
    limit = 50,
  } = options;

  let sql = "SELECT m.* FROM leadero_chat_messages m";
  const params: any[] = [];
  let useFts = false;

  if (query && (await ftsReady())) {
    // FTS5 path: join against the index for an indexed substring MATCH.
    sql += " JOIN leadero_chat_messages_fts f ON f.rowid = m.rowid";
    sql += " WHERE leadero_chat_messages_fts MATCH ?";
    params.push(ftsMatchPhrase(query));
    useFts = true;
  } else {
    sql += " WHERE 1=1";
  }

  if (query && !useFts) {
    const escaped = escapeLike(query);
    sql += " AND m.content LIKE ? ESCAPE '\\'";
    params.push(`%${escaped}%`);
  }

  if (soulId) {
    sql += " AND m.soul_id = ?";
    params.push(soulId);
  }

  if (sessionId) {
    sql += " AND m.session_id = ?";
    params.push(sessionId);
  }

  if (role) {
    sql += " AND m.role = ?";
    params.push(role);
  }

  if (startTime) {
    sql += " AND m.timestamp >= ?";
    params.push(startTime);
  }
  if (endTime) {
    sql += " AND m.timestamp <= ?";
    params.push(endTime);
  }

  sql += " ORDER BY m.timestamp DESC LIMIT ?";
  params.push(limit);

  const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatMessageRow[];
  return (rows || []).map((r) => rowToMessage(r));
}

export async function searchSessions(
  query: string,
  soulId?: string,
): Promise<ChatSession[]> {
  const escaped = escapeLike(query);
  let sql = `
    SELECT DISTINCT s.*,
      (SELECT SUBSTR(m2.content, 1, 80) FROM leadero_chat_messages m2
       WHERE m2.session_id = s.id
       ORDER BY m2.timestamp DESC LIMIT 1) as last_message_content
    FROM leadero_chat_sessions s
    LEFT JOIN leadero_chat_messages m ON s.id = m.session_id
    WHERE (s.title LIKE ? ESCAPE '\\' OR m.content LIKE ? ESCAPE '\\')
  `;
  const params: any[] = [`%${escaped}%`, `%${escaped}%`];

  if (soulId) {
    sql += " AND s.soul_id = ?";
    params.push(soulId);
  }

  sql += " ORDER BY s.updated_at DESC LIMIT 100";

  const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatSessionRow[];
  return (rows || []).map((r) => rowToSession(r));
}

/**
 * Full-text search across session titles AND message content.
 * Returns deduplicated sessions with a match snippet from the best message hit.
 */
export async function searchSessionsWithSnippets(
  query: string,
  soulId?: string,
): Promise<SessionSearchResult[]> {
  const escaped = escapeLike(query);

  // Use GROUP BY to get one match per session, fetching only 200 chars for snippet extraction
  let sql = `
    SELECT s.*,
      (SELECT SUBSTR(m2.content, 1, 80) FROM leadero_chat_messages m2
       WHERE m2.session_id = s.id
       ORDER BY m2.timestamp DESC LIMIT 1) as last_message_content,
      SUBSTR(m.content, 1, 200) AS match_content,
      m.role AS match_role,
      m.timestamp AS match_timestamp
    FROM leadero_chat_sessions s
    INNER JOIN leadero_chat_messages m ON s.id = m.session_id
    WHERE (s.title LIKE ? ESCAPE '\\' OR m.content LIKE ? ESCAPE '\\')
  `;
  const params: any[] = [`%${escaped}%`, `%${escaped}%`];

  if (soulId) {
    sql += " AND s.soul_id = ?";
    params.push(soulId);
  }

  sql += " GROUP BY s.id ORDER BY s.updated_at DESC LIMIT 100";

  const rows = (await Zotero.DB.queryAsync(sql, params)) as unknown[];
  if (!rows || rows.length === 0) return [];

  return rows.map((row: any) => ({
    session: rowToSession(row),
    matchSnippet: extractSnippet(row.match_content, query),
    matchRole: row.match_role || "user",
    matchTimestamp: row.match_timestamp || row.updated_at,
  }));
}

/** Extract a short snippet around the first occurrence of query in text. */
export function extractSnippet(text: string, query: string): string {
  if (!text) return "";
  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const idx = lowerText.indexOf(lowerQuery);
  if (idx === -1) return truncate(text, 120);

  const start = Math.max(0, idx - 40);
  const end = Math.min(text.length, idx + query.length + 80);
  let snippet = "";
  if (start > 0) snippet += "...";
  snippet += text.slice(start, end);
  if (end < text.length) snippet += "...";
  return snippet;
}
