/**
 * Bridge API types — Interface between esbuild main bundle and React UI bundle.
 *
 * The main bundle exposes `window.leaderoAPI` for React to call backend modules.
 * React dispatches `CustomEvent` on the window for actions that mutate state.
 */

import type {
  ChatSession,
  ChatMessage,
  SessionSearchResult,
} from "../types/chat";
import type { SoulConfig } from "../types/soul";
import type { AgentOutput } from "../types/agent";
import type {
  ResearchConfig,
  ResearchResult,
  ResearchProgressEvent,
} from "../core/research/types";
import type { ResolutionSummary } from "../core/citation/CitationResolver";
import type {
  PaperGraphData,
  CollectionGraphData,
} from "../core/citation/CitationGraphBuilder";
import type { TaskState } from "../core/agent/TaskState";
import type { TaskEvent } from "../core/agent/TaskRegistry";

export interface LeaderoAPI {
  chat: {
    listSessions(soulId?: string): Promise<ChatSession[]>;
    listSessionsPaged(
      soulId?: string,
      opts?: { limit?: number; offset?: number },
    ): Promise<{ items: ChatSession[]; total: number }>;
    createSession(
      soulId: string,
      context?: Record<string, any>,
      id?: string,
    ): Promise<ChatSession>;
    deleteSession(id: string): Promise<void>;
    getMessages(sessionId: string): Promise<ChatMessage[]>;
    searchSessions(
      query: string,
      soulId?: string,
    ): Promise<SessionSearchResult[]>;
    updateSessionTitle(id: string, title: string): Promise<void>;
    addMessage(
      sessionId: string,
      soulId: string,
      role: "user" | "assistant" | "system" | "error",
      content: string,
      metadata?: any,
    ): Promise<ChatMessage>;
    clearSessionMessages(sessionId: string): Promise<void>;
    updateMessage(id: string, newContent: string): Promise<ChatMessage | null>;
    searchMessages(sessionId: string, query: string): Promise<ChatMessage[]>;
    findLatestSessionByItemId(
      itemId: number,
      soulId?: string,
    ): Promise<ChatSession | null>;
  };
  agent: {
    execute(input: any): Promise<AgentOutput>;
    cancelExecution(): void;
    listAgents(): Promise<
      Array<{
        id: string;
        name: string;
        description?: string;
        soulId: string;
        default?: boolean;
        tools?: string[];
      }>
    >;
    updateAgent(id: string, patch: { default?: boolean }): Promise<boolean>;
    listBindings(): Promise<
      Array<{
        id: string;
        agentId: string;
        comment?: string;
        match: Record<string, string>;
      }>
    >;
  };
  research: {
    start(
      config: ResearchConfig,
      onProgress?: (event: ResearchProgressEvent) => void,
    ): Promise<ResearchResult>;
    cancel(): void;
    resume(
      sessionId: string,
      onProgress?: (event: ResearchProgressEvent) => void,
    ): Promise<ResearchResult>;
    listPausedSessions(): Promise<any[]>;
    deleteSession(sessionId: string): Promise<void>;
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
    getAllProviders(): Promise<
      Array<{ id: string; name: string; type: string; adapter: string }>
    >;
    getModelsByProvider(
      providerId: string,
    ): Promise<Array<{ id: string; name: string; modelId: string }>>;
    getModelForFeature(feature: string): string | undefined;
    setModelForFeature(feature: string, modelId: string): void;
    testApiKey(
      providerId: string,
      apiKey: string,
    ): Promise<{ success: boolean; error?: string }>;
    setApiKeyForProvider(providerId: string, apiKey: string): void;
    openPreferences(): void;
  };
  model: {
    list(): Promise<
      Array<{ id: string; name: string; modelId: string; providerId: string }>
    >;
  };
  tool: {
    list(): Promise<
      Array<{ id: string; name: string; description: string; category: string }>
    >;
  };
  prompt: {
    list(): Promise<
      Array<{
        id: string;
        name: string;
        description: string;
        category: string;
        content: string;
      }>
    >;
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
    show(
      message: string,
      options?: { severity?: string; duration?: number },
    ): void;
    success(message: string): void;
    error(message: string): void;
  };
  zotero: {
    getSelectedItems(): Array<{ id: number; title: string; data: any }>;
    saveNote(content: string, parentId?: number): Promise<{ id: number }>;
    getItemInfo(
      id: number,
    ): Promise<{ title: string; firstCreator: string; date: string } | null>;
    searchLibrary(
      query: string,
      maxResults?: number,
    ): Promise<
      Array<{
        id: number;
        title: string;
        firstCreator: string;
        date: string;
        itemType: string;
      }>
    >;
  };
  prefs: {
    get(key: string): any;
    setDynamic(key: string, value: any): void;
    getDynamic(key: string): any;
  };
  cost: {
    getTotal(
      sessionId: string,
    ): {
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
      modelId: string;
      total: number;
    } | null;
  };
  locale: {
    getString(key: string, args?: Record<string, unknown>): string;
    formatRelativeTime(ts: number): string;
  };
  progress: {
    subscribe(callback: (event: any) => void): () => void;
  };
  image: {
    saveToFile(content: string, filename: string): Promise<boolean>;
    openInSystem(content: string, ext: string): Promise<void>;
  };
  note: {
    listVersions(
      noteId: number,
      limit?: number,
    ): Promise<
      Array<{
        id: number;
        noteId: number;
        content: string;
        source: string;
        toolName: string | null;
        sessionId: string | null;
        createdAt: number;
      }>
    >;
    getVersion(versionId: number): Promise<{
      id: number;
      noteId: number;
      content: string;
      source: string;
      toolName: string | null;
      sessionId: string | null;
      createdAt: number;
    } | null>;
    restoreVersion(versionId: number): Promise<boolean>;
  };
  translate: {
    translateText(args: {
      text: string;
      targetLanguage: string;
      sourceLanguage?: string;
    }): Promise<{
      success: boolean;
      translatedText?: string;
      error?: string;
      truncated?: boolean;
      modelUsed?: string;
    }>;
  };
  brain: {
    getStats(): Promise<any>;
    searchKnowledge(
      query: string,
      filters: Record<string, any>,
      page: number,
      pageSize: number,
    ): Promise<any>;
    getConcept(id: number): Promise<any>;
    deleteKnowledge(ids: number[]): Promise<{ success: boolean }>;
    setHidden(id: number, hidden: boolean): Promise<{ success: boolean }>;
    getNetwork(
      seedConcepts: string[],
      depth?: number,
      maxNodes?: number,
    ): Promise<any>;
    exportKnowledge(ids?: number[], format?: string): Promise<any>;
    getAllDomains(): Promise<any[]>;
    getTopConcepts(limit?: number): Promise<any[]>;
  };
  citation: {
    resolve(itemId: number, force?: boolean): Promise<ResolutionSummary>;
    buildGraph(itemId: number, depth?: number): Promise<PaperGraphData>;
    buildCollectionGraph(
      itemIds: number[],
      depth?: number,
    ): Promise<CollectionGraphData>;
  };
  tasks: {
    /** 一次性查询：返回当前所有任务的快照 */
    list(): Promise<TaskState[]>;
    /** 订阅任务事件流（register/update/delete）。返回取消订阅函数 */
    subscribe(callback: (event: TaskEvent) => void): () => void;
    /** 用户取消任务（running/pending 都可取消；终态返回 reason） */
    cancel(taskId: string): Promise<{ cancelled: boolean; reason?: string }>;
    /** 标记任务为已读（清除 unread 标记） */
    markNotified(taskId: string): Promise<{ marked: boolean }>;
  };
  protocol: {
    list(filter?: any): Promise<any[]>;
    get(id: string): Promise<any | null>;
    create(data: any): Promise<any>;
    update(
      id: string,
      changes: any,
      changeSummary?: string,
    ): Promise<any | null>;
    delete(id: string): Promise<void>;
  };
  pipeline: {
    list(filter?: any): Promise<any[]>;
    get(id: string): Promise<any | null>;
    create(data: any): Promise<any>;
    update(
      id: string,
      markdown: string,
      changeSummary?: string,
    ): Promise<any | null>;
    delete(id: string): Promise<void>;
    parseMarkdown(markdown: string): Promise<any>;
    validate(markdown: string): Promise<any>;
  };
  datasource: {
    /**
     * Open native file picker, return absolute path(s) of selected file(s).
     * Returns null if user cancels.
     */
    pickFile(opts?: {
      title?: string;
      filters?: Array<{ name: string; extensions: string[] }>;
      multiple?: boolean;
    }): Promise<string | string[] | null>;
  };
  crossDomain: {
    createSession(
      problem: string,
      hints?: Record<string, unknown>,
    ): Promise<{
      id: string;
      title: string;
      status: string;
      problemDescription: string;
      domainHints?: Record<string, unknown>;
      createdAt: number;
      updatedAt: number;
    }>;
    startAnalysis(sessionId: string): Promise<{ started: boolean }>;
    sendMessage(
      sessionId: string,
      content: string,
    ): Promise<{ content: string }>;
    getSessions(): Promise<
      Array<{
        id: string;
        title: string;
        status: string;
        problemDescription: string;
        createdAt: number;
        updatedAt: number;
      }>
    >;
    getSessionHistory(sessionId: string): Promise<
      Array<{
        id: string;
        sessionId: string;
        role: string;
        content: string;
        messageType: string;
        metadata?: Record<string, unknown>;
        createdAt: number;
      }>
    >;
    deleteSession(sessionId: string): Promise<{ deleted: boolean }>;
    saveEntity(
      sessionId: string,
      candidateId: string,
    ): Promise<{ entityId: string }>;
  };
}
