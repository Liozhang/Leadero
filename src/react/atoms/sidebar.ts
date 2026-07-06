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

/** All sessions for sidebar display */
export const sessionsAtom = atom<ChatSession[]>([]);

/** Session grouping mode */
export const groupByAtom = atom<SessionGroupBy>('date');

/** Sidebar search/filter text */
export const sidebarFilterAtom = atom<string>('');

/** Sidebar visibility */
export const sidebarVisibleAtom = atom<boolean>(false);

/** Session ID currently open in sidebar chat view (null = show session list) */
export const sidebarChatSessionIdAtom = atom<string | null>(null);

/** Sidebar view: 'chat' = session list/chat, 'recommend' = recommendation panel, 'cross-domain' = cross-domain discovery */
export const sidebarViewAtom = atom<'chat' | 'recommend' | 'cross-domain'>('chat');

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
