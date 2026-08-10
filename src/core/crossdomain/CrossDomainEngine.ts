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
         CrossDomainCandidate, ReasoningStep } from '../../types/crossdomain';
import { ConceptAbstractor } from './ConceptAbstractor';
import { CrossDomainMatcher, MatchingResult } from './CrossDomainMatcher';
import { MigrationAssessor } from './MigrationAssessor';
import { ReportGenerator } from './ReportGenerator';
import { CrossDomainStore } from './CrossDomainStore';
import { generateId } from '../../core/utils/id';
import progressTracker from '../../core/progress/ProgressTracker';
import modelRouter from '../../core/ai/ModelRouter';
import ConfigManager from '../../utils/config/ConfigManager';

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

  constructor() {
    this.abstractor = new ConceptAbstractor();
    this.matcher = new CrossDomainMatcher();
    this.assessor = new MigrationAssessor();
    this.reporter = new ReportGenerator();
    this.store = CrossDomainStore.getInstance();
  }

  /**
   * Call LLM with system + user messages, return parsed JSON response.
   * Uses ModelRouter to resolve the agent feature provider.
   */
  private async callLLM(systemPrompt: string, userMessage: string): Promise<string> {
    const provider = modelRouter.resolve('crossdomain.analysis');
    if (!provider) {
      throw new Error('AI provider not configured for cross-domain analysis');
    }
    const model = ConfigManager.getModelForFeature('agent') || '';
    const result = await provider.execute({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
      model,
      maxTokens: 4096,
    });
    return result.content || '';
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

      // Call LLM to abstract the problem
      const llmResponse = await this.callLLM(systemPrompt, userMessage);
      const abstraction = this.parseAbstraction(llmResponse);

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

      // Call LLM to find cross-domain candidates
      const matcherSystemPrompt = this.matcher.buildSystemPrompt();
      const matcherUserMessage = this.matcher.buildUserMessage(abstraction);
      const matcherResponse = await this.callLLM(matcherSystemPrompt, matcherUserMessage);
      const matchingResult = this.parseMatchingResult(matcherResponse);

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

      // Call LLM to assess migration feasibility
      const assessorSystemPrompt = this.assessor.buildSystemPrompt();
      const assessorUserMessage = this.assessor.buildUserMessage(candidates);
      const assessorResponse = await this.callLLM(assessorSystemPrompt, assessorUserMessage);
      const assessed = this.parseAssessment(candidates, assessorResponse);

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

  // ── Public read/delete delegates (encapsulation boundary) ───────────
  //
  // The Bridge layer (LeaderoAPI.crossDomain.*) calls these instead of
  // reaching into the private `store` via type assertions. Each method is a
  // thin delegate to CrossDomainStore so the Engine remains the single
  // access surface for its data.

  /** List all cross-domain sessions (newest first). */
  async listSessions(): Promise<Array<{
    id: string; title: string; status: string;
    problemDescription: string; domainHints?: Record<string, unknown>;
    createdAt: number; updatedAt: number;
  }>> {
    return this.store.getSessions();
  }

  /** Fetch the ordered message history for a session. */
  async getSessionHistory(sessionId: string): Promise<Array<{
    id: string; sessionId: string; role: string; content: string;
    messageType: string; metadata?: Record<string, unknown>; createdAt: number;
  }>> {
    return this.store.getMessages(sessionId);
  }

  /** Delete a session and all of its messages/reports/entities. */
  async deleteSession(sessionId: string): Promise<void> {
    await this.store.deleteSession(sessionId);
  }

  /**
   * Persist a cross-domain candidate as a reusable entity.
   * Loads the session report, resolves the candidate by id, and stores it.
   * @returns the generated entity id, or throws if report/candidate missing.
   */
  async saveEntity(sessionId: string, candidateId: string): Promise<string> {
    const report = await this.store.getReport(sessionId);
    if (!report) throw new Error('Report not found');

    const candidate = (report.candidates as any[]).find((c) => c.id === candidateId);
    if (!candidate) throw new Error('Candidate not found');

    const entityId = `cde_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await this.store.createEntity({
      id: entityId,
      sessionId,
      name: candidate.name,
      domain: candidate.sourceDomain,
      type: 'method',
      description: candidate.coreIdea,
      conceptTags: (report.problemStructure as any)?.conceptTags ?? [],
      relatedDomains: [candidate.sourceDomain],
      references: candidate.references ?? [],
    });
    return entityId;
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

    // Call LLM for discussion response with report context
    const discussionPrompt = `你是一个跨领域分析助手。以下是用户之前的分析报告：

${reportSummary}

请基于报告内容回答用户的问题。如果用户询问某个候选方法的细节，引用报告中的相关内容。`;

    const response = await this.callLLM(discussionPrompt, userMessage);

    await this.store.addMessage({
      id: generateId('msg'), sessionId, role: 'assistant',
      content: response, messageType: 'discussion',
    });

    return response;
  }

  /** Parse LLM JSON response for concept abstraction */
  private parseAbstraction(llmResponse: string): ConceptAbstraction {
    try {
      // Extract JSON from response (LLM may wrap it in markdown code blocks)
      const jsonMatch = llmResponse.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('No JSON found in response');
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        problemStatement: parsed.problemStatement || '',
        conceptTags: Array.isArray(parsed.conceptTags) ? parsed.conceptTags : [],
        structureType: parsed.structureType || 'custom',
        constraints: Array.isArray(parsed.constraints) ? parsed.constraints : [],
      };
    } catch (_e) {
      // Fallback: return empty abstraction
      return { problemStatement: '', conceptTags: [], structureType: 'custom', constraints: [] };
    }
  }

  /** Parse LLM JSON response for cross-domain matching */
  private parseMatchingResult(llmResponse: string): MatchingResult {
    try {
      const jsonMatch = llmResponse.match(/\[[\s\S]*\]/);
      if (!jsonMatch) throw new Error('No JSON array found in response');
      const candidates = JSON.parse(jsonMatch[0]) as CrossDomainCandidate[];
      return { candidates: candidates.slice(0, 5), reasoningChain: [] };
    } catch (_e) {
      return { candidates: [], reasoningChain: [] };
    }
  }

  /** Parse LLM JSON response for migration assessment */
  private parseAssessment(
    candidates: CrossDomainCandidate[],
    llmResponse: string
  ): Array<CrossDomainCandidate & { assessmentNotes: string; feasibilitySummary: string }> {
    try {
      const jsonMatch = llmResponse.match(/\[[\s\S]*\]/);
      if (!jsonMatch) throw new Error('No JSON array found in response');
      const assessments = JSON.parse(jsonMatch[0]) as Array<{ id?: string; assessmentNotes?: string; feasibilitySummary?: string }>;
      // Index by id for robust merge (LLM may return fewer/different order items)
      const byId = new Map(assessments.filter(a => a.id).map(a => [a.id, a]));
      return candidates.map(c => {
        const a = byId.get(c.id);
        return {
          ...c,
          ...(a || {}),
          assessmentNotes: a?.assessmentNotes || '未评估',
          feasibilitySummary: a?.feasibilitySummary || '未评估',
        };
      });
    } catch (_e) {
      return candidates.map(c => ({ ...c, assessmentNotes: '评估失败', feasibilitySummary: '评估失败' }));
    }
  }
}
