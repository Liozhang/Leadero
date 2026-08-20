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
  GraphScope,
  GraphBuildOptions,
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
    /** 清空全部聊天历史（Hub Settings Chat section 用）。 */
    clearAllHistory(): Promise<{ success: boolean }>;
    /** 导出全部聊天历史到本地文件（host 侧 saveFile 写盘）。 */
    exportAllHistory(): Promise<{
      success: boolean;
      path?: string;
      cancelled?: boolean;
    }>;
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
    addAgent(config: {
      id: string;
      name: string;
      description?: string;
      soulId: string;
      default?: boolean;
      tools?: string[];
      temperature?: number;
      level?: "system" | "preset" | "custom";
    }): Promise<void>;
    removeAgent(id: string): Promise<void>;
    updateAgent(id: string, patch: { default?: boolean }): Promise<boolean>;
    addAgent(payload: any): Promise<void>;
    removeAgent(id: string): Promise<void>;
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
    listSessionCheckpoints(sessionId: string): Promise<any[]>;
    loadInterventions(sessionId: string): Promise<any[]>;
    resolveInterrupt(
      interruptId: string,
      decision: any,
    ): void;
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
    // === Hub Settings Phase 1 extensions ===
    getAllProvidersFull(): Promise<
      Array<{
        id: string;
        name: string;
        adapter: string;
        baseUrl: string;
        apiKey: string;
        isPreset: boolean;
        authMode?: string;
        recommendedModels?: string[];
      }>
    >;
    getAllModelsFull(): Promise<
      Array<{
        id: string;
        name: string;
        modelId: string;
        providerId: string;
        temperature: number;
        contextWindow: number;
        thinkingEnabled: boolean;
        thinkingModel: string;
        maxOutputTokens?: number;
        supportsVision?: boolean;
        capabilities?: string[];
      }>
    >;
    getModelsByCapability(
      feature: string,
    ): Promise<
      Array<{ id: string; name: string; modelId: string; providerId: string }>
    >;
    removeModel(modelId: string): void;
    removeProvider(providerId: string): void;
    updateProvider(provider: {
      id: string;
      name: string;
      adapter: string;
      baseUrl: string;
      apiKey: string;
      isPreset: boolean;
      authMode?: string;
      recommendedModels?: string[];
    }): void;
  };
  model: {
    list(): Promise<
      Array<{ id: string; name: string; modelId: string; providerId: string }>
    >;
  };
  tools: {
    list(): Promise<
      Array<{ id: string; name: string; description: string; category: string }>
    >;
  };
  prompts: {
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
    /** Batch-resolve in-text citations → { itemId: formattedString }. */
    citations(itemIds: number[], style?: string): Promise<Record<number, string>>;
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
    getCollections(): Promise<
      Array<{ id: number; name: string; itemCount: number; parentId: number | null }>
    >;
    getTags(): Promise<Array<{ name: string; count: number }>>;
  };
  prefs: {
    get(key: string): any;
    setDynamic(key: string, value: any): void;
    getDynamic(key: string): any;
  };
  auth: {
    getOAuthStatus(providerId: string): Promise<{ loggedIn: boolean }>;
    loginOAuth(providerId: string): Promise<void>;
    logoutOAuth(providerId: string): Promise<void>;
  };
  /**
   * settings — Hub Settings 专用写入命名空间。
   * 所有写入都触发对应副作用（health check / 缓存清理 / 跨窗口广播）。
   * 读取走 prefs.getDynamic 或 config.* 即可。
   */
  settings: {
    setApiKey(payload: {
      group: string;
      key: string;
      value: string;
      clearsPdfCache?: boolean;
    }): Promise<{ success: boolean; error?: string }>;
    setProviderApiKey(payload: {
      providerId: string;
      apiKey: string;
    }): Promise<{ success: boolean; error?: string }>;
    setGlobalParam(
      key: string,
      value: any,
    ): { success: boolean; error?: string };
    setGlobalParams(entries: { key: string; value: any }[]): {
      success: boolean;
      error?: string;
    };
    setModelParam(payload: { modelId: string; field: string; value: any }): {
      success: boolean;
      error?: string;
    };
    setFeatureModel(payload: {
      feature: string;
      modelId: string;
    }): Promise<{ success: boolean; error?: string }>;
    // === B2 batch：需 reload 触发的 section ===
    setAutoAnalyzerParam(
      key: string,
      value: any,
    ): { success: boolean; error?: string };
    setAutoActionsParam(
      key: string,
      value: any,
    ): { success: boolean; error?: string };
    setBrainParam(
      key: string,
      value: any,
    ): { success: boolean; error?: string };
    setPromptDir(path: string): Promise<{ success: boolean; error?: string }>;
    setToolsDisabled(disabledIds: string[]): {
      success: boolean;
      error?: string;
    };
    /** Installed CSL styles as dropdown options; null on failure. */
    getCitationStyles(): Promise<{ value: string; label: string }[] | null>;
    updateShortcut(
      id: string,
      newKey: string,
    ): Promise<{ success: boolean; error?: string }>;
    resetShortcut(id: string): Promise<{ success: boolean; error?: string }>;
    resetAllShortcuts(): Promise<{ success: boolean; error?: string }>;
    embedding: {
      listDownloadedModels(): Promise<string[]>;
    };
    javaRuntime: {
      status(): Promise<{
        ready: boolean;
        version?: string;
        path?: string;
        managed?: boolean;
        error?: string;
      }>;
      install(): Promise<{ success: boolean; path?: string; error?: string }>;
    };
    mineruHealth: {
      check(): Promise<{
        healthy: boolean;
        mode: string;
        version?: string;
        quotaUsedToday?: number;
        error?: string;
      }>;
    };
  };
  cost: {
    getTotal(sessionId: string): {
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
    getCoverageMatrix(): Promise<any>;
    getUnifiedCoverage(): Promise<any>;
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
    /** 按 GraphScope 条件从 Zotero 筛选文献后构图 */
    buildScopedGraph(
      scope: GraphScope,
      options?: GraphBuildOptions,
    ): Promise<PaperGraphData>;
    /** 构建文献计量图谱（tag 共现 + author 合作网络） */
    buildBibliometricGraph(
      scope: GraphScope,
      options?: Record<string, any>,
    ): Promise<any>;
    /** 导出文献计量图为 VOSviewer JSON 格式 */
    exportBibliometricGraphVOSviewer(
      scope: GraphScope,
      options?: Record<string, any>,
    ): Promise<string>;
  };
  /** "(Author, Year)" 行内引文点击解析（见 core/citation/AuthorYearResolver）。 */
  citations: {
    resolveAuthorYear(
      author: string,
      year: string,
    ): Promise<{ matchType: string; matches: any[] }>;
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
  taskContext: {
    list(status?: 'active' | 'closed' | 'archived'): Promise<any[]>;
    create(label: string, scale?: string, description?: string): Promise<any>;
    get(contextId: string): Promise<any | null>;
    addLink(contextId: string, kind: string, entityId: string | number, role?: string): Promise<{ success: boolean }>;
    removeLink(contextId: string, kind: string, entityId: string | number): Promise<{ success: boolean }>;
    findByEntity(kind: string, entityId: string | number): Promise<any[]>;
    updateStatus(contextId: string, status: string): Promise<{ success: boolean }>;
    delete(contextId: string): Promise<{ success: boolean }>;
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
