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
  skills?: string[];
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

/** Session ID currently being inline-edited */
export const editingSessionIdAtom = atom<string | null>(null);

/** Sidebar visibility */
export const sidebarVisibleAtom = atom<boolean>(false);

/** Session ID currently open in sidebar chat view (null = show session list) */
export const sidebarChatSessionIdAtom = atom<string | null>(null);

/** Soul configurations list (loaded once) */
export const soulsAtom = atom<SoulConfig[]>([]);

/** Skill list for selector */
export interface SkillInfo {
  id: string;
  name: string;
  description: string;
  category: string;
}
export const skillsAtom = atom<SkillInfo[]>([]);

/** Prompt templates for selector */
export interface PromptTemplate {
  id: string;
  name: string;
  description: string;
  content: string;
  category: string;
}
export const promptTemplatesAtom = atom<PromptTemplate[]>([]);

/** Settings panel visibility */
export const settingsVisibleAtom = atom<boolean>(false);

/** Agent configurations list (loaded on demand) */
export const agentsAtom = atom<AgentInfo[]>([]);

/** Route bindings list */
export const bindingsAtom = atom<BindingInfo[]>([]);

/** User-selected agent ID for next message (undefined = auto-route) */
export const selectedAgentIdAtom = atom<string | undefined>(undefined);
