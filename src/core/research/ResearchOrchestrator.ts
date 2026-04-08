/**
 * ResearchOrchestrator - Coordinates the 4-stage deep research pipeline
 *
 * Stage 1: Planning   - AI decomposes question into sub-questions
 * Stage 2: Execution  - Per-sub-question agent loops (parallel, max 3)
 * Stage 3: Critique   - Evaluate completeness, optionally补充 research
 * Stage 4: Synthesis  - Generate final structured report
 *
 * Session state persisted via MemoryStore (soulId='research-sessions').
 * Progress tracked via ProgressQueue.
 */

import AIProviderRegistry from '../ai/AIProviderRegistry';
import MemoryStore from '../memory/MemoryStore';
import promptTemplateManager from '../prompt/PromptTemplateManager';
import {
  createProgressQueue,
  updateProgress,
  completeQueue,
  failQueue,
} from '../../utils/progressQueue';

import researchCritic from './ResearchCritic';
import { FALLBACK_PLANNING_PROMPT, FALLBACK_SYNTHESIS_PROMPT } from './prompts';

import type {
  ResearchConfig,
  ResearchPlan,
  ResearchResult,
  ResearchSession,
  SubQuestion,
  SubQuestionResult,
} from './types';
import { z } from 'zod';

// --- Zod Schemas ---

const SubQuestionSchema = z.object({
  id: z.string(),
  question: z.string(),
  searchQueries: z.array(z.string()),
  strategy: z.enum(['academic-first', 'web-augmented', 'citation-tracing', 'library-first']),
  dependsOn: z.array(z.string()).default([]),
});

const ResearchPlanSchema = z.object({
  question: z.string(),
  subQuestions: z.array(SubQuestionSchema).min(2).max(7),
  suggestedMaxPapers: z.number().default(50),
  requireWebSearch: z.boolean().default(true),
  rationale: z.string(),
});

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
    onProgress?: (stage: string, detail: string) => void,
  ): Promise<ResearchResult> {
    const sessionId = `research-${Date.now()}`;
    this.activeSessionId = sessionId;
    this.cancelRequested = false;

    await this.saveSession(sessionId, {
      sessionId,
      question: config.question,
      status: 'planning',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      config,
    });

    const queueId = createProgressQueue(
      `深度研究: ${config.question.slice(0, 30)}...`,
      4,
      'chrome://zotero/skin/16/universal/process.svg',
    );

    const report = (detail: string) => {
      onProgress?.('progress', detail);
    };

    try {
      // === Stage 1: Planning ===
      this.checkCancel();
      report('分解研究问题...');
      const plan = await this.planResearch(config, sessionId);
      updateProgress(queueId, 1, `规划完成: ${plan.subQuestions.length} 个子问题`);
      report(`分解为 ${plan.subQuestions.length} 个子问题`);

      // === Stage 2: Execution ===
      this.checkCancel();
      const results = await this.executeSubQuestions(
        plan.subQuestions,
        config,
        sessionId,
        queueId,
        report,
      );

      // === Stage 3: Critique ===
      this.checkCancel();
      report('评估研究质量...');
      updateProgress(queueId, 3, '质量评估中...');
      const critique = await researchCritic.evaluate(
        config.question,
        plan.subQuestions,
        results,
      );

      // Supplementary research if needed (max 1 round)
      if (critique.needsMoreResearch && critique.suggestedFollowUps.length > 0) {
        report(`补充研究: ${critique.suggestedFollowUps.length} 个新子问题`);
        const gapResults = await this.executeSubQuestions(
          critique.suggestedFollowUps,
          config,
          sessionId,
          queueId,
          report,
        );
        results.push(...gapResults);
      }

      // === Stage 4: Synthesis ===
      this.checkCancel();
      report('生成最终报告...');
      updateProgress(queueId, 4, '生成报告...');
      const finalReport = await this.synthesizeReport(
        config.question,
        plan,
        results,
        sessionId,
      );

      await this.saveSession(sessionId, {
        status: 'completed',
        completedAt: Date.now(),
        updatedAt: Date.now(),
      });
      completeQueue(queueId, '研究完成');
      report('研究完成');

      return { sessionId, report: finalReport, critique };
    } catch (error: any) {
      if (error.message === 'cancelled') {
        await this.saveSession(sessionId, {
          status: 'cancelled',
          updatedAt: Date.now(),
        });
        failQueue(queueId, '研究已取消');
        report('研究已取消');
        return { sessionId, report: null, critique: null, cancelled: true };
      }

      await this.saveSession(sessionId, {
        status: 'failed',
        error: error.message,
        updatedAt: Date.now(),
      });
      failQueue(queueId, `研究失败: ${error.message}`);
      report(`研究失败: ${error.message}`);
      throw error;
    } finally {
      this.activeSessionId = null;
    }
  }

  cancel(): void {
    this.cancelRequested = true;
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

  // --- Stage 1: Planning ---

  private async planResearch(
    config: ResearchConfig,
    sessionId: string,
  ): Promise<ResearchPlan> {
    const provider = AIProviderRegistry.getProviderForFeature('agent');
    if (!provider) {
      throw new Error('No AI provider configured for agent mode. Set an API key in preferences.');
    }

    const template = promptTemplateManager.getTemplate('research-planning');
    const systemPrompt = template?.content || FALLBACK_PLANNING_PROMPT;

    const collectionContext = config.collectionId
      ? `\n限定集合 ID: ${config.collectionId}（优先使用该集合中的文献）`
      : '';

    const result = await provider.generateObject(
      {
        messages: [
          { role: 'system' as const, content: systemPrompt },
          {
            role: 'user' as const,
            content: `研究问题: ${config.question}${collectionContext}`,
          },
        ],
      },
      ResearchPlanSchema,
    );

    const plan = result.object as ResearchPlan;
    await this.saveSession(sessionId, { plan, status: 'executing', updatedAt: Date.now() });
    return plan;
  }

  // --- Stage 2: Execution ---

  private async executeSubQuestions(
    subQuestions: SubQuestion[],
    config: ResearchConfig,
    sessionId: string,
    queueId: string,
    report: (detail: string) => void,
  ): Promise<SubQuestionResult[]> {
    const independent = subQuestions.filter((sq) => sq.dependsOn.length === 0);
    const dependent = subQuestions.filter((sq) => sq.dependsOn.length > 0);
    const total = subQuestions.length;

    const results: SubQuestionResult[] = [];

    // Batch 1: independent sub-questions (parallel)
    if (independent.length > 0) {
      const batch1 = await this.executeBatch(
        independent,
        config,
        sessionId,
        0,
        total,
        queueId,
        report,
      );
      results.push(...batch1);
    }

    // Batch 2: dependent sub-questions (after dependencies are met)
    if (dependent.length > 0) {
      const batch2 = await this.executeBatch(
        dependent,
        config,
        sessionId,
        independent.length,
        total,
        queueId,
        report,
      );
      results.push(...batch2);
    }

    return results;
  }

  private async executeBatch(
    subQuestions: SubQuestion[],
    config: ResearchConfig,
    sessionId: string,
    offset: number,
    total: number,
    queueId: string,
    report: (detail: string) => void,
  ): Promise<SubQuestionResult[]> {
    const maxConcurrent = 3;
    const results: SubQuestionResult[] = [];

    for (let i = 0; i < subQuestions.length; i += maxConcurrent) {
      this.checkCancel();

      const batch = subQuestions.slice(i, i + maxConcurrent);
      const settled = await Promise.allSettled(
        batch.map((sq) => this.executeSingleSubQuestion(sq, config, sessionId)),
      );

      for (const r of settled) {
        if (r.status === 'fulfilled') {
          results.push(r.value);
        } else {
          // Record failure but continue with other sub-questions
          results.push({
            subQuestionId: batch[settled.indexOf(r)]?.id || 'unknown',
            answer: '',
            papersUsed: [],
            webSourcesUsed: [],
            status: 'failed',
          });
        }
      }

      const completed = offset + Math.min(i + maxConcurrent, subQuestions.length);
      updateProgress(queueId, 2, `执行研究 (${completed}/${total})`);
      report(`子问题进度: ${completed}/${total}`);
    }

    return results;
  }

  private async executeSingleSubQuestion(
    sq: SubQuestion,
    config: ResearchConfig,
    sessionId: string,
  ): Promise<SubQuestionResult> {
    // Create a new AgentEngine instance for each sub-question
    // to avoid state conflicts with the singleton
    const AgentModule = await import('../agent/AgentEngine');
    const SubAgent = (AgentModule as any).AgentEngine;
    if (!SubAgent) {
      // Fallback: use the default singleton (not ideal but functional)
      const defaultAgent = (AgentModule as any).default;
      if (!defaultAgent) {
        throw new Error('Failed to load AgentEngine');
      }
      return this.executeWithAgent(defaultAgent, sq, config, sessionId);
    }

    const agent = new SubAgent();
    return this.executeWithAgent(agent, sq, config, sessionId);
  }

  private async executeWithAgent(
    agent: any,
    sq: SubQuestion,
    config: ResearchConfig,
    sessionId: string,
  ): Promise<SubQuestionResult> {
    const template = promptTemplateManager.getTemplate('research-execution');
    const customInstructions = template?.content || (await import('./prompts')).FALLBACK_EXECUTION_PROMPT;

    const contextParts: string[] = [];
    if (config.collectionId) {
      contextParts.push(`Current collection ID: ${config.collectionId}`);
    }
    if (config.selectedItems && config.selectedItems.length > 0) {
      contextParts.push(`Selected item IDs: [${config.selectedItems.join(', ')}]`);
    }

    const userMessage = [
      `## 研究子问题`,
      sq.question,
      '',
      '## 建议搜索关键词',
      sq.searchQueries.map((q) => `- ${q}`).join('\n'),
      contextParts.length > 0 ? `\n## Context\n${contextParts.join('\n')}` : '',
    ].join('\n');

    try {
      const result = await agent.execute({
        message: userMessage,
        mode: 'agent' as const,
        soulId: `research-${sessionId}`,
        customInstructions,
        context: {
          collectionId: config.collectionId,
          selectedItems: config.selectedItems,
        },
      });

      // Save result to MemoryStore
      await MemoryStore.create({
        id: `${sessionId}-result-${sq.id}`,
        soulId: 'research-sessions',
        tier: 'facts',
        key: 'sub-results',
        content: JSON.stringify({
          subQuestionId: sq.id,
          answer: result.content || '',
          iterations: result.iterations,
        }),
        timestamp: Date.now(),
      });

      return {
        subQuestionId: sq.id,
        answer: result.content || '',
        papersUsed: (result.actions || [])
          .filter((a: any) => a.toolName === 'create-note' || a.toolName === 'import-article')
          .map((a: any) => a.arguments?.itemId)
          .filter(Boolean) as number[],
        webSourcesUsed: [],
        status: 'completed' as const,
      };
    } catch (error: any) {
      return {
        subQuestionId: sq.id,
        answer: `Sub-question failed: ${error.message}`,
        papersUsed: [],
        webSourcesUsed: [],
        status: 'failed' as const,
      };
    }
  }

  // --- Stage 4: Synthesis ---

  private async synthesizeReport(
    question: string,
    plan: ResearchPlan,
    results: SubQuestionResult[],
    sessionId: string,
  ) {
    const AgentModule = await import('../agent/AgentEngine');
    const SubAgent = (AgentModule as any).AgentEngine;
    if (!SubAgent) {
      const defaultAgent = (AgentModule as any).default;
      return this.synthesizeWithAgent(defaultAgent, question, plan, results, sessionId);
    }
    const agent = new SubAgent();
    return this.synthesizeWithAgent(agent, question, plan, results, sessionId);
  }

  private async synthesizeWithAgent(
    agent: any,
    question: string,
    plan: ResearchPlan,
    results: SubQuestionResult[],
    sessionId: string,
  ) {
    const template = promptTemplateManager.getTemplate('research-synthesis');
    const customInstructions = template?.content || (await import('./prompts')).FALLBACK_SYNTHESIS_PROMPT;

    // Build synthesis context from all sub-question results
    const findings = results
      .filter((r) => r.status === 'completed' && r.answer)
      .map(
        (r) =>
          `### ${plan.subQuestions.find((sq) => sq.id === r.subQuestionId)?.question || r.subQuestionId}\n${r.answer.slice(0, 3000)}`,
      );

    const userMessage = [
      '## 原始研究问题',
      question,
      '',
      '## 所有子问题的研究发现',
      ...findings,
      '',
      '请基于以上发现生成结构化研究报告，并使用 create-note 保存为 Zotero 笔记。',
    ].join('\n');

    const result = await agent.execute({
      message: userMessage,
      mode: 'agent' as const,
      soulId: `research-${sessionId}`,
      customInstructions,
    });

    return {
      sessionId,
      title: `研究报告: ${question.slice(0, 50)}`,
      sections: [] as any[],
      bibliography: [] as any[],
      summary: (result.content || '').slice(0, 500),
      confidence: 0,
      generatedAt: Date.now(),
    };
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
