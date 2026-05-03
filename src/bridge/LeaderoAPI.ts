/**
 * LeaderoAPI — Exposes backend modules to React UI via window.leaderoAPI.
 *
 * This module is part of the esbuild main bundle. It wraps Leadero's core modules
 * and makes them callable from the React UI bundle through a typed API surface.
 */

import chatHistoryStore from '../core/memory/ChatHistoryStore';
import SoulManager from '../core/soul/SoulManager';
import costTracker from '../core/ai/CostTracker';
import progressTracker from '../core/progress/ProgressTracker';
import { getPrefDynamic, setPrefDynamic } from '../utils/prefs';
import { formatRelativeTime } from '../utils/locale';
import ConfigManager from '../utils/config/ConfigManager';
import AgentEngine from '../core/agent/AgentEngine';
import ResearchOrchestrator from '../core/research/ResearchOrchestrator';
import { MathRenderer } from '../core/utils/MathRenderer';
import { DiagramRenderer } from '../core/utils/DiagramRenderer';
import { markdownToHtml } from '../utils/markdown';
import type { LeaderoAPI } from './types';
import type { FluentMessageId } from '../../typings/i10n';
import { getString } from '../utils/locale';
import { getCachedImage } from '../core/skill/builtin/atomic/image-generator';
import { exportToFile, FileFilters } from '../utils/filePicker';

export function buildLeaderoAPI(): LeaderoAPI {
  return {
    chat: {
      listSessions: async (soulId?: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.listSessions(soulId);
      },
      createSession: async (soulId: string, context?: Record<string, any>, id?: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.createSession(soulId, undefined, context, id);
      },
      deleteSession: async (id: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.deleteSession(id);
      },
      getMessages: async (sessionId: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.getMessages(sessionId);
      },
      searchSessions: async (query: string, soulId?: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.searchSessionsWithSnippets(query, soulId);
      },
      updateSessionTitle: async (id: string, title: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.updateSessionTitle(id, title);
      },
      addMessage: async (sessionId: string, soulId: string, role: 'user' | 'assistant' | 'system' | 'error', content: string, metadata?: any) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.addMessage(sessionId, soulId, role, content, metadata);
      },
      clearSessionMessages: async (sessionId: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.clearSessionMessages(sessionId);
      },
      updateMessage: async (id: string, newContent: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.updateMessage(id, newContent);
      },
    },
    agent: {
      execute: async (input: any) => {
        return AgentEngine.execute(input);
      },
      cancelStream: () => {
        AgentEngine.cancelStream();
      },
    },
    research: {
      start: async (config: any, onProgress?: any) => {
        const orchestrator = ResearchOrchestrator.getInstance();
        return orchestrator.startResearch(config, onProgress);
      },
      cancel: () => {
        ResearchOrchestrator.getInstance().cancel();
      },
      resume: async (sessionId: string, onProgress?: any) => {
        const orchestrator = ResearchOrchestrator.getInstance();
        return orchestrator.resumeResearch(sessionId, onProgress);
      },
      listPausedSessions: async () => {
        const orchestrator = ResearchOrchestrator.getInstance();
        return orchestrator.listPausedSessions();
      },
    },
    soul: {
      list: async () => {
        await SoulManager.initialize();
        return SoulManager.listSouls();
      },
      getActive: () => {
        return SoulManager.getActiveSoulId();
      },
      switchSoul: (id: string) => {
        return SoulManager.switchSoul(id);
      },
    },
    session: {
      getSession: async (id: string) => {
        await chatHistoryStore.initialize();
        const sessions = await chatHistoryStore.listSessions();
        return sessions.find((s: any) => s.id === id) || null;
      },
      toggleSessionPin: async (id: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.toggleSessionPin(id);
      },
    },
    config: {
      getAllProviders: async () => {
        return ConfigManager.getAllProviders().map(p => ({
          id: p.id,
          name: p.name,
          type: p.adapter as string,
          adapter: p.adapter as string,
        }));
      },
      getModelsByProvider: async (providerId: string) => {
        return ConfigManager.getModelsByProvider(providerId).map(m => ({
          id: m.id,
          name: m.name,
          modelId: m.modelId,
        }));
      },
      getModelForFeature: (feature: string) => {
        return ConfigManager.getModelForFeature(feature as any);
      },
      setModelForFeature: (feature: string, modelId: string) => {
        ConfigManager.setModelForFeature(feature as any, modelId);
      },
    },
    model: {
      list: async () => {
        return ConfigManager.getAllModels().map(m => ({
          id: m.id,
          name: m.name,
          modelId: m.modelId,
          providerId: m.providerId,
        }));
      },
    },
    skill: {
      list: async () => {
        const skillManager = (await import('../core/skill/SkillManager')).default;
        await skillManager.initialize();
        return skillManager.listSkills().map((s: any) => ({
          id: s.id,
          name: s.name,
          description: s.description,
          category: s.category || 'custom',
        }));
      },
    },
    render: {
      markdownToHtml: (text: string) => markdownToHtml(text),
      renderLatex: (html: string) => MathRenderer.getInstance().renderText(html),
      renderMermaidAsync: (content: string) => DiagramRenderer.getInstance().renderTextAsync(content),
      renderDiagram: (content: string) => DiagramRenderer.getInstance().renderDiagram(content),
      isMathReady: () => MathRenderer.getInstance().isReady(),
      isDiagramReady: () => DiagramRenderer.getInstance().isReady(),
    },
    toast: {
      show: (message: string, options?: { severity?: string; duration?: number }) => {
        // Dispatch toast event for React to pick up
        window.dispatchEvent(new CustomEvent('leadero:toast', {
          detail: { message, severity: options?.severity || 'info', duration: options?.duration },
        }));
      },
      success: (message: string) => {
        window.dispatchEvent(new CustomEvent('leadero:toast', {
          detail: { message, severity: 'success' },
        }));
      },
      error: (message: string) => {
        window.dispatchEvent(new CustomEvent('leadero:toast', {
          detail: { message, severity: 'error' },
        }));
      },
    },
    zotero: {
      getSelectedItems: () => {
        try {
          const items = (Zotero as any).getSelectedItems();
          return items.map((item: any) => ({
            id: item.id,
            title: item.getDisplayTitle(),
            data: item.toJSON(),
          }));
        } catch {
          return [];
        }
      },
      saveNote: async (content: string, parentId?: number) => {
        const note = new (Zotero as any).Item('note');
        note.setNote(content);
        if (parentId) {
          note.parentID = parentId;
        }
        await note.saveTx();
        return { id: note.id };
      },
    },
    prefs: {
      get: (key: string) => getPrefDynamic(key),
      setDynamic: (key: string, value: any) => setPrefDynamic(key, value),
      getDynamic: (key: string) => getPrefDynamic(key),
    },
    cost: {
      getTotal: (sessionId: string) => {
        return costTracker.getTotal(sessionId);
      },
      estimateCost: (sessionId: string) => {
        return costTracker.estimateCost(sessionId);
      },
    },
    locale: {
      getString: (key: string, args?: Record<string, unknown>) => getString(key as FluentMessageId, args ? { args } : undefined),
      formatRelativeTime: (ts: number) => formatRelativeTime(ts),
    },
    progress: {
      subscribe: (callback: (event: any) => void) => {
        return progressTracker.subscribe(callback);
      },
    },
    image: {
      getCachedImage: (imageId: string) => {
        return getCachedImage(imageId) || null;
      },
      saveToFile: async (content: string, filename: string) => {
        return exportToFile(content, filename, [FileFilters.Images]);
      },
      openInSystem: async (content: string, ext: string) => {
        // Remote URL: open directly without temp file
        if (content.startsWith('http://') || content.startsWith('https://')) {
          (window as any).Zotero?.launchURL?.(content);
          return;
        }

        const IOUtils = (globalThis as any).IOUtils;
        const PathUtils = (globalThis as any).PathUtils;
        if (!IOUtils || !PathUtils) return;
        const tmpPath = PathUtils.join(PathUtils.tempDir, `leadero-img-${Date.now()}.${ext}`);
        const isSvg = ext === 'svg' || content.trim().toLowerCase().startsWith('<svg');
        if (isSvg) {
          await IOUtils.writeUTF8(tmpPath, content);
        } else if (content.startsWith('data:')) {
          // Data URI: extract and decode base64
          const commaIdx = content.indexOf(',');
          const b64 = commaIdx !== -1 ? content.slice(commaIdx + 1) : '';
          const binary = atob(b64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
          await IOUtils.write(tmpPath, bytes);
        } else {
          // Raw binary content (pre-decoded)
          try {
            const bytes = new Uint8Array(content.length);
            for (let i = 0; i < content.length; i++) bytes[i] = content.charCodeAt(i);
            await IOUtils.write(tmpPath, bytes);
          } catch {
            await IOUtils.writeUTF8(tmpPath, content);
          }
        }
        (window as any).Zotero?.launchURL?.(`file://${tmpPath}`);
      },
    },
  };
}
