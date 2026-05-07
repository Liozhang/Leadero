/**
 * SidebarBridge — Lightweight bridge for sidebar React ↔ backend communication.
 *
 * Unlike ChatWindowBridge (which supports iframe + XUL window with full lifecycle
 * management), SidebarBridge is a simple factory that:
 * 1. Creates a BridgeTransport on the given window
 * 2. Registers action handlers (sendMessage, loadSession, cancelExecution, etc.)
 * 3. Sets window.__bridgeTransport so React's sendToBackend() works
 *
 * The bridge is created once per Zotero main window and shared between
 * library and reader sidebar mounts.
 *
 * NOTE: Sidebar state (sessionId, soulId) is managed entirely by React atoms.
 * The bridge handlers read sessionId from payload, not from internal state.
 */

import { BridgeTransport } from './BridgeTransport';
import chatHistoryStore from '../core/memory/ChatHistoryStore';
import AgentEngine from '../core/agent/AgentEngine';
import undoStore from '../core/agent/UndoStore';
import PermissionManager from '../core/security/PermissionManager';
import type { ChatMessage } from '../types/chat';

export function createSidebarBridge(win: Window): BridgeTransport {
  const transport = new BridgeTransport(win);

  // Expose for React's getBridge() in utils/bridge.ts
  (win as any).__bridgeTransport = transport;

  // --- Mutable state (shared across handlers within this bridge) ---
  let sessionId = '';
  let soulId = '';
  let sessionPersisted = false;
  let steeringQueue: string[] = [];
  let activeResearchSessionId: string | null = null;

  /** Notify React via progress/stream channel */
  function notify(channel: 'progress' | 'stream', event: any): void {
    transport.notify(channel, event);
  }

  /** Get the LeaderoAPI from the window */
  function getApi(): any {
    return (win as any).leaderoAPI;
  }

  /** Ensure session exists in DB before writing messages */
  async function ensureSessionPersisted(): Promise<void> {
    if (sessionPersisted) return;
    const api = getApi();
    if (!api) return;
    await api.chat.createSession(soulId, undefined, sessionId);
    sessionPersisted = true;
  }

  /** Build interleaved timeline from actions and thinking steps */
  function buildTimeline(actions: any[], thinkingSteps: string[]): any[] {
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
          type: 'tool', id: a.toolCallId, name: a.toolName,
          arguments: a.arguments, result: a.result, success: a.success,
        });
      }
    }
    for (let i = sortedIters.length; i < thinkingSteps.length; i++) {
      timeline.push({ type: 'thinking', content: thinkingSteps[i] });
    }
    return timeline;
  }

  /** Execute agent and handle progress/stream/approval */
  async function executeAgent(
    sid: string,
    message: string,
    history: { role: string; content: string }[],
    mode: string,
    sessionContext?: any,
    images?: Array<{ type: 'image_url'; dataUrl: string }>,
  ): Promise<any> {
    const api = getApi();
    if (!api) return null;

    const agentContext: any = { sessionId: sid };
    if (sessionContext?.itemId) agentContext.itemId = sessionContext.itemId;

    return api.agent.execute({
      message,
      soulId,
      mode: mode || 'agent',
      conversationHistory: history,
      customInstructions: '',
      context: agentContext,
      ...(images?.length ? { images } : {}),
      onToolApproval: (toolId: string, argsSummary: string, approvalId: string) => {
        requestApproval(toolId, argsSummary, approvalId, sid);
      },
      onContinuation: (iterations: number, continuationId: string) => {
        requestContinuation(iterations, continuationId, sid);
      },
      onSteering: () => requestSteering(),
      onIteration: (iteration: number, info: any) => {
        notify('progress', { type: 'iteration', sessionId: sid, iteration, info });
      },
      onStream: (event: any) => {
        notify('stream', event);
      },
    });
  }

  function requestApproval(toolId: string, argsSummary: string, approvalId: string, sid: string): void {
    notify('progress', { type: 'approval_request', sessionId: sid, approvalId, skillId: toolId, argsSummary });
  }

  function requestContinuation(iterations: number, continuationId: string, sid: string): void {
    notify('progress', { type: 'continuation_request', sessionId: sid, continuationId, iterations });
  }

  /** Non-blocking: returns queued steering text or null. Never blocks. */
  function requestSteering(): string | null {
    return steeringQueue.length > 0 ? steeringQueue.shift()! : null;
  }

  async function addSystemMessage(content: string): Promise<void> {
    const api = getApi();
    if (!api) return;
    await ensureSessionPersisted();
    await api.chat.addMessage(sessionId, soulId, 'system', content);
    notify('progress', { type: 'user_message_added', sessionId });
  }

  // ==================== Action Handlers ====================

  transport.on('sendMessage', async (payload: any) => {
    const { content, sessionId: sid, attachments, options, mode } = payload;
    const api = getApi();
    if (!api) return;

    const activeSid = sid || sessionId;
    try {
      // Sync session if React switched
      if (activeSid !== sessionId) {
        sessionId = activeSid;
        const session = await api.session.getSession(activeSid).catch((): null => null);
        sessionPersisted = !!session;
        PermissionManager.clearSessionCache();
      }

      await ensureSessionPersisted();

      // Save user message
      await api.chat.addMessage(activeSid, soulId, 'user', content, {
        attachments: attachments?.length ? attachments : undefined,
      });
      notify('progress', { type: 'user_message_added', sessionId: activeSid });
      notify('progress', { type: 'execution_start', sessionId: activeSid });

      // Load history and execute
      const history: ChatMessage[] = await api.chat.getMessages(activeSid);

      // Read session context to extract itemId for auto-injection
      let sessionContext: any = undefined;
      try {
        const session = await api.session.getSession(activeSid);
        if (session?.context) sessionContext = session.context;
      } catch {
        // Session may not exist yet
      }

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

      const result = await executeAgent(
        activeSid, enrichedContent,
        history
          .filter((m: ChatMessage) => m.role === 'user' || m.role === 'assistant')
          .map((m: ChatMessage) => ({ role: m.role, content: m.content })),
        mode || 'agent',
        sessionContext,
        agentImages.length > 0 ? agentImages : undefined,
      );

      // Save assistant message
      if (result?.content) {
        const timeline = buildTimeline(result.actions ?? [], result.thinkingSteps ?? []);
        await api.chat.addMessage(activeSid, soulId, 'assistant', result.content, {
          model: result.modelId || undefined,
          tokens: result.usage ? {
            prompt: result.usage.promptTokens,
            completion: result.usage.completionTokens,
            total: result.usage.totalTokens,
          } : undefined,
          timeline,
        });
      }

      // Auto-generate session title
      chatHistoryStore.generateSessionTitle(activeSid).then((title) => {
        if (title) {
          notify('progress', { type: 'session_title_updated', sessionId: activeSid, title });
        }
      });

      notify('progress', { type: 'execution_end', sessionId: activeSid });
    } catch (err: any) {
      if (err?.message?.includes('abort') || err?.message?.includes('cancel')) {
        notify('progress', { type: 'execution_end', sessionId: activeSid });
        return;
      }
      await api.chat.addMessage(activeSid, soulId, 'error', `Error: ${err.message}`);
      notify('progress', { type: 'error', sessionId: activeSid, error: err.message });
    }
  });

  transport.on('loadSession', async (payload: any) => {
    const { sessionId: sid, soulId: newSoulId } = payload;
    if (sid) {
      sessionId = sid;
      sessionPersisted = true;
      PermissionManager.clearSessionCache();
      notify('progress', { type: 'session_changed', sessionId: sid });
    }
    if (newSoulId) {
      soulId = newSoulId;
    }
  });

  transport.on('cancelExecution', () => {
    AgentEngine.cancelStream();
    // Centralized clear: resolves all pending approvals/continuations in AgentEngine
    AgentEngine.clearAllPending();
    steeringQueue = [];
    notify('progress', { type: 'approval_resolved', sessionId });
    notify('progress', { type: 'continuation_resolved', sessionId });

    // Safety net: force-reset UI if execution doesn't end naturally
    setTimeout(() => {
      const state = AgentEngine.getState();
      if (state.status !== 'idle') {
        if (activeResearchSessionId) {
          const rsid = activeResearchSessionId;
          activeResearchSessionId = null;
          notify('progress', { type: 'research_paused', sessionId, info: { sessionId: rsid } });
        } else {
          notify('progress', { type: 'execution_end', sessionId });
        }
      }
    }, 3000);
  });

  transport.on('approval', async (payload: any) => {
    const { approvalId, decision } = payload;
    // Delegate to centralized AgentEngine state
    AgentEngine.resolveApproval(approvalId, decision || 'allow_once');
    notify('progress', { type: 'approval_resolved', sessionId });
  });

  transport.on('continuation', async (payload: any) => {
    const { continuationId, shouldContinue } = payload;
    // Delegate to centralized AgentEngine state
    AgentEngine.resolveContinuation(continuationId, !!shouldContinue);
    notify('progress', { type: 'continuation_resolved', sessionId });
  });

  transport.on('steeringMessage', async (payload: any) => {
    const { content, sessionId: sid } = payload;
    if (!content?.trim()) return;
    // Sync sessionId from payload (same pattern as sendMessage)
    if (sid && sid !== sessionId) {
      sessionId = sid;
      const session = await getApi()?.session.getSession(sid).catch((): null => null);
      if (session) sessionPersisted = true;
    }
    await ensureSessionPersisted();
    const text = content.trim();
    try {
      await getApi()?.chat.addMessage(sessionId, soulId, 'user', text);
      notify('progress', { type: 'user_message_added', sessionId });
    } catch { /* DB write failure is non-critical */ }
    steeringQueue.push(text);
  });

  transport.on('regenerateMessage', async (payload: any) => {
    const { messageId, sessionId: sid } = payload;
    const api = getApi();
    if (!api) return;

    if (sid && sid !== sessionId) {
      sessionId = sid;
      PermissionManager.clearSessionCache();
    }

    try {
      const msgs = await api.chat.getMessages(sessionId);
      const targetIdx = msgs.findIndex((m: any) => m.id === messageId);
      if (targetIdx < 0) return;

      let userContent = '';
      for (let i = targetIdx - 1; i >= 0; i--) {
        if (msgs[i].role === 'user') { userContent = msgs[i].content; break; }
      }
      if (!userContent) return;

      notify('progress', { type: 'execution_start', sessionId });

      const history = msgs
        .slice(0, targetIdx)
        .filter((m: any) => m.role === 'user' || m.role === 'assistant')
        .map((m: any) => ({ role: m.role, content: m.content }));

      const result = await executeAgent(sessionId, userContent, history, 'agent');

      if (result?.content) {
        const timeline = buildTimeline(result.actions ?? [], result.thinkingSteps ?? []);
        await api.chat.addMessage(sessionId, soulId, 'assistant', result.content, {
          model: result.modelId || undefined,
          tokens: result.usage ? {
            prompt: result.usage.promptTokens,
            completion: result.usage.completionTokens,
            total: result.usage.totalTokens,
          } : undefined,
          timeline,
        });
      }

      notify('progress', { type: 'execution_end', sessionId });
    } catch (err: any) {
      if (err?.message?.includes('abort') || err?.message?.includes('cancel')) {
        notify('progress', { type: 'execution_end', sessionId });
        return;
      }
      notify('progress', { type: 'error', sessionId, error: err.message });
    }
  });

  transport.on('exportChat', async (payload: any) => {
    const { sessionId: sid } = payload;
    const api = getApi();
    if (!api) return;

    try {
      const activeSid = sid || sessionId;
      const msgs: ChatMessage[] = await api.chat.getMessages(activeSid);
      const md = msgs.map((m: ChatMessage) => `[${m.role}] ${m.content}`).join('\n\n');
      try {
        (Zotero as any).Utilities?.copyToClipboard?.(md);
      } catch {}
      await addSystemMessage('Chat exported to clipboard');
    } catch (err: any) {
      notify('progress', { type: 'error', sessionId, info: { message: `Export failed: ${err.message}` } });
    }
  });

  transport.on('editMessage', async (payload: any) => {
    const { messageId, newContent } = payload;
    const api = getApi();
    if (!api) return;

    try {
      await api.chat.updateMessage(messageId, newContent);
      notify('progress', { type: 'messages_updated', sessionId });
    } catch (err: any) {
      notify('progress', { type: 'error', sessionId, info: { message: `Edit failed: ${err.message}` } });
    }
  });

  transport.on('switchSoul', async (payload: any) => {
    const { soulId: newSoulId } = payload;
    soulId = newSoulId;
    const SoulManager = (await import('../core/soul/SoulManager')).default;
    await SoulManager.initialize();
    SoulManager.switchSoul(newSoulId);
  });

  transport.on('attachItems', () => {
    try {
      const items = Zotero.getActiveZoteroPane()?.getSelectedItems() || [];
      if (items.length > 0) {
        const itemData = items.map((item: any) => ({
          id: item.id,
          title: item.getDisplayTitle(),
          itemType: item.itemType,
        }));
        // Notify React via bridge progress channel (works in iframe mode)
        notify('progress', { type: 'zotero_selection_changed', info: { items: itemData } });
      }
    } catch {}
  });

  transport.on('saveAsNote', async (payload: any) => {
    const { messageId } = payload;
    const api = getApi();
    if (!api) return;

    try {
      const msgs = await api.chat.getMessages(sessionId);
      const msg = msgs.find((m: any) => m.id === messageId);
      if (!msg || msg.role !== 'assistant') return;
      await api.zotero.saveNote(msg.content);
      await addSystemMessage('Saved as Zotero note');
    } catch (err: any) {
      notify('progress', { type: 'error', sessionId, info: { message: `Save as note failed: ${err.message}` } });
    }
  });

  transport.on('researchStart', async (payload: any) => {
    const { config, sessionId: sid } = payload;
    const api = getApi();
    if (!api) return;

    if (sid && sid !== sessionId) sessionId = sid;

    try {
      notify('progress', { type: 'execution_start', sessionId });

      const result = await api.research.start(config, (event: any) => {
        if (event?.sessionId && !activeResearchSessionId) {
          activeResearchSessionId = event.sessionId;
        }
        notify('progress', { type: 'research_progress', sessionId, info: event });
      });

      if (result?.sessionId && !activeResearchSessionId) {
        activeResearchSessionId = result.sessionId;
      }

      if (result?.paused) {
        const rsid = result.sessionId;
        activeResearchSessionId = null;
        notify('progress', { type: 'research_paused', sessionId, info: { sessionId: rsid } });
        return;
      }

      if (result?.report?.fullContent) {
        const summary = result.report.summary || result.report.fullContent.slice(0, 500) + '...';
        await api.chat.addMessage(sessionId, soulId, 'assistant', summary);
      }

      activeResearchSessionId = null;
      notify('progress', { type: 'execution_end', sessionId });
    } catch (err: any) {
      if (err?.message?.includes('abort') || err?.message?.includes('cancel')) {
        if (activeResearchSessionId) {
          const rsid = activeResearchSessionId;
          activeResearchSessionId = null;
          notify('progress', { type: 'research_paused', sessionId, info: { sessionId: rsid } });
        } else {
          activeResearchSessionId = null;
          notify('progress', { type: 'execution_end', sessionId });
        }
        return;
      }
      if (activeResearchSessionId) {
        notify('progress', { type: 'research_paused', sessionId, info: { sessionId: activeResearchSessionId } });
      } else {
        notify('progress', { type: 'error', sessionId, error: err.message });
      }
      activeResearchSessionId = null;
    }
  });

  transport.on('researchCancel', () => {
    const api = getApi();
    if (!api) return;
    api.research.cancel();
    if (activeResearchSessionId) {
      notify('progress', { type: 'research_paused', sessionId, info: { sessionId: activeResearchSessionId } });
      activeResearchSessionId = null;
    }
  });

  transport.on('research', (payload: any) => {
    notify('progress', { type: 'research_action', sessionId, info: payload });
  });

  transport.on('importArticles', async (payload: any) => {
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
              return { firstName, lastName, creatorTypeID: (Zotero as any).CreatorTypes.getID('author') };
            });
            item.setCreators(creators);
          }
          if (article.year) item.setField('date', article.year);
          if (article.doi) item.setField('DOI', article.doi);
          if (article.abstract) item.setField('abstractNote', article.abstract);
          if (article.url) item.setField('url', article.url);
          await item.saveTx();
          imported++;
        } catch {}
      }
      if (imported > 0) await addSystemMessage(`Imported ${imported} article(s) to Zotero.`);
    } catch (err: any) {
      notify('progress', { type: 'error', sessionId, error: `Import failed: ${err.message}` });
    }
  });

  transport.on('cancelReview', () => {
    notify('progress', { type: 'cancel_review', sessionId });
  });

  transport.on('resumeResearch', async (payload: any) => {
    const { sessionId: researchSessionId, chatSessionId } = payload;
    const api = getApi();
    if (!api) return;

    if (chatSessionId && chatSessionId !== sessionId) sessionId = chatSessionId;

    try {
      notify('progress', { type: 'execution_start', sessionId });
      activeResearchSessionId = researchSessionId;

      const result = await api.research.resume(researchSessionId, (event: any) => {
        notify('progress', { type: 'research_progress', sessionId, info: event });
      });

      if (result?.report?.fullContent) {
        const summary = result.report.summary || result.report.fullContent.slice(0, 500) + '...';
        await api.chat.addMessage(sessionId, soulId, 'assistant', summary);
      }

      activeResearchSessionId = null;
      notify('progress', { type: 'execution_end', sessionId });
    } catch (err: any) {
      if (err?.message?.includes('abort') || err?.message?.includes('cancel')) {
        activeResearchSessionId = null;
        notify('progress', { type: 'research_paused', sessionId, info: { sessionId: researchSessionId } });
        return;
      }
      notify('progress', { type: 'research_paused', sessionId, info: { sessionId: researchSessionId } });
      activeResearchSessionId = null;
    }
  });

  transport.on('deleteResearchSession', async (payload: any) => {
    const { sessionId } = payload;
    const api = getApi();
    if (!api?.research?.deleteSession) return;
    await api.research.deleteSession(sessionId);
  });

  transport.on('executeUndo', async (payload: any) => {
    const { sessionId: sid } = payload || {};
    if (sid && sid !== sessionId) sessionId = sid;
    const entry = undoStore.pop(sessionId);
    if (!entry) {
      notify('progress', { type: 'undo_empty', sessionId });
      return;
    }
    try {
      await entry.undoAction();
      await addSystemMessage(`${entry.description} — 已撤销`);
      notify('progress', { type: 'undo_success', sessionId, info: { description: entry.description } });
    } catch (err: any) {
      notify('progress', { type: 'undo_failed', sessionId, info: { message: err.message || 'Unknown error' } });
    }
  });

  transport.on('deleteSession', async (payload: any) => {
    const api = getApi();
    if (!api) return;
    await api.chat.deleteSession(payload?.sessionId);
  });

  transport.on('updateTitle', async (payload: any) => {
    const api = getApi();
    if (!api) return;
    await api.chat.updateSessionTitle(payload?.sessionId, payload?.title);
  });

  // Clean up pending approvals when the window closes
  win.addEventListener('unload', () => {
    AgentEngine.clearAllPending();
  });

  return transport;
}
