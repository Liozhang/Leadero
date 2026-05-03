/**
 * Bridge API types — Interface between esbuild main bundle and React UI bundle.
 *
 * The main bundle exposes `window.leaderoAPI` for React to call backend modules.
 * React dispatches `CustomEvent` on the window for actions that mutate state.
 */

import type { ChatSession, ChatMessage, SessionSearchResult, SendOptions } from '../types/chat';
import type { SoulConfig } from '../types/soul';
import type { AgentOutput } from '../types/agent';
import type { ResearchConfig, ResearchResult, ResearchProgressEvent } from '../core/research/types';

export interface LeaderoAPI {
  chat: {
    listSessions(soulId?: string): Promise<ChatSession[]>;
    createSession(soulId: string, context?: Record<string, any>, id?: string): Promise<ChatSession>;
    deleteSession(id: string): Promise<void>;
    getMessages(sessionId: string): Promise<ChatMessage[]>;
    searchSessions(query: string, soulId?: string): Promise<SessionSearchResult[]>;
    updateSessionTitle(id: string, title: string): Promise<void>;
    addMessage(sessionId: string, soulId: string, role: 'user' | 'assistant' | 'system' | 'error', content: string, metadata?: any): Promise<ChatMessage>;
    clearSessionMessages(sessionId: string): Promise<void>;
    updateMessage(id: string, newContent: string): Promise<ChatMessage | null>;
  };
  agent: {
    execute(input: any): Promise<AgentOutput>;
    cancelStream(): void;
  };
  research: {
    start(config: ResearchConfig, onProgress?: (event: ResearchProgressEvent) => void): Promise<ResearchResult>;
    cancel(): void;
    resume(sessionId: string, onProgress?: (event: ResearchProgressEvent) => void): Promise<ResearchResult>;
    listPausedSessions(): Promise<any[]>;
  };
  soul: {
    list(): Promise<SoulConfig[]>;
    getActive(): string;
    switchSoul(id: string): boolean;
  };
  session: {
    getSession(id: string): Promise<ChatSession | null>;
    toggleSessionPin(id: string): Promise<boolean>;
  };
  config: {
    getAllProviders(): Promise<Array<{ id: string; name: string; type: string; adapter: string }>>;
    getModelsByProvider(providerId: string): Promise<Array<{ id: string; name: string; modelId: string }>>;
    getModelForFeature(feature: string): string | undefined;
    setModelForFeature(feature: string, modelId: string): void;
  };
  model: {
    list(): Promise<Array<{ id: string; name: string; modelId: string; providerId: string }>>;
  };
  skill: {
    list(): Promise<Array<{ id: string; name: string; description: string; category: string }>>;
  };
  render: {
    markdownToHtml(text: string): string;
    renderLatex(html: string): string;
    renderMermaidAsync(content: string): Promise<string>;
    renderDiagram(content: string): Promise<string>;
    isMathReady(): boolean;
    isDiagramReady(): boolean;
  };
  toast: {
    show(message: string, options?: { severity?: string; duration?: number }): void;
    success(message: string): void;
    error(message: string): void;
  };
  zotero: {
    getSelectedItems(): Array<{ id: number; title: string; data: any }>;
    saveNote(content: string, parentId?: number): Promise<{ id: number }>;
  };
  prefs: {
    get(key: string): any;
    setDynamic(key: string, value: any): void;
    getDynamic(key: string): any;
  };
  cost: {
    getTotal(sessionId: string): { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; modelId: string } | null;
    estimateCost(sessionId: string): number;
  };
  locale: {
    getString(key: string, args?: Record<string, unknown>): string;
    formatRelativeTime(ts: number): string;
  };
  progress: {
    subscribe(callback: (event: any) => void): () => void;
  };
  image: {
    getCachedImage(imageId: string): { base64: string; url?: string; prompt: string; revisedPrompt?: string } | null;
    saveToFile(content: string, filename: string): Promise<boolean>;
    openInSystem(content: string, ext: string): Promise<void>;
  };
}

/** Events dispatched by React → Main bundle */
export type BridgeEventType =
  | 'leadero:sendMessage'
  | 'leadero:loadSession'
  | 'leadero:newSession'
  | 'leadero:deleteSession'
  | 'leadero:switchSoul'
  | 'leadero:updateTitle'
  | 'leadero:cancelExecution'
  | 'leadero:approval'
  | 'leadero:exportChat'
  | 'leadero:editMessage'
  | 'leadero:regenerateMessage'
  | 'leadero:saveAsNote'
  | 'leadero:fillInput'
  | 'leadero:attachItems'
  | 'leadero:researchStart'
  | 'leadero:researchCancel';

export interface BridgeEvents {
  'leadero:sendMessage': { content: string; sessionId: string; attachments?: any[]; options?: SendOptions };
  'leadero:loadSession': { sessionId: string };
  'leadero:newSession': { soulId: string; context?: Record<string, any> };
  'leadero:deleteSession': { sessionId: string };
  'leadero:switchSoul': { soulId: string };
  'leadero:updateTitle': { sessionId: string; title: string };
  'leadero:cancelExecution': void;
  'leadero:approval': { decision: 'block' | 'allow_once' | 'allow_session'; skillId?: string };
  'leadero:exportChat': { sessionId: string; format: string };
  'leadero:editMessage': { messageId: string; newContent: string };
  'leadero:regenerateMessage': { messageId: string };
  'leadero:saveAsNote': { messageId: string };
  'leadero:fillInput': { text: string };
  'leadero:attachItems': void;
  'leadero:researchStart': { config: any };
  'leadero:researchCancel': void;
}
