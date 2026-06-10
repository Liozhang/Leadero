/**
 * Hook for typed access to LeaderoAPI.
 *
 * In iframe mode: creates a Proxy that forwards API calls to the parent
 * via PostMessageBridge.request(), returning Promises for all methods.
 *
 * In legacy mode: returns window.leaderoAPI directly.
 */

import { useMemo } from 'react';
import type { LeaderoAPI } from '../../bridge/types';
import { runningInIframe } from '../utils/bridge';

/**
 * Build a LeaderoAPI proxy that forwards all calls via PostMessageBridge.
 * Each `api.chat.getMessages(sessionId)` becomes
 * `bridge.request('chat.getMessages', { sessionId })`.
 */
function createIframeAPI(): LeaderoAPI {
  // Lazy-get the bridge (set up after React mounts)
  const getBridge = () => (window as any).__bridge;

  function request<T = any>(method: string, payload?: any): Promise<T> {
    const bridge = getBridge();
    if (!bridge) return Promise.reject(new Error('Bridge not initialized'));
    return bridge.request(method, payload).then((res: any) => {
      if (res && res.success === false) throw new Error(res.error || 'Bridge request failed');
      return res?.data !== undefined ? res.data : res;
    });
  }

  return {
    chat: {
      listSessions: (soulId?: string) => request('chat.listSessions', { soulId }),
      createSession: (soulId: string, context?: Record<string, any>) => request('chat.createSession', { soulId, context }),
      deleteSession: (id: string) => request('chat.deleteSession', { id }),
      getMessages: (sessionId: string) => request('chat.getMessages', { sessionId }),
      searchSessions: (query: string, soulId?: string) => request('chat.searchSessions', { query, soulId }),
      updateSessionTitle: (id: string, title: string) => request('chat.updateSessionTitle', { id, title }),
      addMessage: (sessionId: string, soulId: string, role: 'user' | 'assistant' | 'system' | 'error', content: string, metadata?: any) =>
        request('chat.addMessage', { sessionId, soulId, role, content, metadata }),
      clearSessionMessages: (sessionId: string) => request('chat.clearSessionMessages', { sessionId }),
      updateMessage: (id: string, newContent: string) => request('chat.updateMessage', { id, newContent }),
      searchMessages: (sessionId: string, query: string) => request('chat.searchMessages', { sessionId, query }),
      findLatestSessionByItemId: (itemId: number, soulId?: string) => request('chat.findLatestSessionByItemId', { itemId, soulId }),
    } as any,
    agent: {
      execute: () => Promise.reject(new Error('agent.execute not available in iframe')),
      cancelExecution: () => { getBridge()?.notify('cancelExecution'); },
      listAgents: () => request('agent.listAgents'),
      updateAgent: (id: string, patch: any) => request('agent.updateAgent', { id, patch }),
      listBindings: () => request('agent.listBindings'),
    } as any,
    research: {
      start: () => Promise.reject(new Error('Use sendToBackend for research')),
      cancel: () => { getBridge()?.notify('researchCancel'); },
      resume: () => Promise.reject(new Error('Use sendToBackend for research')),
      listPausedSessions: () => request('research.listPausedSessions'),
    } as any,
    soul: {
      list: () => request('soul.list'),
      getActive: () => request('soul.getActive'),
      switchSoul: (id: string) => request('soul.switchSoul', { id }),
    } as any,
    session: {
      getSession: (id: string) => request('session.getSession', { id }),
      toggleSessionPin: (id: string) => request('session.toggleSessionPin', { id }),
    } as any,
    config: {
      getAllProviders: () => request('config.getAllProviders'),
      getModelsByProvider: (providerId: string) => request('config.getModelsByProvider', { providerId }),
      getModelForFeature: (feature: string) => request('config.getModelForFeature', { feature }),
      setModelForFeature: (feature: string, modelId: string) => request('config.setModelForFeature', { feature, modelId }),
      testApiKey: (providerId: string, apiKey: string) => request('config.testApiKey', { providerId, apiKey }),
      setApiKeyForProvider: (providerId: string, apiKey: string) => request('config.setApiKeyForProvider', { providerId, apiKey }),
    } as any,
    model: {
      list: () => request('model.list'),
    } as any,
    skill: {
      list: () => request('skill.list'),
    } as any,
    prompt: {
      list: () => request('prompt.list'),
    } as any,
    render: {
      // Render functions are handled locally by useRenderers in iframe mode.
      // These stubs are provided for type compatibility only.
      markdownToHtml: (t: string) => t,
      renderLatex: (h: string) => h,
      renderMermaidAsync: async (c: string) => c,
      renderDiagram: async (c: string) => c,
      isMathReady: () => false,
      isDiagramReady: () => false,
    },
    toast: {
      show: (message: string, options?: { severity?: string; duration?: number }) => {
        // Use Jotai atom directly — toast rendering is React-side, no need for bridge roundtrip
        try {
          const { getStore } = require('../store');
          const { addToastAtom } = require('../atoms/chat');
          getStore().set(addToastAtom, { message, severity: options?.severity, duration: options?.duration });
        } catch {}
      },
      success: (message: string) => {
        try {
          const { getStore } = require('../store');
          const { addToastAtom } = require('../atoms/chat');
          getStore().set(addToastAtom, { message, severity: 'success' });
        } catch {}
      },
      error: (message: string) => {
        try {
          const { getStore } = require('../store');
          const { addToastAtom } = require('../atoms/chat');
          getStore().set(addToastAtom, { message, severity: 'error' });
        } catch {}
      },
    },
    zotero: {
      getSelectedItems: () => request('zotero.getSelectedItems'),
      saveNote: (content: string, parentId?: number) => request('zotero.saveNote', { content, parentId }),
    } as any,
    prefs: {
      get: (key: string) => request('prefs.get', { key }),
      setDynamic: (key: string, value: any) => request('prefs.setDynamic', { key, value }),
      getDynamic: (key: string) => request('prefs.getDynamic', { key }),
    } as any,
    cost: {
      getTotal: (sessionId: string) => request('cost.getTotal', { sessionId }),
    } as any,
    context: {
      getInfo: (sessionId: string) => request('context.getInfo', { sessionId }),
    } as any,
    locale: {
      getString: (key: string, args?: Record<string, unknown>) => request('locale.getString', { key, args }),
      formatRelativeTime: (ts: number) => request('locale.formatRelativeTime', { ts }),
    } as any,
    progress: {
      subscribe: () => () => { /* handled by useProgressEvents via bridge.on() */ },
    },
    image: {
      saveToFile: (content: string, filename: string) => request('image.saveToFile', { content, filename }),
      openInSystem: (content: string, ext: string) => request('image.openInSystem', { content, ext }),
    } as any,
    note: {
      listVersions: (noteId: number, limit?: number) => request('note.listVersions', { noteId, limit }),
      getVersion: (versionId: number) => request('note.getVersion', { versionId }),
      restoreVersion: (versionId: number) => request('note.restoreVersion', { versionId }),
    } as any,
    translate: {
      translateText: (args: { text: string; targetLanguage: string; sourceLanguage?: string }) =>
        request('translate.translateText', args),
    },
    citation: {
      resolve: (itemId: number, force?: boolean) => request('citation.resolve', { itemId, force }),
      buildGraph: (itemId: number, depth?: number) => request('citation.buildGraph', { itemId, depth }),
      buildCollectionGraph: (itemIds: number[], depth?: number) => request('citation.buildCollectionGraph', { itemIds, depth }),
    } as any,
    graph: {
      getCollections: () => request('graph.getCollections'),
      getCollectionItems: (collectionId: number) => request('graph.getCollectionItems', { collectionId }),
      getSelectedItemId: () => request('graph.getSelectedItemId'),
      getItemInfo: (itemId: number) => request('graph.getItemInfo', { itemId }),
    } as any,
  };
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
