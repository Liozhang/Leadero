/**
 * Hook for typed access to LeaderoAPI.
 *
 * In iframe mode: auto-generated Proxy forwards calls via PostMessageBridge.
 * Methods are declared structurally (null = auto-wrap); exceptions defined
 * separately. New methods require only adding a null placeholder.
 *
 * In legacy mode: returns window.leaderoAPI directly.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- require() used for lazy-loading store modules in toast callbacks */

import { useMemo } from 'react';
import type { LeaderoAPI } from '../../bridge/types';
import { runningInIframe } from '../utils/bridge';

// ── Exception: methods that use notify() instead of request() ──
const NOTIFY_METHODS = new Set([
  'agent.cancelExecution',
  'research.cancel',
]);

// ── Single-arg methods: auto-wrap arg → { paramName } for handler compatibility ──
// Most handlers expect payloads like { id, soulId, sessionId, key, ... }
const SINGLE_ARG: Record<string, string> = {
  'agent.listAgents': '',
  'agent.addAgent': '',
  'agent.removeAgent': 'id',
  'agent.updateAgent': 'id',
  'auth.getOAuthStatus': 'providerId',
  'auth.loginOAuth': 'providerId',
  'auth.logoutOAuth': 'providerId',
  'chat.listSessions': 'soulId',
  'chat.createSession': 'soulId',
  'chat.deleteSession': 'id',
  'chat.getMessages': 'sessionId',
  'chat.searchSessions': 'query',
  'chat.updateSessionTitle': 'id',
  'chat.clearSessionMessages': 'sessionId',
  'chat.updateMessage': 'id',
  'chat.searchMessages': 'sessionId',
  'chat.findLatestSessionByItemId': 'itemId',
  'config.getAllProviders': '',
  'config.getModelsByProvider': 'providerId',
  'config.getModelForFeature': 'feature',
  'config.testApiKey': 'providerId',
  'config.setApiKeyForProvider': 'providerId',
  'config.openPreferences': '',
  'model.list': '',
  'tools.list': '',
  'prompts.list': '',
  'research.listPausedSessions': '',
  'research.deleteSession': 'sessionId',
  'soul.list': '',
  'soul.getActive': '',
  'soul.switchSoul': 'id',
  'session.getSession': 'id',
  'session.toggleSessionPin': 'id',
  'prefs.get': 'key',
  'prefs.getDynamic': 'key',
  'cost.getTotal': 'sessionId',
  'context.getInfo': 'sessionId',
  'zotero.getSelectedItems': '',
  'zotero.saveNote': 'parentId',
  'zotero.searchLibrary': 'query',
  'note.getVersion': 'versionId',
  'note.restoreVersion': 'versionId',
  'citation.resolve': 'itemId',
  'citation.buildGraph': 'itemId',
  'citation.buildCollectionGraph': 'itemIds',
  'tasks.list': '',
  'tasks.cancel': 'taskId',
  'tasks.markNotified': 'taskId',
};

// ── Exception: groups handled locally (no bridge roundtrip) ──
function createToast() {
  return {
    show: (message: string, options?: { severity?: string; duration?: number }) => {
      try {
        const { getStore } = require('../store');
        const { addToastAtom } = require('../atoms/chat');
        getStore().set(addToastAtom, { message, severity: options?.severity, duration: options?.duration });
      } catch (e) {
        Zotero.debug('[Leadero] useLeaderoAPI: toast.show failed: ' + e);
      }
    },
    success: (message: string) => {
      try {
        const { getStore } = require('../store');
        const { addToastAtom } = require('../atoms/chat');
        getStore().set(addToastAtom, { message, severity: 'success' });
      } catch (e) {
        Zotero.debug('[Leadero] useLeaderoAPI: toast.success failed: ' + e);
      }
    },
    error: (message: string) => {
      try {
        const { getStore } = require('../store');
        const { addToastAtom } = require('../atoms/chat');
        getStore().set(addToastAtom, { message, severity: 'error' });
      } catch (e) {
        Zotero.debug('[Leadero] useLeaderoAPI: toast.error failed: ' + e);
      }
    },
  };
}

const RENDER_STUBS = {
  markdownToHtml: (t: string) => t,
  renderLatex: (h: string) => h,
  renderMermaidAsync: async (c: string) => c,
  renderDiagram: async (c: string) => c,
  isMathReady: () => false,
  isDiagramReady: () => false,
};

// ── Auto-generated Proxy infrastructure ──
function createIframeAPI(): LeaderoAPI {
  const getBridge = () => (window as any).__bridge;

  function request<T = any>(method: string, payload?: any): Promise<T> {
    const bridge = getBridge();
    if (!bridge) return Promise.reject(new Error('Bridge not initialized'));
    return bridge.request(method, payload).then((res: any) => {
      if (res && res.success === false) throw new Error(res.error || 'Bridge request failed');
      return res?.data !== undefined ? res.data : res;
    });
  }

  /**
   * Recursively wrap an API spec into a working object.
   * null  → auto-wrapped method (request or notify based on dot-path)
   * object → recurse
   * other → passthrough (constants, stubs)
   */
  function wrap(spec: Record<string, any>, path = ''): Record<string, any> {
    const out: Record<string, any> = {};
    for (const key of Object.keys(spec)) {
      const fullPath = path ? `${path}.${key}` : key;
      const value = spec[key];
      if (value === null) {
        if (NOTIFY_METHODS.has(fullPath)) {
          // notify(): fire-and-forget, no response expected
          out[key] = (...args: any[]) => getBridge()?.notify(key, ...args);
        } else if (fullPath in SINGLE_ARG) {
          // Single-arg: wrap as { paramName: value } for handler compatibility
          const param = SINGLE_ARG[fullPath];
          out[key] = param
            ? (arg: any) => request(fullPath, { [param]: arg })
            : (arg: any) => request(fullPath, arg);
        } else {
          // Multi-arg or complex: pass args[0] as-is (caller builds payload object)
          out[key] = (...args: any[]) => request(fullPath, args.length > 0 ? args[0] : undefined);
        }
      } else if (value && typeof value === 'object' && !Array.isArray(value)) {
        out[key] = wrap(value, fullPath);
      } else {
        out[key] = value;
      }
    }
    return out;
  }

  // ── Structure contract: mirrors LeaderoAPI type ──
  // null = auto-wrap; special groups injected after wrap
  const spec: Record<string, any> = {
    chat: {
      listSessions: null,
      listSessionsPaged: (soulId?: string, opts?: { limit?: number; offset?: number }) =>
        request('chat.listSessionsPaged', { soulId, limit: opts?.limit, offset: opts?.offset }),
      createSession: (soulId: string, context?: Record<string, any>, id?: string) =>
        request('chat.createSession', { soulId, context, id }),
      deleteSession: null,
      getMessages: null,
      searchSessions: null,
      updateSessionTitle: null,
      addMessage: (sessionId: string, soulId: string, role: string, content: string, metadata?: any) =>
        request('chat.addMessage', { sessionId, soulId, role, content, metadata }),
      clearSessionMessages: null,
      updateMessage: null,
      searchMessages: null,
      findLatestSessionByItemId: null,
    },
    agent: {
      execute: null,        // Exception: reject in iframe
      cancelExecution: null, // Exception: notify
      listAgents: null,
      updateAgent: null,
    },
    auth: {
      getOAuthStatus: null,
      loginOAuth: null,
      logoutOAuth: null,
    },
    research: {
      start: null,          // Exception: reject in iframe
      cancel: null,         // Exception: notify
      resume: null,         // Exception: reject in iframe
      listPausedSessions: null,
      deleteSession: null,
    },
    soul: {
      list: null,
      getActive: null,
      switchSoul: null,
    },
    session: {
      getSession: null,
      toggleSessionPin: null,
    },
    config: {
      getAllProviders: null,
      getModelsByProvider: null,
      getModelForFeature: null,
      setModelForFeature: (feature: string, modelId: string) =>
        request('config.setModelForFeature', { feature, modelId }),
      testApiKey: null,
      setApiKeyForProvider: (providerId: string, apiKey: string) =>
        request('config.setApiKeyForProvider', { providerId, apiKey }),
      openPreferences: null,
    },
    model: { list: null },
    tools: { list: null },
    prompts: { list: null },
    // render injected below (local stubs)
    // toast injected below (local Jotai)
    zotero: {
      getSelectedItems: null,
      saveNote: (content: string, parentId?: number) =>
        request('zotero.saveNote', { content, parentId }),
      searchLibrary: null,
    },
    prefs: {
      get: null,
      setDynamic: (key: string, value: any) =>
        request('prefs.setDynamic', { key, value }),
      getDynamic: null,
    },
    cost: { getTotal: null },
    context: { getInfo: null },
    locale: {
      getString: (key: string, args?: Record<string, unknown>) =>
        request('locale.getString', { key, args }),
      formatRelativeTime: null,
    },
    progress: {
      subscribe: null,
    },
    image: {
      saveToFile: (content: string, filename: string) =>
        request('image.saveToFile', { content, filename }),
      openInSystem: (content: string, ext: string) =>
        request('image.openInSystem', { content, ext }),
    },
    note: {
      listVersions: (noteId: number, limit?: number) =>
        request('note.listVersions', { noteId, limit }),
      getVersion: null,
      restoreVersion: null,
    },
    translate: {
      translateText: null,
    },
    citation: {
      resolve: null,
      buildGraph: null,
      buildCollectionGraph: null,
    },
    tasks: {
      // list: one-shot RPC via postMessage transport
      list: null,
      // cancel / markNotified: same RPC transport
      cancel: null,
      markNotified: null,
      // subscribe: iframe receives via useProgressEvents' 'progress' channel
      // (tasks_update event). This stub returns a no-op unsubscribe to satisfy
      // the typed API contract; actual subscription is handled centrally by
      // useProgressEvents listening on bridge.on('progress', ...).
      subscribe: () => () => {},
    },
    crossDomain: {
      createSession: null,
      startAnalysis: null,
      sendMessage: null,
      getSessions: null,
      getSessionHistory: null,
      deleteSession: null,
      saveEntity: null,
    },
  };

  const api = wrap(spec);

  // ── Inject special groups (bypass auto-wrap) ──
  api.render = RENDER_STUBS;
  api.toast = createToast();

  // ── Override exception methods ──
  api.agent.execute = () => Promise.reject(new Error('agent.execute not available in iframe'));
  api.research.start = () => Promise.reject(new Error('Use sendToBackend for research'));
  api.research.resume = () => Promise.reject(new Error('Use sendToBackend for research'));

  // progress.subscribe: handled by useProgressEvents via bridge.on()
  api.progress.subscribe = () => () => {};

  return api as LeaderoAPI;
}

/**
 * Returns the typed LeaderoAPI from the bridge.
 * In iframe mode: returns a PostMessageBridge proxy (always non-null).
 * In legacy mode: returns window.leaderoAPI (null if not yet loaded).
 */
export function useLeaderoAPI(): LeaderoAPI | null {
  return useMemo(() => {
    if (runningInIframe()) {
      return createIframeAPI();
    }
    const api = (window as any).leaderoAPI as LeaderoAPI | undefined;
    return api ?? null;
  }, []);
}
