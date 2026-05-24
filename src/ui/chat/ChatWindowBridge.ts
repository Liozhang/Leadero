/**
 * ChatWindowBridge — Bridges the main esbuild bundle with the React UI.
 *
 * Supports two modes:
 * - Legacy: React in XUL window via BridgeTransport (sidebar)
 * - Iframe: React in iframe via postMessage (chat window)
 *
 * When iframeWindow is provided, progress/stream events are forwarded
 * to the iframe via postMessage, and iframe requests are routed to
 * the registered handlers.
 *
 * Action handlers are delegated to the shared handler layer via BridgeContext.
 * This class retains iframe routing, API query dispatching, throttling,
 * and other ChatWindow-specific infrastructure.
 */

import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';
import AgentEngine from '../../core/agent/AgentEngine';
import PermissionManager from '../../core/security/PermissionManager';
import { MathRenderer } from '../../core/utils/MathRenderer';
import { DiagramRenderer } from '../../core/utils/DiagramRenderer';
import { BridgeTransport } from '../../bridge/BridgeTransport';
import { restoreUndefined } from '../../bridge/PostMessageBridge';
import { buildHandlerMap } from '../../bridge/handlers/index';
import type { BridgeContext } from '../../bridge/handlers/BridgeContext';

export class ChatWindowBridge {
  private win: Window | null = null;
  private iframeWin: Window | null = null;
  /** true = PDF reader sidebar; false = standalone chat window */
  private _isSidebarMode = false;
  /** Whether running in PDF reader sidebar mode (true) or standalone window (false). */
  get isSidebarMode(): boolean { return this._isSidebarMode; }
  private sessionId!: string;
  private soulId!: string;
  private destroyCallbacks: Array<() => void> = [];
  private transport: BridgeTransport | null = null;
  private steeringQueue: string[] = [];
  private activeResearchSessionId: string | null = null;
  /** Throttle state for high-frequency progress events (iteration, research_progress) */
  private progressThrottleTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingProgressEvent: any = null;
  /** Throttle state for streaming content_delta events (30ms batching) */
  private streamThrottleTimer: ReturnType<typeof setTimeout> | null = null;
  private streamTokenBuffer = '';
  /** Whether the session has been persisted to DB. */
  private sessionPersisted = false;
  /** Context to pass when session is lazily created in DB. */
  private pendingContext?: Record<string, any>;

  /** BridgeContext for shared handlers */
  private ctx: BridgeContext;

  /** Single source of truth for action handler routing */
  private readonly actionHandlers: Record<string, (p: any) => Promise<void> | void>;

  constructor() {
    // Build the BridgeContext that adapts class state to the shared handler interface
    this.ctx = {
      getApi: () => (this.win as any).leaderoAPI,
      notify: (channel, event) => this.notify(channel, event),
      getState: () => ({
        sessionId: this.sessionId,
        soulId: this.soulId,
        sessionPersisted: this.sessionPersisted,
        steeringQueue: this.steeringQueue,
        activeResearchSessionId: this.activeResearchSessionId,
        isSidebarMode: this.isSidebarMode,
      }),
      setState: (patch) => {
        if (patch.sessionId !== undefined) this.sessionId = patch.sessionId;
        if (patch.soulId !== undefined) this.soulId = patch.soulId;
        if (patch.sessionPersisted !== undefined) this.sessionPersisted = patch.sessionPersisted;
        if (patch.steeringQueue !== undefined) this.steeringQueue = patch.steeringQueue;
        if (patch.activeResearchSessionId !== undefined) this.activeResearchSessionId = patch.activeResearchSessionId;
      },
      ensureSessionPersisted: () => this.ensureSessionPersisted(),
      addSystemMessage: (content) => this.addSystemMessage(content),
      isSidebarMode: () => this.isSidebarMode,
    };

    // Build shared handler map from context
    this.actionHandlers = buildHandlerMap(this.ctx);
  }

  async initialize(win: Window, sessionId: string, soulId: string, iframeWindow?: Window, context?: Record<string, any>, sessionExists?: boolean): Promise<void> {
    this.win = win;
    this.sessionId = sessionId;
    this.soulId = soulId;
    this.iframeWin = iframeWindow || null;
    this._isSidebarMode = !iframeWindow; // sidebar mode when no iframe
    this.pendingContext = context;
    if (sessionExists) this.sessionPersisted = true;

    // Create BridgeTransport instance (used for sidebar / legacy mode)
    this.transport = new BridgeTransport(win);

    // Expose transport for React to use (legacy / sidebar)
    (win as any).__bridgeTransport = this.transport;

    // Expose bridge for chatWindow.js to call setIframeWindow()
    (win as any).__chatBridge = this;

    // Expose session info for chatWindow.js to pass to React
    (win as any).__leaderoSession = { sessionId, soulId };

    // Expose API for React (legacy / sidebar)
    (win as any).leaderoAPI = buildLeaderoAPI();

    // Register request handlers — these are invoked by both BridgeTransport and postMessage
    this.registerHandlers();

    // Initialize renderers for React's useRenderers hook (legacy mode)
    await this.initRenderers(win);

    // Monitor Zotero item selection changes — push to React via progress channel
    this.startSelectionMonitor();
    // Monitor Zotero collection tree selection — push collection context to React
    this.startCollectionMonitor();
  }

  /** Set iframe window reference (called after iframe loads) */
  setIframeWindow(iframeWin: Window): void {
    this.iframeWin = iframeWin;
  }

  /**
   * Handle a postMessage from the iframe.
   * Routes 'leadero-req' to the registered handler and sends back the response.
   * Called by chatWindow.js.
   */
  handleIframeMessage(data: any, source: Window): void {
    if (data.type === 'leadero-req' && data.method) {
      // Restore undefined sentinels back to actual undefined before dispatching.
      // The iframe's PostMessageBridge replaces undefined with sentinel objects
      // (since structured clone drops undefined), so we must reverse that here.
      const payload = restoreUndefined(data.payload);
      // Dispatch via setTimeout(0) to decouple from the message event handler.
      // This prevents unhandled rejections from handleRequest() (an async method)
      // from silently swallowing the response — the .catch() ensures an error
      // response is always sent back to the iframe, avoiding request timeouts.
      setTimeout(() => {
        this.handleRequest(data.id, data.method, payload, source).catch((err: any) => {
          // Ensure error responses are sent
          try {
            this.sendResponse(data.id, { success: false, error: err.message || 'Unknown error' }, source);
          } catch { /* iframe may be destroyed */ }
        });
      }, 0);
      return;
    }

    // Handle fire-and-forget notifications from iframe (sendMessage, cancelExecution, etc.)
    // These are sent via PostMessageBridge.notify() → { type: 'leadero-notify', event, payload }
    if (data.type === 'leadero-notify' && data.event) {
      const payload = restoreUndefined(data.payload);
      setTimeout(() => {
        this.handleRequest(null as any, data.event, payload).catch(() => {
          // Fire-and-forget: no response needed, swallow errors
        });
      }, 0);
    }
  }

  /**
   * Monitor Zotero item selection changes and push selected items to React
   * via the progress notification channel. This enables automatic attachment
   * of Zotero items to the chat input without manual drag-drop or button click.
   */
  private startSelectionMonitor(): void {
    try {
      const zp = (Zotero as any).getActiveZoteroPane?.();
      if (!zp?.itemsView) return;
      const itemsView = zp.itemsView;

      const notifySelection = () => {
        try {
          const selected = zp.getSelectedItems();
          if (!selected?.length) return;
          const items = selected.map((item: any) => ({
            id: item.id,
            title: item.getDisplayTitle(),
            itemType: item.itemType,
          }));
          this.notify('progress', {
            type: 'zotero_selection_changed',
            sessionId: this.sessionId,
            info: { items },
          });
        } catch (e) { Zotero.debug("[Leadero] ChatWindowBridge selection error: " + e); }
      };

      itemsView.onSelect.addListener(notifySelection);
      this.destroyCallbacks.push(() => {
        try { itemsView.onSelect.removeListener(notifySelection); } catch (e) { Zotero.debug("[Leadero] ChatWindowBridge removeListener error: " + e); }
      });

      // Emit initial selection state so chips appear for already-selected items
      notifySelection();
    } catch (e) { Zotero.debug("[Leadero] ChatWindowBridge itemsView setup error: " + e); }
  }

  /**
   * Monitor Zotero collection tree selection and push collection context to React.
   * When a collection is selected, sends collection metadata (name, id, item count).
   */
  private startCollectionMonitor(): void {
    try {
      const zp = (Zotero as any).getActiveZoteroPane?.();
      if (!zp) return;

      const notifyCollection = () => {
        try {
          const col = zp.getSelectedCollection?.();
          if (!col) return;
          this.notify('progress', {
            type: 'zotero_collection_changed',
            sessionId: this.sessionId,
            collection: {
              id: col.id,
              name: col.name,
              itemCount: col.getChildItems?.()?.length ?? 0,
            },
          });
        } catch (e) { Zotero.debug("[Leadero] ChatWindowBridge collection selection error: " + e); }
      };

      // Primary: listen on collectionsView.onSelect
      if (zp.collectionsView?.onSelect) {
        zp.collectionsView.onSelect.addListener(notifyCollection);
        this.destroyCallbacks.push(() => {
          try { zp.collectionsView?.onSelect.removeListener(notifyCollection); } catch { /* cleanup */ }
        });
      }

      // Emit initial collection state so chip appears for already-selected collection
      notifyCollection();
    } catch (e) { Zotero.debug("[Leadero] ChatWindowBridge collection monitor setup error: " + e); }
  }

  destroy(): void {
    if (this.progressThrottleTimer) {
      clearTimeout(this.progressThrottleTimer);
      this.progressThrottleTimer = null;
    }
    this.pendingProgressEvent = null;
    if (this.streamThrottleTimer) {
      clearTimeout(this.streamThrottleTimer);
      this.streamThrottleTimer = null;
    }
    this.streamTokenBuffer = '';

    if (this.win) {
      delete (this.win as any).leaderoAPI;
      delete (this.win as any).__bridgeTransport;
    }

    // Abort in-flight AI provider calls to stop billing immediately
    AgentEngine.cancelStream();
    // Clear centralized pending approvals/continuations via AgentEngine
    AgentEngine.clearAllPending();
    this.steeringQueue = [];

    this.transport?.destroy();
    this.transport = null;

    for (const cb of this.destroyCallbacks) {
      cb();
    }
    this.destroyCallbacks = [];
    this.win = null;
  }

  /** Register all request handlers on the transport */
  private registerHandlers(): void {
    for (const [method, handler] of Object.entries(this.actionHandlers)) {
      this.transport?.on(method, handler);
    }
  }

  /**
   * Route a request from either BridgeTransport or postMessage to the
   * registered handler by method name.
   *
   * Supports two kinds of methods:
   * 1. Action handlers (no meaningful return) — fire-and-forget
   * 2. API query handlers (return data) — result sent back via leadero-res
   */
  private async handleRequest(id: string, method: string, payload: any, source?: Window): Promise<void> {
    // Action handlers (no meaningful return value)
    const actionHandler = this.actionHandlers[method];
    if (actionHandler) {
      try {
        await actionHandler(payload);
        this.sendResponse(id, { success: true }, source);
      } catch (err: any) {
        this.sendResponse(id, { success: false, error: err.message }, source);
      }
      return;
    }

    // API query handlers (return data to iframe)
    const api = (this.win as any).leaderoAPI;
    if (!api) {
      this.sendResponse(id, { success: false, error: 'API not available' }, source);
      return;
    }

    try {
      let result: any;
      switch (method) {
        // chat.*
        case 'chat.listSessions':
          result = await api.chat.listSessions(payload?.soulId);
          break;
        case 'chat.createSession':
          result = await api.chat.createSession(payload?.soulId || this.soulId, payload?.context);
          break;
        case 'chat.deleteSession':
          await api.chat.deleteSession(payload?.id);
          result = { success: true };
          break;
        case 'chat.getMessages':
          result = await api.chat.getMessages(payload?.sessionId);
          break;
        case 'chat.searchSessions':
          result = await api.chat.searchSessions(payload?.query, payload?.soulId);
          break;
        case 'chat.updateSessionTitle':
          await api.chat.updateSessionTitle(payload?.id, payload?.title);
          result = { success: true };
          break;
        case 'chat.addMessage':
          result = await api.chat.addMessage(payload?.sessionId, payload?.soulId, payload?.role, payload?.content, payload?.metadata);
          break;
        case 'chat.clearSessionMessages':
          await api.chat.clearSessionMessages(payload?.sessionId);
          result = { success: true };
          break;
        case 'chat.updateMessage':
          result = await api.chat.updateMessage(payload?.id, payload?.newContent);
          break;
        case 'chat.searchMessages':
          result = await api.chat.searchMessages(payload?.sessionId, payload?.query);
          break;
        // soul.*
        case 'soul.list':
          result = await api.soul.list();
          break;
        case 'soul.getActive':
          result = api.soul.getActive();
          break;
        case 'soul.switchSoul':
          result = api.soul.switchSoul(payload?.id);
          break;
        // agent.*
        case 'agent.listAgents':
          result = await api.agent.listAgents();
          break;
        case 'agent.updateAgent':
          result = await api.agent.updateAgent(payload?.id, payload?.patch);
          break;
        case 'agent.listBindings':
          result = await api.agent.listBindings();
          break;
        // session.*
        case 'session.getSession':
          result = await api.session.getSession(payload?.id);
          break;
        case 'session.toggleSessionPin':
          result = await api.session.toggleSessionPin(payload?.id);
          break;
        // config.*
        case 'config.getAllProviders':
          result = await api.config.getAllProviders();
          break;
        case 'config.getModelsByProvider':
          result = await api.config.getModelsByProvider(payload?.providerId);
          break;
        case 'config.getModelForFeature':
          result = api.config.getModelForFeature(payload?.feature);
          break;
        case 'config.setModelForFeature':
          api.config.setModelForFeature(payload?.feature, payload?.modelId);
          result = { success: true };
          break;
        case 'config.testApiKey':
          result = await api.config.testApiKey(payload?.providerId, payload?.apiKey);
          break;
        case 'config.setApiKeyForProvider':
          api.config.setApiKeyForProvider(payload?.providerId, payload?.apiKey);
          result = { success: true };
          break;
        // model.*
        case 'model.list':
          result = await api.model.list();
          break;
        // skill.*
        case 'skill.list':
          result = await api.skill.list();
          break;
        // prefs.*
        case 'prefs.get':
          result = api.prefs.get(payload?.key);
          break;
        case 'prefs.getDynamic':
          result = api.prefs.getDynamic(payload?.key);
          break;
        case 'prefs.setDynamic':
          api.prefs.setDynamic(payload?.key, payload?.value);
          result = { success: true };
          break;
        // cost.*
        case 'cost.getTotal':
          result = api.cost.getTotal(payload?.sessionId);
          break;
        case 'cost.estimateCost':
          result = api.cost.estimateCost(payload?.sessionId);
          break;
        // context.*
        case 'context.getInfo': {
          const sid = payload?.sessionId || this.sessionId;
          const { buildContextInfo } = await import('../../core/agent/contextInfo');
          result = await buildContextInfo(sid, this.soulId);
          break;
        }
        // locale.*
        case 'locale.getString':
          result = api.locale.getString(payload?.key, payload?.args);
          break;
        case 'locale.formatRelativeTime':
          result = api.locale.formatRelativeTime(payload?.ts);
          break;
        // image.*
        case 'image.getCachedImage':
          result = api.image.getCachedImage(payload?.imageId);
          break;
        case 'image.saveToFile':
          result = await api.image.saveToFile(payload?.content, payload?.filename);
          break;
        case 'image.openInSystem':
          await api.image.openInSystem(payload?.content, payload?.ext);
          result = { success: true };
          break;
        // zotero.*
        case 'zotero.getSelectedItems':
          result = api.zotero.getSelectedItems();
          break;
        case 'zotero.saveNote':
          result = await api.zotero.saveNote(payload?.content, payload?.parentId);
          break;
        // research.*
        case 'research.listPausedSessions':
          result = await api.research.listPausedSessions();
          break;
        // note.*
        case 'note.listVersions':
          result = await api.note.listVersions(payload?.noteId, payload?.limit);
          break;
        case 'note.getVersion':
          result = await api.note.getVersion(payload?.versionId);
          break;
        case 'note.restoreVersion':
          result = await api.note.restoreVersion(payload?.versionId);
          break;
        // locale.*
        case 'locale.getAll': {
          // Return all locale strings used in React UI
          const localeKeys = [
            // === Chat Input ===
            'chat-input-placeholder', 'chat-input-placeholder-reader', 'chat-input-steer-placeholder', 'chat-input-attach-file',
            'chat-input-attach-zotero-item', 'chat-input-clear', 'chat-input-send',
            'chat-input-send-pdf-page', 'chat-input-pdf-screenshot',
            'chat-pdf-page-no-content', 'chat-pdf-page-no-reader', 'chat-pdf-screenshot-failed',
            // === Chat Window ===
            'chat-help-text', 'chat-cleared', 'chat-placeholder',
            'chat-custom-instructions-placeholder', 'chat-prompt-toggle',
            'chat-attach-item', 'chat-loading', 'chat-session-title-prefix',
            'chat-thinking-label', 'chat-msg-role-error', 'chat-status-generating',
            'chat-status-ready', 'chat-status-thinking', 'chat-status-executing', 'chat-status-approving', 'chat-status-error',
            'chat-quote-block', 'chat-tool-calls-label', 'chat-tool-calls-summary',
            'chat-tool-count',
            'chat-tool-args', 'chat-tool-result',
            'chat-font-decrease', 'chat-font-increase',
            'chat-search-placeholder', 'chat-search-no-results',
            'chat-search-prev', 'chat-search-next', 'chat-search-close',
            'chat-error-clear-messages', 'chat-error-create-session',
            'chat-error-edit-message', 'chat-error-save-note', 'chat-error-delete-session',
            'chat-error-load-messages', 'chat-error-load-sessions',
            'chat-error-rename-session', 'chat-error-toggle-pin',
            'chat-error-generic', 'chat-error-auth', 'chat-error-forbidden',
            'chat-error-rate-limit', 'chat-error-server', 'chat-error-unavailable',
            'chat-error-token-limit', 'chat-error-network', 'chat-error-cancelled',
            'chat-error-with-detail',
            // === Chat Actions ===
            'chat-action-copy-markdown', 'chat-action-view-source',
            'chat-action-regenerate', 'chat-action-save-as-note',
            'chat-action-edit', 'chat-action-stop', 'chat-action-undo', 'chat-action-send-steering', 'chat-action-send', 'chat-action-quote',
            'quote-page-label',
            'collection-chip-label', 'collection-chip-items-count',
            // === Model Quick Switch ===
            'model-switch-label', 'model-switch-success', 'model-switch-error', 'model-switch-loading',
            // === Chat Message Actions ===
            'chat-msg-action-save', 'chat-msg-action-cancel', 'chat-msg-action-copy',
            'chat-msg-action-edit', 'chat-msg-action-regenerate', 'chat-msg-action-delete',
            'chat-msg-role-user', 'chat-msg-role-assistant', 'chat-msg-role-system',
            // === Chat System Messages ===
            'chat-agent-max-iterations',
            'chat-compact-starting', 'chat-compact-done', 'chat-compact-failed', 'chat-compact-auto',
            'context-report-title', 'context-model', 'context-window', 'context-composition',
            'context-estimated', 'context-usage', 'context-actual-input', 'context-actual-output',
            'context-remaining', 'context-error',
            // === Chat Sidebar ===
            'chat-sidebar-new-session', 'chat-sidebar-search-placeholder',
            'chat-sidebar-group-date', 'chat-sidebar-group-soul', 'chat-sidebar-group-all',
            'chat-sidebar-group-pinned', 'chat-sidebar-group-today',
            'chat-sidebar-group-yesterday', 'chat-sidebar-group-this-week',
            'chat-sidebar-group-this-month', 'chat-sidebar-group-earlier',
            'chat-sidebar-no-results', 'chat-sidebar-empty',
            'chat-sidebar-messages-count',
            'chat-sidebar-action-export', 'chat-sidebar-action-rename',
            'chat-sidebar-action-pin', 'chat-sidebar-action-unpin',
            'chat-sidebar-action-delete', 'chat-sidebar-action-save',
            'chat-sidebar-action-cancel',
            // === Session Batch ===
            'session-batch-select', 'session-batch-cancel',
            'session-batch-select-all', 'session-batch-deselect-all',
            'session-batch-delete', 'session-batch-delete-confirm',
            'session-batch-delete-progress', 'session-batch-delete-success',
            'session-batch-delete-partial',
            // === Header ===
            'header-chat-history', 'header-history', 'header-new-session',
            'header-new', 'header-search', 'header-back', 'header-close',
            'header-export-chat', 'export-success', 'export-error', 'export-filename',
            // === Sidebar ===
            'sidebar-soul-label', 'sidebar-agent-label', 'sidebar-export-chat', 'sidebar-import-history',
            'sidebar-jump-placeholder', 'sidebar-jump-not-found',
            'sidebar-error-switch-soul', 'sidebar-error-export', 'sidebar-error-import',
            'menuitem-leadero-label',
            // === Settings ===
            'settings-title', 'settings-tab-ai', 'settings-tab-agents',
            'settings-tab-chat', 'settings-tab-about', 'settings-version',
            'settings-description', 'settings-description-text',
            'settings-actions', 'settings-open-prefs',
            'settings-feature-model-title', 'settings-feature-chat',
            'settings-feature-agent', 'settings-feature-translation',
            'settings-feature-vision', 'settings-feature-embedding',
            'settings-feature-image-gen', 'settings-feature-image-edit',
            'settings-feature-agent-desc', 'settings-feature-chat-desc',
            'settings-feature-translation-desc', 'settings-feature-vision-desc',
            'settings-feature-embedding-desc',
            'settings-feature-image-gen-desc', 'settings-feature-image-edit-desc',
            'settings-default', 'settings-default-hint', 'settings-ai-desc', 'settings-chat-title', 'settings-chat-streaming',
            'settings-chat-temperature', 'settings-chat-max-iterations',
            'settings-loading', 'settings-load-error', 'settings-load-error-agents', 'settings-load-error-prefs',
            'settings-save-error', 'settings-save-error-agent', 'settings-save-error-prefs',
            'settings-retry', 'settings-open-prefs-error',
            'settings-agents-title', 'settings-agents-desc',
            'settings-no-agents', 'settings-agents-default', 'settings-agents-set-default',
            'settings-agents-routes', 'settings-agents-tools',
            'settings-agents-style', 'settings-agents-no-style',
            'settings-agents-route-reader', 'settings-agents-route-collection',
            'settings-agents-route-chat', 'settings-agents-route-library',
            'settings-agents-route-command', 'settings-agents-route-channel',
            'settings-agents-route-command-keyword',
            'settings-soul-personality', 'settings-soul-values', 'settings-soul-constraints',
            // === Toolbar ===
            'toolbar-tools', 'toolbar-skills', 'toolbar-templates',
            'toolbar-agent-running', 'toolbar-default-category',
            'toolbar-agents', 'toolbar-agent-auto', 'toolbar-agent-auto-desc', 'toolbar-agent-default',
            // === Collapsible ===
            'markdown-expand-full',
            // === Code Block ===
            'codeblock-show-all', 'codeblock-collapse', 'codeblock-copied', 'codeblock-copy',
            // === Mermaid Toolbar ===
            'mermaid-btn-diagram', 'mermaid-btn-code', 'mermaid-btn-svg',
            'mermaid-btn-copy-code', 'mermaid-btn-copy-svg', 'mermaid-btn-download',
            'mermaid-tooltip-view-diagram', 'mermaid-tooltip-view-svg',
            'mermaid-tooltip-zoom-in', 'mermaid-tooltip-zoom-out', 'mermaid-tooltip-reset',
            'mermaid-tooltip-view-source', 'mermaid-tooltip-copy-source',
            'mermaid-tooltip-copy-svg', 'mermaid-tooltip-download-svg',
            // === Markdown ===
            'fallback-untitled', 'markdown-doi-prefix', 'markdown-progress',
            'markdown-error', 'markdown-unknown-error', 'markdown-copied',
            'markdown-mermaid-error', 'markdown-loading',
            // === Agent Run ===
            'btn-retry', 'btn-open', 'btn-save', 'btn-show-less',
            'btn-show-more', 'btn-show-more-results',
            // === Argument Display ===
            'arg-badge-items', 'arg-badge-more', 'arg-badge-fields',
            // === Tool Results ===
            'tool-result-no-output', 'tool-result-exit-code', 'tool-result-no-text',
            'tool-result-pages', 'tool-result-note', 'tool-result-item-id',
            'tool-result-loading-image', 'tool-result-image-not-found',
            // === Token Usage ===
            'token-usage-format',
            // === Agent Status ===
            'status-tokens',
            // === Live Progress ===
            'live-progress-done', 'live-progress-running',
            // === Research Progress ===
            'research-progress-title', 'research-phase-exploration',
            'research-phase-deep-dive', 'research-phase-outline',
            'research-phase-writing', 'research-phase-review',
            'research-keyword-graph', 'research-flow-graph', 'research-cancel',
            'research-phase-label', 'research-dimension-label', 'research-dimensions-title', 'research-sections-title',
            // === Research Cards ===
            'research-clarification-title', 'research-confirm-title',
            'research-refined-question', 'research-scope', 'research-constraints',
            'research-edit', 'research-start', 'research-usage',
            'research-submit-answers', 'research-skip-clarification',
            'research-start-new', 'research-resume-title', 'research-resume',
            'research-discard', 'research-bibliography', 'research-iteration',
            'research-status-executing', 'research-status-responding',
            // === Research Orchestrator i18n ===
            'research-collection-prefix', 'research-paused-resumable',
            'research-paused-can-resume', 'research-paused-quota',
            'research-paused-quota-detail', 'research-paused-generic',
            'research-paused-with-error', 'research-truncated-notice',
            'research-citation-invalid', 'research-citation-unverified',
            'research-citation-low-similarity', 'research-report-title',
            'research-draft-note', 'research-evidence-heading',
            'research-search-log', 'research-fallback-note',
            'research-graph-note-title', 'research-report-note-title',
            'research-generated-at', 'research-resume-queue',
            'research-phase-2-detail', 'research-phase-4-detail',
            'research-complete', 'research-paused-iteration',
            'research-academic-search',
            // === Search ===
            'search-back-to-chat', 'search-placeholder', 'search-recent', 'search-clear',
            'search-result-untitled', 'search-result-et-al',
            // === Scroll ===
            'btn-scroll-to-bottom',
            // === Action Suggestions ===
            'action-summarize', 'action-take-notes', 'action-explain',
            'action-explain-selection', 'action-improve-note', 'action-improve-note-prompt',
            // === Drag & Drop ===
            'drop-images', 'drop-pdf', 'drop-text', 'drop-zotero-items',
            'drop-files', 'drop-item-count',
            // === Approval Card ===
            'approval-card-block', 'approval-card-allow-once', 'approval-card-allow-session',
            // === Continuation Card ===
            'continuation-card-title', 'continuation-card-desc', 'continuation-card-continue', 'continuation-card-stop',
            // === Review Card ===
            'review-card-title', 'review-card-select-all', 'review-card-deselect-all',
            'review-card-import', 'review-card-save-note', 'review-card-cancel',
            'review-card-importing', 'review-card-import-failed',
            'review-card-import-summary', 'review-card-import-failed-items',
            // === Diff Preview ===
            'diff-accept', 'diff-reject',
            'diff-before', 'diff-after', 'diff-appended', 'diff-heading', 'diff-empty',
            'diff-chars-count', 'diff-chars-delta', 'diff-insert-position',
            'diff-new-annotation', 'diff-annotation-deleted', 'diff-annotations-deleted',
            'diff-annotation-updated', 'diff-no-changes',
            // === Note Edit ===
            'note-edit-btn', 'note-edit-instruction-placeholder', 'note-edit-generating',
            'note-edit-accept', 'note-edit-reject', 'note-edit-no-text',
            // === Note Versions ===
            'note-version-title', 'note-version-empty', 'note-version-restore',
            'note-version-restoring', 'note-version-restored', 'note-version-restore-failed',
            'note-version-source-ai', 'note-version-source-restore',
            'note-version-close', 'note-version-preview', 'note-version-loading',
            // === Citation ===
            'citation-not-found',
            // === Progress Bar ===
            'progress-working', 'progress-hide', 'progress-failed', 'progress-error-prefix',
            // === Undo ===
            'undo-toast-message', 'undo-action-label', 'undo-failed',
            // === Input Errors ===
            'chat-error-load-image', 'chat-error-file-too-large', 'chat-error-drop-items',
            // === Header ===
            'header-creating',
            // === Time (relative) ===
            'time-just-now', 'time-minutes-ago', 'time-hours-ago', 'time-days-ago',
            // === Home ===
            'homepage-tagline', 'homepage-tagline-reader',
            // === Setup Wizard ===
            'setup-wizard-header', 'setup-wizard-desc', 'setup-wizard-no-key',
            'setup-wizard-testing', 'setup-wizard-test-success', 'setup-wizard-test-failed',
            'setup-wizard-enter-key', 'setup-wizard-model',
            'setup-wizard-test', 'setup-wizard-save', 'setup-wizard-skip',
            'setup-wizard-progress', 'setup-wizard-step-provider',
            'setup-wizard-step-apikey', 'setup-wizard-step-model',
            'setup-wizard-save-failed', 'setup-wizard-test-unavailable',
            // === Slash Menu Commands ===
            'slash-research', 'slash-research-desc',
            'slash-find', 'slash-find-desc',
            'slash-import', 'slash-import-desc',
            'slash-find-pdf', 'slash-find-pdf-desc',
            'slash-bibtex', 'slash-bibtex-desc',
            'slash-summarize', 'slash-summarize-desc',
            'slash-translate', 'slash-translate-desc',
            'slash-help', 'slash-help-desc',
            'slash-clear', 'slash-clear-desc',
            'slash-undo', 'slash-undo-desc',
            'slash-new-thread', 'slash-new-thread-desc',
            'slash-export', 'slash-export-desc',
            // === Command Suggestions (empty state) ===
            'cmd-suggest-research', 'cmd-suggest-summarize',
            'cmd-suggest-translate', 'cmd-suggest-help',
            'cmd-slash-hint',
            // === Slash Menu Groups ===
            'slash-group-shortcuts', 'slash-group-commands', 'slash-group-other',
            // === Soul Names ===
            'soul-name-default', 'soul-name-academic', 'soul-name-creative',
            'soul-name-reader-copilot', 'soul-name-synthesis-agent', 'soul-name-digest-agent',
            'soul-name-user-memory', 'soul-name-peer-reviewer', 'soul-name-writing-coach',
            'soul-name-devils-advocate', 'soul-name-research-advisor', 'soul-name-rebuttal-strategist',
            'soul-name-lab-senior', 'soul-name-literature-scout', 'soul-name-grant-writer',
            'soul-name-methodology-consultant', 'soul-name-presentation-crafter',
            'soul-name-translation-bridge', 'soul-name-daily-companion', 'soul-name-organization-master',
            // === Tool Labels ===
            'tool-label-search-library', 'tool-label-missing-pdfs', 'tool-label-search-papers',
            'tool-label-web-search', 'tool-label-visit-page', 'tool-label-citation-chain',
            'tool-label-sort-relevance', 'tool-label-search-annotations',
            'tool-label-item-details', 'tool-label-get-notes', 'tool-label-get-annotations',
            'tool-label-pdf-text', 'tool-label-pdf-layout', 'tool-label-pdf-tables',
            'tool-label-pdf-body', 'tool-label-structure', 'tool-label-parse-pdf',
            'tool-label-images', 'tool-label-keywords', 'tool-label-references',
            'tool-label-create-note', 'tool-label-update-note', 'tool-label-delete-note',
            'tool-label-delete-item', 'tool-label-append-note', 'tool-label-import-article',
            'tool-label-attach-pdf', 'tool-label-download-pdf', 'tool-label-web-snapshot',
            'tool-label-update-field', 'tool-label-generate-image',
            'tool-label-edit-skill', 'tool-label-delete-skill',
            'tool-label-update-tags', 'tool-label-create-collection',
            'tool-label-add-collection', 'tool-label-get-collections',
            'tool-label-remove-collection', 'tool-label-move-collection',
            'tool-label-delete-collection',
            'tool-label-suggest-tags', 'tool-label-backlinks', 'tool-label-trends',
            'tool-label-recommend-papers', 'tool-label-summarize', 'tool-label-graph',
            'tool-label-fulltext-qa', 'tool-label-figures', 'tool-label-score',
            'tool-label-review', 'tool-label-gaps', 'tool-label-hypotheses',
            'tool-label-cross-qa', 'tool-label-compare', 'tool-label-cluster',
            'tool-label-synthesize',
            'tool-label-explain', 'tool-label-summarize-section', 'tool-label-clipboard',
            'tool-label-translate', 'tool-label-execute-code',
            'tool-label-export-notes', 'tool-label-export-docx',
            'tool-label-format-citation', 'tool-label-bibliography',
            'tool-label-duplicates', 'tool-label-merge-duplicates',
            'tool-label-retraction', 'tool-label-scan-retractions', 'tool-label-diagnose',
            'tool-label-update-profile', 'tool-label-extract-profile',
            'tool-label-remember', 'tool-label-get-memory', 'tool-label-search-memory',
            'tool-label-forget', 'tool-label-set-rule', 'tool-label-remove-rule',
            'tool-label-session-history',
            'tool-label-subscribe-rss', 'tool-label-rss-list', 'tool-label-rss-update',
            'tool-label-rss-items', 'tool-label-rss-discover',
          ];
          const pluralKeys = new Set([
            'time-minutes-ago', 'time-hours-ago', 'time-days-ago',
            'codeblock-show-all', 'arg-badge-items', 'arg-badge-more', 'arg-badge-fields',
            'btn-show-more-results', 'drop-item-count', 'status-tokens',
            'tool-result-pages',
          ]);
          const localeMap: Record<string, string> = {};
          for (const key of localeKeys) {
            try {
              localeMap[key] = pluralKeys.has(key)
                ? api.locale.getString(key, { count: 1 })
                : api.locale.getString(key);
            } catch { localeMap[key] = key; }
          }
          result = localeMap;
          break;
        }
        // Toast — forward to React iframe as a leadero-toast event
        case 'toast': {
          // Forward the toast notification into the iframe via CustomEvent
          if (this.iframeWin) {
            try {
              this.iframeWin.postMessage({ type: 'leadero-toast', payload }, '*');
            } catch {}
          }
          result = { success: true };
          break;
        }
        default: {
          this.sendResponse(id, { success: false, error: `Unknown method: ${method}` }, source);
          return;
        }
      }

      this.sendResponse(id, { success: true, data: result }, source);
    } catch (err: any) {
      this.sendResponse(id, { success: false, error: err.message }, source);
    }
  }

  /** Send a structured response back to the request source (iframe or transport) */
  private sendResponse(id: string, payload: any, source?: Window): void {
    const target = source || this.iframeWin;
    if (target) {
      target.postMessage({ type: 'leadero-res', id, payload }, '*');
    }
  }

  /** Initialize MathRenderer and DiagramRenderer for React bridge API (legacy) */
  private async initRenderers(win: Window): Promise<void> {
    try {
      // DiagramRenderer creates an off-screen iframe and loads mermaid into it.
      // Must be awaited — React may call renderDiagram() before init completes.
      await DiagramRenderer.getInstance().initialize(win.document);
      MathRenderer.getInstance().initialize();
    } catch (e) { Zotero.debug("[Leadero] ChatWindowBridge renderer init failed: " + e); }
  }

  updateSession(sessionId: string): void {
    this.sessionId = sessionId;
    this.sessionPersisted = true; // switching to an existing session
    PermissionManager.clearSessionCache();
    this.notify('progress',{ type: 'session_changed', sessionId });
  }

  /**
   * Ensure the current session exists in DB before writing messages.
   * Sessions created via openChat() are deferred — this persists them on first use.
   */
  private async ensureSessionPersisted(): Promise<void> {
    if (this.sessionPersisted) return;
    const api = (this.win as any).leaderoAPI;
    if (!api) return;
    await api.chat.createSession(this.soulId, this.pendingContext, this.sessionId);
    this.sessionPersisted = true;
    this.pendingContext = undefined;
  }

  /** Add a system message (used by hooks.ts for action results) */
  async addSystemMessage(content: string): Promise<void> {
    const api = (this.win as any).leaderoAPI;
    if (!api) return;
    await this.ensureSessionPersisted();
    await api.chat.addMessage(this.sessionId, this.soulId, 'system', content);
    this.notify('progress',{ type: 'user_message_added', sessionId: this.sessionId });
  }

  /** Clear messages in current session (used by shortcuts) */
  async clearMessages(): Promise<void> {
    this.notify('progress',{ type: 'clear_messages', sessionId: this.sessionId });
  }

  /** Export current session as markdown (used by shortcuts) */
  async exportSession(_format: string): Promise<string> {
    const api = (this.win as any).leaderoAPI;
    if (!api) return '';
    const msgs = await api.chat.getMessages(this.sessionId);
    return msgs.map((m: any) => `[${m.role}] ${m.content}`).join('\n\n');
  }

  /** Toggle sidebar (used by shortcuts) — React will handle internally */
  toggleSidebar(): void {
    this.notify('progress',{ type: 'toggle_sidebar', sessionId: this.sessionId });
  }

  /** Send a structured notification via BridgeTransport + iframe postMessage */
  private notify(channel: 'progress' | 'stream', event: any): void {
    // High-frequency research_progress events are throttled to prevent iframe
    // OOM from excessive postMessage + React re-renders.
    // Iteration events are sent immediately for real-time tool progress.
    // State-transition events (execution_start/end, error, approval, etc.)
    // are sent immediately to keep UI state consistent.
    const isThrottleable = channel === 'progress'
      && event.type === 'research_progress';

    if (isThrottleable) {
      this.pendingProgressEvent = event;
      if (!this.progressThrottleTimer) {
        this.progressThrottleTimer = setTimeout(() => {
          this.progressThrottleTimer = null;
          const ev = this.pendingProgressEvent;
          this.pendingProgressEvent = null;
          if (ev) this.sendNotification(channel, ev);
        }, 200);
      }
      return;
    }

    // Stream content_delta events are batched at 30ms intervals to reduce
    // postMessage overhead while maintaining smooth visual updates.
    // stream_end and tool_call_delta are sent immediately.
    if (channel === 'stream' && event.type === 'content_delta' && event.token) {
      this.streamTokenBuffer += event.token;
      if (!this.streamThrottleTimer) {
        this.streamThrottleTimer = setTimeout(() => {
          this.streamThrottleTimer = null;
          const buffered = this.streamTokenBuffer;
          this.streamTokenBuffer = '';
          if (buffered) {
            this.sendNotification('stream', { type: 'content_delta', token: buffered });
          }
        }, 30);
      }
      return;
    }

    this.sendNotification(channel, event);
  }

  private sendNotification(channel: 'progress' | 'stream', event: any): void {
    // Use transport for sidebar / legacy React subscribers
    this.transport?.notify(channel, event);
    // Forward to iframe via postMessage
    if (this.iframeWin) {
      try {
        this.iframeWin.postMessage({ type: 'leadero-notify', event: channel, payload: event }, '*');
      } catch { /* iframe may be destroyed */ }
    }
  }
}
