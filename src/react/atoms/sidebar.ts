/**
 * Sidebar atoms — Session list, selectors, and sidebar UI state.
 */

import { atom } from 'jotai';
import type { ChatSession, SessionGroupBy } from '../../types/chat';
import type { SoulConfig } from '../../types/soul';

export interface AgentInfo {
  id: string;
  name: string;
  description?: string;
  soulId: string;
  default?: boolean;
  tools?: string[];
}

export interface BindingInfo {
  id: string;
  agentId: string;
  comment?: string;
  match: Record<string, string>;
}

/** All sessions for sidebar display (loaded incrementally via pagination) */
export const sessionsAtom = atom<ChatSession[]>([]);

/** Whether more sessions can be loaded from the backend (pagination cursor) */
export const hasMoreSessionsAtom = atom<boolean>(true);

/** Number of DB-backed sessions already loaded (offset for the next page).
 *  Note: locally-created (not-yet-persisted) sessions prepended to sessionsAtom
 *  do NOT count toward this offset — they sort to the top by updated_at anyway. */
export const sessionsOffsetAtom = atom<number>(0);

/** True while a "load more" request is in-flight (guards against duplicate fetches) */
export const isLoadingMoreSessionsAtom = atom<boolean>(false);

/** 会话列表第一页是否已加载过（C3：useSessionManager 与 SessionPane 双 loader
 *  去重）。任一入口完成首次加载后置 true，另一个入口挂载时跳过首拉。 */
export const sessionsLoadedAtom = atom<boolean>(false);

/** Session grouping mode */
export const groupByAtom = atom<SessionGroupBy>('date');

/** Sidebar search/filter text */
export const sidebarFilterAtom = atom<string>('');

/** Sidebar visibility */
export const sidebarVisibleAtom = atom<boolean>(false);

/** Session ID currently open in sidebar chat view (null = show session list) */
export const sidebarChatSessionIdAtom = atom<string | null>(null);

/** Sidebar view: 'chat' = session list/chat, 'recommend' = recommendation panel */
export const sidebarViewAtom = atom<'chat' | 'recommend'>('chat');

/**
 * DashboardPanel display mode for Hub Chat.
 * auto    = expand when focus has content, collapse when empty (default)
 * pinned  = always expand regardless of focus
 * hidden  = always collapse
 */
export type DashboardPanelMode = 'auto' | 'pinned' | 'hidden';
export const dashboardPanelModeAtom = atom<DashboardPanelMode>('auto');

/** Soul configurations list (loaded once) */
export const soulsAtom = atom<SoulConfig[]>([]);

/** Tool list for selector */
export interface ToolInfo {
  id: string;
  name: string;
  description: string;
  category: string;
  enabled?: boolean;
}
export const toolsAtom = atom<ToolInfo[]>([]);

/** Prompt templates for selector */
export interface PromptTemplate {
  id: string;
  name: string;
  description: string;
  content: string;
  category: string;
}
export const promptTemplatesAtom = atom<PromptTemplate[]>([]);

/** Agent configurations list (loaded on demand) */
export const agentsAtom = atom<AgentInfo[]>([]);

/** User-selected agent ID for next message (undefined = auto-route) */
export const selectedAgentIdAtom = atom<string | undefined>(undefined);

/** User-selected prompt template ID for next message (undefined = none) */
export const selectedPromptIdAtom = atom<string | undefined>(undefined);
