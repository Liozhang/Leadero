/**
 * CrossDomainEngine — Orchestrates the 4-phase cross-domain analysis pipeline.
 *
 * Phase 1: ConceptAbstractor — abstract user's problem into concept tags
 * Phase 2: CrossDomainMatcher — find isomorphic solutions in other domains
 * Phase 3: MigrationAssessor — evaluate migration feasibility
 * Phase 4: ReportGenerator — aggregate results into structured report
 *
 * Uses async generators for streaming progress to the frontend via Bridge.
 */

import { CrossDomainSession, PipelineProgress, ConceptAbstraction,
         CrossDomainCandidate, ReasoningStep, AnalysisError } from '../../types/crossdomain';
import { ConceptAbstractor } from './ConceptAbstractor';
import { CrossDomainMatcher, MatchingResult } from './CrossDomainMatcher';
import { MigrationAssessor } from './MigrationAssessor';
import { ReportGenerator } from './ReportGenerator';
import { CrossDomainStore } from './CrossDomainStore';
import { generateId } from '../../core/utils/id';
import progressTracker from '../../core/progress/ProgressTracker';

export class CrossDomainEngine {
  private static instance: CrossDomainEngine | null = null;

  static getInstance(): CrossDomainEngine {
    if (!CrossDomainEngine.instance) {
      CrossDomainEngine.instance = new CrossDomainEngine();
    }
    return CrossDomainEngine.instance;
  }
  private abstractor: ConceptAbstractor;
  private matcher: CrossDomainMatcher;
  private assessor: MigrationAssessor;
  private reporter: ReportGenerator;
  private store: CrossDomainStore;
  private progressCallback?: (progress: PipelineProgress) => void;

  constructor() {
    this.abstractor = new ConceptAbstractor();
    this.matcher = new CrossDomainMatcher();
    this.assessor = new MigrationAssessor();
    this.reporter = new ReportGenerator();
    this.store = CrossDomainStore.getInstance();
  }

  onProgress(callback: (progress: PipelineProgress) => void): void {
    this.progressCallback = callback;
  }

  private emitProgress(phase: PipelineProgress['phase'], data: unknown): void {
    this.progressCallback?.({ sessionId: '', phase, data });
  }

  async createSession(
    problemDescription: string,
    hints?: { domain?: string; constraints?: string[]; goal?: string }
  ): Promise<CrossDomainSession> {
    const id = generateId('cds');
    const title = problemDescription.slice(0, 80) + (problemDescription.length > 80 ? '...' : '');
    await this.store.createSession({ id, title, problemDescription, domainHints: hints });
    return {
      id, title, status: 'draft', problemDescription,
      domainHints: hints, createdAt: Date.now(), updatedAt: Date.now(),
    };
  }

  /**
   * Execute the full analysis pipeline as an async generator.
   * Each phase yields progress events for streaming to the frontend.
   */
  async *runAnalysis(sessionId: string): AsyncGenerator<PipelineProgress, void, unknown> {
    const session = await this.store.getSession(sessionId);
    if (!session) throw new Error(`Session not found: ${sessionId}`);
    await this.store.updateSessionStatus(sessionId, 'analyzing');

    try {
      yield* this.runAbstraction(sessionId, session);
      yield* this.runMatching(sessionId);
      yield* this.runAssessment(sessionId);
      yield* this.runReport(sessionId);
    } catch (error) {
      await this.store.updateSessionStatus(sessionId, 'draft');
      yield {
        sessionId,
        phase: 'report',
        data: {
          status: 'error',
          error: {
            phase: 'unknown',
            message: error instanceof Error ? error.message : String(error),
            recoverable: false,
          },
        },
      };
    }
  }

  private async *runAbstraction(
    sessionId: string,
    session: { problemDescription: string; domainHints?: Record<string, unknown> }
  ): AsyncGenerator<PipelineProgress> {
    const progressId = progressTracker.start({
      type: 'custom', name: 'cross-domain-abstraction',
      message: '正在分析问题结构...', total: 4,
    });

    try {
      yield { sessionId, phase: 'abstraction', data: { status: 'starting', message: '正在分析问题结构...' } };

      const systemPrompt = this.abstractor.buildSystemPrompt();
      const userMessage = this.abstractor.buildUserMessage(session.problemDescription, session.domainHints);

      const msgId = generateId('msg');
      await this.store.addMessage({
        id: msgId, sessionId, role: 'assistant',
        content: '正在分析问题的结构特征...',
        messageType: 'analysis_progress',
        metadata: { phase: 'abstraction', status: 'in_progress' },
      });

      // TODO: AgentEngine integration
      // const result = await AgentEngine.execute(systemPrompt, userMessage, [zotero_search, web_search]);
      const abstraction = this.abstractor.abstract(session.problemDescription, session.domainHints);

      progressTracker.update(progressId, { message: '概念抽象完成', current: 1 });

      await this.store.addMessage({
        id: generateId('msg'), sessionId, role: 'assistant',
        content: `概念标签: ${abstraction.conceptTags.join(', ')}。结构类型: ${abstraction.structureType}`,
        messageType: 'concept_abstraction',
        metadata: { abstraction },
      });

      yield { sessionId, phase: 'abstraction', data: { status: 'complete', abstraction } };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      progressTracker.fail(progressId, errMsg);
      yield {
        sessionId, phase: 'abstraction',
        data: { status: 'error', error: { phase: 'abstraction', message: errMsg, recoverable: true } },
      };
    } finally {
      progressTracker.complete(progressId);
    }
  }

  private async *runMatching(sessionId: string): AsyncGenerator<PipelineProgress> {
    const progressId = progressTracker.start({
      type: 'custom', name: 'cross-domain-matching',
      message: '搜索跨领域同构解法...',
    });

    try {
      yield { sessionId, phase: 'matching', data: { status: 'starting', message: '搜索跨领域同构解法...' } };

      const messages = await this.store.getMessages(sessionId);
      const abstractionMsg = messages.find(m => m.messageType === 'concept_abstraction');
      if (!abstractionMsg?.metadata?.abstraction) {
        throw new Error('Abstraction not found');
      }
      const abstraction = abstractionMsg.metadata.abstraction as ConceptAbstraction;
      const relevantIsomorphisms = this.matcher.findRelevantIsomorphisms(abstraction.conceptTags);

      progressTracker.update(progressId, { message: `找到 ${relevantIsomorphisms.length} 个相关概念映射` });

      await this.store.addMessage({
        id: generateId('msg'), sessionId, role: 'assistant',
        content: `找到 ${relevantIsomorphisms.length} 个相关概念映射，正在搜索跨领域候选方法...`,
        messageType: 'analysis_progress',
        metadata: { phase: 'matching', relevantConcepts: relevantIsomorphisms.map(i => i.concept) },
      });

      // TODO: AgentEngine integration
      const matchingResult: MatchingResult = { candidates: [], reasoningChain: [] };

      progressTracker.update(progressId, { message: `找到 ${matchingResult.candidates.length} 个候选方法`, current: 2 });

      await this.store.addMessage({
        id: generateId('msg'), sessionId, role: 'assistant',
        content: `找到 ${matchingResult.candidates.length} 个跨领域候选方法。`,
        messageType: 'cross_domain_candidates',
        metadata: { candidates: matchingResult.candidates },
      });

      yield { sessionId, phase: 'matching', data: { status: 'complete', candidates: matchingResult.candidates } };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      progressTracker.fail(progressId, errMsg);
      yield {
        sessionId, phase: 'matching',
        data: { status: 'error', error: { phase: 'matching', message: errMsg, recoverable: true } },
      };
    } finally {
      progressTracker.complete(progressId);
    }
  }

  private async *runAssessment(sessionId: string): AsyncGenerator<PipelineProgress> {
    const progressId = progressTracker.start({
      type: 'custom', name: 'cross-domain-assessment',
      message: '评估迁移可行性...',
    });

    try {
      yield { sessionId, phase: 'assessment', data: { status: 'starting', message: '评估迁移可行性...' } };

      const messages = await this.store.getMessages(sessionId);
      const candidatesMsg = messages.find(m => m.messageType === 'cross_domain_candidates');
      if (!candidatesMsg?.metadata?.candidates) {
        yield { sessionId, phase: 'assessment', data: { status: 'skipped', reason: 'no candidates' } };
        progressTracker.complete(progressId);
        return;
      }
      const candidates = candidatesMsg.metadata.candidates as CrossDomainCandidate[];

      // TODO: AgentEngine integration
      const assessed: Array<CrossDomainCandidate & { assessmentNotes: string; feasibilitySummary: string }> =
        candidates.map(c => ({ ...c, assessmentNotes: '待评估', feasibilitySummary: '待评估' }));

      progressTracker.update(progressId, { message: `完成 ${assessed.length} 个候选评估`, current: 3 });

      await this.store.addMessage({
        id: generateId('msg'), sessionId, role: 'assistant',
        content: `完成 ${assessed.length} 个候选方法的迁移可行性评估。`,
        messageType: 'migration_assessment',
        metadata: { assessments: assessed },
      });

      yield { sessionId, phase: 'assessment', data: { status: 'complete', assessments: assessed } };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      progressTracker.fail(progressId, errMsg);
      yield {
        sessionId, phase: 'assessment',
        data: { status: 'error', error: { phase: 'assessment', message: errMsg, recoverable: true } },
      };
    } finally {
      progressTracker.complete(progressId);
    }
  }

  private async *runReport(sessionId: string): AsyncGenerator<PipelineProgress> {
    const progressId = progressTracker.start({
      type: 'custom', name: 'cross-domain-report',
      message: '生成分析报告...',
    });

    try {
      yield { sessionId, phase: 'report', data: { status: 'starting', message: '生成分析报告...' } };

      const messages = await this.store.getMessages(sessionId);
      const abstractionMsg = messages.find(m => m.messageType === 'concept_abstraction');
      const candidatesMsg = messages.find(m => m.messageType === 'cross_domain_candidates');
      const assessmentMsg = messages.find(m => m.messageType === 'migration_assessment');

      if (!abstractionMsg || !candidatesMsg) {
        throw new Error('缺少前置阶段结果');
      }

      const abstraction = abstractionMsg.metadata?.abstraction as ConceptAbstraction;
      type CandidateLike = CrossDomainCandidate & { assessmentNotes?: string; feasibilitySummary?: string };
      let candidates: CandidateLike[] = (candidatesMsg.metadata?.candidates as CrossDomainCandidate[]) ?? [];
      if (assessmentMsg?.metadata?.assessments) {
        candidates = assessmentMsg.metadata.assessments as CandidateLike[];
      }

      const reasoningChain: ReasoningStep[] = [];
      for (const tag of abstraction.conceptTags) {
        reasoningChain.push({ from: '用户问题', to: tag, relation: '包含概念', explanation: `问题涉及概念: ${tag}`, hop: 0 });
      }

      const report = this.reporter.generate(sessionId, abstraction, candidates, reasoningChain);
      await this.store.saveReport(report);
      await this.store.updateSessionStatus(sessionId, 'completed');

      progressTracker.update(progressId, { message: '报告生成完成', current: 4 });

      const summary = this.reporter.generateSummary(report);
      await this.store.addMessage({
        id: generateId('msg'), sessionId, role: 'assistant',
        content: summary, messageType: 'analysis_report',
        metadata: { reportId: report.id },
      });

      yield { sessionId, phase: 'report', data: { status: 'complete', report } };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      progressTracker.fail(progressId, errMsg);
      yield {
        sessionId, phase: 'report',
        data: { status: 'error', error: { phase: 'report', message: errMsg, recoverable: false } },
      };
    } finally {
      progressTracker.complete(progressId);
    }
  }

  /**
   * Discussion mode — continuous conversation based on report context.
   */
  async discuss(sessionId: string, userMessage: string): Promise<string> {
    const session = await this.store.getSession(sessionId);
    const report = await this.store.getReport(sessionId);
    if (!session || !report) throw new Error('Session or report not found');

    const reportSummary = new ReportGenerator().generateSummary(report);

    await this.store.addMessage({
      id: generateId('msg'), sessionId, role: 'user',
      content: userMessage, messageType: 'discussion',
    });

    // TODO: AgentEngine integration
    const response = '[讨论回复 - 待接入 AgentEngine]';

    await this.store.addMessage({
      id: generateId('msg'), sessionId, role: 'assistant',
      content: response, messageType: 'discussion',
    });

    return response;
  }
}
