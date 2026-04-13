/**
 * ResearchOrchestrator - Deep research using Tongyi DeepResearch architecture
 *
 * Single continuous agent loop (up to 100 iterations) where the model autonomously
 * decides what to search, read, and when to synthesize. No pre-decomposition of
 * sub-questions — the agent drives the entire research process.
 *
 * Key mechanisms (implemented in AgentEngine):
 * - Context compression (WebResummer): compress history at 90% context limit
 * - Force answer: inject forced synthesis at 95% context limit
 * - Structured evidence extraction: two-stage PDF text processing
 *
 * Session state persisted via MemoryStore (soulId='research-sessions').
 * Progress tracked via ProgressQueue.
 */

import MemoryStore from '../memory/MemoryStore';
import AgentEngine from '../agent/AgentEngine';
import promptTemplateManager from '../prompt/PromptTemplateManager';
import {
  createProgressQueue,
  updateProgress,
  completeQueue,
  failQueue,
} from '../../utils/progressQueue';

import { FALLBACK_RESEARCH_SYSTEM_PROMPT } from './prompts';
import researchGraphTracker from './ResearchGraphTracker';

import type {
  ResearchConfig,
  ResearchResult,
  ResearchSession,
  ResearchProgressEvent,
  ResearchReport,
} from './types';
import type { AgentAction } from '../../types/agent';

// --- Orchestrator ---

class ResearchOrchestrator {
  private static instance: ResearchOrchestrator;
  private activeSessionId: string | null = null;
  private cancelRequested = false;

  private constructor() {}

  static getInstance(): ResearchOrchestrator {
    if (!ResearchOrchestrator.instance) {
      ResearchOrchestrator.instance = new ResearchOrchestrator();
    }
    return ResearchOrchestrator.instance;
  }

  async initialize(): Promise<void> {
    // No special initialization needed — MemoryStore is initialized by hooks.ts
  }

  // --- Public API ---

  async startResearch(
    config: ResearchConfig,
    onProgress?: (event: ResearchProgressEvent) => void,
  ): Promise<ResearchResult> {
    const sessionId = `research-${Date.now()}`;
    this.activeSessionId = sessionId;
    this.cancelRequested = false;
    researchGraphTracker.reset();
    await researchGraphTracker.setSeedTerms(config.question);

    await this.saveSession(sessionId, {
      sessionId,
      question: config.question,
      status: 'executing',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      config,
    });

    const queueId = createProgressQueue(
      `深度研究: ${config.question.slice(0, 30)}...`,
      1,
      'chrome://zotero/skin/16/universal/process.svg',
    );

    const report = (detail: string, iteration?: number) => {
      onProgress?.({ stage: 'researching', type: 'detail', detail, iteration });
      updateProgress(queueId, 1, detail);
    };

    try {
      this.checkCancel();
      report('正在启动深度研究 agent...');

      // Load AgentEngine — use singleton default export so cancelStream() targets the same instance
      const AgentModule = await import('../agent/AgentEngine');
      const agent = (AgentModule as any).default;

      const maxIterations = 100;

      const result = await agent.execute({
        message: this.buildResearchMessage(config),
        mode: 'agent',
        soulId: `research-${sessionId}`,
        customInstructions: this.getResearchSystemPrompt(),
        maxIterations,
        enableContextCompression: true,
        enableForceAnswer: true,
        onIteration: (iteration: number, info: { status: string; tools?: any[]; lastTool?: any }) => {
          report(`iter-${iteration}-${info.status}`, iteration);

          // Feed all tool calls to graph tracker
          const tools = info.tools || (info.lastTool ? [info.lastTool] : []);
          for (const tool of tools) {
            researchGraphTracker.update(
              tool.name,
              tool.arguments,
              tool.result,
              tool.success,
              iteration,
            );
          }

          // Emit graph update if tracker has data
          if (tools.length > 0) {
            const mermaid = researchGraphTracker.getMermaid();
            if (mermaid.keywordNetwork || mermaid.searchFlow) {
              onProgress?.({
                stage: 'researching',
                type: 'graph',
                detail: `iter-${iteration}-${info.status}`,
                iteration,
                statusCode: info.status,
                keywordGraph: mermaid.keywordNetwork,
                flowGraph: mermaid.searchFlow,
              });
            }
          }
        },
        context: {
          collectionId: config.collectionId,
          selectedItems: config.selectedItems,
        },
      });

      // Check if cancelled during agent execution
      this.checkCancel();

      // Build keyword network from all collected content (post-completion)
      const allContent = this.collectResearchContent(config.question, result.actions || []);
      await researchGraphTracker.buildKeywordNetworkFromContent(allContent);

      // Build report from result
      const report_data = this.buildReport(sessionId, config.question, result.content, result.actions || []);

      await this.saveSession(sessionId, {
        status: 'completed',
        completedAt: Date.now(),
        updatedAt: Date.now(),
      });
      completeQueue(queueId, '研究完成');
      onProgress?.({ stage: 'done', type: 'stage', detail: '研究完成' });

      // Save research graph as Zotero note
      this.saveGraphNote(config.question).catch(() => {});

      return { sessionId, report: report_data, critique: null };
    } catch (error: any) {
      if (error.message === 'cancelled') {
        await this.saveSession(sessionId, {
          status: 'cancelled',
          updatedAt: Date.now(),
        });
        failQueue(queueId, '研究已取消');
        onProgress?.({ stage: 'error', type: 'stage', detail: '研究已取消' });
        return { sessionId, report: null, critique: null, cancelled: true };
      }

      await this.saveSession(sessionId, {
        status: 'failed',
        error: error.message,
        updatedAt: Date.now(),
      });
      failQueue(queueId, `研究失败: ${error.message}`);
      onProgress?.({ stage: 'error', type: 'stage', detail: `研究失败: ${error.message}` });
      throw error;
    } finally {
      this.activeSessionId = null;
    }
  }

  cancel(): void {
    this.cancelRequested = true;
    // Also cancel the singleton AgentEngine's cancelToken
    AgentEngine.cancelStream();
  }

  getActiveSessionId(): string | null {
    return this.activeSessionId;
  }

  async listSessions(): Promise<ResearchSession[]> {
    const entries = await MemoryStore.query({
      soulId: 'research-sessions',
      tier: 'facts',
      key: 'session-meta',
    });

    return entries
      .map((entry) => {
        try {
          return JSON.parse(entry.content) as ResearchSession;
        } catch {
          return null;
        }
      })
      .filter((s): s is ResearchSession => s !== null)
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  async getSession(sessionId: string): Promise<ResearchSession | null> {
    const entry = await MemoryStore.get(`research-${sessionId}`);
    if (!entry) return null;
    try {
      return JSON.parse(entry.content) as ResearchSession;
    } catch {
      return null;
    }
  }

  // --- Research Message & Prompt ---

  private buildResearchMessage(config: ResearchConfig): string {
    const parts = [
      `## 研究问题\n${config.question}`,
    ];

    if (config.scope) {
      parts.push(`\n## 研究范围\n${config.scope}`);
    }
    if (config.constraints) {
      parts.push(`\n## 约束条件\n${config.constraints}`);
    }
    if (config.collectionId) {
      parts.push(`\n## Zotero 集合\n请优先搜索集合 ID ${config.collectionId} 中的文献`);
    }
    if (config.selectedItems?.length) {
      parts.push(`\n## 指定文献\n用户已选择: [${config.selectedItems.join(', ')}]`);
    }

    parts.push(
      '\n\n请使用可用工具进行全面深入的研究。当你认为已收集足够信息时，给出基于证据的综合回答，并使用 create-note 工具保存为 Zotero 笔记。',
    );
    return parts.join('\n');
  }

  private getResearchSystemPrompt(): string {
    const template = promptTemplateManager.getTemplate('research-execution');
    return template?.content || FALLBACK_RESEARCH_SYSTEM_PROMPT;
  }

  // --- Report Building ---

  /**
   * Collect all research content (question + search queries + paper titles) for keyword network.
   */
  private collectResearchContent(question: string, actions: AgentAction[]): string {
    const parts: string[] = [question];

    for (const action of actions) {
      if (action.toolName === "search-web" || action.toolName === "search-library" || action.toolName === "search-academic-literature") {
        try {
          const args = typeof action.arguments === "string" ? JSON.parse(action.arguments) : action.arguments;
          if (args?.query) parts.push(args.query);
        } catch { /* skip */ }

        if (action.result && action.success) {
          try {
            const parsed = JSON.parse(action.result);
            // Extract titles from search results
            const items: any[] = parsed.results || parsed.items || parsed.articles || [];
            for (const item of items.slice(0, 5)) {
              if (item.title) parts.push(item.title);
            }
          } catch { /* skip */ }
        }
      }
    }

    return parts.join("\n");
  }

  private buildReport(
    sessionId: string,
    question: string,
    content: string | undefined,
    actions: AgentAction[],
  ): ResearchReport {
    // Extract bibliography from actions that reference items
    const itemIds = actions
      .filter(a => a.success && a.toolName === 'get-pdf-text' && a.arguments?.itemId)
      .map(a => a.arguments.itemId as number);

    return {
      sessionId,
      title: `研究报告: ${question.slice(0, 50)}`,
      sections: [],
      bibliography: itemIds.map(id => ({ itemId: id, citation: `[Item ${id}](zotero://select?itemId=${id})` })),
      summary: (content || '').slice(0, 500),
      fullContent: content || '',
      confidence: 0,
      generatedAt: Date.now(),
    };
  }

  // --- Graph Note ---

  private async saveGraphNote(question: string): Promise<void> {
    const mermaid = researchGraphTracker.getMermaid();
    if (!mermaid.keywordNetwork && !mermaid.searchFlow) return;

    // Build pure HTML for Zotero note
    let html = `<h1>[研究图谱] ${question.slice(0, 60)}</h1>`;

    if (mermaid.searchFlow) {
      html += `<h2>搜索流程</h2><pre class="mermaid">${mermaid.searchFlow}</pre>`;
    }
    if (mermaid.keywordNetwork) {
      html += `<h2>关键词网络</h2><pre class="mermaid">${mermaid.keywordNetwork}</pre>`;
    }

    try {
      const note = new Zotero.Item("note");
      note.setNote(html);
      await note.saveTx();
    } catch {
      // Note saving is best-effort
    }
  }

  // --- Helpers ---

  private checkCancel(): void {
    if (this.cancelRequested) {
      throw new Error('cancelled');
    }
  }

  private async saveSession(sessionId: string, updates: Partial<ResearchSession>): Promise<void> {
    const existing = await this.getSession(sessionId);
    const session: ResearchSession = {
      sessionId,
      question: '',
      status: 'planning',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ...existing,
      ...updates,
    };

    await MemoryStore.create({
      id: `research-${sessionId}`,
      soulId: 'research-sessions',
      tier: 'facts',
      key: 'session-meta',
      content: JSON.stringify(session),
      timestamp: session.createdAt,
    });
  }
}

export default ResearchOrchestrator;
