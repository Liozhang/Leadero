/**
 * ChatWindowBridge — Bridges the main esbuild bundle with the React UI bundle.
 *
 * Uses BridgeTransport for structured request/response communication.
 * Progress events (execution_start, iteration, execution_end, etc.) are sent
 * via transport.notify() for type-safe delivery.
 */

import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';
import chatHistoryStore from '../../core/memory/ChatHistoryStore';
import AgentEngine from '../../core/agent/AgentEngine';
import { setPrefDynamic } from '../../utils/prefs';
import type { ChatMessage } from '../../types/chat';
import { MathRenderer } from '../../core/utils/MathRenderer';
import { DiagramRenderer } from '../../core/utils/DiagramRenderer';
import { BridgeTransport } from '../../bridge/BridgeTransport';

export class ChatWindowBridge {
  private win: Window | null = null;
  private sessionId: string;
  private soulId: string;
  private destroyCallbacks: Array<() => void> = [];
  private transport: BridgeTransport | null = null;
  private pendingApprovals = new Map<string, { resolve: (decision: string) => void }>();

  async initialize(win: Window, sessionId: string, soulId: string): Promise<void> {
    this.win = win;
    this.sessionId = sessionId;
    this.soulId = soulId;

    // Create BridgeTransport instance
    this.transport = new BridgeTransport(win);

    // Expose transport for React to use
    (win as any).__bridgeTransport = this.transport;

    // Expose session info for chatWindow.js to pass to React
    (win as any).__leaderoSession = { sessionId, soulId };

    // Expose API for React
    (win as any).leaderoAPI = buildLeaderoAPI();

    // Register request handlers via transport
    this.transport.on('sendMessage', this.handleSendMessage);
    this.transport.on('loadSession', this.handleLoadSession);
    this.transport.on('newSession', this.handleNewSession);
    this.transport.on('deleteSession', this.handleDeleteSession);
    this.transport.on('switchSoul', this.handleSwitchSoul);
    this.transport.on('updateTitle', this.handleUpdateTitle);
    this.transport.on('cancelExecution', this.handleCancelExecution);
    this.transport.on('approval', this.handleApproval);
    this.transport.on('exportChat', this.handleExportChat);
    this.transport.on('editMessage', this.handleEditMessage);
    this.transport.on('regenerateMessage', this.handleRegenerateMessage);
    this.transport.on('saveAsNote', this.handleSaveAsNote);
    this.transport.on('fillInput', this.handleFillInput);
    this.transport.on('attachItems', this.handleAttachItems);
    this.transport.on('researchStart', this.handleResearchStart);
    this.transport.on('researchCancel', this.handleResearchCancel);

    // Initialize renderers for React's useRenderers hook
    this.initRenderers(win);

    // CSS: loaded via <?xml-stylesheet?> in chatWindow.xhtml + nsIStyleSheetService in hooks.ts
    // React rendering: handled by chatWindow.js onLoad() using mainWindow.LeaderoReact (beaver pattern)
  }

  destroy(): void {
    if (this.win) {
      delete (this.win as any).leaderoAPI;
      delete (this.win as any).__bridgeTransport;
    }

    // Resolve any pending approvals with 'block' to unblock agent
    for (const [, { resolve }] of this.pendingApprovals) {
      resolve('block');
    }
    this.pendingApprovals.clear();

    this.transport?.destroy();
    this.transport = null;

    for (const cb of this.destroyCallbacks) {
      cb();
    }
    this.destroyCallbacks = [];
    this.win = null;
  }

  /** Initialize MathRenderer and DiagramRenderer for React bridge API */
  private initRenderers(win: Window): void {
    try {
      // Create a hidden iframe to provide a proper HTML document context.
      // mermaid.js (via d3) needs an HTML document for innerHTML operations;
      // the chat window's document is XUL where innerHTML throws NS_ERROR_FAILURE.
      const XHTML_NS = "http://www.w3.org/1999/xhtml";
      const iframe = win.document.createElementNS(XHTML_NS, "iframe") as HTMLIFrameElement;
      iframe.style.cssText = "display:none;width:0;height:0;border:none;position:absolute;";
      win.document.documentElement.appendChild(iframe);
      this.destroyCallbacks.push(() => {
        try { iframe.remove(); } catch {}
      });

      const iframeDoc = iframe.contentDocument;
      if (iframeDoc) {
        DiagramRenderer.getInstance().setHtmlDocument(iframeDoc);
        DiagramRenderer.getInstance().initialize();
      }
      MathRenderer.getInstance().initialize();
    } catch {}
  }

  updateSession(sessionId: string): void {
    this.sessionId = sessionId;
    this.notifyProgress({ type: 'session_changed', sessionId });
  }

  /** Add a system message (used by hooks.ts for action results) */
  async addSystemMessage(content: string): Promise<void> {
    const api = (this.win as any).leaderoAPI;
    if (!api) return;
    await api.chat.addMessage(this.sessionId, this.soulId, 'system', content);
    this.notifyProgress({ type: 'user_message_added', sessionId: this.sessionId });
  }

  /** Clear messages in current session (used by shortcuts) */
  async clearMessages(): Promise<void> {
    this.notifyProgress({ type: 'clear_messages', sessionId: this.sessionId });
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
    this.notifyProgress({ type: 'toggle_sidebar', sessionId: this.sessionId });
  }

  /** Send a structured notification via BridgeTransport + legacy CustomEvent */
  private notifyProgress(event: any): void {
    // Use transport for new React subscribers
    this.transport?.notify('progress', event);
    // Also dispatch legacy CustomEvent for useProgressEvents backward compat
    if (this.win) {
      const evt = new (this.win as any).CustomEvent('leadero:progress', { detail: event });
      this.win.dispatchEvent(evt);
    }
  }

  /** Dispatch a stream event via BridgeTransport */
  private notifyStream(event: any): void {
    this.transport?.notify('stream', event);
  }

  // --- Event Handlers -- delegate to backend modules ---

  private handleSendMessage = async (payload: any): Promise<void> => {
    const { content, sessionId, attachments, options, mode, customInstructions } = payload;
    const api = (this.win as any).leaderoAPI;
    if (!api) return;

    const sid = sessionId || this.sessionId;

    try {
      // Save user message
      await api.chat.addMessage(sid, this.soulId, 'user', content);
      this.notifyProgress({ type: 'user_message_added', sessionId: sid });

      // Signal execution start
      this.notifyProgress({ type: 'execution_start', sessionId: sid });

      // Load conversation history for context
      const history: ChatMessage[] = await api.chat.getMessages(sid);

      // Execute agent with iteration + stream callbacks
      const result = await api.agent.execute({
        message: content,
        soulId: this.soulId,
        mode: mode || 'agent',
        conversationHistory: history
          .filter((m: ChatMessage) => m.role === 'user' || m.role === 'assistant')
          .map((m: ChatMessage) => ({ role: m.role, content: m.content })),
        customInstructions: customInstructions || '',
        context: { sessionId: sid },
        onToolApproval: async (toolId: string, argsSummary: string) => {
          return this.requestApproval(toolId, argsSummary, sid);
        },
        onIteration: (iteration: number, info: any) => {
          this.notifyProgress({
            type: 'iteration',
            sessionId: sid,
            iteration,
            info,
          });
        },
        onStream: (event: any) => {
          this.notifyStream(event);
        },
        maxIterations: 20,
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

      // Signal execution end
      this.notifyProgress({ type: 'execution_end', sessionId: sid });

    } catch (err: any) {
      // Don't show error for user cancellation
      if (err?.message?.includes('abort') || err?.message?.includes('cancel')) {
        this.notifyProgress({ type: 'execution_end', sessionId: sid });
        return;
      }
      await api.chat.addMessage(sid, this.soulId, 'error', `Error: ${err.message}`);
      this.notifyProgress({ type: 'error', sessionId: sid, error: err.message });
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
    this.updateSession(sessionId);
  };

  private handleNewSession = async (payload: any): Promise<void> => {
    const { soulId, context } = payload;
    const api = (this.win as any).leaderoAPI;
    if (!api) return;

    const session = await api.chat.createSession(soulId || this.soulId, context);
    this.updateSession(session.id);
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
  };

  /** Request tool approval from the user via frontend UI */
  private requestApproval(toolId: string, argsSummary: string, sid: string): Promise<string> {
    const approvalId = `approval-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    return new Promise<string>((resolve) => {
      this.pendingApprovals.set(approvalId, { resolve });

      this.notifyProgress({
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
      this.notifyProgress({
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
      this.notifyProgress({ type: 'messages_updated', sessionId: this.sessionId });
    } catch (err: any) {
      this.notifyProgress({
        type: 'error',
        sessionId: this.sessionId,
        info: { message: `Edit failed: ${err.message}` },
      });
    }
  };

  private handleRegenerateMessage = async (payload: any): Promise<void> => {
    const { messageId } = payload;
    const api = (this.win as any).leaderoAPI;
    if (!api) return;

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
      this.notifyProgress({ type: 'execution_start', sessionId: this.sessionId });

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
        onIteration: (iteration: number, info: any) => {
          this.notifyProgress({ type: 'iteration', sessionId: this.sessionId, iteration, info });
        },
        onStream: (event: any) => {
          this.notifyStream(event);
        },
        maxIterations: 20,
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

      this.notifyProgress({ type: 'execution_end', sessionId: this.sessionId });
    } catch (err: any) {
      if (err?.message?.includes('abort') || err?.message?.includes('cancel')) {
        this.notifyProgress({ type: 'execution_end', sessionId: this.sessionId });
        return;
      }
      this.notifyProgress({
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
      this.notifyProgress({
        type: 'error',
        sessionId: this.sessionId,
        info: { message: `Save as note failed: ${err.message}` },
      });
    }
  };

  private handleFillInput = (_payload: any): void => {
    // React handles this internally via atom state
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
    const { config } = payload;
    const api = (this.win as any).leaderoAPI;
    if (!api) return;

    try {
      this.notifyProgress({ type: 'execution_start', sessionId: this.sessionId });

      await api.research.start(config, (event: any) => {
        this.notifyProgress({
          type: 'research_progress',
          sessionId: this.sessionId,
          info: event,
        });
      });

      this.notifyProgress({ type: 'execution_end', sessionId: this.sessionId });
    } catch (err: any) {
      this.notifyProgress({
        type: 'error',
        sessionId: this.sessionId,
        error: err.message,
      });
    }
  };

  private handleResearchCancel = (): void => {
    const api = (this.win as any).leaderoAPI;
    if (!api) return;
    api.research.cancel();
  };
}
