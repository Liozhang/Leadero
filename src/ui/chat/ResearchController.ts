/**
 * ResearchController — handles deep research workflow in ChatWindow.
 *
 * Extracted from ChatWindow to reduce its size. Contains:
 * - /research command handling
 * - Clarification question rendering
 * - Research confirmation and execution
 * - Progress updates
 */

import type { ChatMessage } from "../../types/chat";
import type { ResearchConfig, ResearchProgressEvent } from "../../core/research/types";
import ResearchOrchestrator from "../../core/research/ResearchOrchestrator";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import modelRouter from "../../core/ai/ModelRouter";
import promptTemplateManager from "../../core/prompt/PromptTemplateManager";
import { getString } from "../../utils/locale";

export class ResearchController {
  constructor(private cw: any) {}  // ChatWindow instance

  // === Deep Research ===

  /** Shorthand for research i18n strings (keys added in i18n step) */
  rs(key: string, args?: any): string {
    return getString(key as any, args);
  }

  /**
   * Handle /research command — start shallow research phase
   */
  async handleResearchCommand(question: string, context?: { selectedItems?: number[] }): Promise<void> {
    // Check for paused sessions that can be resumed
    const orchestrator = ResearchOrchestrator.getInstance();
    const pausedSessions = await orchestrator.listPausedSessions();
    if (pausedSessions.length > 0) {
      await this.renderResumeCard(pausedSessions, question);
      return;
    }

    // No paused sessions — require a question
    if (!question) {
      await this.cw.addSystemMessage(this.rs("research-usage"));
      return;
    }

    const provider = modelRouter.resolve("research.clarify");
    if (!provider) {
      await this.cw.addSystemMessage(this.rs("research-no-provider"));
      return;
    }

    this.cw.updateState("thinking");
    await this.cw.addSystemMessage(this.rs("research-scoping"));

    try {
      const { z } = await import("zod");
      const { FALLBACK_CLARIFICATION_PROMPT } = await import("../../core/research/prompts");

      const template = promptTemplateManager.getTemplate("research-clarification");
      const systemPrompt = template?.content || FALLBACK_CLARIFICATION_PROMPT;

      const schema = z.object({
        questions: z.array(z.object({
          id: z.string(),
          question: z.string(),
          category: z.enum(["essential", "optional", "suggestion"]),
          rationale: z.string(),
          defaultOptions: z.array(z.string()).optional(),
        })),
      });

      const messages = [
        { role: "system" as const, content: systemPrompt },
        { role: "user" as const, content: question },
      ];

      // Always use prompt-based fallback (calls provider.execute() directly)
      // provider.generateObject() may hang on some OpenAI-compatible endpoints
      // due to response_format or internal SDK handling differences.
      const result = await this.structuredGenerateFallback(provider, messages, schema, {
        questions: [{ id: "q1", question: "...", category: "essential", rationale: "...", defaultOptions: ["option1", "option2"] }],
      });

      type ClarificationQ = { id: string; question: string; category: "essential" | "optional" | "suggestion"; rationale: string; defaultOptions?: string[] };
      const rawQuestions = (result.object.questions || []) as ClarificationQ[];
      // Force unique IDs — AI may generate duplicate ids
      const questions = rawQuestions.map((q, i) => ({ ...q, id: `q${i + 1}` }));
      if (!questions || questions.length === 0) {
        // No clarification needed — question is clear enough
        await this.cw.addSystemMessage(this.rs("research-no-clarification"));
        await this.startDeepResearch({ question });
        return;
      }

      this.cw.researchState = {
        phase: "awaiting-answer",
        originalQuestion: question,
        clarificationQuestions: questions,
        userAnswers: new Map(),
        researchConfig: null,
        progressMessageId: null,
        graphRenderVersion: 0,
        researchContext: context,
      };

      // Render clarification questions card
      await this.renderClarificationCard(questions);
      this.cw.updateState("idle");
    } catch (e: any) {
      const providerName = provider.name || "unknown";
      const providerModel = (provider as any).model || "unknown";
      await this.cw.addSystemMessage(
        `Error generating clarification questions: ${e.message}` +
        ` [provider: ${providerName}, model: ${providerModel}]`
      );
      this.cw.updateState("idle");
    }
  }

  /**
   * Fallback for providers without generateObject: use execute() + JSON parse.
   * Includes retry with exponential backoff (same strategy as RequestQueue)
   * since research calls bypass AgentEngine's queue.
   */
  private async structuredGenerateFallback(
    provider: any,
    messages: Array<{ role: string; content: string }>,
    schema: any,
    example?: any,
  ): Promise<{ object: any; usage: any }> {
    let jsonInstruction = "\n\nIMPORTANT: Respond ONLY with valid JSON. No markdown, no explanation, no code fences.";
    if (example) {
      jsonInstruction += `\n\nExpected JSON structure:\n${JSON.stringify(example, null, 2)}`;
    }
    const requestMessages = messages.map(m => ({
      ...m,
      content: m.role === "user" ? m.content + jsonInstruction : m.content,
    }));

    const maxRetries = 3;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const response = await provider.execute({ messages: requestMessages });
        const text = typeof response.content === "string"
          ? response.content
          : JSON.stringify(response.content);
        const cleaned = text.replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/i, "").trim();
        const parsed = JSON.parse(cleaned);
        return { object: parsed, usage: response.usage || { promptTokens: 0, completionTokens: 0, totalTokens: 0 } };
      } catch (e: any) {
        if (attempt >= maxRetries) throw e;

        // Client errors — never retry
        const statusCode = e.statusCode || e.status;
        if ([400, 401, 403, 422].includes(statusCode)) throw e;

        const msg = (e.message || "").toLowerCase();
        const isRateLimit = msg.includes("429") || msg.includes("rate limit");
        const baseDelay = isRateLimit ? 5000 : 1000;
        const delay = baseDelay * Math.pow(2, attempt);
        await new Promise(r => setTimeout(r, delay));
      }
    }
    throw new Error("unreachable");
  }

  /**
   * Render the clarification questions card as a system message
   */
  private async renderClarificationCard(questions: Array<{
    id: string; question: string; category: "essential" | "optional" | "suggestion";
    rationale: string; defaultOptions?: string[];
  }>): Promise<void> {
    const doc = this.cw.iframeDoc;
    if (!doc) return;

    let html = '<div class="research-card">';

    // Title
    html += `<div class="research-card-title">${this.rs("research-clarification-title")}</div>`;

    // Flat question list — each question with its own input
    for (const q of questions) {
      html += `<div class="research-question" data-qid="${q.id}">`;
      html += `<div class="research-q-text"><span class="research-cat-dot ${q.category}"></span>${this.cw.escapeHtml(q.question)}</div>`;
      html += `<div class="research-q-rationale">${this.cw.escapeHtml(q.rationale)}</div>`;

      // Default option tags
      if (q.defaultOptions && q.defaultOptions.length > 0) {
        html += `<div class="research-q-options">`;
        for (const opt of q.defaultOptions) {
          html += `<span class="research-tag" data-qid="${q.id}" data-value="${this.cw.escapeHtml(opt)}">${this.cw.escapeHtml(opt)}</span>`;
        }
        html += `</div>`;
      }

      html += `<input class="research-q-input" data-qid="${q.id}" type="text" placeholder="${this.rs("research-input-placeholder")}" />`;
      html += `</div>`;
    }

    // Action buttons
    html += `<div class="research-card-actions">`;
    html += `<div class="action-btn research-skip-btn" data-action="skip">${this.rs("research-skip-clarification")}</div>`;
    html += `<div class="action-btn research-confirm-btn" data-action="confirm">${this.rs("research-confirm-direction")}</div>`;
    html += `</div>`;
    html += `</div>`;

    const systemMsg: ChatMessage = {
      id: `sys_research_${Date.now()}`,
      sessionId: this.cw.sessionId,
      soulId: this.cw.soulId,
      role: "system",
      content: html,
      timestamp: Date.now(),
      isHtml: true,
    };
    await this.cw.addMessage(systemMsg);
  }

  private async renderResumeCard(sessions: any[], newQuestion: string): Promise<void> {
    const doc = this.cw.iframeDoc;
    if (!doc) return;

    const phaseLabels = ['', '初步调研', '深度调研', '生成大纲', '分节撰写', '合并审校'];

    let html = '<div class="research-card">';
    html += `<div class="research-card-title">${this.rs("research-resume-title")}</div>`;

    for (const session of sessions.slice(0, 3)) {
      const phase = session.currentPhaseIndex || 0;
      const label = phaseLabels[phase] || '';
      const time = new Date(session.updatedAt).toLocaleString();
      html += `<div class="research-question" style="margin-bottom:8px">`;
      html += `<div class="research-q-text">${this.cw.escapeHtml(session.question.slice(0, 100))}</div>`;
      html += `<div style="font-size:12px;color:var(--text-secondary);margin-top:4px">${this.rs("research-resume-meta", { args: { phase, label, time } })}</div>`;
      html += `</div>`;
      html += `<div class="research-card-actions">`;
      html += `<div class="action-btn research-confirm-btn" data-action="resume" data-session-id="${session.sessionId}">${this.rs("research-resume")}</div>`;
      html += `<div class="action-btn research-skip-btn" data-action="discard" data-session-id="${session.sessionId}">${this.rs("research-discard")}</div>`;
      html += `</div>`;
    }

    html += `<div class="research-card-actions" style="margin-top:8px">`;
    html += `<div class="action-btn research-start-btn" data-action="new-research" data-question="${this.cw.escapeHtml(newQuestion)}">${this.rs("research-start-new")}</div>`;
    html += `</div>`;
    html += `</div>`;

    const systemMsg: ChatMessage = {
      id: `sys_resume_${Date.now()}`,
      sessionId: this.cw.sessionId,
      soulId: this.cw.soulId,
      role: "system",
      content: html,
      timestamp: Date.now(),
      isHtml: true,
    };
    await this.cw.addMessage(systemMsg);
  }

  async resumeResearchSession(sessionId: string): Promise<void> {
    this.cw.updateState("thinking");
    await this.cw.addSystemMessage(this.rs("research-resuming"));

    this.cw.researchState = {
      phase: "executing",
      originalQuestion: "",
      clarificationQuestions: [],
      userAnswers: new Map(),
      researchConfig: null,
      progressMessageId: `sys_progress_${Date.now()}`,
      graphRenderVersion: 0,
    };

    const progressMsg: ChatMessage = {
      id: this.cw.researchState.progressMessageId,
      sessionId: this.cw.sessionId,
      soulId: this.cw.soulId,
      role: "system",
      content: this.rs("research-starting"),
      timestamp: Date.now(),
      isHtml: true,
    };
    await this.cw.addMessage(progressMsg);

    try {
      const orchestrator = ResearchOrchestrator.getInstance();
      const result = await orchestrator.resumeResearch(sessionId, (event: ResearchProgressEvent) => {
        this.updateResearchProgress(event);
      });

      if (result.phaseStateLost) {
        await this.cw.addSystemMessage(this.rs("research-resume-failed"));
      } else if (result.cancelled) {
        await this.cw.addSystemMessage(this.rs("research-paused"));
      } else if (result.report) {
        let displayContent = result.report.fullContent || result.report.summary || this.rs("research-complete");
        if (result.report.bibliography.length > 0) {
          const bibLinks = result.report.bibliography.map(b => `- ${b.citation}`).join("\n");
          displayContent += `\n\n---\n### ${this.rs("research-bibliography")}\n${bibLinks}\n`;
        }
        const assistantMsg = await chatHistoryStore.addMessage(
          this.cw.sessionId, this.cw.soulId, "assistant", displayContent,
        );
        if (assistantMsg?.metadata) {
          assistantMsg.metadata.type = "research";
        } else if (assistantMsg) {
          assistantMsg.metadata = { type: "research" };
        }
        await this.cw.addMessage(assistantMsg);

        if (result.report.fullContent) {
          try {
            const { marked } = await import("marked");
            const noteHtml = marked.parse(result.report.fullContent, { async: false });
            const note = new Zotero.Item("note");
            note.setNote(`<h1>${this.cw.escapeHtml(result.report.title)}</h1>${noteHtml}`);
            await note.saveTx();
            const noteUrl = `zotero://select?item=${note.id}`;
            await this.cw.addSystemMessage(`${this.rs("research-note-saved")} [${this.rs("research-note-open")}](${noteUrl})`);
          } catch { }
        }
      }
    } catch (e: any) {
      await this.cw.addSystemMessage(`Research resume failed: ${e.message}`);
    } finally {
      this.cw.researchState = null;
      this.cw.updateState("idle");
    }
  }

  /**
   * Synthesize user answers into refined research config and show confirmation
   */
  private async handleResearchConfirm(): Promise<void> {
    if (!this.cw.researchState) return;

    this.cw.updateState("thinking");
    this.cw.researchState.phase = "confirming";

    try {
      const provider = modelRouter.resolve("research.brief");
      if (!provider) {
        await this.startDeepResearch({ question: this.cw.researchState.originalQuestion });
        return;
      }

      const { z } = await import("zod");
      const { FALLBACK_BRIEF_PROMPT } = await import("../../core/research/prompts");

      const briefTemplate = promptTemplateManager.getTemplate("research-brief");
      const briefSystemPrompt = briefTemplate?.content || FALLBACK_BRIEF_PROMPT;

      const answersStr = this.cw.researchState.clarificationQuestions
        .filter((q: any) => {
          const answer = this.cw.researchState.userAnswers.get(q.id);
          return answer && answer.trim();
        })
        .map((q: any) => `Q: ${q.question}\nA: ${this.cw.researchState.userAnswers.get(q.id)}`)
        .join("\n\n");

      const briefSchema = z.object({
        refinedQuestion: z.string(),
        scope: z.string(),
        constraints: z.string(),
      });

      const briefMessages = [
        { role: "system" as const, content: briefSystemPrompt },
        { role: "user" as const, content: [
          `Original question: ${this.cw.researchState.originalQuestion}`,
          `User's answers:\n${answersStr || "(no answers provided)"}`,
        ].join("\n") },
      ];

      // Always use prompt-based fallback (same reason as handleResearchCommand)
      const result = await this.structuredGenerateFallback(provider, briefMessages, briefSchema, {
        refinedQuestion: "...",
        scope: "...",
        constraints: "...",
      });

      const config: ResearchConfig = {
        question: result.object.refinedQuestion,
        scope: result.object.scope,
        constraints: result.object.constraints,
      };

      this.cw.researchState.researchConfig = config;

      // Show confirmation card
      let html = '<div class="research-card">';
      html += `<div class="research-card-title">${this.rs("research-confirm-title")}</div>`;
      html += `<div class="research-brief">`;
      html += `<div class="research-brief-label">${this.rs("research-refined-question")}</div>`;
      html += `<div class="research-brief-text">${this.cw.escapeHtml(config.question)}</div>`;
      if (config.scope) {
        html += `<div class="research-brief-label">${this.rs("research-scope")}</div>`;
        html += `<div class="research-brief-text">${this.cw.escapeHtml(config.scope)}</div>`;
      }
      if (config.constraints) {
        html += `<div class="research-brief-label">${this.rs("research-constraints")}</div>`;
        html += `<div class="research-brief-text">${this.cw.escapeHtml(config.constraints)}</div>`;
      }
      html += `</div>`;
      html += `<div class="research-card-actions">`;
      html += `<div class="action-btn research-edit-btn" data-action="research-edit">${this.rs("research-edit")}</div>`;
      html += `<div class="action-btn research-start-btn" data-action="start">${this.rs("research-start")}</div>`;
      html += `</div>`;
      html += `</div>`;

      const confirmMsg: ChatMessage = {
        id: `sys_confirm_${Date.now()}`,
        sessionId: this.cw.sessionId,
        soulId: this.cw.soulId,
        role: "system",
        content: html,
        timestamp: Date.now(),
        isHtml: true,
      };
      await this.cw.addMessage(confirmMsg);
      this.cw.updateState("idle");
    } catch {
      // Fallback: start research with original question
      await this.startDeepResearch({ question: this.cw.researchState.originalQuestion });
    }
  }

  /**
   * Start deep research execution via ResearchOrchestrator
   */
  private async startDeepResearch(config: ResearchConfig): Promise<void> {
    // Merge context (selectedItems) from the original /research command
    const ctx = this.cw.researchState?.researchContext;
    if (ctx?.selectedItems?.length) {
      config.selectedItems = ctx.selectedItems;
    }

    this.cw.researchState = {
      phase: "executing",
      originalQuestion: config.question,
      clarificationQuestions: [],
      userAnswers: new Map(),
      researchConfig: config,
      progressMessageId: `sys_progress_${Date.now()}`,
      graphRenderVersion: 0,
    };

    this.cw.updateState("thinking");

    const progressMsg: ChatMessage = {
      id: this.cw.researchState.progressMessageId,
      sessionId: this.cw.sessionId,
      soulId: this.cw.soulId,
      role: "system",
      content: this.rs("research-starting"),
      timestamp: Date.now(),
      isHtml: true,
    };
    await this.cw.addMessage(progressMsg);

    try {
      const orchestrator = ResearchOrchestrator.getInstance();

      const result = await orchestrator.startResearch(config, (event: ResearchProgressEvent) => {
        this.updateResearchProgress(event);
      });

      if (result.cancelled) {
        await this.cw.addSystemMessage(this.rs("research-cancelled"));
      } else if (result.report) {
        // Display final report as assistant message
        let displayContent = result.report.fullContent || result.report.summary || result.report.title || this.rs("research-complete");

        // Append bibliography as markdown links (safe through markdownToHtml pipeline)
        if (result.report.bibliography.length > 0) {
          const bibLinks = result.report.bibliography
            .map(b => `- ${b.citation}`)
            .join("\n");
          displayContent += `\n\n---\n### ${this.rs("research-bibliography")}\n${bibLinks}\n`;
        }

        const assistantMsg = await chatHistoryStore.addMessage(
          this.cw.sessionId, this.cw.soulId, "assistant",
          displayContent,
        );

        // Mark as research message for special rendering (persisted via metadata)
        if (assistantMsg?.metadata) {
          assistantMsg.metadata.type = "research";
        } else if (assistantMsg) {
          assistantMsg.metadata = { type: "research" };
        }

        await this.cw.addMessage(assistantMsg);

        // Auto-save as standalone Zotero note (fire-and-forget)
        if (result.report.fullContent) {
          try {
            const { marked } = await import("marked");
            const noteHtml = marked.parse(result.report.fullContent, { async: false });
            const note = new Zotero.Item("note");
            note.setNote(`<h1>${this.cw.escapeHtml(result.report.title)}</h1>${noteHtml}`);
            await note.saveTx();
            const noteUrl = `zotero://select?item=${note.id}`;
            await this.cw.addSystemMessage(`${this.rs("research-note-saved")} [${this.rs("research-note-open")}](${noteUrl})`);
          } catch {
            // Note saving is best-effort
          }
        }
      }
    } catch (e: any) {
      await this.cw.addSystemMessage(`Research failed: ${e.message}`);
    } finally {
      this.cw.researchState = null;
      this.cw.updateState("idle");
    }
  }

  /**
   * Translate raw research progress detail to localized text.
   * Raw format: "iter-1-executing", "正在启动深度研究 agent..."
   */
  localizeResearchDetail(event: ResearchProgressEvent): string {
    // Phase events: "阶段 2/5: 深度调研 — 维度 1/4: xxx"
    if (event.phase) {
      const phaseNames: Record<string, string> = {
        'exploration': this.rs("research-phase-exploration") || '初步调研',
        'deep-dive': this.rs("research-phase-deep-dive") || '深度调研',
        'outline': this.rs("research-phase-outline") || '生成大纲',
        'writing': this.rs("research-phase-writing") || '分节撰写',
        'review': this.rs("research-phase-review") || '合并审校',
      };
      const phaseName = phaseNames[event.phase.name] || event.phase.name;
      let text = `${this.rs("research-phase") || '阶段'} ${event.phase.index}/${event.phase.total}: ${phaseName}`;
      if (event.phase.subIndex && event.phase.subTotal) {
        text += ` — ${event.phase.subIndex}/${event.phase.subTotal}`;
      }
      return text;
    }

    const d = event.detail;
    const iterMatch = d.match(/^iter-(\d+)-(.+)$/);
    if (iterMatch && event.statusCode) {
      const iter = iterMatch[1];
      const key = `research-status-${event.statusCode}`;
      const statusText = this.rs(key);
      // If no translation found, rs() returns the key itself
      const display = statusText.startsWith("research-status-") ? event.statusCode : statusText;
      return `${this.rs("research-iteration")} ${iter}: ${display}`;
    }
    // Non-iteration detail (e.g. "正在启动深度研究 agent...") — return as-is
    return d;
  }

  /**
   * Update research progress message in-place
   */
  updateResearchProgress(event: ResearchProgressEvent): Promise<void> {
    if (!this.cw.researchState?.progressMessageId) return Promise.resolve();

    const messageId = this.cw.researchState.progressMessageId;

    // Translate raw detail (e.g. "iter-1-executing") to localized text
    const localizedDetail = this.localizeResearchDetail(event);

    if (event.type === "graph" && (event.keywordGraph || event.flowGraph)) {
      // Build content with mermaid diagrams (no status text in message body)
      const parts: string[] = [];

      if (event.flowGraph) {
        parts.push("**研究方向演化**");
        parts.push("```mermaid");
        parts.push(event.flowGraph);
        parts.push("```");
        parts.push("");
      }

      if (event.keywordGraph) {
        parts.push("**关键词网络**");
        parts.push("```mermaid");
        parts.push(event.keywordGraph);
        parts.push("```");
        parts.push("");
      }

      const content = parts.join("\n");

      // Update message data + VirtualList item
      const msg = this.cw.messages.find((m: any) => m.id === messageId);
      if (msg) {
        msg.content = content;
        msg.isHtml = false;
        this.cw.virtualList?.updateItem(messageId, { content, isHtml: false });
      }

      // Render mermaid diagrams via DiagramRenderer
      if (this.cw.diagramRenderer?.isReady()) {
        // Bump version so stale renders are discarded
        const renderVersion = ++this.cw.researchState.graphRenderVersion;
        this.cw.diagramRenderer
          .renderTextAsync(content)
          .then((rendered: string) => {
            // Discard if a newer render has been started
            if (renderVersion !== this.cw.researchState?.graphRenderVersion) return;
            if (rendered !== content) {
              const m = this.cw.messages.find((m2: any) => m2.id === messageId);
              if (m) {
                m.content = rendered;
                m.isHtml = true;
                this.cw.virtualList?.updateItem(messageId, { content: rendered, isHtml: true });
              }
            }
          })
          .catch(() => {});
      }
    }

    if (event.type === "phase") {
      // Phase transition: update status bar with phase info
      if (this.cw.statusElement && localizedDetail) {
        const statusText = this.cw.statusElement.querySelector(".status-text");
        if (statusText) {
          statusText.textContent = localizedDetail;
          this.cw.statusElement.className = "chat-status status-thinking";
        }
      }
    }

    if (event.type === "detail") {
      // Update status bar with iteration progress
      if (this.cw.statusElement && localizedDetail) {
        const statusText = this.cw.statusElement.querySelector(".status-text");
        if (statusText) {
          statusText.textContent = localizedDetail;
          this.cw.statusElement.className = "chat-status status-thinking";
        }
      }

      // Plain text progress — skip if message already shows graphs
      const msg = this.cw.messages.find((m: any) => m.id === messageId);
      if (msg && !msg.content.includes("```mermaid") && !msg.content.includes('class="mermaid"')) {
        const text = localizedDetail || event.detail;
        msg.content = text;
        this.cw.virtualList?.updateItem(messageId, { content: text });
      }
    }

    return Promise.resolve();
  }

  /**
   * Handle research card button clicks (delegated from event handler)
   */
  async handleResearchAction(action: string): Promise<void> {
    if (!this.cw.researchState) return;

    switch (action) {
      case "skip":
        // Skip clarification, start research with original question
        await this.startDeepResearch({ question: this.cw.researchState.originalQuestion });
        break;
      case "confirm":
        await this.handleResearchConfirm();
        break;
      case "start":
        if (this.cw.researchState.researchConfig) {
          await this.startDeepResearch(this.cw.researchState.researchConfig);
        }
        break;
      case "research-edit":
        if (this.cw.researchState?.clarificationQuestions?.length) {
          this.cw.researchState.phase = "awaiting-answer";
          this.cw.researchState.researchConfig = null;
          await this.renderClarificationCard(this.cw.researchState.clarificationQuestions);
        }
        break;
    }
  }
}
