/**
 * Shared types and helpers for ChatHistoryStore submodules.
 *
 * Split out from ChatHistoryStore.ts to keep row mapping and JSON parsing
 * in one place. All submodules import from here to avoid duplication.
 */

import type {
  ChatMessage,
  ChatSession,
} from "../../../types/chat";

export interface ChatSessionRow {
  id: string;
  soul_id: string;
  title: string;
  created_at: number;
  updated_at: number;
  message_count: number;
  pinned: number;
  context: string | null;
  summary: string | null;
  // Joined columns (optional, only present in queries that SELECT them)
  last_message_content?: string | null;
}

export interface ChatMessageRow {
  id: string;
  session_id: string;
  soul_id: string;
  role: string;
  content: string;
  metadata: string | null;
  timestamp: number;
  created_at: number;
}

/** Safe JSON parse with fallback. Never throws. */
export function safeJsonParse<T>(str: string | null | undefined, fallback: T): T {
  if (!str) return fallback;
  try {
    return JSON.parse(str) as T;
  } catch {
    return fallback;
  }
}

/** Map a DB row to a ChatSession domain object. */
export function rowToSession(row: ChatSessionRow | any): ChatSession {
  return {
    id: row.id,
    soulId: row.soul_id,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    messageCount: row.message_count,
    pinned: row.pinned === 1,
    context: safeJsonParse(row.context, undefined),
    lastMessageSnippet: row.last_message_content || undefined,
    summary: row.summary || undefined,
  };
}

/** Map a DB row to a ChatMessage domain object. */
export function rowToMessage(row: ChatMessageRow | any): ChatMessage {
  return {
    id: row.id,
    sessionId: row.session_id,
    soulId: row.soul_id,
    role: row.role as "user" | "assistant" | "system" | "error",
    content: row.content,
    timestamp: row.timestamp,
    metadata: safeJsonParse(row.metadata, undefined),
  };
}

/** Generate default session title based on current date/time. */
export function generateDefaultTitle(): string {
  const now = new Date();
  const dateStr = now.toLocaleDateString();
  const timeStr = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return `Chat ${dateStr} ${timeStr}`;
}
