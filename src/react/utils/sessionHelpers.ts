/**
 * Shared helpers for in-memory session creation.
 * Used by useSessionManager, SessionPane, and Sidebar to ensure
 * consistent ID format, title format, and field structure.
 */

import type { ChatSession, ChatSessionContext } from "../../types/chat";
import { getString } from "./locale";
import { formatDateTime } from "./format";

export function createSessionId(): string {
  return `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createSessionTitle(): string {
  return `${getString("chat-session-title-prefix")} ${formatDateTime(Date.now())}`;
}

export function createSession(
  soulId: string,
  context?: ChatSessionContext,
): { id: string; session: ChatSession } {
  const id = createSessionId();
  const now = Date.now();
  return {
    id,
    session: {
      id,
      soulId,
      title: createSessionTitle(),
      createdAt: now,
      updatedAt: now,
      messageCount: 0,
      pinned: false,
      context,
    },
  };
}

/** 会话列表第一页统一加载（C3：useSessionManager 与 SessionPane 双 loader 单源）。
 *  返回 { items, total }，由调用方写入 atoms（sessionsAtom / offset / hasMore /
 *  sessionsLoadedAtom），避免两个入口各写一份分页计算。 */
export async function loadSessionsFirstPage(
  api: {
    chat: {
      listSessionsPaged: (
        soulId?: string,
        opts?: { limit?: number; offset?: number },
      ) => Promise<{ items: ChatSession[]; total: number }>;
    };
  },
  pageSize: number,
): Promise<{ items: ChatSession[]; total: number }> {
  const { items, total } = await api.chat.listSessionsPaged(undefined, {
    limit: pageSize,
    offset: 0,
  });
  return { items, total };
}
