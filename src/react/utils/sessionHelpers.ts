/**
 * Shared helpers for in-memory session creation.
 * Used by useSessionManager, SessionPane, and Sidebar to ensure
 * consistent ID format, title format, and field structure.
 */

import type { ChatSession, ChatSessionContext } from '../../types/chat';
import { getString } from './locale';

export function createSessionId(): string {
  return `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createSessionTitle(): string {
  return `${getString('chat-session-title-prefix')} ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export function createSession(soulId: string, context?: ChatSessionContext): { id: string; session: ChatSession } {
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
