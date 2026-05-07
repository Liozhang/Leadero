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
 */

import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';
import chatHistoryStore from '../../core/memory/ChatHistoryStore';
import AgentEngine from '../../core/agent/AgentEngine';
import contextBuilder from '../../core/agent/ContextBuilder';
import tokenBudgetEstimator from '../../core/agent/TokenBudgetEstimator';
import costTracker from '../../core/ai/CostTracker';
import AIProviderRegistry from '../../core/ai/AIProviderRegistry';
import undoStore from '../../core/agent/UndoStore';
import PermissionManager from '../../core/security/PermissionManager';
import { setPrefDynamic } from '../../utils/prefs';
import type { ChatMessage } from '../../types/chat';
import { MathRenderer } from '../../core/utils/MathRenderer';
import { DiagramRenderer } from '../../core/utils/DiagramRenderer';
import { BridgeTransport } from '../../bridge/BridgeTransport';
import { restoreUndefined } from '../../bridge/PostMessageBridge';

export class ChatWindowBridge {
  private win: Window | null = null;
  private iframeWin: Window | null = null;
  private sessionId: string;
  private soulId: string;
  private destroyCallbacks: Array<() => void> = [];
  private transport: BridgeTransport | null = null;
  private pendingApprovals = new Map<string, { resolve: (decision: string) => void }>();
  private pendingContinuations = new Map<string, { resolve: (shouldContinue: boolean) => void }>();
  private activeResearchSessionId: string | null = null;
  /** Throttle state for high-frequency progress events (iteration, research_progress) */
  private progressThrottleTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingProgressEvent: any = null;
  /** Whether the session has been persisted to DB. */
  private sessionPersisted = false;
  /** Context to pass when session is lazily created in DB. */
  private pendingContext?: Record<string, any>;

  async initialize(win: Window, sessionId: string, soulId: string, iframeWindow?: Window, context?: Record<string, any>, sessionExists?: boolean): Promise<void> {
    this.win = win;
    this.sessionId = sessionId;
    this.soulId = soulId;
    this.iframeWin = iframeWindow || null;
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
        this.handleRequest(null, data.event, payload).catch(() => {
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

      const onSelect = () => {
        try {
          const selected = (Zotero as any).getSelectedItems();
          if (!selected?.length) return;
          const items = selected.map((item: any) => ({
            id: item.id,
            title: item.getDisplayTitle(),
            itemType: item.itemType,
          }));
          this.notify('progress', {
            type: 'zotero_selection_changed',
            sessionId: this.sessionId,
            items,
          });
        } catch {}
      };

      itemsView.onSelect.addListener(onSelect);
      this.destroyCallbacks.push(() => {
        try { itemsView.onSelect.removeListener(onSelect); } catch {}
      });
    } catch {}
  }

  destroy(): void {
    if (this.progressThrottleTimer) {
      clearTimeout(this.progressThrottleTimer);
      this.progressThrottleTimer = null;
    }
    this.pendingProgressEvent = null;

    if (this.win) {
      delete (this.win as any).leaderoAPI;
      delete (this.win as any).__bridgeTransport;
    }

    // Resolve any pending approvals with 'block' to unblock agent
    for (const [, { resolve }] of this.pendingApprovals) {
      resolve('block');
    }
    this.pendingApprovals.clear();
    // Resolve any pending continuations with false
    for (const [, { resolve }] of this.pendingContinuations) {
      resolve(false);
    }
    this.pendingContinuations.clear();

    this.transport?.destroy();
    this.transport = null;

    for (const cb of this.destroyCallbacks) {
      cb();
    }
    this.destroyCallbacks = [];
    this.win = null;
  }

  /** Single source of truth for action handler routing */
  private readonly actionHandlers: Record<string, (p: any) => Promise<void> | void> = {
    sendMessage: (p) => this.handleSendMessage(p),
    loadSession: (p) => this.handleLoadSession(p),
    deleteSession: (p) => this.handleDeleteSession(p),
    switchSoul: (p) => this.handleSwitchSoul(p),
    updateTitle: (p) => this.handleUpdateTitle(p),
    cancelExecution: (_p) => this.handleCancelExecution(),
    approval: (p) => this.handleApproval(p),
    continuation: (p) => this.handleContinuation(p),
    exportChat: (p) => this.handleExportChat(p),
    editMessage: (p) => this.handleEditMessage(p),
    regenerateMessage: (p) => this.handleRegenerateMessage(p),
    saveAsNote: (p) => this.handleSaveAsNote(p),
    attachItems: (p) => this.handleAttachItems(p),
    researchStart: (p) => this.handleResearchStart(p),
    researchCancel: (_p) => this.handleResearchCancel(),
    research: (p) => this.handleResearchAction(p),
    importArticles: (p) => this.handleImportArticles(p),
    cancelReview: (_p) => this.handleCancelReview(),
    resumeResearch: (p) => this.handleResumeResearch(p),
    deleteResearchSession: (p) => this.handleDeleteResearchSession(p),
    executeUndo: (p) => this.handleExecuteUndo(p),
  };

  /** Register all request handlers on the transport */
  private registerHandlers(): void {
    for (const [method, handler] of Object.entries(this.actionHandlers)) {
      this.transport.on(method, handler);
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
        // locale.*
        case 'locale.getAll': {
          // Return all locale strings used in React UI
          const localeKeys = [
            // === Chat Input ===
            'chat-input-placeholder', 'chat-input-placeholder-reader', 'chat-input-attach-file',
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
            'chat-tool-args', 'chat-tool-result',
            'chat-font-decrease', 'chat-font-increase',
            'chat-error-clear-messages', 'chat-error-create-session',
            'chat-error-edit-message', 'chat-error-save-note', 'chat-error-delete-session',
            // === Chat Actions ===
            'chat-action-copy-markdown', 'chat-action-view-source',
            'chat-action-regenerate', 'chat-action-save-as-note',
            'chat-action-edit', 'chat-action-stop', 'chat-action-send', 'chat-action-quote',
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
            'chat-sidebar-action-cancel', 'chat-sidebar-save',
            // === Header ===
            'header-chat-history', 'header-history', 'header-new-session',
            'header-new', 'header-search', 'header-back', 'header-close',
            'header-agent-mode', 'header-chat-mode',
            // === Sidebar ===
            'sidebar-soul-label', 'sidebar-export-chat', 'sidebar-import-history',
            'sidebar-jump-placeholder', 'menuitem-leadero-label',
            // === Settings ===
            'settings-title', 'settings-tab-ai', 'settings-tab-soul',
            'settings-tab-chat', 'settings-tab-about', 'settings-version',
            'settings-description', 'settings-description-text',
            'settings-actions', 'settings-open-prefs',
            'settings-feature-model-title', 'settings-feature-chat',
            'settings-feature-agent', 'settings-feature-translation',
            'settings-feature-metadata', 'settings-feature-vision',
            'settings-default', 'settings-chat-title', 'settings-chat-streaming',
            'settings-chat-temperature', 'settings-chat-max-iterations',
            'settings-no-souls', 'settings-select-soul', 'settings-soul-details',
            'settings-soul-personality', 'settings-soul-values', 'settings-soul-constraints',
            // === Toolbar ===
            'toolbar-tools', 'toolbar-skills', 'toolbar-templates',
            'toolbar-agent-running', 'toolbar-default-category',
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
            'btn-show-more-results',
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
            'research-phase-label', 'research-dimension-label',
            // === Research Cards ===
            'research-clarification-title', 'research-confirm-title',
            'research-refined-question', 'research-scope', 'research-constraints',
            'research-edit', 'research-start', 'research-usage',
            'research-submit-answers', 'research-skip-clarification',
            'research-start-new', 'research-resume-title', 'research-resume',
            'research-discard', 'research-bibliography', 'research-iteration',
            'research-status-executing', 'research-status-responding',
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
            'review-card-importing',
            // === Diff Preview ===
            'diff-accept', 'diff-reject',
            // === Note Edit ===
            'note-edit-btn', 'note-edit-instruction-placeholder', 'note-edit-generating',
            'note-edit-accept', 'note-edit-reject', 'note-edit-no-text',
            // === Citation ===
            'citation-not-found',
            // === Progress Bar ===
            'progress-working', 'progress-hide', 'progress-failed', 'progress-error-prefix',
            // === Undo ===
            'undo-toast-message', 'undo-action-label',
            // === Time (relative) ===
            'time-just-now', 'time-minutes-ago', 'time-hours-ago', 'time-days-ago',
            // === Home ===
            'homepage-tagline',
            // === Setup Wizard ===
            'setup-wizard-header', 'setup-wizard-desc', 'setup-wizard-no-key',
            'setup-wizard-testing', 'setup-wizard-test-success', 'setup-wizard-test-failed',
            'setup-wizard-enter-key', 'setup-wizard-model',
            'setup-wizard-test', 'setup-wizard-save', 'setup-wizard-skip',
            // === Slash Menu Commands ===
            'slash-summarize', 'slash-summarize-desc',
            'slash-notes', 'slash-notes-desc',
            'slash-explain', 'slash-explain-desc',
            'slash-translate', 'slash-translate-desc',
            'slash-cite', 'slash-cite-desc',
            'slash-compare', 'slash-compare-desc',
            'slash-outline', 'slash-outline-desc',
            'slash-qa', 'slash-qa-desc',
            'slash-score', 'slash-score-desc',
            'slash-trends', 'slash-trends-desc',
            'slash-graph', 'slash-graph-desc',
            'slash-review', 'slash-review-desc',
            'slash-gaps', 'slash-gaps-desc',
            'slash-search', 'slash-search-desc',
            'slash-find', 'slash-find-desc',
            'slash-import', 'slash-import-desc',
            'slash-find-pdf', 'slash-find-pdf-desc',
            'slash-bibtex', 'slash-bibtex-desc',
            'slash-bibliography', 'slash-bibliography-desc',
            'slash-citation', 'slash-citation-desc',
            'slash-docx', 'slash-docx-desc',
            'slash-tags', 'slash-tags-desc',
            'slash-tasks', 'slash-tasks-desc',
            'slash-note', 'slash-note-desc',
            'slash-memory', 'slash-memory-desc',
            'slash-feeds', 'slash-feeds-desc',
            'slash-rules', 'slash-rules-desc',
            'slash-research', 'slash-research-desc',
            'slash-help', 'slash-help-desc',
            'slash-clear', 'slash-clear-desc',
            'slash-new-thread', 'slash-new-thread-desc',
            'slash-export', 'slash-export-desc',
            // === Slash Menu Groups ===
            'slash-group-actions', 'slash-group-analysis', 'slash-group-search',
            'slash-group-export', 'slash-group-management', 'slash-group-research',
            'slash-group-commands', 'slash-group-other',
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
    } catch {}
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

  // --- Event Handlers -- delegate to backend modules ---

  private handleSendMessage = async (payload: any): Promise<void> => {
    const { content, sessionId, attachments, options, mode, customInstructions } = payload;
    const api = (this.win as any).leaderoAPI;
    if (!api) return;

    const sid = sessionId || this.sessionId;

    try {
      // If React switched to a different session, sync bridge state
      if (sid !== this.sessionId) {
        this.sessionId = sid;
        // Check if this session already exists in DB
        const session = await api.session.getSession(sid).catch((): null => null);
        this.sessionPersisted = !!session;
      }

      // Persist session to DB on first message
      await this.ensureSessionPersisted();

      // Save user message with attachment metadata
      await api.chat.addMessage(sid, this.soulId, 'user', content, {
        attachments: attachments?.length ? attachments : undefined,
      });
      this.notify('progress',{ type: 'user_message_added', sessionId: sid });

      // Signal execution start
      this.notify('progress',{ type: 'execution_start', sessionId: sid });

      // Load conversation history for context
      const history: ChatMessage[] = await api.chat.getMessages(sid);

      // --- Attachment parsing ---
      let enrichedContent = content;
      const agentImages: Array<{ type: 'image_url'; dataUrl: string }> = [];

      if (attachments?.length) {
        // 1. Images → AgentInput.images
        const imageAtts = attachments.filter((a: any) => a.type === 'image');
        if (imageAtts.length > 0) {
          agentImages.push(...imageAtts.map((a: any) => ({ type: 'image_url' as const, dataUrl: a.content })));
        }

        // 2. Zotero items → extract metadata and append to content
        const itemAtts = attachments.filter((a: any) => a.type === 'zotero-item');
        if (itemAtts.length > 0) {
          const itemParts: string[] = [];
          for (const att of itemAtts) {
            try {
              const item = await Zotero.Items.getAsync(parseInt(att.content));
              if (item) {
                const title = item.getField('title') || '';
                const authors = item.getField('firstCreator') || '';
                const year = item.getField('year') || item.getField('date') || '';
                const abstractNote = item.getField('abstractNote') || '';
                const doi = item.getField('DOI') || '';
                const itemType = item.itemType || '';
                const abstract = abstractNote.length > 800 ? abstractNote.slice(0, 800) + '...' : abstractNote;
                itemParts.push(
                  `---\nAttached Item: ${title}\n` +
                  `Type: ${itemType}\n` +
                  `Authors: ${authors}\n` +
                  `Year: ${year}\n` +
                  `DOI: ${doi || 'N/A'}\n` +
                  `Abstract: ${abstract || 'N/A'}\n---`
                );
              }
            } catch { /* item not found */ }
          }
          if (itemParts.length > 0) {
            enrichedContent += '\n\n' + itemParts.join('\n\n');
          }
        }

        // 3. PDF/files → hint text
        const fileAtts = attachments.filter((a: any) => a.type !== 'image' && a.type !== 'zotero-item');
        if (fileAtts.length > 0) {
          const fileNames = fileAtts.map((a: any) => a.name || a.content).filter(Boolean);
          if (fileNames.length > 0) {
            enrichedContent += '\n\n[Attached files: ' + fileNames.join(', ') + ']';
          }
        }
      }

      // Execute agent with iteration + stream callbacks
      const result = await api.agent.execute({
        message: enrichedContent,
        soulId: this.soulId,
        mode: mode || 'agent',
        conversationHistory: history
          .filter((m: ChatMessage) => m.role === 'user' || m.role === 'assistant')
          .map((m: ChatMessage) => ({ role: m.role, content: m.content })),
        customInstructions: customInstructions || '',
        context: { sessionId: sid },
        ...(agentImages.length > 0 ? { images: agentImages } : {}),
        onToolApproval: async (toolId: string, argsSummary: string) => {
          return this.requestApproval(toolId, argsSummary, sid);
        },
        onContinuation: async (iterations: number) => {
          return this.requestContinuation(iterations, sid);
        },
        onIteration: (iteration: number, info: any) => {
          this.notify('progress',{
            type: 'iteration',
            sessionId: sid,
            iteration,
            info,
          });
        },
        onStream: (event: any) => {
          this.notify('stream',event);
        },

      });

      // Build timeline metadata from actions + thinking steps
      const timeline = this.buildTimeline(result.actions ?? [], result.thinkingSteps ?? []);

      // Save assistant message with timeline
      if (result.content) {
        await api.chat.addMessage(sid, this.soulId, 'assistant', result.content, {
          model: result.modelId || undefined,
          tokens: result.usage ? {
            prompt: result.usage.promptTokens,
            completion: result.usage.completionTokens,
            total: result.usage.totalTokens,
          } : undefined,
          timeline,
        });
      }

      // Auto-generate session title (fire-and-forget)
      chatHistoryStore.generateSessionTitle(sid).then((title) => {
        if (title) {
          this.notify('progress', {
            type: 'session_title_updated',
            sessionId: sid,
            title,
          });
        }
      });

      // Signal execution end
      this.notify('progress',{ type: 'execution_end', sessionId: sid });

    } catch (err: any) {
      // Don't show error for user cancellation
      if (err?.message?.includes('abort') || err?.message?.includes('cancel')) {
        this.notify('progress',{ type: 'execution_end', sessionId: sid });
        return;
      }
      await api.chat.addMessage(sid, this.soulId, 'error', `Error: ${err.message}`);
      this.notify('progress',{ type: 'error', sessionId: sid, error: err.message });
    }
  };

  /** Build interleaved timeline from actions and thinking steps */
  private buildTimeline(actions: any[], thinkingSteps: string[]): any[] {
    const timeline: any[] = [];

    const actionsByIter = new Map<number, any[]>();
    for (const a of actions) {
      const iter = a.iteration ?? 1;
      if (!actionsByIter.has(iter)) actionsByIter.set(iter, []);
      actionsByIter.get(iter)!.push(a);
    }

    const sortedIters = [...actionsByIter.keys()].sort((a, b) => a - b);
    for (let i = 0; i < sortedIters.length; i++) {
      if (i < thinkingSteps.length) {
        timeline.push({ type: 'thinking', content: thinkingSteps[i] });
      }
      for (const a of actionsByIter.get(sortedIters[i])!) {
        timeline.push({
          type: 'tool',
          id: a.toolCallId,
          name: a.toolName,
          arguments: a.arguments,
          result: a.result,
          success: a.success,
          _preState: a._preState,
        });
      }
    }
    for (let i = sortedIters.length; i < thinkingSteps.length; i++) {
      timeline.push({ type: 'thinking', content: thinkingSteps[i] });
    }

    return timeline;
  }

  private handleLoadSession = async (payload: any): Promise<void> => {
    const { sessionId } = payload;
    // Cancel any in-flight execution before switching session
    const state = AgentEngine.getState();
    if (state.status !== 'idle') {
      AgentEngine.cancelStream();
    }
    this.updateSession(sessionId);
  };

  private handleDeleteSession = async (payload: any): Promise<void> => {
    const { sessionId } = payload;
    const api = (this.win as any).leaderoAPI;
    if (!api) return;

    await api.chat.deleteSession(sessionId);
  };

  private handleSwitchSoul = async (payload: any): Promise<void> => {
    const { soulId } = payload;
    const SoulManager = (await import('../../core/soul/SoulManager')).default;
    await SoulManager.initialize();
    SoulManager.switchSoul(soulId);
  };

  private handleUpdateTitle = async (payload: any): Promise<void> => {
    const { sessionId, title } = payload;
    const api = (this.win as any).leaderoAPI;
    if (!api) return;

    await api.chat.updateSessionTitle(sessionId, title);
  };

  private handleCancelExecution = (): void => {
    AgentEngine.cancelStream();
    // Resolve pending approvals so the agent doesn't stay blocked waiting
    for (const [, { resolve }] of this.pendingApprovals) {
      resolve('block');
    }
    this.pendingApprovals.clear();
    // Resolve pending continuations so the agent doesn't stay blocked
    for (const [, { resolve }] of this.pendingContinuations) {
      resolve(false);
    }
    this.pendingContinuations.clear();
    // Immediately notify frontend to hide approval/continuation cards
    this.notify('progress', { type: 'approval_resolved', sessionId: this.sessionId });
    this.notify('progress', { type: 'continuation_resolved', sessionId: this.sessionId });
    // Safety net: if execution doesn't end naturally within 3s, force-reset UI.
    // This handles cases where provider.abort() doesn't work or tool execution
    // ignores the cancel token. Use research_paused during active research so
    // the user can resume later.
    setTimeout(() => {
      const state = AgentEngine.getState();
      if (state.status !== 'idle') {
        if (this.activeResearchSessionId) {
          const rsid = this.activeResearchSessionId;
          this.activeResearchSessionId = null;
          this.notify('progress', {
            type: 'research_paused',
            sessionId: this.sessionId,
            info: { sessionId: rsid },
          });
        } else {
          this.notify('progress', {
            type: 'execution_end',
            sessionId: this.sessionId,
          });
        }
      }
    }, 3000);
  };

  /** Request tool approval from the user via frontend UI */
  private requestApproval(toolId: string, argsSummary: string, sid: string): Promise<string> {
    const approvalId = `approval-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    return new Promise<string>((resolve) => {
      this.pendingApprovals.set(approvalId, { resolve });

      this.notify('progress',{
        type: 'approval_request',
        sessionId: sid,
        approvalId,
        skillId: toolId,
        argsSummary,
      });
    });
  }

  private handleApproval = async (payload: any): Promise<void> => {
    const { approvalId, decision } = payload;
    const pending = this.pendingApprovals.get(approvalId);
    if (pending) {
      this.pendingApprovals.delete(approvalId);
      pending.resolve(decision || 'allow_once');
    }
    // Always notify frontend to reset executionState from 'approving' back to 'thinking'.
    // The ApprovalCard component hides its own UI via setApprovalState, but
    // executionStateAtom is only reset by the approval_resolved event handler.
    this.notify('progress', { type: 'approval_resolved', sessionId: this.sessionId });
  };

  /** Request continuation prompt from user when iteration limit reached */
  private requestContinuation(iterations: number, sid: string): Promise<boolean> {
    const continuationId = `cont-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    return new Promise<boolean>((resolve) => {
      this.pendingContinuations.set(continuationId, { resolve });

      this.notify('progress', {
        type: 'continuation_request',
        sessionId: sid,
        continuationId,
        iterations,
      });
    });
  }

  private handleContinuation = async (payload: any): Promise<void> => {
    const { continuationId, shouldContinue } = payload;
    const pending = this.pendingContinuations.get(continuationId);
    if (pending) {
      this.pendingContinuations.delete(continuationId);
      pending.resolve(!!shouldContinue);
    } else {
      this.notify('progress', { type: 'continuation_resolved', sessionId: this.sessionId });
    }
  };

  private handleExportChat = async (payload: any): Promise<void> => {
    const { sessionId, format } = payload;
    const api = (this.win as any).leaderoAPI;
    if (!api) return;

    try {
      const sid = sessionId || this.sessionId;
      const msgs: ChatMessage[] = await api.chat.getMessages(sid);
      const md = msgs.map((m: ChatMessage) => `[${m.role}] ${m.content}`).join('\n\n');

      // Copy to clipboard via Zotero
      try {
        (Zotero as any).Utilities?.copyToClipboard?.(md);
      } catch {}
      this.addSystemMessage('Chat exported to clipboard');
    } catch (err: any) {
      this.notify('progress',{
        type: 'error',
        sessionId: this.sessionId,
        info: { message: `Export failed: ${err.message}` },
      });
    }
  };

  private handleEditMessage = async (payload: any): Promise<void> => {
    const { messageId, newContent } = payload;
    const api = (this.win as any).leaderoAPI;
    if (!api) return;

    try {
      await api.chat.updateMessage(messageId, newContent);
      this.notify('progress',{ type: 'messages_updated', sessionId: this.sessionId });
    } catch (err: any) {
      this.notify('progress',{
        type: 'error',
        sessionId: this.sessionId,
        info: { message: `Edit failed: ${err.message}` },
      });
    }
  };

  private handleRegenerateMessage = async (payload: any): Promise<void> => {
    const { messageId, sessionId: sid } = payload;
    const api = (this.win as any).leaderoAPI;
    if (!api) return;

    // Sync sessionId if React switched sessions
    if (sid && sid !== this.sessionId) {
      this.sessionId = sid;
    }

    try {
      const msgs = await api.chat.getMessages(this.sessionId);
      const targetIdx = msgs.findIndex((m: any) => m.id === messageId);
      if (targetIdx < 0) return;

      // Find the preceding user message
      let userContent = '';
      for (let i = targetIdx - 1; i >= 0; i--) {
        if (msgs[i].role === 'user') {
          userContent = msgs[i].content;
          break;
        }
      }
      if (!userContent) return;

      // Re-send the user message to trigger regeneration
      this.notify('progress',{ type: 'execution_start', sessionId: this.sessionId });

      const history = msgs
        .slice(0, targetIdx)
        .filter((m: any) => m.role === 'user' || m.role === 'assistant')
        .map((m: any) => ({ role: m.role, content: m.content }));

      const result = await api.agent.execute({
        message: userContent,
        soulId: this.soulId,
        mode: 'agent',
        conversationHistory: history,
        customInstructions: '',
        context: { sessionId: this.sessionId },
        onToolApproval: async (toolId: string, argsSummary: string) => {
          return this.requestApproval(toolId, argsSummary, this.sessionId);
        },
        onContinuation: async (iterations: number) => {
          return this.requestContinuation(iterations, this.sessionId);
        },
        onIteration: (iteration: number, info: any) => {
          this.notify('progress',{ type: 'iteration', sessionId: this.sessionId, iteration, info });
        },
        onStream: (event: any) => {
          this.notify('stream',event);
        },

      });

      const timeline = this.buildTimeline(result.actions ?? [], result.thinkingSteps ?? []);
      if (result.content) {
        await api.chat.addMessage(this.sessionId, this.soulId, 'assistant', result.content, {
          model: result.modelId || undefined,
          tokens: result.usage ? {
            prompt: result.usage.promptTokens,
            completion: result.usage.completionTokens,
            total: result.usage.totalTokens,
          } : undefined,
          timeline,
        });
      }

      this.notify('progress',{ type: 'execution_end', sessionId: this.sessionId });
    } catch (err: any) {
      if (err?.message?.includes('abort') || err?.message?.includes('cancel')) {
        this.notify('progress',{ type: 'execution_end', sessionId: this.sessionId });
        return;
      }
      this.notify('progress',{
        type: 'error',
        sessionId: this.sessionId,
        error: err.message,
      });
    }
  };

  private handleSaveAsNote = async (payload: any): Promise<void> => {
    const { messageId } = payload;
    const api = (this.win as any).leaderoAPI;
    if (!api) return;

    try {
      const msgs = await api.chat.getMessages(this.sessionId);
      const msg = msgs.find((m: any) => m.id === messageId);
      if (!msg || msg.role !== 'assistant') return;

      await api.zotero.saveNote(msg.content);
      await this.addSystemMessage(`Saved as Zotero note`);
    } catch (err: any) {
      this.notify('progress',{
        type: 'error',
        sessionId: this.sessionId,
        info: { message: `Save as note failed: ${err.message}` },
      });
    }
  };

  private handleAttachItems = (_payload: any): void => {
    // Trigger Zotero item selection — React will listen for leadero:itemsAttached
    try {
      const items = (Zotero as any).getSelectedItems();
      if (this.win && items.length > 0) {
        const itemData = items.map((item: any) => ({
          id: item.id,
          title: item.getDisplayTitle(),
          itemType: item.itemType,
        }));
        const evt = new (this.win as any).CustomEvent('leadero:itemsAttached', {
          detail: { items: itemData },
        });
        this.win.dispatchEvent(evt);
      }
    } catch {}
  };

  private handleResearchStart = async (payload: any): Promise<void> => {
    const { config, sessionId: sid } = payload;
    const api = (this.win as any).leaderoAPI;
    if (!api) return;

    // Sync sessionId if React switched to a different session (same pattern as handleSendMessage)
    if (sid && sid !== this.sessionId) {
      this.sessionId = sid;
    }

    try {
      this.notify('progress',{ type: 'execution_start', sessionId: this.sessionId });

      const result = await api.research.start(config, (event: any) => {
        // Capture sessionId from orchestrator's first progress event
        // so handleResearchCancel can emit research_paused correctly
        if (event?.sessionId && !this.activeResearchSessionId) {
          this.activeResearchSessionId = event.sessionId;
        }
        this.notify('progress',{
          type: 'research_progress',
          sessionId: this.sessionId,
          info: event,
        });
      });

      // Ensure sessionId is captured even if no progress event contained it
      if (result?.sessionId && !this.activeResearchSessionId) {
        this.activeResearchSessionId = result.sessionId;
      }

      // Paused due to iteration limit (truncated) — emit research_paused, not execution_end
      if (result?.paused) {
        const rsid = result.sessionId;
        this.activeResearchSessionId = null;
        this.notify('progress',{
          type: 'research_paused',
          sessionId: this.sessionId,
          info: { sessionId: rsid },
        });
        return;
      }

      // Save research report as assistant chat message
      if (result?.report?.fullContent) {
        const summary = result.report.summary || result.report.fullContent.slice(0, 500) + '...';
        await api.chat.addMessage(this.sessionId, this.soulId, 'assistant', summary);
      }
      if (result?.phaseStateLost) {
        await this.addSystemMessage('研究状态丢失，请重新开始。');
      }

      this.activeResearchSessionId = null;
      this.notify('progress',{ type: 'execution_end', sessionId: this.sessionId });
    } catch (err: any) {
      if (err?.message?.includes('abort') || err?.message?.includes('cancel')) {
        // Cancelled — send research_paused if we have a sessionId, otherwise execution_end
        if (this.activeResearchSessionId) {
          const rsid = this.activeResearchSessionId;
          this.activeResearchSessionId = null;
          this.notify('progress',{
            type: 'research_paused',
            sessionId: this.sessionId,
            info: { sessionId: rsid },
          });
        } else {
          this.activeResearchSessionId = null;
          this.notify('progress',{ type: 'execution_end', sessionId: this.sessionId });
        }
        return;
      }
      // Non-cancel error: emit research_paused so UI shows ResumeCard
      if (this.activeResearchSessionId) {
        this.notify('progress',{
          type: 'research_paused',
          sessionId: this.sessionId,
          info: { sessionId: this.activeResearchSessionId },
        });
      } else {
        this.notify('progress',{
          type: 'error',
          sessionId: this.sessionId,
          error: err.message,
        });
      }
      this.activeResearchSessionId = null;
    }
  };

  private handleResearchCancel = (): void => {
    const api = (this.win as any).leaderoAPI;
    if (!api) return;
    api.research.cancel();
    // research_paused is emitted by the orchestrator's catch block (cancelled error),
    // so we don't send it here to avoid duplicates.
    this.activeResearchSessionId = null;
  };

  /** Echo research actions (edit/answer/skip) back to React for state management */
  private handleResearchAction = (payload: any): void => {
    this.notify('progress',{
      type: 'research_action',
      sessionId: this.sessionId,
      info: payload,
    });
  };

  /** Import selected articles into Zotero as journalArticle items */
  private handleImportArticles = async (payload: any): Promise<void> => {
    const { articles } = payload;
    if (!Array.isArray(articles) || articles.length === 0) return;

    try {
      let imported = 0;
      for (const article of articles) {
        try {
          const item = new (Zotero as any).Item('journalArticle');
          if (article.title) item.setField('title', article.title);
          if (article.authors) {
            const creators = article.authors.split(/[,;]/).map((name: string) => {
              const parts = name.trim().split(/\s+/);
              const lastName = parts.pop() || name.trim();
              const firstName = parts.join(' ');
              return {
                firstName,
                lastName,
                creatorTypeID: (Zotero as any).CreatorTypes.getID('author'),
              };
            });
            item.setCreators(creators);
          }
          if (article.year) item.setField('date', article.year);
          if (article.doi) item.setField('DOI', article.doi);
          if (article.abstract) item.setField('abstractNote', article.abstract);
          if (article.url) item.setField('url', article.url);
          await item.saveTx();
          imported++;
        } catch {
          // Skip individual failures, continue with next
        }
      }
      if (imported > 0) {
        await this.addSystemMessage(`Imported ${imported} article(s) to Zotero.`);
      }
    } catch (err: any) {
      this.notify('progress',{
        type: 'error',
        sessionId: this.sessionId,
        error: `Import failed: ${err.message}`,
      });
    }
  };

  /** Echo cancel review action back to React to hide ReviewCard */
  private handleCancelReview = (): void => {
    this.notify('progress',{
      type: 'cancel_review',
      sessionId: this.sessionId,
    });
  };

  /** Resume a paused research session */
  private handleResumeResearch = async (payload: any): Promise<void> => {
    const { sessionId: researchSessionId, chatSessionId } = payload;
    const api = (this.win as any).leaderoAPI;
    if (!api) return;

    // Sync chat sessionId if React switched sessions
    if (chatSessionId && chatSessionId !== this.sessionId) {
      this.sessionId = chatSessionId;
    }

    try {
      this.notify('progress',{ type: 'execution_start', sessionId: this.sessionId });
      this.activeResearchSessionId = researchSessionId;

      const result = await api.research.resume(researchSessionId, (event: any) => {
        this.notify('progress',{
          type: 'research_progress',
          sessionId: this.sessionId,
          info: event,
        });
      });

      // Save research report as assistant chat message
      if (result?.report?.fullContent) {
        const summary = result.report.summary || result.report.fullContent.slice(0, 500) + '...';
        await api.chat.addMessage(this.sessionId, this.soulId, 'assistant', summary);
      }
      if (result?.phaseStateLost) {
        await this.addSystemMessage('研究状态丢失，请重新开始。');
      }

      this.activeResearchSessionId = null;
      this.notify('progress',{ type: 'execution_end', sessionId: this.sessionId });
    } catch (err: any) {
      if (err?.message?.includes('abort') || err?.message?.includes('cancel')) {
        this.activeResearchSessionId = null;
        // Preserve research state for resume — use research_paused, not execution_end
        this.notify('progress',{
          type: 'research_paused',
          sessionId: this.sessionId,
          info: { sessionId: researchSessionId },
        });
        return;
      }
      // Resume error: emit research_paused so UI shows ResumeCard
      this.notify('progress',{
        type: 'research_paused',
        sessionId: this.sessionId,
        info: { sessionId: researchSessionId },
      });
      this.activeResearchSessionId = null;
    }
  };

  private handleDeleteResearchSession = async (payload: any): Promise<void> => {
    const { sessionId } = payload;
    const api = (this.win as any).leaderoAPI;
    if (!api?.research?.deleteSession) return;
    await api.research.deleteSession(sessionId);
  };

  /** Execute the most recent undo entry for the current session */
  private handleExecuteUndo = async (payload: any): Promise<void> => {
    const { sessionId: sid } = payload || {};
    // Sync sessionId if React switched sessions
    if (sid && sid !== this.sessionId) {
      this.sessionId = sid;
    }
    const entry = undoStore.pop(this.sessionId);
    if (!entry) {
      this.notify('progress', { type: 'undo_empty', sessionId: this.sessionId });
      return;
    }
    try {
      await entry.undoAction();
      this.addSystemMessage(`${entry.description} — 已撤销`);
      this.notify('progress', {
        type: 'undo_success',
        sessionId: this.sessionId,
        info: { description: entry.description },
      });
    } catch (err: any) {
      this.notify('progress', {
        type: 'undo_failed',
        sessionId: this.sessionId,
        info: { message: err.message || 'Unknown error' },
      });
    }
  };
}
