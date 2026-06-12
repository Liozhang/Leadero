/**
 * ResearchOrchestrator - Multi-stage deep research pipeline
 *
 * 5-phase structured research:
 *   Phase 1: Exploration — broad survey, identify 3-8 key dimensions
 *   Phase 2: Deep Dive — per-dimension focused investigation (max 6 dimensions)
 *   Phase 3: Outline — structured report outline from all findings
 *   Phase 4: Section Writing — per-section draft (max 10 sections)
 *   Phase 5: Review — merge, polish, produce final report
 *
 * Cross-phase data passing:
 *   - EvidenceStore: shared instance (Zotero notes persist across phases)
 *   - Variable capture: phase outputs stored in JS variables
 *   - Prompt injection: evidence manifest injected into customInstructions
 *
 * Key mechanisms (implemented in AgentEngine):
 *   - Context compression (WebResummer): compress history at 90% context limit
 *   - Force answer: inject forced synthesis at 95% context limit
 *   - Execution lock: async mutex ensures sequential phase execution
 *   - cancelToken: freshly created per execute(), reset between phases
 *
 * Session state persisted via MemoryStore (soulId='research-sessions').
 * Progress tracked via ProgressQueue.
 */

import MemoryStore from '../memory/MemoryStore';
import promptTemplateManager from '../prompt/PromptTemplateManager';
import { runSearchPipeline } from '../search/SearchPipeline';
import {
  createProgressQueue,
  updateProgress,
  completeQueue,
  failQueue,
} from '../../utils/progressQueue';

import {
  FALLBACK_RESEARCH_SYSTEM_PROMPT,
  FALLBACK_EXPLORATION_PROMPT,
  FALLBACK_DEEP_DIVE_PROMPT,
  FALLBACK_OUTLINE_PROMPT,
  FALLBACK_SECTION_WRITING_PROMPT,
  FALLBACK_REVIEW_PROMPT,
} from './prompts';
import researchGraphTracker from './ResearchGraphTracker';
import { EvidenceStore } from './EvidenceStore';
import citationNetwork from './CitationNetwork';
import { LibraryContextBuilder } from './LibraryContext';

import type {
  ResearchConfig,
  ResearchResult,
  ResearchSession,
  ResearchProgressEvent,
  ResearchReport,
  BibliographyEntry,
  EvidenceEntry,
  ResearchPhaseName,
  ResearchPhaseInfo,
  ResearchPhaseState,
  LearningsEntry,
} from './types';
import type { AgentAction } from '../../types/agent';
import type { AgentEngine } from '../agent/AgentEngine';
import type { FusionPaper, PipelineResult } from '../search/SearchPipeline';
import { noteMarkdownToHtml } from '../../utils/markdown';
import { escapeHtml } from '../../utils/escapeHtml';
import { getString } from '../../utils/locale';

/** Max dimensions for deep dive (Phase 2) */
const MAX_DIMENSIONS = 10;
/** Max sections for writing (Phase 4) */
const MAX_SECTIONS = 10;

// ── Per-phase allowed tools ─────────────────────────────────────────
// Restricts which builtin tools each research phase can call.
// MCP tools are always included regardless of this filter.
const PHASE_ALLOWED_TOOLS: Record<string, string[]> = {
  // Phase 1: Broad survey — search, read, import, create notes for evidence
  exploration: [
    // Search (atomic + deep pipeline)
    "search-library", "search-online-papers", "search-web", "visit-webpage",
    "trace-citation-chain", "rank-items-by-relevance", "search-annotations",
    "deep-search",
    // Read
    "get-item", "get-item-notes", "get-annotations", "get-pdf-text",
    "parse-pdf-to-markdown", "extract-paper-keywords", "extract-paper-references",
    "get-note-sections",
    // Import / download
    "import-article", "download-and-attach-pdf", "attach-web-snapshot",
    // Notes
    "create-note", "append-to-note",
    // Collections (read-only)
    "list-collections",
    // Analysis (lightweight)
    "suggest-tags", "extract-paper-images",
  ],

  // Phase 2: Deep investigation — exploration + deep analysis tools
  "deep-dive": [
    // Search
    "search-library", "search-online-papers", "search-web", "visit-webpage",
    "trace-citation-chain", "rank-items-by-relevance", "search-annotations",
    "deep-search",
    // Read
    "get-item", "get-item-notes", "get-annotations", "get-pdf-text",
    "parse-pdf-to-markdown", "extract-paper-keywords", "extract-paper-references",
    "get-note-sections",
    // Import / download
    "import-article", "download-and-attach-pdf", "attach-web-snapshot",
    // Notes
    "create-note", "append-to-note",
    // Collections (read-only)
    "list-collections",
    // Analysis (deep)
    "qa-paper-fulltext", "summarize-paper", "summarize-section",
    "recommend-papers", "find-item-backlinks", "score-paper",
    "suggest-tags", "extract-paper-images", "analyze-paper-figures",
    "check-item-retraction",
  ],

  // Phase 3: Outline — minimal tools, primarily reading and searching
  outline: [
    // Search (limited)
    "search-library", "search-online-papers",
    // Read
    "get-item", "get-item-notes", "get-annotations", "get-pdf-text",
    "parse-pdf-to-markdown", "extract-paper-keywords", "get-note-sections",
    // Notes (for outline drafting)
    "create-note",
    // Collections (read-only)
    "list-collections",
    // Analysis (lightweight)
    "suggest-tags",
  ],

  // Phase 4: Section writing — read + note tools + citation tools
  writing: [
    // Search (limited)
    "search-library", "search-web", "visit-webpage",
    // Read
    "get-item", "get-item-notes", "get-annotations", "get-pdf-text",
    "parse-pdf-to-markdown", "extract-paper-keywords", "extract-paper-references",
    "get-note-sections",
    // Notes (heavy writing)
    "create-note", "replace-note-content", "append-to-note", "replace-in-note",
    "insert-at-heading",
    // Import / download
    "import-article", "download-and-attach-pdf",
    // Collections (read-only)
    "list-collections",
    // Analysis
    "qa-paper-fulltext", "summarize-paper", "summarize-section",
    "format-citation", "generate-bibliography", "suggest-citations",
    "check-citations", "recommend-papers",
    "suggest-tags", "extract-paper-images",
  ],

  // Phase 5: Review — read-only + citation + export, NO search
  review: [
    // Read
    "get-item", "get-item-notes", "get-annotations", "get-pdf-text",
    "parse-pdf-to-markdown", "get-note-sections",
    // Notes (for corrections)
    "create-note", "replace-note-content", "append-to-note", "replace-in-note",
    "insert-at-heading",
    // Collections (read-only)
    "list-collections",
    // Analysis
    "qa-paper-fulltext", "summarize-paper", "summarize-section",
    "format-citation", "generate-bibliography", "suggest-citations",
    "check-citations", "recommend-papers",
    // Export
    "export-notes", "export-docx", "export-bibtex",
  ],
};

// --- Orchestrator ---

class ResearchOrchestrator {
  private static instance: ResearchOrchestrator;
  /** Per-session cancel tokens. Key is the research sessionId (e.g. "research-1234567890"). */
  private cancelTokens = new Map<string, { aborted: boolean }>();
  /** Guard against concurrent startResearch calls. */
  private running = false;
  /** Dedicated AgentEngine instance for research — isolated from the chat singleton's executionLock. */
  private activeAgent: InstanceType<typeof import('../agent/AgentEngine').AgentEngine> | null = null;

  private constructor() {}

  static getInstance(): ResearchOrchestrator {
    if (!ResearchOrchestrator.instance) {
      ResearchOrchestrator.instance = new ResearchOrchestrator();
    }
    return ResearchOrchestrator.instance;
  }

  async initialize(): Promise<void> {
    // Recover from unexpected shutdown: sessions stuck in 'executing'
    // are ghost sessions — the in-memory orchestrator state is gone.
    // Mark them as 'paused' so users can resume or cancel from the UI.
    try {
      const sessions = await this.listSessions();
      const ghostSessions = sessions.filter(s => s.status === 'executing');
      for (const session of ghostSessions) {
        await this.saveSession(session.sessionId, {
          status: 'paused',
          updatedAt: Date.now(),
        });
      }
      if (ghostSessions.length > 0) {
        Zotero.debug(`[Leadero] Research: recovered ${ghostSessions.length} ghost session(s) to paused`);
      }
    } catch (e) {
      Zotero.debug('[Leadero] Research: ghost session recovery failed: ' + e);
    }
  }

  // --- Public API ---

  /** Check if a research is currently running. */
  isRunning(): boolean {
    return this.running;
  }

  /** Generate a unique session ID without starting research. */
  generateSessionId(): string {
    return `research-${Date.now()}`;
  }

  async startResearch(
    config: ResearchConfig,
    onProgress?: (event: ResearchProgressEvent) => void,
    preassignedSessionId?: string,
  ): Promise<ResearchResult> {
    if (this.running) {
      return { sessionId: '', report: null, critique: null, rejected: 'already_running' };
    }

    const sessionId = preassignedSessionId || `research-${Date.now()}`;
    this.cancelTokens.set(sessionId, { aborted: false });

    // Shared state across phases — declared before try so catch block can access them
    let evidenceStore: EvidenceStore;
    let phase1Content = '';
    let phase2Summaries: string[] = [];
    let outline = '';
    let sectionDrafts: string[] = [];
    let sectionDraftNoteIds: number[] = [];
    let allActions: AgentAction[] = [];
    let learnings: LearningsEntry[] = [];
    let subIndexTracker: { value: number };
    let queueId: string;

    // Wrapping lock in try-finally: if any setup step throws (e.g. DB write,
    // progress queue creation, config.question.slice on malformed config),
    // this.running must be reset so future attempts aren't permanently blocked.
    try {
      this.running = true;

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

      // Create a Zotero collection for this research session
      let researchCollectionId: number | undefined;
      let subCollectionId: number | undefined;
      try {
        const collection = new Zotero.Collection();
        collection.name = `${getString('research-collection-prefix')} ${config.question.slice(0, 60)}`;
        await collection.saveTx();
        researchCollectionId = collection.id;

        // Create sub-collection for evidence notes and report (not paper items)
        const subCollection = new Zotero.Collection();
        subCollection.name = getString('research-sub-collection-name');
        subCollection.parentID = researchCollectionId;
        await subCollection.saveTx();
        subCollectionId = subCollection.id;
      } catch (e) {
        Zotero.debug(`[Leadero] Research collection creation failed: ${e instanceof Error ? e.message : String(e)}`);
        onProgress?.({ stage: 'researching', type: 'detail', detail: `Warning: collection creation failed, evidence will be saved to root` });
      }

      if (researchCollectionId) {
        await this.saveSession(sessionId, { researchCollectionId, subCollectionId });
      }

      queueId = createProgressQueue(
        `Research: ${config.question.slice(0, 30)}...`,
        1,
        'chrome://zotero/skin/16/universal/process.svg',
      );

      const report = (detail: string, iteration?: number, extra?: Record<string, any>) => {
        // Zotero progress queue always updates (visible in Zotero status bar)
        updateProgress(queueId, 1, detail);
        // Only forward human-readable detail to frontend UI (skip internal iter-N-status noise)
        if (!detail.startsWith('iter-')) {
          onProgress?.({ stage: 'researching', type: 'detail', detail, iteration, ...extra });
        } else if (extra) {
          // iter- events are suppressed, but still forward extra data (e.g. toolCallCount)
          onProgress?.({ stage: 'researching', type: 'detail', detail: '', ...extra });
        }
      };

      // Shared state across phases — initialize
      evidenceStore = new EvidenceStore(sessionId, researchCollectionId, subCollectionId);
      phase1Content = '';
      phase2Summaries = [];
      outline = '';
      sectionDrafts = [];
      sectionDraftNoteIds = [];
      allActions = [];
      learnings = [];
      // Mutable tracking for crash-safe subIndex in error handlers.
      // Wrapped in object so runPhases can update it (it has its own local copy otherwise).
      subIndexTracker = { value: 0 };

      // Save initial phaseState immediately so Zotero crash doesn't lose session
      await this.savePhaseState(sessionId, this.buildPhaseState(
        sessionId, phase1Content, phase2Summaries, [], '', [], [], [], 0, 0, evidenceStore, allActions, learnings,
      ));

      this.checkCancel(sessionId);
      // Emit sessionId immediately so bridge can capture it for cancel/pause routing
      onProgress?.({ stage: 'researching', type: 'detail', detail: '', sessionId });
      report('Starting deep research...');

      // Create a dedicated AgentEngine instance (isolated from chat singleton's executionLock)
      const { AgentEngine: AgentEngineClass } = await import('../agent/AgentEngine');
      const agent = new AgentEngineClass();
      this.activeAgent = agent;

      // --- Pre-search: Deep search for direction discovery ---
      let preSearchSummary = '';
      try {
        const preSearch = await this.runDeepSearchPrefetch(config, evidenceStore, researchCollectionId, sessionId, report, allActions);
        if (preSearch) {
          preSearchSummary = preSearch.summary;
          report(`Pre-search done: ${preSearch.paperCount} papers across ${preSearch.domainCount} directions`);
        }
      } catch (e) {
        if (e instanceof Error && e.message === 'cancelled') throw e; // propagate cancellation
        // pre-search failure is non-blocking
      }

      // --- Phase 1: Exploration ---
      this.emitPhase(onProgress, { name: 'exploration', index: 1, total: 5 });
      report('Phase 1/5: Exploration');
      evidenceStore.setPhaseLabel('Phase 1: Exploration');
      const phase1Result = await this.executePhase(
        agent, config, evidenceStore, report, onProgress, allActions,
        learnings, -1, sessionId,
        {
          systemPromptKey: 'research-exploration',
          fallbackPrompt: FALLBACK_EXPLORATION_PROMPT,
          userMessage: await this.buildExplorationMessage(config, preSearchSummary),

          disableForceSynthesis: false,
          phaseName: 'exploration',
        },
        researchCollectionId,
      );
      phase1Content = phase1Result.content;
      await evidenceStore.flush();
      this.checkCancel(sessionId);
      if (phase1Result.truncated) return this.pauseResearch(sessionId, phase1Content, [], [], '', [], [], [], 1, 0, evidenceStore, allActions, learnings, queueId, onProgress);

      // Save phase 1 state
      const dimensions = this.parseDimensions(phase1Content, config.question);

      // Feed dimensions to graph tracker for dimension-based search attribution
      researchGraphTracker.setDimensions(dimensions);
      report(`Phase 1 complete: identified ${dimensions.length} dimensions — ${dimensions.map(d => d.slice(0, 25)).join(', ')}`);

      await this.savePhaseState(sessionId, this.buildPhaseState(
        sessionId, phase1Content, [], dimensions, '', [], [], [], 1, 0, evidenceStore, allActions, learnings,
      ));
      await this.saveSession(sessionId, { currentPhaseIndex: 1, updatedAt: Date.now() });

      // --- Phase 2-5: Delegate to shared runPhases ---
      const result = await this.runPhases(
        agent, config, sessionId, queueId,
        evidenceStore, report, onProgress, allActions, learnings,
        { phase1Content, phase2Summaries: [], dimensions, outline: '', sections: [], sectionDrafts: [], sectionDraftNoteIds: [] },
        1, 0, researchCollectionId, subIndexTracker, subCollectionId,
      );

      return result;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      // Guard: variables assigned inside try may be undefined if error
      // occurs during early setup (before evidenceStore/queueId assignment).
      const hasState = !!evidenceStore;

      const errorPhase = hasState
        ? this.getCurrentPhaseIndex(phase1Content, phase2Summaries, outline, sectionDraftNoteIds)
        : 0;
      const stateFromRunPhases = errorPhase >= 2;

      if (errorMsg === 'cancelled') {
        if (hasState) {
          await evidenceStore.flush();
          if (!stateFromRunPhases) {
            await this.savePhaseState(sessionId, this.buildPhaseState(
              sessionId, phase1Content, phase2Summaries,
              phase1Content ? this.parseDimensions(phase1Content, config.question) : [],
              outline, outline ? this.parseSections(outline) : [],
              sectionDrafts, sectionDraftNoteIds,
              errorPhase, subIndexTracker.value,
              evidenceStore, allActions, learnings,
            ));
          }
        }
        await this.saveSession(sessionId, {
          status: 'paused',
          updatedAt: Date.now(),
        });
        if (queueId) failQueue(queueId, getString('research-paused-resumable'));
        onProgress?.({ stage: 'error', type: 'stage', detail: getString('research-paused-can-resume') });
        return { sessionId, report: null, critique: null, cancelled: true };
      }

      // Quota/API error: save as paused for resumption
      const isQuotaError = errorMsg.includes('429') || errorMsg.includes('quota') || errorMsg.includes('exceeded');

      if (isQuotaError) {
        if (hasState) {
          await evidenceStore.flush();
          if (!stateFromRunPhases) {
            await this.savePhaseState(sessionId, this.buildPhaseState(
              sessionId, phase1Content, phase2Summaries,
              phase1Content ? this.parseDimensions(phase1Content, config.question) : [],
              outline, outline ? this.parseSections(outline) : [],
              sectionDrafts, sectionDraftNoteIds,
              errorPhase, subIndexTracker.value,
              evidenceStore, allActions, learnings,
            ));
          }
        }
        await this.saveSession(sessionId, {
          status: 'paused',
          error: errorMsg,
          updatedAt: Date.now(),
        });
        if (queueId) failQueue(queueId, getString('research-paused-quota'));
        onProgress?.({ stage: 'error', type: 'stage', detail: getString('research-paused-quota-detail') });
        return { sessionId, report: null, critique: null };
      }

      // All non-cancel errors: save as paused for resumption
      if (hasState) {
        await evidenceStore.flush();
        if (!stateFromRunPhases) {
          await this.savePhaseState(sessionId, this.buildPhaseState(
            sessionId, phase1Content, phase2Summaries,
            phase1Content ? this.parseDimensions(phase1Content, config.question) : [],
            outline, outline ? this.parseSections(outline) : [],
            sectionDrafts, sectionDraftNoteIds,
            errorPhase, subIndexTracker.value,
            evidenceStore, allActions, learnings,
          ));
        }
      }
      await this.saveSession(sessionId, {
        status: 'paused',
        error: errorMsg,
        updatedAt: Date.now(),
      });
      if (queueId) failQueue(queueId, getString('research-paused-generic'));
      onProgress?.({ stage: 'error', type: 'stage', detail: getString('research-paused-with-error', { args: { error: errorMsg } }) });
      return { sessionId, report: null, critique: null };
    } finally {
      this.cancelTokens.delete(sessionId);
      this.running = false;
      this.activeAgent = null;
    }
  }

  /**
   * Cancel a specific research session by its sessionId.
   * If no sessionId is provided, cancels the most recently started session
   * (backward compatibility for callers that don't know the sessionId).
   *
   * Handles ghost sessions: when Zotero restarts, cancelTokens (in-memory)
   * are cleared but the session may still be 'executing' in the DB.
   * In that case, directly update the DB status to 'cancelled'.
   */
  async cancel(sessionId?: string): Promise<void> {
    if (sessionId) {
      const token = this.cancelTokens.get(sessionId);
      if (token) {
        token.aborted = true;
      } else {
        // Ghost session: orchestrator has no in-memory state (e.g. Zotero restart).
        // Directly update DB so the UI reflects the cancellation.
        await this.saveSession(sessionId, { status: 'cancelled', updatedAt: Date.now() });
        MemoryStore.delete(`research-${sessionId}-state`).catch(() => {});
      }
    } else {
      // Backward compat: cancel the last entry (most recently added session)
      const keys = [...this.cancelTokens.keys()];
      if (keys.length > 0) {
        const lastKey = keys[keys.length - 1];
        const token = this.cancelTokens.get(lastKey);
        if (token) token.aborted = true;
      }
    }
    // Cancel the research-dedicated AgentEngine instance
    this.activeAgent?.cancelExecution();
  }

  getActiveSessionId(): string | null {
    const keys = [...this.cancelTokens.keys()];
    return keys.length > 0 ? keys[keys.length - 1] : null;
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

  async listPausedSessions(): Promise<ResearchSession[]> {
    const all = await this.listSessions();
    return all.filter(s => s.status === 'paused' || s.status === 'executing');
  }

  async deleteSession(sessionId: string): Promise<void> {
    await MemoryStore.delete(`research-${sessionId}`);
    await MemoryStore.delete(`research-${sessionId}-state`);
  }

  /**
   * Clear all research session data from MemoryStore.
   * Removes both session metadata and phase state entries.
   */
  async clearAllSessions(): Promise<number> {
    const sessions = await this.listSessions();
    const count = sessions.length;
    if (count === 0) return 0;
    await MemoryStore.clearSoulMemory('research-sessions');
    return count;
  }

  // --- Phase State Persistence ---

  private async savePhaseState(sessionId: string, state: ResearchPhaseState): Promise<void> {
    await MemoryStore.create({
      id: `research-${sessionId}-state`,
      soulId: 'research-sessions',
      tier: 'facts',
      key: 'session-state',
      content: JSON.stringify(state),
      timestamp: Date.now(),
    });
  }

  private async loadPhaseState(sessionId: string): Promise<ResearchPhaseState | null> {
    const entry = await MemoryStore.get(`research-${sessionId}-state`);
    if (!entry) return null;
    try {
      return JSON.parse(entry.content) as ResearchPhaseState;
    } catch {
      return null;
    }
  }

  private buildPhaseState(
    sessionId: string,
    phase1Content: string,
    phase2Summaries: string[],
    dimensions: string[],
    outline: string,
    sections: Array<{ title: string; content: string }>,
    sectionDrafts: string[],
    sectionDraftNoteIds: number[],
    currentPhaseIndex: number,
    currentSubIndex: number,
    evidenceStore: EvidenceStore,
    allActions: AgentAction[],
    learnings?: LearningsEntry[],
  ): ResearchPhaseState {
    return {
      sessionId,
      phase1Content,
      phase2Summaries,
      dimensions,
      outline,
      sections,
      sectionDrafts,
      sectionDraftNoteIds,
      currentPhaseIndex,
      currentSubIndex,
      evidenceEntries: evidenceStore.getEntries(),
      evidenceSerialized: evidenceStore.serialize(),
      allActions: allActions.length > 200 ? allActions.slice(-200) : allActions,
      learnings,
    };
  }

  // --- Phase Execution ---

  /**
   * Execute a single research phase via AgentEngine.
   * Shared onIteration callback feeds EvidenceStore and GraphTracker.
   */
  private async executePhase(
    agent: AgentEngine,
    config: ResearchConfig,
    evidenceStore: EvidenceStore,
    report: (detail: string, iteration?: number, extra?: Record<string, any>) => void,
    onProgress: ((event: ResearchProgressEvent) => void) | undefined,
    allActions: AgentAction[],
    learnings: LearningsEntry[],
    dimensionIndex: number,
    sessionId: string,
    phaseConfig: {
      systemPromptKey: string;
      fallbackPrompt: string;
      userMessage: string;
      disableForceSynthesis: boolean;
      phaseName: string;
    },
    researchCollectionId?: number,
    readNoteIds?: Set<number>,
  ): Promise<{ content: string; truncated: boolean }> {
    // Build system prompt: template or fallback, with evidence manifest appended
    const template = promptTemplateManager.getTemplate(phaseConfig.systemPromptKey);
    let systemPrompt = template?.content || phaseConfig.fallbackPrompt;

    // Append evidence manifest if we have archived evidence
    const manifest = evidenceStore.getManifestSummary();
    if (manifest) {
      systemPrompt += '\n\n' + manifest;
    }

    const result = await agent.execute({
      message: phaseConfig.userMessage,
      mode: 'agent',
      soulId: sessionId,
      customInstructions: systemPrompt,
      disableForceSynthesis: phaseConfig.disableForceSynthesis,
      disableVerification: true, // Research mode has its own citation handling in buildReport
      idleTimeoutMs: 10 * 60 * 1000, // 10 minutes for research phases
      preserveCancel: true, // Keep abort state across research phases
      allowedTools: PHASE_ALLOWED_TOOLS[phaseConfig.phaseName],
      // Research mode is autonomous — auto-approve all write operations.
      // The callback receives approvalId from AgentEngine and immediately resolves it.
      onToolApproval: (_skillId: string, _argsSummary: string, approvalId: string) => {
        agent.resolveApproval(approvalId, 'allow_session');
      },
      onIteration: (iteration: number, info: { status: string; tools?: any[] }) => {
        // iteration counts AgentEngine rounds; use as approximate tool call count
        report(`iter-${iteration}-${info.status}`, iteration, { toolCallCount: iteration });

        // Feed all tool calls to graph tracker and evidence store
        const tools = info.tools || [];
        for (const tool of tools) {
          researchGraphTracker.update(
            tool.name,
            tool.arguments,
            tool.result,
            tool.success,
            iteration,
          );
          evidenceStore.archiveIfNeeded(tool.name, tool.arguments, tool.result, tool.success);

          // P1: Track noteIds read by get-item-notes tool for citation verification
          if (tool.name === 'get-item-notes' && tool.success && readNoteIds) {
            try {
              const parsed = JSON.parse(tool.result);
              if (Array.isArray(parsed)) {
                for (const note of parsed) {
                  if (note.id && typeof note.id === 'number') {
                    readNoteIds.add(note.id);
                  }
                }
              }
            } catch { /* skip malformed result */ }
          }
        }

        // Accumulate actions for report building
        if (tools.length > 0) {
          for (const tool of tools) {
            const rawResult = tool.result;
            const truncatedResult = typeof rawResult === 'string' && rawResult.length > 2000
              ? rawResult.slice(0, 2000) + '...[truncated]'
              : rawResult;
            allActions.push({
              toolName: tool.name,
              arguments: typeof tool.arguments === 'string' ? tool.arguments : JSON.stringify(tool.arguments),
              result: truncatedResult,
              success: tool.success,
            } as AgentAction);
          }
        }

        // Extract learnings from search results for cross-dimension feedback
        if (tools.length > 0) {
          learnings.push(...this.extractLearningsFromTools(tools, dimensionIndex));
          // Bound learnings to prevent unbounded memory growth
          if (learnings.length > 100) learnings.splice(0, learnings.length - 100);
        }

        // Discover metadata relations when new articles are imported
        if (tools.length > 0 && config.selectedItems?.length) {
          for (const tool of tools) {
            if (tool.name === 'import-article' && tool.success) {
              try {
                const parsed = JSON.parse(tool.result);
                if (parsed.itemId) {
                  const allIds = [parsed.itemId, ...config.selectedItems];
                  const relations = citationNetwork.findMetadataRelations(allIds);
                  const strongRelations = relations.filter(r =>
                    r.score >= 0.3 && r.relatedItemId === parsed.itemId,
                  );
                  if (strongRelations.length > 0) {
                    const relText = strongRelations.slice(0, 3).map(r => {
                      const relItem = Zotero.Items.get(r.itemId);
                      return `${relItem?.getField('title') || 'Item ' + r.itemId} (${r.relationType}, ${Math.round(r.score * 100)}%)`;
                    }).join('; ');
                    learnings.push({
                      query: `imported:${parsed.itemId}`,
                      source: 'metadata-relation',
                      finding: `Related to your library: ${relText}`,
                      dimensionIndex,
                    });
                  }
                }
              } catch { /* skip */ }
            }
          }
        }

        // P4.3: Brain learning — import-article succeeded → trigger auto-extraction
        if (tools.length > 0) {
          for (const tool of tools) {
            if (tool.name === 'import-article' && tool.success) {
              try {
                const parsed = JSON.parse(tool.result);
                const itemId = parsed?.itemId || parsed?.item_id;
                if (itemId) {
                  // Fire-and-forget, don't block research
                  import('../brain/BrainTriggers').then(({ default: brainTriggers }) => {
                    brainTriggers.processItemAuto(itemId).catch(() => {});
                  }).catch(() => {});
                }
              } catch { /* best effort */ }
            }
          }
        }
      },
      context: {
        collectionId: config.collectionId,
        researchCollectionId,
        selectedItems: config.selectedItems,
      },
    });

    this.checkCancel(sessionId);
    // Return the final text content (stripped of JSON artifacts)
    const content = result.content || '';
    return {
      content: content.trimStart().startsWith('{') ? '' : content,
      truncated: false,
    };
  }

  // --- Deep Search Pre-fetch ---

  /**
   * Run deep-search pipeline before Phase 1 to discover research directions.
   * Returns a landscape summary (domain coverage + keywords + gaps) for Phase 1.
   * Failure is non-blocking — returns null so Phase 1 proceeds normally.
   */
  private async runDeepSearchPrefetch(
    config: ResearchConfig,
    evidenceStore: EvidenceStore,
    _collectionId?: number,
    sessionId?: string,
    report?: (detail: string) => void,
    allActions?: AgentAction[],
  ): Promise<{ summary: string; paperCount: number; domainCount: number } | null> {
    let pollInterval: ReturnType<typeof setInterval> | undefined;
    try {
      // Build AbortController to forward cancellation to pipeline
      const controller = new AbortController();
      const cancelToken = sessionId ? this.cancelTokens.get(sessionId) : undefined;
      // Poll cancelToken.aborted and forward to AbortController
      if (cancelToken) {
        pollInterval = setInterval(() => {
          if (cancelToken.aborted) controller.abort();
        }, 500);
      }

      report?.('Pre-search: expanding queries...');

      const result = await runSearchPipeline({
        query: config.question,
        maxRounds: 2,
        maxResultsPerRound: 15,
        maxTotalResults: 30,
        scoreThreshold: 40, // Intentionally lower than default 50 — pre-search favors breadth over precision
        aiWeight: 0.7,
        abortSignal: controller.signal,
      });

      const { papers, metadata } = result;
      if (papers.length === 0) return null;

      report?.(`Pre-search complete: ${papers.length} papers in ${metadata.rounds} rounds, ${metadata.discoveredQueries?.length || 0} new directions`);

      // Archive to EvidenceStore (domain-grouped notes)
      evidenceStore.archiveBatchFromPipeline(papers, config.question);

      // Archive full text for high-quality papers
      evidenceStore.archiveFullTexts(papers);

      // Pipeline queries already collected via collectPipelineQuery —
      // unified [SearchQuery] note is created by archiveAllCollectedKeywords at Phase 5 end.

      // Inject pre-search pipeline queries into collected search queries
      evidenceStore.setPhaseLabel('pre-search');
      if (metadata.queriesByRound) {
        let isFirst = true;
        for (const roundQueries of metadata.queriesByRound) {
          for (const q of roundQueries) {
            // Only attach pipeline-level metadata to the first query to avoid duplication
            evidenceStore.collectPipelineQuery(
              'deep-search', q,
              isFirst ? {
                rounds: metadata.rounds,
                discoveredQueries: metadata.discoveredQueries,
                enrichedQueriesFromWeb: metadata.enrichedQueriesFromWeb,
                decomposedEventQueries: metadata.decomposedEvents?.flatMap(e => e.queries || []),
              } : undefined,
            );
            isFirst = false;
          }
        }
      }

      // Feed queries to graph tracker
      await researchGraphTracker.feedFromPipeline(
        metadata.queriesByRound,
        metadata.discoveredQueries,
      );

      // Persist pipeline queries as synthetic actions for graph rebuild on resume
      allActions?.push({
        toolCallId: "deep-search-pipeline",
        toolName: "deep-search-pipeline",
        arguments: JSON.stringify({ queriesByRound: metadata.queriesByRound, discoveredQueries: metadata.discoveredQueries }),
        result: "",
        success: true,
      });

      // Build landscape summary (~2500 tokens max)
      const summary = this.buildLandscapeSummary(papers, metadata);

      return {
        summary,
        paperCount: papers.length,
        domainCount: new Set(papers.map((p) => p.primaryDomain).filter(Boolean)).size,
      };
    } catch {
      return null;
    } finally {
      if (pollInterval) clearInterval(pollInterval);
    }
  }

  /**
   * Build a concise "research landscape" summary from pipeline results.
   * High-value info (discovered queries, events) first to survive truncation.
   */
  private buildLandscapeSummary(
    papers: FusionPaper[],
    metadata: PipelineResult['metadata'],
  ): string {
    const sections: string[] = [];

    // 1. Discovered queries (highest value, compact)
    if (metadata.discoveredQueries?.length > 0) {
      sections.push(`**Discovered search directions:** ${metadata.discoveredQueries.slice(0, 8).join("; ")}`);
    }

    // 2. Decomposed events from roundup articles
    if (metadata.decomposedEvents?.length > 0) {
      sections.push(`**Sub-events from review articles:**`);
      for (const event of metadata.decomposedEvents.slice(0, 5)) {
        sections.push(`- ${event.title}${event.queries?.length ? ` → ${event.queries.slice(0, 2).join(", ")}` : ""}`);
      }
    }

    // 2.5 Trend statistics (rule-based, no LLM call)
    const tagFreq = new Map<string, number>();
    const emergingTools: string[] = [];
    const breakthroughs: string[] = [];
    for (const p of papers) {
      for (const tag of (p.tags || [])) {
        tagFreq.set(tag, (tagFreq.get(tag) || 0) + 1);
      }
      if (p.isBreakthrough && p.title) breakthroughs.push(p.title);
      // Extract potential tool names from tags (uppercase or hyphenated)
      for (const tag of (p.tags || []).slice(0, 3)) {
        if (/^[A-Z]/.test(tag) || tag.includes("-")) {
          if (!emergingTools.includes(tag)) emergingTools.push(tag);
        }
      }
    }
    const hotTags = [...tagFreq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t, c]) => `${t}(${c})`);
    if (hotTags.length > 0) {
      sections.push(`**Hot topics:** ${hotTags.join(", ")}`);
    }
    if (emergingTools.length > 0) {
      sections.push(`**Emerging tools/methods:** ${emergingTools.slice(0, 8).join(", ")}`);
    }
    if (breakthroughs.length > 0) {
      sections.push(`**Breakthrough results:**`);
      for (const t of breakthroughs.slice(0, 3)) sections.push(`- ${t}`);
    }
    // Web vs Academic source ratio
    const webCount = papers.filter((p: any) => p.paperType === "web").length;
    const academicCount = papers.length - webCount;
    if (webCount > 0) {
      sections.push(`**Source composition:** ${academicCount} academic + ${webCount} web`);
    }

    // 3. Domain coverage (can be long — put last so truncation affects this first)
    const domainMap = new Map<string, any[]>();
    for (const p of papers) {
      const domain = p.primaryDomain || "Other";
      if (!domainMap.has(domain)) domainMap.set(domain, []);
      domainMap.get(domain)!.push(p);
    }

    sections.push(`\n**Covered ${domainMap.size} research directions:**`);
    for (const [domain, group] of [...domainMap.entries()].sort((a, b) => b[1].length - a[1].length)) {
      const keywords = [...new Set(group.flatMap((p: any) => p.tags || []))].slice(0, 5);
      sections.push(
        `- **${domain}** (${group.length} papers): ${keywords.join(", ") || ""}`,
      );
    }

    // 4. Score distribution
    const dist = metadata.scoreDistribution;
    if (dist) {
      sections.push(`\n**Quality distribution:** high(${dist.high}) / medium(${dist.medium}) / low(${dist.low})`);
    }

    const result = sections.join("\n");
    // Cap at ~3000 chars to stay within ~2.5K token budget
    return result.length > 3000 ? result.slice(0, 2997) + "..." : result;
  }

  // --- Phase Message Builders ---

  private async buildExplorationMessage(config: ResearchConfig, preSearchSummary?: string): Promise<string> {
    const parts = [
      `## Research Question\n${config.question}`,
    ];

    if (config.scope) {
      parts.push(`\n## Research Scope\n${config.scope}`);
    }
    if (config.constraints) {
      parts.push(`\n## Constraints\n${config.constraints}`);
    }
    if (config.collectionId) {
      parts.push(`\n## Zotero Collection\nPrioritize items in collection ID ${config.collectionId}`);
    }
    if (config.selectedItems?.length) {
      parts.push(`\n## Selected Items\nUser selected: [${config.selectedItems.join(', ')}]`);
    }
    if (preSearchSummary) {
      parts.push(`\n## Pre-Search Landscape (auto-discovered)\n${preSearchSummary}\n\nIMPORTANT: The above directions have already been explored by deep-search. Focus your own searches on gap-filling, non-academic sources (search-web), and library items (search-library). Do NOT call deep-search on the main topic again.`);
    }

    // P4: Inject Library Context as weak signal (quality-gated)
    try {
      const libraryCtx = await new LibraryContextBuilder().build(config.question, config.collectionId);
      if (libraryCtx.isValid && (libraryCtx.verifiedKeywords.length > 0 || libraryCtx.coreAuthors.length > 0)) {
        const libraryParts: string[] = ['\n## User Library Clues (for reference only, not guaranteed to be correct)'];
        if (libraryCtx.verifiedKeywords.length > 0) {
          libraryParts.push(`Related concepts in your library: ${libraryCtx.verifiedKeywords.join(', ')}`);
        }
        if (libraryCtx.coreAuthors.length > 0) {
          libraryParts.push(`Related core authors: ${libraryCtx.coreAuthors.join(', ')}`);
        }
        parts.push(libraryParts.join('\n'));
      }
    } catch {
      // Library context failure is non-blocking
    }

    // P4.2: Inject Brain knowledge context (quality-gated)
    try {
      const { default: brainContextBuilder } = await import('../brain/BrainContextBuilder');
      const brainCtx = await brainContextBuilder.build(config.question);
      if (brainCtx.valid) {
        parts.push(`\n${brainCtx.formattedText}`);
      }
    } catch {
      // Brain context failure is non-blocking
    }

    parts.push(
      '\n\nConduct a broad survey to identify the key dimensions of this topic. ' +
      'Output the dimensions in the specified format when you have sufficient coverage.',
    );
    return parts.join('\n');
  }

  private buildDeepDiveMessage(
    config: ResearchConfig,
    dimension: string,
    dimensionIndex: number,
    totalDimensions: number,
    learnings: LearningsEntry[],
  ): string {
    const parts = [
      `## Research Question\n${config.question}`,
      `\n## Your Assigned Dimension (${dimensionIndex + 1}/${totalDimensions})`,
      `**${dimension}**`,
    ];

    // Inject search learnings from other dimensions
    const learningsBlock = this.buildLearningsBlock(learnings, dimensionIndex);
    if (learningsBlock) parts.push(learningsBlock);

    parts.push(
      '\nConduct a deep investigation into ONLY this dimension. ' +
      'Read full papers, extract detailed evidence, and cross-validate findings.',
    );

    if (config.collectionId) {
      parts.push(`\n## Zotero Collection\nCollection ID: ${config.collectionId}`);
    }

    return parts.join('\n');
  }

  private buildOutlineMessage(
    config: ResearchConfig,
    phase1Content: string,
    phase2Summaries: string[],
  ): string {
    const parts = [
      `## Research Question\n${config.question}`,
      '\n## Exploration Findings (Phase 1)',
      this.smartTruncate(phase1Content, 6000),
    ];

    if (phase2Summaries.length > 0) {
      parts.push('\n## Deep Dive Summaries (Phase 2)');
      // Dynamic budget: allocate evenly across dimensions
      const budget = Math.max(2000, Math.min(3000, Math.floor(18000 / phase2Summaries.length)));
      for (let i = 0; i < phase2Summaries.length; i++) {
        parts.push(`\n### Dimension ${i + 1}\n${this.smartTruncate(phase2Summaries[i], budget)}`);
      }
    }

    parts.push(
      '\n\nCreate a structured report outline based on the findings above. ' +
      'Output the outline in the specified Markdown format.',
    );
    return parts.join('\n');
  }

  private buildSectionWritingMessage(
    config: ResearchConfig,
    section: { title: string; content: string },
    outline: string,
    prevDraftSummary: string,
    phase2Summaries?: string[],
    dimensions?: string[],
    evidenceManifest?: string,
    validItemIds?: number[],
  ): string {
    const parts = [
      `## Research Question\n${config.question}`,
      `\n## Your Assigned Section\n${section.title}`,
      section.content,
      `\n## Full Outline (for context)\n${this.smartTruncate(outline, 4000)}`,
    ];

    // R6: Inject most relevant Phase 2 deep dive summary
    if (phase2Summaries && phase2Summaries.length > 0 && dimensions && dimensions.length > 0) {
      const bestIdx = this.findBestDimensionMatch(section.title, dimensions);
      if (bestIdx >= 0 && phase2Summaries[bestIdx]) {
        parts.push(`\n## Relevant Deep Dive Findings\n${this.smartTruncate(phase2Summaries[bestIdx], 2000)}`);
      }
    }

    if (prevDraftSummary) {
      // Include last 2 paragraphs of previous draft for smooth transition
      const prevParagraphs = prevDraftSummary.split('\n\n').filter(Boolean);
      const tailParagraphs = prevParagraphs.length > 1
        ? prevParagraphs.slice(-2).join('\n\n')
        : prevParagraphs[0] || '';
      if (tailParagraphs) {
        parts.push(`\n## Previous Section Ending (for smooth transition)\n${this.smartTruncate(tailParagraphs, 1500)}`);
      }
    }

    // Inject evidence manifest so the writer knows what evidence is available
    if (evidenceManifest) {
      parts.push(`\n## Available Evidence Notes (use get-item-notes to read full content)\n${evidenceManifest}`);
    }

    // P0: Closed Citation Universe — inject allowed itemId list
    if (validItemIds && validItemIds.length > 0) {
      parts.push(
        `\n## Allowed Citation IDs\n` +
        `Only these itemIds may be cited (use [[itemId:N]] format): ${validItemIds.join(', ')}\n` +
        `Citing any other itemId will be flagged as invalid.`,
      );
    }

    parts.push(
      '\n\nWrite this section based on the outline and evidence. ' +
      'Use get-item-notes to read specific evidence when needed.',
    );
    return parts.join('\n');
  }

  /**
   * R5: Build review message with section draft noteIds for get-item-notes access,
   * plus evidence manifest for source material cross-referencing.
   */
  private buildReviewMessage(
    config: ResearchConfig,
    outline: string,
    sectionDraftNoteIds: number[],
    sectionDrafts?: string[],
    evidenceManifest?: string,
    validItemIds?: number[],
  ): string {
    const parts = [
      `## Research Question\n${config.question}`,
      `\n## Outline\n${this.smartTruncate(outline, 3000)}`,
    ];

    // Provide noteIds for deep review via get-item-notes
    const draftNoteIds = sectionDraftNoteIds.filter(id => id > 0);
    if (draftNoteIds.length > 0) {
      parts.push('\n## Section Drafts (read full content using get-item-notes)');
      for (let i = 0; i < sectionDraftNoteIds.length; i++) {
        if (sectionDraftNoteIds[i] > 0) {
          parts.push(`- Section ${i + 1}: noteId ${sectionDraftNoteIds[i]}`);
        }
      }
    }

    // Inject evidence manifest for source material cross-referencing
    if (evidenceManifest) {
      parts.push(`\n## Available Evidence Notes (use get-item-notes to read full content)\n${evidenceManifest}`);
    }

    // P0: Closed Citation Universe — inject allowed itemId list
    if (validItemIds && validItemIds.length > 0) {
      parts.push(
        `\n## Allowed Citation IDs\n` +
        `Only these itemIds may be cited (use [[itemId:N]] format): ${validItemIds.join(', ')}\n` +
        `Citing any other itemId will be flagged as invalid.`,
      );
    }

    parts.push(
      '\n\nRead full section drafts using get-item-notes on the noteIds above. ' +
      'Review for global consistency, transition quality, citation accuracy, and duplicate content. ' +
      'Produce the complete final report.',
    );
    return parts.join('\n');
  }

  /**
   * R10 helper: Compute Jaccard word-overlap similarity between two texts.
   * Tokenizes by splitting on non-alphanumeric, lowercasing, filtering short words.
   */
  private jaccardSimilarity(textA: string, textB: string): number {
    const tokenize = (text: string): Set<string> => {
      const words = text.toLowerCase().split(/[^a-zA-Z0-9\u4e00-\u9fff]+/)
        .filter(w => w.length >= 2);
      return new Set(words);
    };
    const setA = tokenize(textA);
    const setB = tokenize(textB);
    if (setA.size === 0 && setB.size === 0) return 1;
    if (setA.size === 0 || setB.size === 0) return 0;
    let intersection = 0;
    for (const word of setA) {
      if (setB.has(word)) intersection++;
    }
    const union = setA.size + setB.size - intersection;
    return union > 0 ? intersection / union : 0;
  }

  /**
   * R3: Truncate text at paragraph boundaries instead of mid-sentence.
   */
  private smartTruncate(content: string, budget: number): string {
    if (content.length <= budget) return content;
    const paragraphs = content.split('\n\n');
    const result: string[] = [];
    let total = 0;
    for (const p of paragraphs) {
      if (total + p.length > budget * 0.95) break;
      result.push(p);
      total += p.length + 2;
    }
    result.push(`\n${getString('research-truncated-notice')}`);
    return result.join('\n\n');
  }

  /**
   * Extract search learnings from tool results for cross-dimension feedback.
   * Returns learnings entries with query, source, finding, and dimension index.
   */
  private extractLearningsFromTools(
    tools: Array<{ name: string; arguments: any; result: string; success: boolean }>,
    dimensionIndex: number,
  ): LearningsEntry[] {
    const newLearnings: LearningsEntry[] = [];
    const searchTools = new Set(["search-web", "search-online-papers", "search-library"]);

    for (const tool of tools) {
      if (!searchTools.has(tool.name) || !tool.success) continue;
      try {
        const args = typeof tool.arguments === 'string' ? JSON.parse(tool.arguments) : tool.arguments;
        const query = args?.query;
        if (!query) continue;

        const parsed = JSON.parse(tool.result);
        const items: any[] = parsed.results || parsed.items || parsed.articles || [];
        const finding = items.slice(0, 3).map((i: any) => i.title).filter(Boolean).join('; ');
        if (finding) {
          newLearnings.push({ query, source: tool.name, finding, dimensionIndex });
        }
      } catch { /* skip malformed */ }
    }
    return newLearnings;
  }

  /**
   * Build learnings block for injection into deep dive prompts.
   * Excludes learnings from the same dimension to avoid echo.
   */
  private buildLearningsBlock(learnings: LearningsEntry[], excludeDimension: number): string {
    const relevant = learnings.filter(l => l.dimensionIndex !== excludeDimension);
    if (relevant.length === 0) return '';

    const lines = [
      '\n## Search Learnings from Other Dimensions',
      'The following keywords and strategies have been productive in other dimensions. Consider using similar approaches:\n',
    ];
    for (const l of relevant.slice(-20)) {
      lines.push(`- \`${l.query}\` (${l.source}) → ${l.finding}`);
    }
    return lines.join('\n');
  }

  /**
   * R6: Find the Phase 2 dimension most relevant to a section title using simple keyword overlap.
   */
  private findBestDimensionMatch(sectionTitle: string, dimensions: string[]): number {
    const sectionWords = new Set(sectionTitle.toLowerCase().split(/[\s,;.]+/).filter(w => w.length > 2));
    if (sectionWords.size === 0) return 0;
    let bestIdx = 0;
    let bestScore = 0;
    for (let i = 0; i < dimensions.length; i++) {
      const dimWords = new Set(dimensions[i].toLowerCase().split(/[\s,;.]+/).filter(w => w.length > 2));
      let overlap = 0;
      for (const w of sectionWords) { if (dimWords.has(w)) overlap++; }
      const score = overlap / sectionWords.size;
      if (score > bestScore) { bestScore = score; bestIdx = i; }
    }
    return bestScore > 0.1 ? bestIdx : -1;
  }

  // --- Parsers ---

  /**
   * R4: Extract dimension titles from Phase 1 exploration output.
   * Multiple fallback strategies for robustness against varying AI output formats.
   */
  private parseDimensions(content: string, question?: string): string[] {
    if (!content.trim()) return [];

    // Strategy 1: numbered ### headers (### 1. Title, ### 2. Title, etc.)
    const h3Num = content.match(/^###\s*\d+[.、)\]）]\s*.+$/gm);
    if (h3Num && h3Num.length >= 2) {
      return h3Num.map(m => m.replace(/^###\s*\d+[.、)\]）]\s*/, '').trim()).slice(0, MAX_DIMENSIONS);
    }

    // Strategy 2: unnumbered ### headers
    const h3Plain = content.match(/^###\s+(?!\d)[^\n]+$/gm);
    if (h3Plain && h3Plain.length >= 2) {
      return h3Plain.map(m => m.replace(/^###\s+/, '').trim()).slice(0, MAX_DIMENSIONS);
    }

    // Strategy 3: numbered ## headers
    const h2Num = content.match(/^##\s*\d+[.、)\]）]\s*.+$/gm);
    if (h2Num && h2Num.length >= 2) {
      return h2Num.map(m => m.replace(/^##\s*\d+[.、)\]）]\s*/, '').trim()).slice(0, MAX_DIMENSIONS);
    }

    // Strategy 4: keyword-prefixed lines (Dimension:, Aspect:, etc.)
    const kwLines = content.match(/^(?:Dimension|Aspect|维度|方向|方面)\s*[\d：:)]\s*.+$/gim);
    if (kwLines && kwLines.length >= 2) {
      return kwLines.map(m => m.replace(/^(?:Dimension|Aspect|维度|方向|方面)\s*[\d：:)]\s*/i, '').trim()).slice(0, MAX_DIMENSIONS);
    }

    // Strategy 5: JSON array
    try {
      const jsonMatch = content.match(/\[[\s\S]*?\]/);
      if (jsonMatch) {
        const arr = JSON.parse(jsonMatch[0]);
        if (Array.isArray(arr) && arr.length >= 2 && arr.every(x => typeof x === 'string' && x.trim())) {
          return arr.map(x => x.trim()).slice(0, MAX_DIMENSIONS);
        }
      }
    } catch { /* not JSON */ }

    // Fallback: ensure Phase 2 runs with at least one dimension
    return [question?.slice(0, 100) || 'General Analysis'];
  }

  /**
   * R4+R12: Extract sections from Phase 3 outline output.
   * Multiple fallback strategies + quality check.
   */
  private parseSections(outline: string): Array<{ title: string; content: string }> {
    if (!outline.trim()) return [];

    // Strategy 1: Split by ## headers
    const parts = outline.split(/^(?=##\s)/m).filter(Boolean);
    const sections: Array<{ title: string; content: string }> = [];
    for (const part of parts) {
      const trimmed = part.trim();
      // Skip the top-level title (# Report Title)
      if (trimmed.startsWith('# ') && !trimmed.startsWith('## ')) continue;

      // Extract ## N. {title} line
      const headerMatch = trimmed.match(/^##\s*\d*[.、)\]）]?\s*(.+)/m);
      if (headerMatch) {
        const title = headerMatch[1].trim();
        const content = trimmed.slice(headerMatch[0].length).trim();
        sections.push({ title, content });
      }
    }

    if (sections.length > 0) return sections.slice(0, MAX_SECTIONS);

    // Strategy 2: Split by **bold** lines (AI may use bold instead of headers)
    const lines = outline.split(/\n/);
    const boldLineIndices = lines
      .map((l, i) => ({ idx: i, line: l }))
      .filter(({ line }) => line.trim().startsWith('**') && line.trim().endsWith('**'));
    if (boldLineIndices.length >= 2) {
      return boldLineIndices.map(({ idx }, i) => {
        const title = lines[idx].trim().replace(/^\*\*|\*\*$/g, '').trim();
        const nextIdx = i + 1 < boldLineIndices.length ? boldLineIndices[i + 1].idx : lines.length;
        const content = lines.slice(idx + 1, nextIdx).join('\n').trim();
        return { title, content };
      }).slice(0, MAX_SECTIONS);
    }

    // R12 Fallback: if no sections parsed, create a single section from the outline
    // to prevent Phase 4/5 from being completely skipped
    return [{ title: 'Main Content', content: outline.slice(0, 4000) }];
  }

  // --- Progress Helpers ---

  private emitPhase(
    onProgress: ((event: ResearchProgressEvent) => void) | undefined,
    phase: ResearchPhaseInfo,
  ): void {
    onProgress?.({
      stage: 'researching',
      type: 'phase',
      detail: getString('research-phase-label', { args: { index: phase.index, total: phase.total, name: phase.name } }),
      phase,
    });
  }

  // --- Report Building ---

  private buildReport(
    sessionId: string,
    question: string,
    content: string | undefined,
    actions: AgentAction[],
    evidenceStore: EvidenceStore,
    sectionDrafts: string[] = [],
    readNoteIds: Set<number> = new Set(),
  ): ResearchReport {
    const entries = evidenceStore.getEntries();
    const bibliography: BibliographyEntry[] = [];

    for (const e of entries) {
      if (e.parentItemId) {
        bibliography.push({
          itemId: e.parentItemId,
          citation: `[${e.title}](zotero://select?itemId=${e.parentItemId})`,
        });
      } else if (e.type === "webpage") {
        bibliography.push({
          noteId: e.noteId,
          citation: `[${e.title}](${e.source})`,
        });
      } else if (e.type === "academic-search") {
        bibliography.push({
          noteId: e.noteId,
          citation: getString('research-academic-search', { args: { source: e.source } }),
        });
      }
    }

    // Evidence entries for Evidence tab (all types)
    const evidenceEntries: EvidenceEntry[] = entries.map(e => ({
      noteId: e.noteId,
      type: e.type,
      source: e.source,
      parentItemId: e.parentItemId,
      title: e.title,
      index: e.index,
      excerpt: e.excerpt,
      confidence: e.confidence,
    }));

    const effectiveContent = content && content.trim()
      ? content
      : this.buildFallbackContent(question, actions, evidenceStore, sectionDrafts);

    // R9: Remove invalid citations — [[itemId:N]] not in evidence store
    const validItemIds = new Set(
      evidenceStore.getEntries()
        .filter(e => e.parentItemId && e.parentItemId > 0)
        .map(e => e.parentItemId!),
    );
    let checkedContent = effectiveContent;
    const flaggedItemIds = new Set<number>();
    let invalidCount = 0;
    checkedContent = checkedContent.replace(
      /\[\[itemId:(\d+)\]\]/g,
      (fullMatch, idStr: string) => {
        const citedItemId = parseInt(idStr, 10);
        if (!validItemIds.has(citedItemId)) {
          flaggedItemIds.add(citedItemId);
          invalidCount++;
          return '';
        }
        return fullMatch;
      },
    );

    // P1: Remove unread citations — agent cited an item without reading its evidence
    const itemIdToNoteId = new Map<number, number>();
    for (const e of entries) {
      if (e.parentItemId && e.noteId > 0) {
        itemIdToNoteId.set(e.parentItemId, e.noteId);
      }
    }
    let unverifiedCount = 0;
    if (readNoteIds.size > 0) {
      checkedContent = checkedContent.replace(
        /\[\[itemId:(\d+)\]\]/g,
        (fullMatch, idStr: string) => {
          const citedItemId = parseInt(idStr, 10);
          if (flaggedItemIds.has(citedItemId)) return '';
          const assocNoteId = itemIdToNoteId.get(citedItemId);
          if (assocNoteId && validItemIds.has(citedItemId) && !readNoteIds.has(assocNoteId)) {
            flaggedItemIds.add(citedItemId);
            unverifiedCount++;
            return '';
          }
          return fullMatch;
        },
      );
    }

    // R10: Remove low-similarity citations — claim doesn't match source content
    const SIMILARITY_THRESHOLD = 0.1;
    const itemIdToExcerpt = new Map<number, string>();
    for (const e of entries) {
      if (e.parentItemId && e.excerpt) {
        itemIdToExcerpt.set(e.parentItemId, e.excerpt);
      }
    }
    let lowSimCount = 0;
    if (itemIdToExcerpt.size > 0) {
      checkedContent = checkedContent.replace(
        /\[\[itemId:(\d+)\]\]/g,
        (fullMatch, idStr: string, offset: number) => {
          const citedItemId = parseInt(idStr, 10);
          if (flaggedItemIds.has(citedItemId)) return '';
          const excerpt = itemIdToExcerpt.get(citedItemId);
          if (!excerpt) return fullMatch;

          const contextStart = Math.max(0, offset - 50);
          const contextEnd = Math.min(checkedContent.length, offset + fullMatch.length + 50);
          const claimText = checkedContent.slice(contextStart, contextEnd);

          const similarity = this.jaccardSimilarity(claimText, excerpt);
          if (similarity < SIMILARITY_THRESHOLD) {
            flaggedItemIds.add(citedItemId);
            lowSimCount++;
            return '';
          }
          return fullMatch;
        },
      );
    }

    // Confidence = fraction of citations with no issues
    const totalCitations = (effectiveContent.match(/\[\[itemId:\d+\]\]/g) || []).length;
    const flaggedCount = invalidCount + unverifiedCount + lowSimCount;
    const validCitations = totalCitations - flaggedCount;

    return {
      sessionId,
      title: getString('research-report-title', { args: { question: question.slice(0, 50) } }),
      sections: [],
      bibliography,
      evidenceEntries,
      summary: checkedContent.slice(0, 500),
      fullContent: checkedContent,
      confidence: totalCitations > 0 ? validCitations / totalCitations : 0,
      generatedAt: Date.now(),
    };
  }

  /**
   * Build a fallback report from evidence store when final synthesis fails.
   */
  private buildFallbackContent(
    question: string,
    actions: AgentAction[],
    evidenceStore: EvidenceStore,
    sectionDrafts: string[] = [],
  ): string {
    const parts: string[] = [`# ${question}`];

    // R11: If section drafts exist, assemble them as the primary content
    const validDrafts = sectionDrafts.filter(d => d && d.trim().length > 0);
    if (validDrafts.length > 0) {
      parts.push('\n' + validDrafts.join('\n\n'));
      parts.push(`\n> ${getString('research-draft-note')}`);
    } else {
      const entries = evidenceStore.getEntries();
      if (entries.length > 0) {
        parts.push(`\n## ${getString('research-evidence-heading', { args: { count: entries.length } })}`);
        for (const e of entries) {
          const icon = e.type === "pdf-text" ? "📄" : e.type === "webpage" ? "🌐" : e.type === "imported" ? "📥" : "🎓";
          const link = e.parentItemId
            ? `[${getString('tool-result-note')} #${e.noteId}](zotero://select?item=${e.noteId}) | [${getString('tool-result-item-id', { args: { id: e.parentItemId } }).replace('#', '')}](zotero://select?itemId=${e.parentItemId})`
            : `[${getString('tool-result-note')} #${e.noteId}](zotero://select?item=${e.noteId})`;
          parts.push(`- ${icon} ${e.title} — ${link}`);
        }
      }

      const searchTools = ["search-web", "search-library", "search-online-papers"];
      const searchQueries = actions
        .filter(a => searchTools.includes(a.toolName) && a.success)
        .map(a => {
          try {
            const args = typeof a.arguments === "string" ? JSON.parse(a.arguments) : a.arguments;
            return args?.query;
          } catch { return null; }
        })
        .filter(Boolean);
      if (searchQueries.length > 0) {
        parts.push(`\n## ${getString('research-search-log', { args: { count: searchQueries.length } })}\n${searchQueries.map(q => `- ${q}`).join("\n")}`);
      }

      parts.push(`\n> ${getString('research-fallback-note')}`);
    }
    return parts.join("\n");
  }

  private async saveReportNote(question: string, content: string, collectionId?: number, subCollectionId?: number): Promise<void> {
    const timestamp = new Date().toISOString().slice(0, 19).replace("T", " ");
    const html = `<h1>${getString('research-report-note-title')} ${escapeHtml(question.slice(0, 60))}</h1>` +
      `<p><b>${getString('research-generated-at')}</b> ${timestamp}</p><hr/>` +
      noteMarkdownToHtml(content);
    try {
      const note = new Zotero.Item("note");
      note.setNote(html);
      await note.saveTx();
      const targetCollectionId = subCollectionId ?? collectionId;
      if (targetCollectionId) {
        const col = Zotero.Collections.get(targetCollectionId);
        if (col) await Zotero.DB.executeTransaction(async () => { col.addItem(note.id); });
      }
    } catch { /* best-effort */ }
  }

  // --- Resume ---

  async resumeResearch(
    sessionId: string,
    onProgress?: (event: ResearchProgressEvent) => void,
  ): Promise<ResearchResult> {
    if (this.running) {
      return { sessionId, report: null, critique: null, rejected: 'already_running' };
    }
    this.running = true;

    const session = await this.getSession(sessionId);
    if (!session || (session.status !== 'paused' && session.status !== 'executing')) {
      throw new Error(`Session ${sessionId} not found or not resumable`);
    }
    const config = session.config!;
    const collectionId = session.researchCollectionId;
    const subCollectionId = session.subCollectionId;

    const phaseState = await this.loadPhaseState(sessionId);
    if (!phaseState) {
      // Phase state lost (e.g. Zotero crash before any state was saved)
      // Clean up the orphaned session and signal caller to restart
      await this.deleteSession(sessionId);
      return { sessionId, report: null, critique: null, cancelled: true, phaseStateLost: true };
    }

    this.cancelTokens.set(sessionId, { aborted: false });
    researchGraphTracker.reset();
    await researchGraphTracker.setSeedTerms(config.question);

    const evidenceStore = new EvidenceStore(sessionId, collectionId, subCollectionId);
    // Restore full state: deserialize first (entries + archived keys), then hydrate as fallback
    if (phaseState.evidenceSerialized) {
      evidenceStore.deserialize(phaseState.evidenceSerialized);
    }
    // hydrateFromEntries covers legacy saves that lack evidenceSerialized
    evidenceStore.hydrateFromEntries(phaseState.evidenceEntries);

    let phase1Content = phaseState.phase1Content;
    let phase2Summaries = [...phaseState.phase2Summaries];
    const dimensions = phaseState.dimensions;
    let outline = phaseState.outline;
    const sections = phaseState.sections;
    let sectionDrafts = [...phaseState.sectionDrafts];
    let sectionDraftNoteIds = [...(phaseState.sectionDraftNoteIds || [])];
    let allActions: AgentAction[] = [...(phaseState.allActions || [])];
    let learnings: LearningsEntry[] = [...(phaseState.learnings || [])];

    // Rebuild graph tracker state from persisted allActions
    const searchTools = new Set(["search-web", "search-library", "search-online-papers"]);
    const readingTools = new Set(["visit-webpage", "get-pdf-text"]);
    for (const action of allActions) {
      if ((searchTools.has(action.toolName) || readingTools.has(action.toolName)) && action.success) {
        try {
          const args = typeof action.arguments === "string" ? JSON.parse(action.arguments) : action.arguments;
          await researchGraphTracker.update(action.toolName, args, action.result, true, 0);
        } catch { /* skip malformed action */ }
      }
      // Replay pre-search pipeline data for graph rebuild
      if (action.toolName === "deep-search-pipeline" && action.success) {
        try {
          const args = typeof action.arguments === "string" ? JSON.parse(action.arguments) : action.arguments;
          if (args.queriesByRound) {
            await researchGraphTracker.feedFromPipeline(args.queriesByRound, args.discoveredQueries || []);
          }
        } catch { /* skip malformed pipeline data */ }
      }
    }

    // Feed dimensions to graph tracker (retroactively assigns replayed searches)
    if (dimensions.length > 0) {
      researchGraphTracker.setDimensions(dimensions);
    }

    const resumePhase = phaseState.currentPhaseIndex;
    const resumeSub = phaseState.currentSubIndex;
    // Mutable tracker so runPhases can update subIndex for error handlers
    const subIndexTracker = { value: resumeSub };

    await this.saveSession(sessionId, { status: 'executing', updatedAt: Date.now() });

    const queueId = createProgressQueue(
      `${getString('research-resume-queue')} ${config.question.slice(0, 30)}...`,
      1,
      'chrome://zotero/skin/16/universal/process.svg',
    );

    const report = (detail: string, iteration?: number, extra?: Record<string, any>) => {
      // Zotero progress queue always updates (visible in Zotero status bar)
      updateProgress(queueId, 1, detail);
      // Only forward human-readable detail to frontend UI (skip internal iter-N-status noise)
      if (!detail.startsWith('iter-')) {
        onProgress?.({ stage: 'researching', type: 'detail', detail, iteration, ...extra });
      } else if (extra) {
        // iter- events are suppressed, but still forward extra data (e.g. toolCallCount)
        onProgress?.({ stage: 'researching', type: 'detail', detail: '', ...extra });
      }
    };

    try {
      // Emit sessionId immediately so bridge can capture it for cancel/pause routing
      onProgress?.({ stage: 'researching', type: 'detail', detail: '', sessionId });

      const { AgentEngine: AgentEngineClass } = await import('../agent/AgentEngine');
      const agent = new AgentEngineClass();
      this.activeAgent = agent;

      // Delegate Phase 2-5 to shared runPhases method
      const result = await this.runPhases(
        agent, config, sessionId, queueId,
        evidenceStore, report, onProgress, allActions, learnings,
        { phase1Content, phase2Summaries, dimensions, outline, sections, sectionDrafts, sectionDraftNoteIds },
        resumePhase, resumeSub, collectionId, subIndexTracker, subCollectionId,
      );

      return result;
    } catch (error: any) {
      // All errors: save as paused for resumption (including cancel/quota/generic)
      await evidenceStore.flush();
      await this.savePhaseState(sessionId, this.buildPhaseState(
        sessionId, phase1Content, phase2Summaries, dimensions, outline, sections, sectionDrafts, sectionDraftNoteIds,
        this.getCurrentPhaseIndex(phase1Content, phase2Summaries, outline, sectionDraftNoteIds), subIndexTracker.value, evidenceStore, allActions, learnings,
      ));
      await this.saveSession(sessionId, { status: 'paused', error: error.message, updatedAt: Date.now() });
      failQueue(queueId, getString('research-paused-generic'));
      onProgress?.({ stage: 'error', type: 'stage', detail: getString('research-paused-can-resume') });
      const wasCancelled = error.message === 'cancelled';
      return { sessionId, report: null, critique: null, cancelled: wasCancelled };
    } finally {
      this.cancelTokens.delete(sessionId);
      this.running = false;
      this.activeAgent = null;
    }
  }

  /**
   * runPhases — Shared Phase 2-5 execution used by both startResearch and resumeResearch.
   * On resume, phase2Summaries/sectionDrafts may contain prior entries — we use index
   * assignment (not push) to avoid duplicate accumulation.
   */
  private async runPhases(
    agent: AgentEngine,
    config: ResearchConfig,
    sessionId: string,
    queueId: string,
    evidenceStore: EvidenceStore,
    report: (detail: string, iteration?: number) => void,
    onProgress: ((event: ResearchProgressEvent) => void) | undefined,
    allActions: AgentAction[],
    learnings: LearningsEntry[],
    state: {
      phase1Content: string;
      phase2Summaries: string[];
      dimensions: string[];
      outline: string;
      sections: Array<{ title: string; content: string }>;
      sectionDrafts: string[];
      sectionDraftNoteIds: number[];
    },
    startPhase: number,
    startSub: number,
    collectionId: number | undefined,
    subIndexTracker?: { value: number },
    subCollectionId?: number,
  ): Promise<ResearchResult> {
    const { phase1Content, dimensions } = state;
    let { phase2Summaries, outline, sections, sectionDrafts, sectionDraftNoteIds } = state;

    // --- Phase 2: Deep Dives ---
    if (startPhase < 2 && dimensions.length > 0) {
      onProgress?.({
        stage: 'researching', type: 'phase',
        detail: getString('research-phase-2-detail', { args: { count: dimensions.length } }),
        phase: { name: 'deep-dive', index: 2, total: 5, subTotal: dimensions.length },
        dimensions,
      });
      report(`Phase 2/5: Deep dive (${dimensions.length} dimensions)`);
      const startD = startPhase === 2 ? startSub : 0;

      for (let d = startD; d < dimensions.length; d++) {
        if (subIndexTracker) subIndexTracker.value = d;
        researchGraphTracker.setCurrentDimension(d);
        this.emitPhase(onProgress, { name: 'deep-dive', index: 2, total: 5, subIndex: d + 1, subTotal: dimensions.length });
        report(`Phase 2/5: Dimension ${d + 1}/${dimensions.length}: ${dimensions[d].slice(0, 40)}`);
        evidenceStore.setPhaseLabel('Phase 2: Deep Dive', dimensions[d]);

        const ddResult = await this.executePhase(
          agent, config, evidenceStore, report, onProgress, allActions,
          learnings, d, sessionId,
          {
            systemPromptKey: 'research-deep-dive',
            fallbackPrompt: FALLBACK_DEEP_DIVE_PROMPT,
            userMessage: this.buildDeepDiveMessage(config, dimensions[d], d, dimensions.length, learnings),
            disableForceSynthesis: true,
            phaseName: 'deep-dive',
          },
          collectionId,
        );
        // Use index assignment to avoid duplicate accumulation on resume
        phase2Summaries[d] = ddResult.content;
        report(`Dimension ${d + 1}/${dimensions.length} complete (${dimensions[d].slice(0, 25)})`);
        if (ddResult.truncated) return this.pauseResearch(sessionId, phase1Content, phase2Summaries, dimensions, '', [], [], [], 2, d + 1, evidenceStore, allActions, learnings, queueId, onProgress);
        await evidenceStore.flush();
        await this.savePhaseState(sessionId, this.buildPhaseState(
          sessionId, phase1Content, phase2Summaries, dimensions, '', [], [], [], 2, d + 1, evidenceStore, allActions, learnings,
        ));
        await this.saveSession(sessionId, { currentPhaseIndex: 2, updatedAt: Date.now() });
        this.checkCancel(sessionId);
      }
    }

    // --- Phase 3: Outline ---
    if (startPhase < 3) {
      this.emitPhase(onProgress, { name: 'outline', index: 3, total: 5 });
      report('Phase 3/5: Generating outline');
      evidenceStore.setPhaseLabel('Phase 3: Outline');
      const outlineResult = await this.executePhase(
        agent, config, evidenceStore, report, onProgress, allActions,
        learnings, -1, sessionId,
        {
          systemPromptKey: 'research-outline',
          fallbackPrompt: FALLBACK_OUTLINE_PROMPT,
          userMessage: this.buildOutlineMessage(config, phase1Content, phase2Summaries),
          disableForceSynthesis: false,
          phaseName: 'outline',
        },
        collectionId,
      );
      outline = outlineResult.content;
      if (outlineResult.truncated) return this.pauseResearch(sessionId, phase1Content, phase2Summaries, dimensions, outline, [], [], [], 3, 0, evidenceStore, allActions, learnings, queueId, onProgress);
      this.checkCancel(sessionId);

      sections = this.parseSections(outline);
      report(`Phase 3 complete: outline with ${sections.length} sections`);
      await this.savePhaseState(sessionId, this.buildPhaseState(
        sessionId, phase1Content, phase2Summaries, dimensions, outline, sections, [], [], 3, 0, evidenceStore, allActions, learnings,
      ));
      await this.saveSession(sessionId, { currentPhaseIndex: 3, updatedAt: Date.now() });
    }

    // --- Phase 4: Section Writing ---
    const activeSections = sections.length > 0 ? sections : (outline ? this.parseSections(outline) : []);
    const allReadNoteIds = new Set<number>(); // P1: accumulated read noteIds across Phase 4+5
    if (startPhase < 4 && activeSections.length > 0) {
      onProgress?.({
        stage: 'researching', type: 'phase',
        detail: getString('research-phase-4-detail', { args: { count: activeSections.length } }),
        phase: { name: 'writing', index: 4, total: 5, subTotal: activeSections.length },
        sections: activeSections.map(s => s.title),
      });
      report(`Phase 4/5: Writing sections (${activeSections.length} sections)`);
      const startS = startPhase === 4 ? startSub : 0;

      for (let s = startS; s < activeSections.length; s++) {
        if (subIndexTracker) subIndexTracker.value = s;
        this.emitPhase(onProgress, { name: 'writing', index: 4, total: 5, subIndex: s + 1, subTotal: activeSections.length });
        report(`Phase 4/5: Section ${s + 1}/${activeSections.length}: ${activeSections[s].title.slice(0, 40)}`);
        evidenceStore.setPhaseLabel('Phase 4: Writing', activeSections[s].title);

        const prevDraft = s > 0 ? sectionDrafts[s - 1] : '';
        const draftResult = await this.executePhase(
          agent, config, evidenceStore, report, onProgress, allActions,
          learnings, -1, sessionId,
          {
            systemPromptKey: 'research-section-writing',
            fallbackPrompt: FALLBACK_SECTION_WRITING_PROMPT,
            userMessage: this.buildSectionWritingMessage(
              config, activeSections[s], outline, prevDraft,
              phase2Summaries, dimensions, evidenceStore.getManifestSummary(300),
              evidenceStore.getEntries().filter(e => e.parentItemId && e.parentItemId > 0).map(e => e.parentItemId!),
            ),
            disableForceSynthesis: true,
            phaseName: 'writing',
          },
          collectionId,
          allReadNoteIds, // P1: track which notes the writer reads
        );
        // Use index assignment to avoid duplicate accumulation on resume
        sectionDrafts[s] = draftResult.content;
        report(`Section ${s + 1}/${activeSections.length} complete: ${activeSections[s].title.slice(0, 30)}`);
        const noteId = await evidenceStore.archiveSectionDraft(s, activeSections[s].title, draftResult.content, noteMarkdownToHtml(draftResult.content));
        sectionDraftNoteIds[s] = noteId ?? 0;
        if (draftResult.truncated) return this.pauseResearch(sessionId, phase1Content, phase2Summaries, dimensions, outline, activeSections, sectionDrafts, sectionDraftNoteIds, 4, s + 1, evidenceStore, allActions, learnings, queueId, onProgress);
        await this.savePhaseState(sessionId, this.buildPhaseState(
          sessionId, phase1Content, phase2Summaries, dimensions, outline, activeSections, sectionDrafts, sectionDraftNoteIds, 4, s + 1, evidenceStore, allActions, learnings,
        ));
        await this.saveSession(sessionId, { currentPhaseIndex: 4, updatedAt: Date.now() });
        this.checkCancel(sessionId);
      }
    }

    // --- Phase 5: Review ---
    if (startPhase < 5) {
      this.emitPhase(onProgress, { name: 'review', index: 5, total: 5 });
      report('Phase 5/5: Review & synthesis');
      evidenceStore.setPhaseLabel('Phase 5: Review');
      const reviewResult = await this.executePhase(
        agent, config, evidenceStore, report, onProgress, allActions,
        learnings, -1, sessionId,
        {
          systemPromptKey: 'research-review',
          fallbackPrompt: FALLBACK_REVIEW_PROMPT,
          userMessage: this.buildReviewMessage(config, outline, sectionDraftNoteIds, sectionDrafts, evidenceStore.getManifestSummary(),
            evidenceStore.getEntries().filter(e => e.parentItemId && e.parentItemId > 0).map(e => e.parentItemId!)),
          disableForceSynthesis: false,
          phaseName: 'review',
        },
        collectionId,
        allReadNoteIds, // P1: track which notes the reviewer reads
      );
      const finalContent = reviewResult.content;

      await evidenceStore.flush();

      // Archive all collected search keywords as a final note
      const queryCount = evidenceStore.getCollectedQueryCount();
      await evidenceStore.archiveAllCollectedKeywords(config.question);
      report(`Phase 5 complete. Search keywords archived (${queryCount} queries) — saving report...`);

      const reportData = this.buildReport(sessionId, config.question, finalContent, allActions, evidenceStore, sectionDrafts, allReadNoteIds);

      await this.saveSession(sessionId, { status: 'completed', completedAt: Date.now(), updatedAt: Date.now(), report: reportData });
      completeQueue(queueId, getString('research-complete'));
      onProgress?.({ stage: 'done', type: 'stage', detail: getString('research-complete') });

      try {
        if (finalContent) {
          await this.saveReportNote(config.question, finalContent, collectionId, subCollectionId);
        }
        // Only delete state after successful report save
        MemoryStore.delete(`research-${sessionId}-state`).catch(() => {});
      } catch (e) {
        report?.(`Warning: report note save failed (${e instanceof Error ? e.message : String(e)}), state preserved for recovery`);
      }

      // P4.1: Brain learning after Research completion — extract concepts from imported papers
      try {
        const importedItemIds = evidenceStore.getEntries()
          .filter(e => e.parentItemId && e.parentItemId > 0 && e.type === 'imported')
          .map(e => e.parentItemId!);
        if (importedItemIds.length > 0) {
          const { default: brainTriggers } = await import('../brain/BrainTriggers');
          // Fire-and-forget — don't block the return
          Promise.all(importedItemIds.map(id => brainTriggers.processItemAuto(id))).catch(() => {});
        }
      } catch { /* Brain learning is best-effort */ }

      return { sessionId, report: reportData, critique: null };
    }

    // Should not reach here (resume at phase >= 5)
    return { sessionId, report: null, critique: null };
  }

  // --- Helpers ---

  /**
   * Pause research: save phase state, mark session as paused, emit progress event.
   * Called when max iterations is hit mid-pipeline (needsMore=true).
   */
  private async pauseResearch(
    sessionId: string,
    phase1Content: string,
    phase2Summaries: string[],
    dimensions: string[],
    outline: string,
    sections: Array<{ title: string; content: string }>,
    sectionDrafts: string[],
    sectionDraftNoteIds: number[],
    phaseIndex: number,
    subIndex: number,
    evidenceStore: EvidenceStore,
    allActions: AgentAction[],
    learnings: LearningsEntry[],
    queueId: string,
    onProgress: ((event: ResearchProgressEvent) => void) | undefined,
  ): Promise<ResearchResult> {
    await evidenceStore.flush();
    await this.savePhaseState(sessionId, this.buildPhaseState(
      sessionId, phase1Content, phase2Summaries, dimensions, outline, sections, sectionDrafts, sectionDraftNoteIds,
      phaseIndex, subIndex, evidenceStore, allActions, learnings,
    ));
    await this.saveSession(sessionId, { status: 'paused', updatedAt: Date.now() });
    failQueue(queueId, getString('research-paused-generic'));
    onProgress?.({ stage: 'error', type: 'stage', detail: getString('research-paused-iteration') });
    return { sessionId, report: null, critique: null, paused: true };
  }

  private checkCancel(sessionId: string): void {
    const token = this.cancelTokens.get(sessionId);
    if (token?.aborted) {
      throw new Error('cancelled');
    }
  }

  private getCurrentPhaseIndex(
    phase1Content: string,
    phase2Summaries: string[],
    outline: string,
    sectionDraftNoteIds: number[],
  ): number {
    if (sectionDraftNoteIds.length > 0) return 4;
    if (outline) return 3;
    if (phase2Summaries.length > 0) return 2;
    if (phase1Content) return 1;
    return 0;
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
