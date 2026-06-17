/**
 * WorkbenchWindowBridge - Communication bridge for Research Design Workbench iframe.
 *
 * Follows BrainWindowBridge pattern: pure postMessage protocol, no BridgeTransport.
 * Delegates chat/agent operations to shared handler layer via BridgeContext + buildHandlerMap.
 *
 * @module ui/workbench/WorkbenchWindowBridge
 */

import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';
import { restoreUndefined, replaceUndefined } from '../../bridge/PostMessageBridge';
import { buildHandlerMap } from '../../bridge/handlers/index';
import type { BridgeContext } from '../../bridge/handlers/BridgeContext';

/** All locale keys used by Workbench React UI */
const WORKBENCH_LOCALE_KEYS: string[] = [
  // Header
  'workbench-title',
  // Match panel
  'workbench-match-title', 'workbench-match-input-placeholder', 'workbench-match-send',
  'workbench-match-loading', 'workbench-match-empty',
  // Candidate cards
  'workbench-candidate-confidence', 'workbench-candidate-feasibility', 'workbench-candidate-blockers',
  'workbench-candidate-select', 'workbench-candidate-selected',
  // Audit panel
  'workbench-audit-title', 'workbench-audit-input-placeholder', 'workbench-audit-send',
  'workbench-audit-audit-button', 'workbench-audit-loading', 'workbench-audit-empty',
  // Severity
  'workbench-severity-fatal', 'workbench-severity-major', 'workbench-severity-minor', 'workbench-severity-suggestion',
  // Report
  'workbench-report-standard',
  // Actions
  'workbench-save-note', 'workbench-save-success', 'workbench-save-failed',
  // Shared
  'chat-status-generating', 'chat-status-ready', 'chat-status-error',
  'chat-execution-cancelled', 'chat-error-generic', 'chat-error-rate-limit',
  'chat-error-server', 'chat-error-network', 'chat-error-token-limit',
  'error-boundary-message', 'error-boundary-retry',
  'copy-success', 'copy-failed',
  // Agent status
  'toolbar-agent-running',
  // Soul name
  'soul-name-design-advisor',
];

export class WorkbenchWindowBridge {
  private win: Window | null = null;
  private iframeWin: Window | null = null;
  private destroyed = false;
  private soulId = 'design-advisor';

  /** BridgeContext for shared handlers */
  private ctx: BridgeContext;

  /** Shared action handler map */
  private readonly actionHandlers: Record<string, (p: any) => Promise<void> | void>;

  constructor() {
    this.ctx = {
      getApi: () => (this.win as any).leaderoAPI,
      notify: (channel, event) => this.notify(channel, event),
      getState: () => ({
        sessionId: '',
        soulId: this.soulId,
        sessionPersisted: true, // Each panel creates its own session via chat.createSession
        steeringQueue: [],
        activeResearchSessionId: null,
        isSidebarMode: false,
      }),
      setState: () => { /* workbench manages session via independent panel atoms */ },
      ensureSessionPersisted: async () => { /* no-op: panels create sessions on mount */ },
      addSystemMessage: async () => { /* not used in workbench */ },
      isSidebarMode: () => false,
      recommendCancelFn: null,
    };

    this.actionHandlers = buildHandlerMap(this.ctx);
  }

  initialize(win: Window): void {
    this.win = win;
    (win as any).__workbenchBridge = this;
    (win as any).leaderoAPI = buildLeaderoAPI();
  }

  setIframeWindow(iframeWin: Window): void {
    this.iframeWin = iframeWin;
  }

  handleIframeMessage(data: any, source: Window): void {
    if (this.destroyed) return;
    if (!data || typeof data !== 'object') return;

    const type = data.type || '';
    if (type === 'leadero-req' && data.id != null) {
      const payload = restoreUndefined(data.payload);
      setTimeout(() => {
        this.handleRequest(data.id, data.method, payload, source).catch((e: any) => {
          try {
            this.sendResponse(data.id, { success: false, error: e.message || String(e) }, source);
          } catch { /* iframe may be destroyed */ }
        });
      }, 0);
    } else if (type === 'leadero-notify' && data.event) {
      const payload = restoreUndefined(data.payload);
      setTimeout(() => {
        const handler = this.actionHandlers[data.event];
        if (handler) {
          Promise.resolve(handler(payload)).catch(() => { /* fire-and-forget */ });
        }
      }, 0);
    }
  }

  private async handleRequest(
    id: string | number,
    method: string,
    payload: any,
    source: Window,
  ): Promise<void> {
    // Action handlers (sendMessage, etc.)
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

    // API query handlers
    const api = (this.win as any).leaderoAPI;
    if (!api) {
      this.sendResponse(id, { success: false, error: 'API not available' }, source);
      return;
    }

    try {
      let result: any;
      switch (method) {
        case 'chat.createSession':
          result = await api.chat.createSession(payload?.soulId || this.soulId, payload?.context, payload?.sessionId);
          break;
        case 'chat.getMessages':
          result = await api.chat.getMessages(payload?.sessionId);
          break;
        case 'locale.getString':
          result = api.locale.getString(payload?.key, payload?.args);
          break;
        case 'locale.getAll': {
          const localeMap: Record<string, string> = {};
          for (const key of WORKBENCH_LOCALE_KEYS) {
            try { localeMap[key] = api.locale.getString(key); }
            catch { localeMap[key] = key; }
          }
          result = localeMap;
          break;
        }
        case 'config.getAllProviders':
          result = await api.config.getAllProviders();
          break;
        case 'zotero.saveNote':
          result = await api.zotero.saveNote(payload?.content, payload?.parentId);
          break;
        default:
          this.sendResponse(id, { success: false, error: `Unknown method: ${method}` }, source);
          return;
      }

      this.sendResponse(id, { success: true, data: result }, source);
    } catch (e: any) {
      this.sendResponse(id, { success: false, error: e.message || String(e) }, source);
    }
  }

  private sendResponse(id: string | number, payload: any, source: Window): void {
    if (this.destroyed) return;
    try {
      if (source.closed) return;
      source.postMessage({ type: 'leadero-res', id, payload: replaceUndefined(payload) }, '*');
    } catch { /* window may be closed */ }
  }

  /** Send notification to iframe via postMessage only (no BridgeTransport) */
  private notify(channel: 'progress' | 'stream', event: any): void {
    if (!this.iframeWin) return;
    try {
      this.iframeWin.postMessage({ type: 'leadero-notify', event: channel, payload: replaceUndefined(event) }, '*');
    } catch { /* iframe may be destroyed */ }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.win) {
      delete (this.win as any).leaderoAPI;
      delete (this.win as any).__workbenchBridge;
    }
    // Do NOT call AgentEngine.cancelExecution() — AgentEngine is a global singleton.
    // Killing it here would abort other windows' in-progress tasks.
    this.iframeWin = null;
    this.win = null;
  }
}
