import type {
  AgentInput,
  AgentOutput,
  AgentAction,
  AgentState,
  AgentMode,
} from "../../types/agent";
import type { AIMessage, AIResponse, AITool, IAIProvider } from "../../types/ai";
import type { CompactBoundary } from "../../types/compact";
import AIProviderRegistry from "../ai/AIProviderRegistry";
import ConfigManager from "../../utils/config/ConfigManager";
import type { AIFeature } from "../../types/config";
import RequestQueue from "../ai/RequestQueue";
import ContextBuilder from "./ContextBuilder";
import skillManager, { SkillManager } from "../skill/SkillManager";
import { MCPManager } from "../mcp/MCPManager";
import SoulManager from "../soul/SoulManager";
import MemoryManager from "../memory/MemoryManager";
import { getPref } from "../../utils/prefs";

import agentSessionManager from "./AgentSessionManager";
import contextCompactor from "./ContextCompactor";
import { HIGH_VALUE_TOOLS } from "./ContextCompactor";
import tokenBudgetEstimator from "./TokenBudgetEstimator";
import modelRouter from "../ai/ModelRouter";
import costTracker from "../ai/CostTracker";
import permissionManager, { PermissionManager } from "../security/PermissionManager";

import progressTracker from "../progress/ProgressTracker";
import { getString } from "../../utils/locale";
import appStateManager from "../state/AppStateManager";
import chatHistoryStore from "../memory/ChatHistoryStore";
import { agentEvents } from "./AgentEventBus";
import { CitationVerifier } from "../verification/CitationVerifier";
import { ClaimSourceVerifier } from "../verification/ClaimSourceVerifier";
import { MetadataVerifier } from "../verification/MetadataVerifier";

import { AgentApprovalManager } from "./AgentApprovalManager";
import { AgentStateMachine } from "./AgentStateMachine";

// ── Tool result truncation ─────────────────────────────

const TOOL_RESULT_LIMIT = 8000;
const HIGH_VALUE_TOOL_LIMIT = 12000;
const ROUND_TOOL_BUDGET = 30000;

export function truncateToolResult(result: string, toolName: string): string {
  const limit = HIGH_VALUE_TOOLS.has(toolName) ? HIGH_VALUE_TOOL_LIMIT : TOOL_RESULT_LIMIT;
  if (result.length <= limit) return result;
  const head = Math.floor(limit * 0.6);
  const tail = limit - head;
  return (
    result.slice(0, head) +
    `\n\n... [truncated: ${result.length} chars total, showing first ${head} and last ${tail}] ...\n\n` +
    result.slice(-tail)
  );
}

class AgentEngine {
  private static readonly MAX_RETRIES = 3;
  private static readonly MAX_EMERGENCY_COMPACTS = 2;
  private static readonly MAX_SUMMARIZE_FAILURES = 3;

  // ── Extracted sub-modules ──────────────────────────────
  private readonly stateMachine = new AgentStateMachine();
  private readonly approvalManager = new AgentApprovalManager();

  private cancelToken: { aborted: boolean } | null = null;
  private cancelExecution: (() => void) | null = null;
  private executionLock: Promise<void> | null = null;
  /** Reference to the provider currently being used for streaming, so cancelStream()
   *  can abort the correct one even after execute() restores the previous provider. */
  private streamingProvider: IAIProvider | null = null;
  private currentApprovalUICallback?: (skillId: string, argsSummary: string) => Promise<"block" | "allow_once" | "allow_session">;
  private currentContinuationCallback?: (iterations: number) => Promise<boolean>;
  private currentSteeringCallback?: AgentInput["onSteering"];
  private retryCount = 0;
  private emergencyCompactCount = 0;
  private summarizeFailCount = 0;
  private consecutiveErrorInjections = 0;
  private http500RetryCount = 0;
  private static readonly MAX_ERROR_INJECTIONS = 2;
  private static readonly MAX_500_RETRIES = 1;
  private claimVerifier: ClaimSourceVerifier | null = null;

  // ── Public API delegates (kept for backward compatibility) ───────

  /** Store a pending approval resolver. Delegates to AgentApprovalManager. */
  requestApproval(id: string, resolve: (decision: string) => void): void {
    this.approvalManager.requestApproval(id, resolve);
  }

  /** Resolve a pending approval by ID. Delegates to AgentApprovalManager. */
  resolveApproval(id: string, decision: string): void {
    this.approvalManager.resolveApproval(id, decision);
  }

  /** Store a pending continuation resolver. Delegates to AgentApprovalManager. */
  requestContinuation(id: string, resolve: (shouldContinue: boolean) => void): void {
    this.approvalManager.requestContinuation(id, resolve);
  }

  /** Resolve a pending continuation by ID. Delegates to AgentApprovalManager. */
  resolveContinuation(id: string, shouldContinue: boolean): void {
    this.approvalManager.resolveContinuation(id, shouldContinue);
  }

  /** Block all pending approvals and reject all continuations. Delegates to AgentApprovalManager. */
  clearAllPending(): void {
    this.approvalManager.clearAll();
  }

  setStateChangeCallback(callback: (state: AgentState) => void): void {
    this.stateMachine.setCallback(callback);
  }

  private updateState(partial: Partial<AgentState>): void {
    this.stateMachine.update(partial);
  }

  getState(): AgentState {
    return this.stateMachine.getState();
  }

  async execute(input: AgentInput): Promise<AgentOutput> {
    // Async mutex: wait for any previous execution to finish
    while (this.executionLock) {
      await this.executionLock;
    }
    let releaseLock!: () => void;
    this.executionLock = new Promise<void>(resolve => { releaseLock = resolve; });

    // Only preserve cancel state if explicitly requested (e.g. research orchestrator
    // cancelling between phases). A fresh execute() call from the user should never
    // inherit a stale abort from a previous cancelled execution — that causes the
    // new execution to immediately exit with empty content.
    const preserveCancel = input.preserveCancel === true;
    const wasAborted = preserveCancel && this.cancelToken?.aborted ? true : false;
    this.cancelToken = { aborted: wasAborted };
    // Wrap incoming callbacks to create Promises stored in centralized Maps.
    // This allows any bridge (sidebar or chat window) to resolve the pending
    // approval/continuation via AgentEngine.resolveApproval / resolveContinuation.
    this.currentApprovalUICallback = input.onToolApproval
      ? (skillId: string, argsSummary: string) => {
          const approvalId = `approval-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          return new Promise<"block" | "allow_once" | "allow_session">((resolve) => {
            const timer = setTimeout(() => {
              this.approvalManager.resolveApproval(approvalId, 'block');
            }, 330_000); // 5.5 min — slightly longer than ApprovalCard's 5 min auto-timeout
            this.approvalManager.requestApproval(approvalId, (decision) => {
              clearTimeout(timer);
              resolve(decision as "block" | "allow_once" | "allow_session");
            });
            input.onToolApproval!(skillId, argsSummary, approvalId);
          });
        }
      : undefined;
    this.currentContinuationCallback = input.onContinuation
      ? (iterations: number) => {
          const continuationId = `cont-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          return new Promise<boolean>((resolve) => {
            const timer = setTimeout(() => {
              this.approvalManager.resolveContinuation(continuationId, false);
            }, 300_000); // 5 min timeout for continuation prompt
            this.approvalManager.requestContinuation(continuationId, (shouldContinue) => {
              clearTimeout(timer);
              resolve(shouldContinue);
            });
            input.onContinuation!(iterations, continuationId);
          });
        }
      : undefined;
    this.currentSteeringCallback = input.onSteering;
    this.retryCount = 0;
    this.emergencyCompactCount = 0;
    this.summarizeFailCount = 0;
    this.consecutiveErrorInjections = 0;
    this.http500RetryCount = 0;

    // Idle timeout: reset after each progress step (AI response or tool execution)
    // Only triggers if no progress is made for the configured duration
    const idleTimeoutMs = input.idleTimeoutMs ?? (getPref("advanced.timeout") as number) ?? 120000;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    let executionAborted = false;

    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        executionAborted = true;
        this.cancelToken = { aborted: true };
      }, idleTimeoutMs);
      if (idleTimer.unref) idleTimer.unref();
    };

    this.cancelExecution = () => {
      executionAborted = true;
      this.cancelToken = { aborted: true };
    };

    try {
      resetIdleTimer();

      // === Feature-based provider selection ===
      const mode: AgentMode = input.mode || "agent";
      const feature: AIFeature = "agent";
      const modelId = ConfigManager.getModelForFeature(feature);
      const registry = AIProviderRegistry;
      const previousProviderId = registry.getActiveId();

      registry.setActive(modelId || "");

      // Resolve the provider that will be used for this execution.
      const provider = registry.getActive();
      if (!provider) {
        // modelId was provided but provider couldn't be resolved — explicit misconfiguration.
        if (modelId) {
          throw new Error(`Agent model "${modelId}" is configured but no provider could be resolved for it. Check the model settings.`);
        }
        // No agent model configured at all — let executeInternal try its own fallback.
      }
      this.streamingProvider = provider ?? null;

      try {
        const result = await this.executeInternal(input, resetIdleTimer);

        if (executionAborted) {
          return {
            content: result.content + "\n\n*[Execution timed out due to inactivity. Results may be incomplete.]*",
            actions: result.actions,
            iterations: result.iterations,
            soulId: result.soulId,
            usage: result.usage,
            cancelled: true,
            needsMore: true,
          };
        }

        return result;
      } finally {
        // Restore previous provider
        registry.setActive(previousProviderId || "");
      }
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
      this.cancelExecution = null;
      this.streamingProvider = null;
      this.currentApprovalUICallback = undefined;
      this.currentContinuationCallback = undefined;
      this.currentSteeringCallback = undefined;
      // Clear any unresolved approvals/continuations so Promises don't hang.
      this.clearAllPending();
      // Clear agent-specific permission overrides to prevent leaks across sessions.
      permissionManager.clearAgentPermissions();
      // Always reset status to idle — if executeInternal throws after setting
      // "executing", the status would otherwise remain stuck, breaking the
      // 3s safety net in handleCancelExecution and session switching.
      this.stateMachine.reset();
      releaseLock();
      this.executionLock = null;
    }
  }

  cancelStream(): void {
    if (this.cancelToken) {
      this.cancelToken.aborted = true;
    }
    // Abort at the provider level using the stored reference, not getActive().
    // execute() restores the previous provider in finally, so getActive() may
    // return the wrong provider by the time cancelStream() is called.
    this.streamingProvider?.abort?.();
  }

  /**
   * Force-reset engine state from external code (safety net in handleCancelExecution).
   * Resets the state machine to idle so subsequent messages aren't blocked.
   * execute()'s finally block will still run and call reset() again (idempotent).
   */
  forceReset(): void {
    this.cancelToken = { aborted: true };
    this.stateMachine.reset();
  }

  /**
   * Execute using AI SDK maxSteps for automatic tool calling
   * Delegates to execute() which already handles multi-step tool calling.
   */
  async executeWithMaxSteps(input: AgentInput): Promise<AgentOutput> {
    return this.execute(input);
  }

  private async executeInternal(input: AgentInput, onProgress?: () => void): Promise<AgentOutput> {
    const provider = AIProviderRegistry.getActive();
    if (!provider) {
      throw new Error("No AI provider configured");
    }

    const mode: AgentMode = input.mode || "agent";
    const feature: AIFeature = "agent";
    const modelId = ConfigManager.getModelForFeature(feature);
    const modelConfig = modelId ? ConfigManager.getModel(modelId) : null;
    const thinking = input.thinking ?? modelConfig?.thinkingEnabled ?? false;

    const soulId = input.soulId || SoulManager.getActiveSoulId();

    // Select model based on thinking mode (if enabled)
    let modelOverride: string | undefined;
    if (thinking && modelConfig?.thinkingModel) {
      modelOverride = modelConfig.thinkingModel;
    }

    // Select tools — always use full tool set (agent mode)
    const baseTools = skillManager.toAITools();
    const mcpTools = MCPManager.instance?.toAITools() || [];

    // Apply allowedTools filter: restrict base tools but always include MCP tools
    let tools: AITool[];
    if (input.allowedTools && input.allowedTools.length > 0) {
      const allowed = new Set(input.allowedTools);
      const filtered = baseTools.filter(t => allowed.has(t.function.name));
      tools = [...filtered, ...mcpTools];
    } else {
      tools = [...baseTools, ...mcpTools];
    }

    // Build messages with context
    // Load session summary for context restoration (if session exists)
    let sessionSummary: string | undefined;
    if (input.context?.sessionId) {
      try {
        const session = await chatHistoryStore.getSession(input.context.sessionId);
        if (session?.summary) sessionSummary = session.summary;
      } catch {
        // Best-effort: failure shouldn't block execution
      }
    }

    const built = await ContextBuilder.buildMessages(
      soulId,
      input.conversationHistory,
      { maxRounds: undefined, mode, customInstructions: input.customInstructions, sessionSummary },
    );
    let messages = built.messages;
    const systemBlocks = built.systemBlocks;

    // Time-gap micro-compact: when resuming a long conversation after idle,
    // compress old tool results to reclaim context space
    if (messages.length > 10 && input.context?.sessionId) {
      try {
        const session = await chatHistoryStore.getSession(input.context.sessionId);
        if (session) {
          const gap = Date.now() - session.updatedAt;
          if (gap > 5 * 60 * 1000) {
            contextCompactor.compact(messages, {
              iteration: 0,
              aggressive: gap > 30 * 60 * 1000,
            });
          }
        }
      } catch {
        // Best-effort: failure shouldn't block execution
      }
    }

    let userContent = input.message;

    // Build manifest of items seen via tools in earlier conversation rounds
    {
      const seenItemIds = new Set<number>();
      for (const m of messages) {
        if (m.role !== "tool") continue;
        const text = m.content || "";
        // Extract [[itemId:N]] patterns
        const pattern = /\[\[itemId:(\d+)\]\]/g;
        let match: RegExpExecArray | null;
        while ((match = pattern.exec(text)) !== null) {
          const id = parseInt(match[1], 10);
          if (!isNaN(id)) seenItemIds.add(id);
        }
        // Extract "id":N JSON patterns
        const jsonIdPattern = /"id"\s*:\s*(\d+)/g;
        while ((match = jsonIdPattern.exec(text)) !== null) {
          const id = parseInt(match[1], 10);
          if (!isNaN(id)) seenItemIds.add(id);
        }
      }

      if (seenItemIds.size > 0) {
        const manifestLines = [`\n\n<items-in-context>`];
        manifestLines.push(`Items already retrieved this session (use these IDs for citations):`);
        let addedCount = 0;
        for (const id of seenItemIds) {
          if (addedCount >= 15) break; // Budget limit
          try {
            const item = Zotero.Items.get(id);
            if (item) {
              const title = item.getField('title');
              const creator = item.getField('firstCreator');
              const year = (item.getField('date') || '').match(/\d{4}/)?.[0] || '';
              manifestLines.push(`- [[itemId:${id}]] ${creator} (${year}) "${title}"`);
              addedCount++;
            }
          } catch { /* item may not be loaded */ }
        }
        manifestLines.push(`</items-in-context>`);
        if (addedCount > 0) {
          userContent += manifestLines.join("\n");
        }
      }
    }

    if (input.context) {
      const contextParts: string[] = [];
      if (input.context.itemId) {
        contextParts.push(`Current item ID: ${input.context.itemId}`);

        // Auto-inject paper metadata when itemId is present (e.g. Reader Copilot)
        try {
          const item = await Zotero.Items.getAsync(input.context.itemId);
          if (item) {
            const title = item.getField("title");
            const abstract = item.getField("abstractNote");
            const creator = item.getField("firstCreator");
            if (title) contextParts.push(`Paper: ${title}`);
            if (creator) contextParts.push(`Author: ${creator}`);
            if (abstract) contextParts.push(`Abstract: ${abstract.slice(0, 500)}`);
          }
        } catch { /* item lookup may fail */ }

        // Auto-inject current page text if PDF reader is active
        try {
          const { getCurrentPageText } = await import("../pdf/PageExtractor");
          const pageCtx = await getCurrentPageText();
          if (pageCtx && pageCtx.itemId === input.context.itemId) {
            contextParts.push(
              `Current page (${pageCtx.pageNumber}): ${pageCtx.text}`,
            );
          }
        } catch { /* page extraction may fail */ }
      }
      if (input.context.selectedText) {
        contextParts.push(
          `Selected text: "${input.context.selectedText}"`,
        );
      }
      if (input.context.collectionId) {
        contextParts.push(
          `Current collection ID: ${input.context.collectionId}`,
        );
      }
      if (input.context.researchCollectionId) {
        contextParts.push(
          `Research collection ID: ${input.context.researchCollectionId} (IMPORTANT: all import-article, download-and-attach-pdf, and attach-web-snapshot calls MUST include collectionId: ${input.context.researchCollectionId})`,
        );
      }
      if (input.context.selectedItems?.length) {
        contextParts.push(`Selected item IDs: [${input.context.selectedItems.join(", ")}]`);
      }
      if (contextParts.length > 0) {
        userContent += `\n\n[Context: ${contextParts.join("; ")}]`;
      }
    }

    messages.push({
      role: "user",
      content: userContent,
      ...(input.images?.length ? { images: input.images } : {}),
    });

    // Both chat and agent mode use the same multi-step tool loop.
    // Runs until AI naturally finishes, user cancels, idle timeout, or hard limit.
    const hardLimit = 500;

    const actions: AgentAction[] = [];
    const thinkingSteps: string[] = [];
    this.updateState({
      status: "thinking",
      currentIteration: 0,
    });

    // Set leaderId context for follower event routing
    const leaderId = input.context?.sessionId || null;
    agentSessionManager.setCurrentLeaderId(leaderId);

    let totalUsage = {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
    };

    const compactedNotified = new Set<string>();

    this.claimVerifier = new ClaimSourceVerifier();

    try {
    let currentIteration = 0;
    while (true) {
      if (this.cancelToken?.aborted) break;

      // Check for pending steering messages (non-blocking poll)
      if (this.currentSteeringCallback) {
        const steeringMsg = this.currentSteeringCallback();
        if (steeringMsg) {
          messages.push({ role: "user" as const, content: steeringMsg });
        }
      }

      if (currentIteration >= hardLimit) {
        // Ask user whether to continue — fall through if no callback or user stops
        if (this.currentContinuationCallback) {
          const shouldContinue = await this.currentContinuationCallback(currentIteration);
          if (!shouldContinue || this.cancelToken?.aborted) break;
        } else {
          break;
        }
      }
      currentIteration++;
      this.updateState({ currentIteration });

      // Notify frontend: AI is thinking (before provider.execute call)
      input.onIteration?.(currentIteration, {
        status: "thinking",
      });

      let response: AIResponse;

      try {
        if (this.cancelToken?.aborted) break;
        response = await RequestQueue.enqueue(() =>
          provider.execute({
            messages: [...messages],
            tools: tools.length > 0 ? tools : undefined,
            temperature: input.agentTemperature ?? getPref("ai.temperature"),
            model: modelOverride,
            systemBlocks,
            onStream: input.onStream,
            feature: input.feature || "agent",
            sessionId: input.context?.sessionId,
            soulId,
            itemId: input.context?.itemId,
            collectionId: input.context?.collectionId,
          }),
        );
      } catch (e: any) {
        if (this.isRecoverableError(e) && !this.cancelToken?.aborted) {
          // HTTP 500: limit retries to avoid hammering a broken endpoint
          const status500 = (e.statusCode || e.status) === 500;
          if (status500) {
            this.http500RetryCount++;
            if (this.http500RetryCount > AgentEngine.MAX_500_RETRIES) {
              // Exceeded 500-specific limit — fall through to error injection
            } else {
              this.retryCount++;
            }
          } else {
            this.retryCount++;
          }

          if (!status500 || this.http500RetryCount <= AgentEngine.MAX_500_RETRIES) {
            if (this.retryCount > AgentEngine.MAX_RETRIES) {
              this.updateState({
                status: "error",
                lastError: `${e.message} (retries exhausted)`,
              });
              return {
                content: `Error: ${this.extractErrorMessage(e)} (retries exhausted)`,
                actions,
                thinkingSteps,
                iterations: currentIteration,
                soulId,
                modelId,
                error: this.extractErrorMessage(e),
                usage: totalUsage,
              };
            }

            const waitMs = this.getRetryDelay(e, this.retryCount);
            this.updateState({
              status: "error",
              lastError: `[Retry ${this.retryCount}/${AgentEngine.MAX_RETRIES}] ${e.message} (waiting ${Math.round(waitMs / 1000)}s)`,
            });
            // Interruptible delay: check cancel token every 1s
            const steps = Math.ceil(waitMs / 1000);
            for (let s = 0; s < steps; s++) {
              if (this.cancelToken?.aborted) break;
              await Zotero.Promise.delay(1000);
            }
            if (!this.cancelToken?.aborted) continue;
          }
        }

        // Reactive compact: context overflow → compress and retry instead of failing
        if (this.isContextOverflowError(e) && !this.cancelToken?.aborted) {
          this.emergencyCompactCount++;
          if (this.emergencyCompactCount <= AgentEngine.MAX_EMERGENCY_COMPACTS) {
            this.updateState({
              status: "executing",
              lastError: `Context overflow — compressing (attempt ${this.emergencyCompactCount}/${AgentEngine.MAX_EMERGENCY_COMPACTS})`,
            });
            const compacted = await this.emergencyCompact(messages, input.message);
            if (compacted) {
              messages = compacted;
              continue;
            }
          }
        }

        this.updateState({
          status: "error",
          lastError: this.extractErrorMessage(e),
        });

        agentEvents.emit("agent:error", {
          sessionId: input.context?.sessionId,
          error: this.extractErrorMessage(e),
          isContextOverflow: this.isContextOverflowError(e),
        });

        // Instead of terminating, inject the error into the conversation so the AI
        // can decide what to do (retry, adjust approach, or summarize). Terminate
        // only after too many consecutive error injections.
        this.consecutiveErrorInjections++;
        if (this.consecutiveErrorInjections > AgentEngine.MAX_ERROR_INJECTIONS) {
          return {
            content: `Error: ${this.extractErrorMessage(e)}`,
            actions,
            thinkingSteps,
            iterations: currentIteration,
            soulId,
            modelId,
            usage: totalUsage,
          };
        }

        // Inject error as a tool-like assistant message so the AI can react
        messages.push({
          role: "assistant",
          content: `I encountered an error while processing: ${this.extractErrorMessage(e)}. Let me adjust my approach.`,
        });
        messages.push({
          role: "user",
          content: "The previous API call failed. Please decide whether to retry with different parameters, try an alternative approach, or summarize what you have so far.",
        });
        continue;
      }

      if (response.usage) {
        totalUsage.promptTokens += response.usage.promptTokens;
        totalUsage.completionTokens += response.usage.completionTokens;
        totalUsage.totalTokens += response.usage.totalTokens;
        totalUsage.cacheReadTokens += (response.usage as any).cacheReadTokens || 0;
        totalUsage.cacheWriteTokens += (response.usage as any).cacheWriteTokens || 0;
        totalUsage.reasoningTokens += (response.usage as any).reasoningTokens || 0;

        // Record usage for cost tracking
        const sessionId = input.context?.sessionId;
        if (sessionId) {
          costTracker.recordUsage(sessionId, response.usage, modelId || "");
        }

        // Calibrate token estimation ratio from actual API response
        if (response.usage.promptTokens > 0) {
          let totalChars = 0;
          for (const m of messages) {
            totalChars += (m.content || "").length;
            if (m.toolCalls) {
              for (const tc of m.toolCalls) {
                totalChars += (tc.function?.arguments || "").length;
              }
            }
          }
          tokenBudgetEstimator.calibrate(totalChars, response.usage.promptTokens);
        }
      }

      // AI responded successfully — reset idle timer and error counter
      this.consecutiveErrorInjections = 0;
      onProgress?.();

      if (response.toolCalls && response.toolCalls.length > 0) {
        this.updateState({ status: "executing" });

        // Collect intermediate thinking content
        if (response.content) {
          thinkingSteps.push(response.content);
        }
        if (response.reasoning) {
          thinkingSteps.push(response.reasoning);
        }

        // Add assistant message with tool calls to conversation
        messages.push({
          role: "assistant",
          content: response.content || "",
          toolCalls: response.toolCalls,
        });

        // Notify frontend: tools about to execute (running state)
        input.onIteration?.(currentIteration, {
          status: "executing",
          thinking: (response.content || response.reasoning || undefined),
          tools: response.toolCalls.map(tc => ({
            name: tc.function.name,
            arguments: tc.function.arguments,
          })),
        });

        const concurrency = getPref("ai.toolConcurrency") ?? 3;

        // Track per-tool completions for real-time progress updates
        const iterationThinking = (response.content || response.reasoning || undefined);
        const completedTools: Array<{ name: string; arguments: any; success: boolean; result: string }> = [];
        const totalToolCount = response.toolCalls.length;

        const toolResults = await this.runToolCallsConcurrently(
          response.toolCalls.map(tc => ({
            id: tc.id,
            name: tc.function.name,
            arguments: tc.function.arguments,
          })),
          concurrency,
          (tc) => MCPManager.instance?.isMCPTool(tc.name)
            ? MCPManager.instance.executeToolCall(tc)
            : skillManager.executeToolCall({
            id: tc.id,
            type: "function",
            function: { name: tc.name, arguments: tc.arguments },
          }, input.context?.sessionId),
          // Per-tool completion callback: fire intermediate iteration event
          (_completedIndex, completedResult) => {
            completedTools.push(completedResult);
            // Build tools snapshot: completed ones with results + remaining pending ones
            const completedSoFar = completedTools.length;
            const toolsSnapshot = [
              ...completedTools,
              // Remaining pending tools (those not yet completed)
              ...(response.toolCalls ?? []).slice(completedSoFar).map(tc => ({
                name: tc.function.name,
                arguments: tc.function.arguments,
              })),
            ];
            input.onIteration?.(currentIteration, {
              status: "executing",
              thinking: iterationThinking,
              tools: toolsSnapshot,
            });
          },
          onProgress,
        );

        // F3: Apply per-round tool result budget if total exceeds threshold
        const roundChars = toolResults.reduce((s, r) => s + r.result.length, 0);
        if (roundChars > ROUND_TOOL_BUDGET) {
          this.applyRoundBudget(toolResults, ROUND_TOOL_BUDGET);
        }

        for (const r of toolResults) {
          actions.push({
            toolCallId: r.id,
            toolName: r.name,
            arguments: r.arguments,
            result: r.result,
            success: r.success,
            iteration: currentIteration,
            _preState: r._preState,
          });

          // Register tool result for claim verification
          if (this.claimVerifier && r.success !== false) {
            this.claimVerifier.registerToolResult(
              `${currentIteration}_${r.id}`,
              r.name,
              typeof r.result === "string" ? r.result : JSON.stringify(r.result),
            );
            if (r.arguments?.itemId && typeof r.arguments.itemId === "number") {
              this.claimVerifier.registerReadItemId(r.arguments.itemId);
            }
          }

          // Add tool result to conversation
          messages.push({
            role: "tool",
            content: r.result,
            toolCallId: r.id,
            name: r.name,
          });
        }

        // Progressive context compaction — truncate old tool results (all modes)
        contextCompactor.compact(messages, {
          iteration: currentIteration,
          onCompact: (truncatedCount, savedChars) => {
            const key = `${truncatedCount}-${savedChars}`;
            if (!compactedNotified.has(key)) {
              compactedNotified.add(key);
              input.onIteration?.(currentIteration, {
                status: "executing",
                compaction: { truncatedCount, savedChars },
              });
            }
          },
        });

        onProgress?.();

        // Check cancel before expensive context management
        if (this.cancelToken?.aborted) break;

        // === Context management: compression + force answer ===
        {
          let totalChars = 0;
          for (const m of messages) {
            totalChars += (m.content || "").length;
            if (m.toolCalls) {
              for (const tc of m.toolCalls) {
                totalChars += (tc.function?.arguments || "").length;
              }
            }
          }
          const estimatedTokens = tokenBudgetEstimator.estimate(totalChars);
          const contextLimit = provider.getContextWindow?.() ?? (getPref("ai.model.maxContext") as number) ?? 128000;

          // Compress at 85% context limit (auto-trigger) or when manually requested
          const shouldCompress = estimatedTokens >= contextLimit * 0.85
            || input.forceCompress;
          if (shouldCompress && this.summarizeFailCount < AgentEngine.MAX_SUMMARIZE_FAILURES) {
            const KEEP_RECENT_ROUNDS = 5;
            const keepRecentCount = KEEP_RECENT_ROUNDS * 2;
            const history = messages.slice(1); // exclude system

            if (history.length > keepRecentCount) {
              const oldMessages = history.slice(0, -keepRecentCount);
              const recentMessages = history.slice(-keepRecentCount);
              const summary = await this.summarizeConversation(input.message, oldMessages);
              if (summary) {
                this.summarizeFailCount = 0;

                // F2: Build compact boundary before discarding old messages
                const boundaryMeta = this.buildCompactBoundary(oldMessages, "auto_compress", currentIteration);

                messages = [
                  messages[0], // keep system prompt
                  {
                    role: "user" as const,
                    content: [
                      `Question: ${input.message}`,
                      "Below is a summary of the earlier conversation. Consider it carefully alongside the recent messages that follow.",
                      `Earlier Summary: ${summary}`,
                      boundaryMeta.boundaryText,
                    ].join("\n"),
                    _compactBoundary: boundaryMeta.metadata,
                  },
                  ...recentMessages,
                ];

                // Post-compact: recover paper references that were in truncated messages
                await this.recoverPaperReferences(messages, summary);

                // Persist summary to session for context restoration on next load
                if (input.context?.sessionId) {
                  await chatHistoryStore.updateSessionSummary(input.context.sessionId, summary);
                  this.compactionPersistedSummary.add(input.context.sessionId);
                }
                input.onIteration?.(currentIteration, {
                  status: "executing",
                  compaction: { truncatedCount: oldMessages.length, savedChars: totalChars - summary.length },
                });
                onProgress?.();
                continue;
              }
              this.summarizeFailCount++;
            }
          }

          // Force answer: at 95% context limit, force synthesis without tools
          if (this.cancelToken?.aborted) break;
          if (estimatedTokens >= contextLimit * 0.95) {
            if (input.disableForceSynthesis) {
              // Research mode: don't force synthesis, let AI decide when to stop.
              // Context has already been compressed above — just notify the AI.
              messages.push({
                role: "user" as const,
                content: "Context is approaching the limit. Your research materials have been " +
                  "automatically archived to Zotero notes (prefixed with [Evidence]). " +
                  "You may continue researching if needed, or if you have gathered sufficient " +
                  "evidence, provide your final comprehensive answer without calling any more tools.",
              });
              continue;
            }
            messages.push({
              role: "user" as const,
              content: "You have now reached the maximum context length you can handle. " +
                "You should stop making tool calls and, based on all the information above, " +
                "provide your final comprehensive answer. Do not call any more tools.",
            });

            const finalResponse = await RequestQueue.enqueue(() =>
              provider.execute({
                messages,
                tools: undefined, // no tools — force synthesis
                temperature: input.agentTemperature ?? getPref("ai.temperature"),
                onStream: input.onStream,
                feature: input.feature || "agent",
                itemId: input.context?.itemId,
                collectionId: input.context?.collectionId,
              }),
            );

            const finalContent = finalResponse.content || "";

            // Accumulate forced-response tokens into totalUsage
            if (finalResponse.usage) {
              totalUsage.promptTokens += finalResponse.usage.promptTokens || 0;
              totalUsage.completionTokens += finalResponse.usage.completionTokens || 0;
              totalUsage.totalTokens += finalResponse.usage.totalTokens || 0;
              totalUsage.cacheReadTokens += (finalResponse.usage as any).cacheReadTokens || 0;
              totalUsage.cacheWriteTokens += (finalResponse.usage as any).cacheWriteTokens || 0;
              totalUsage.reasoningTokens += (finalResponse.usage as any).reasoningTokens || 0;
            }

            this.updateState({ status: "idle" });

            return {
              content: this.verifyContent(finalContent, actions, !!input.disableVerification),
              actions,
              iterations: currentIteration,
              soulId,
              modelId,
              usage: totalUsage,
            };
          }
        }

        // Notify iteration callback with all tool calls from this iteration
        const iterationTools = toolResults.map(r => ({
          name: r.name,
          arguments: r.arguments,
          success: r.success,
          result: r.result,
        }));

        // Collect thinking text from this iteration
        const finalIterationThinking = thinkingSteps.length > 0 ? thinkingSteps[thinkingSteps.length - 1] : undefined;

        input.onIteration?.(currentIteration, {
          status: "executing",
          thinking: finalIterationThinking,
          tools: iterationTools,
        });

        // Continue the loop to let the LLM process tool results
        continue;
      }

      // No tool calls - this is the final response
      input.onIteration?.(currentIteration, { status: "responding" });
      const finalContent = response.content || "";

      this.updateState({ status: "idle" });

      return {
        content: this.verifyContent(finalContent, actions, !!input.disableVerification),
        actions,
        thinkingSteps,
        iterations: currentIteration,
        soulId,
        modelId,
        usage: totalUsage,
      };
    }

    this.updateState({ status: "idle" });

    // Distinguish between cancelled and absolute max iterations reached
    if (this.cancelToken?.aborted) {
      return {
        content: "",
        actions,
        thinkingSteps,
        iterations: currentIteration,
        soulId,
        modelId,
        cancelled: true,
        usage: totalUsage,
      };
    }

    // Absolute hard limit reached — return with last content
    const lastContent = thinkingSteps.length > 0
      ? thinkingSteps[thinkingSteps.length - 1]
      : "";
    const rawHardLimitContent = lastContent
      ? `${lastContent}\n\n${getString("agent-max-iterations-reached")}`
      : getString("agent-max-iterations-reached");
    return {
      content: this.verifyContent(rawHardLimitContent, actions, !!input.disableVerification),
      actions,
      thinkingSteps,
      iterations: currentIteration,
      soulId,
      modelId,
      needsMore: true,
      usage: totalUsage,
    };
    } finally {
      agentSessionManager.setCurrentLeaderId(null);
      agentEvents.emit("session:end", { sessionId: input.context?.sessionId });
      this.compactionPersistedSummary.clear();
      this.claimVerifier = null;

      // Trigger post-session reflection (fire-and-forget)
      if (input.context?.sessionId && messages.length > 2) {
        this.triggerSessionReflection(
          input.context.sessionId,
          messages,
          actions,
        );
      }
    }
  }

  private pendingSessionReflection = false;
  /** Tracks session IDs whose summary was persisted by compaction this execution. */
  private compactionPersistedSummary = new Set<string>();

  /**
   * Trigger post-session cleanup — fire-and-forget, must not block the response.
   * Probabilistic cleanup of old experience_log entries (~1/20 sessions).
   */
  private triggerSessionReflection(
    sessionId: string,
    messages: AIMessage[],
    actions: AgentAction[],
  ): void {
    if (this.pendingSessionReflection) return;
    this.pendingSessionReflection = true;

    (async () => {
      try {
        // Cleanup old experience_log entries
        {
          const { default: experienceStore } = await import("../experience/ExperienceStore");
          const rowCount = await experienceStore.count();
          // Force cleanup when table exceeds 50,000 rows
          if (rowCount > 50_000) {
            await experienceStore.cleanupOlderThan(60);
          } else if (Math.random() < 0.1) {
            // ~1/10 sessions: standard 90-day cleanup
            await experienceStore.cleanupOlderThan(90);
          }
        }

        // Generate session summary for long sessions (>6 user/assistant messages)
        // Skip if compaction already persisted a summary this execution
        const dialogMsgs = messages.filter(m => m.role === "user" || m.role === "assistant");
        if (dialogMsgs.length > 6 && !this.compactionPersistedSummary.has(sessionId)) {
          try {
            const session = await chatHistoryStore.getSession(sessionId);
            // Only generate if no summary exists yet
            if (session && !session.summary) {
              const summary = await this.summarizeConversation(
                dialogMsgs[0]?.content || "",
                dialogMsgs,
              );
              if (summary) {
                await chatHistoryStore.updateSessionSummary(sessionId, summary);
              }
            }
          } catch {
            // Summary generation must not throw to the caller
          }
        }
      } catch {
        // Cleanup must never throw to the caller
      } finally {
        this.pendingSessionReflection = false;
      }
    })();
  }

  /**
   * Extract meaningful error message from SDK errors (APICallError, etc.)
   * which often have the real info in cause/responseBody instead of message.
   */
  private extractErrorMessage(e: any): string {
    const base = e.message || String(e);
    // Vercel AI SDK APICallError: responseBody contains the raw server response
    const responseBody = (e as any).responseBody;
    if (responseBody && typeof responseBody === "string") {
      // Truncate large responses to avoid flooding the chat
      const truncated = responseBody.length > 500 ? responseBody.slice(0, 500) + "..." : responseBody;
      return `${base}\n${truncated}`;
    }
    // Error cause might have additional details
    const cause = e.cause?.message || e.cause?.toString?.();
    if (cause && cause !== base) {
      return `${base}: ${cause}`;
    }
    return base;
  }

  /**
   * Detect context overflow errors across multiple AI providers.
   */
  private isContextOverflowError(e: any): boolean {
    const msg = (e.message || "").toLowerCase();
    const responseBody = (e.responseBody || "").toLowerCase();
    const combined = `${msg} ${responseBody}`;

    // Anthropic
    if (combined.includes("prompt_too_long")) return true;
    // OpenAI
    if (combined.includes("maximum context length") || combined.includes("maximum number of tokens")) return true;
    // Google/Gemini
    if (combined.includes("exceeds the maximum number of tokens") || combined.includes("token limit exceeded")) return true;
    // Common patterns
    if (combined.includes("context_length_exceeded") || combined.includes("context window")) return true;
    if (combined.includes("token limit") && !combined.includes("rate")) return true;
    // HTTP 400 with token hints
    const statusCode = e.statusCode || e.status;
    if (statusCode === 400 && (combined.includes("token") || combined.includes("context") || combined.includes("input too large"))) return true;

    return false;
  }

  /**
   * Emergency compact: aggressively compress history when API reports context overflow.
   * Falls back to hard truncation (keep only recent messages) if AI summarization fails.
   */
  private async emergencyCompact(messages: AIMessage[], question: string): Promise<AIMessage[] | null> {
    const KEEP_RECENT = 6; // 3 rounds (user+assistant pairs)
    if (messages.length <= KEEP_RECENT + 1) return null; // nothing to compress

    const systemMsg = messages[0];
    const history = messages.slice(1);
    const oldMessages = history.slice(0, -KEEP_RECENT);
    const recentMessages = history.slice(-KEEP_RECENT);

    // Try AI summarization first
    const summary = await this.summarizeConversation(question, oldMessages);
    if (summary) {
      // F2: Build compact boundary for emergency compress
      const boundaryMeta = this.buildCompactBoundary(oldMessages, "emergency_compress", this.stateMachine.getIteration());

      const compacted = [
        systemMsg,
        {
          role: "user" as const,
          content: [
            `Question: ${question}`,
            "[Earlier conversation was compressed due to context limit]",
            `Compressed Summary: ${summary}`,
            boundaryMeta.boundaryText,
          ].join("\n"),
          _compactBoundary: boundaryMeta.metadata,
        },
        ...recentMessages,
      ];
      // Also run aggressive score-based truncation on remaining messages
      contextCompactor.compact(compacted, { aggressive: true });
      return compacted;
    }

    // F2: Build compact boundary for hard truncation fallback
    const fallbackBoundary = this.buildCompactBoundary(oldMessages, "emergency_compress", this.stateMachine.getIteration());

    // Fallback: hard truncation — keep only recent messages (better than failing)
    const fallback = [
      systemMsg,
      {
        role: "user" as const,
        content: `[Context overflow — earlier conversation was discarded. Only the most recent messages are preserved.]\n${fallbackBoundary.boundaryText}\nQuestion: ${question}`,
        _compactBoundary: fallbackBoundary.metadata,
      },
      ...recentMessages,
    ];
    contextCompactor.compact(fallback, { aggressive: true });
    return fallback;
  }

  /**
   * After compaction, recover paper references (Zotero items) that were in
   * the truncated messages by extracting [[itemId:N]] patterns from the summary
   * and injecting lightweight metadata references.
   */
  private async recoverPaperReferences(messages: AIMessage[], summary: string): Promise<void> {
    const ids: number[] = [];
    const idSet = new Set<number>();

    // F2: First check _compactBoundary.keyItems (reliable, structured metadata)
    for (const m of messages) {
      if (m._compactBoundary?.keyItems) {
        for (const id of m._compactBoundary.keyItems) {
          if (!idSet.has(id)) {
            idSet.add(id);
            ids.push(id);
          }
        }
      }
    }

    // Then fall back to scanning summary text for [[itemId:N]] patterns
    const itemIdPattern = /\[\[itemId:(\d+)\]\]/g;
    let match: RegExpExecArray | null;
    while ((match = itemIdPattern.exec(summary)) !== null) {
      const id = parseInt(match[1], 10);
      if (!isNaN(id) && !idSet.has(id)) {
        idSet.add(id);
        ids.push(id);
      }
    }

    if (ids.length === 0) return;

    // Also check for "Zotero Items:" line in summary (from structured compact)
    const zoteroLineMatch = summary.match(/Zotero Items:\s*([\d,\s]+)/);
    if (zoteroLineMatch) {
      for (const part of zoteroLineMatch[1].split(",")) {
        const id = parseInt(part.trim(), 10);
        if (!isNaN(id) && !idSet.has(id)) {
          idSet.add(id);
          ids.push(id);
        }
      }
    }

    if (ids.length === 0) return;

    // Check which items are already referenced in remaining messages
    const remainingText = messages.map(m => typeof m.content === "string" ? m.content : "").join(" ");
    const newIds = ids.filter(id => !remainingText.includes(`[[itemId:${id}]]`));
    if (newIds.length === 0) return;

    // Resolve metadata for up to 5 items (budget: 500 tokens ≈ 1500 chars each)
    const METADATA_BUDGET = 500;
    const refs: string[] = [];
    for (const itemId of newIds.slice(0, 5)) {
      try {
        const contextBudgetManager = (await import("./ContextBudgetManager")).default;
        const ctx = await contextBudgetManager.resolveItemContext(itemId, METADATA_BUDGET);
        const info = [ctx.title];
        if (ctx.metadata) info.push(ctx.metadata.slice(0, 200));
        refs.push(`  - [[itemId:${itemId}]] ${info.join(" | ")}`);
      } catch {
        // Item may have been deleted — skip silently
      }
    }

    if (refs.length > 0) {
      messages.splice(2, 0, {
        role: "user" as const,
        content: `[Paper references from earlier conversation (metadata only, full text was in truncated messages):\n${refs.join("\n")}]`,
      });
    }
  }

  /**
   * Apply post-hoc verification (citation, claim-source, metadata) to AI output.
   * Verification failure must not break output — returns original content on error.
   */
  private verifyContent(content: string, actions: AgentAction[], skip: boolean = false): string {
    if (!content || actions.length === 0 || skip) return content;
    try {
      let verified = content;
      // V1: Citation verification
      const citationResult = CitationVerifier.verify(verified, actions);
      verified = citationResult.annotatedContent;
      // V2: Claim-source verification
      if (this.claimVerifier) {
        const claimResult = this.claimVerifier.verify(verified);
        verified = claimResult.annotatedContent;
      }
      // V3: Metadata verification (informational — does not modify content)
      MetadataVerifier.verify(verified);
      return verified;
    } catch {
      return content;
    }
  }

  private isRecoverableError(e: any): boolean {
    const msg = (e.message || "").toLowerCase();
    const statusCode = e.statusCode || e.status;

    // Client errors — never retry
    if ([400, 401, 403, 404, 422].includes(statusCode)) return false;

    // Configuration errors — never retry
    if (e.code === 'API_KEY_MISSING' || msg.includes("not configured")) return false;

    // Context/token limit exceeded — retrying won't help
    if (
      msg.includes("context_length_exceeded") ||
      msg.includes("context window") ||
      /max[_ ]?token/.test(msg) ||
      msg.includes("token limit")
    ) return false;

    // Rate limit — recoverable
    if (msg.includes("429") || msg.includes("rate limit") || msg.includes("速率限制")) return true;

    // Network errors — recoverable
    if (msg.includes("timeout") || msg.includes("econnreset") || msg.includes("econnrefused") || msg.includes("fetch failed")) return true;

    // Server errors — 500/502/503 are potentially transient
    if (statusCode === 500 || statusCode === 502 || statusCode === 503) return true;
    if (msg.includes("500") || msg.includes("502") || msg.includes("503")) return true;

    return false;
  }

  /**
   * Calculate retry delay with exponential backoff and jitter.
   */
  private getRetryDelay(e: any, attempt: number): number {
    // Honor Retry-After header if present (Vercel AI SDK APICallError)
    const headers = e.responseHeaders as Record<string, string> | undefined;
    const retryAfter = headers?.["retry-after"];
    if (retryAfter) {
      const seconds = parseInt(retryAfter, 10);
      if (!isNaN(seconds) && seconds > 0 && seconds <= 120) {
        return seconds * 1000;
      }
    }

    const msg = (e.message || "").toLowerCase();
    const isRateLimit = msg.includes("429") || msg.includes("rate limit") || msg.includes("速率限制");
    const baseDelay = isRateLimit ? 5000 : 2000;
    const maxDelay = 60000;
    const delay = Math.min(maxDelay, baseDelay * Math.pow(2, attempt - 1));

    // Jitter: ±20% to avoid thundering herd
    return delay * (0.8 + Math.random() * 0.4);
  }

  /**
   * Splits toolCalls into batches of `concurrency` size, runs each batch in parallel.
   * Write tools requiring approval are approved sequentially within a batch
   * to avoid approval card race conditions.
   *
   * When `onToolComplete` is provided, it is called after each individual tool
   * finishes (success or failure), enabling real-time progress updates instead
   * of waiting for the entire batch to complete.
   */
  private async runToolCallsConcurrently(
    toolCalls: Array<{ id: string; name: string; arguments: string }>,
    concurrency: number,
    execute: (tc: { id: string; name: string; arguments: string }) => Promise<{ success: boolean; data?: any; error?: string; _preState?: any }>,
    onToolComplete?: (completedIndex: number, result: { name: string; success: boolean; result: string; arguments: any }) => void,
    onIdleReset?: () => void,
  ): Promise<Array<{ id: string; name: string; arguments: any; result: string; success: boolean; _preState?: any }>> {
    const results: Array<{ id: string; name: string; arguments: any; result: string; success: boolean; _preState?: any }> = [];

    for (let i = 0; i < toolCalls.length; i += concurrency) {
      if (this.cancelToken?.aborted) break;

      const batch = toolCalls.slice(i, i + concurrency);

      // Pre-approve write tools sequentially (avoids approval card being overwritten)
      // Track which tools were blocked (not approved) separately from cancelled.
      // Blocked tools get a rejection error result but do NOT cancel the entire
      // execution — the agent can read the rejection and try an alternative approach.
      const approvedIds = new Set<string>();
      const blockedIds = new Set<string>();
      for (const tc of batch) {
        if (this.cancelToken?.aborted) break;
        if (
          SkillManager.isWriteSkill(tc.name) &&
          !PermissionManager.TOOL_APPROVAL_EXCLUDED.has(tc.name)
        ) {
          // Reset idle timer before waiting for user approval to prevent timeout
          onIdleReset?.();
          const approved = await permissionManager.checkToolApproval(tc.name, tc.arguments, this.currentApprovalUICallback);
          if (!approved) {
            blockedIds.add(tc.id);
            continue;
          }
        }
        approvedIds.add(tc.id);
      }

      const batchResults = await Promise.all(
        batch.map(async (tc, batchIdx) => {
          const globalIdx = i + batchIdx;

          // Tool was blocked by user — return rejection as tool result so the
          // agent can see it and choose an alternative approach.
          if (blockedIds.has(tc.id)) {
            const blockedResult = {
              id: tc.id,
              name: tc.name,
              arguments: {},
              result: `[permission_denied] User blocked execution of "${tc.name}". You should try a different approach or explain to the user why this tool is needed.`,
              success: false,
            };
            let parsedArgs;
            try { parsedArgs = JSON.parse(tc.arguments); } catch { parsedArgs = { raw: tc.arguments }; }
            onToolComplete?.(globalIdx, {
              name: tc.name,
              success: false,
              result: blockedResult.result,
              arguments: parsedArgs,
            });
            return blockedResult;
          }

          if (this.cancelToken?.aborted && !approvedIds.has(tc.id)) {
            const cancelledResult = {
              id: tc.id,
              name: tc.name,
              arguments: {},
              result: "[permission_denied] Cancelled: previous operation was blocked by user",
              success: false,
            };
            onToolComplete?.(globalIdx, {
              name: tc.name,
              success: false,
              result: cancelledResult.result,
              arguments: {},
            });
            return cancelledResult;
          }

          const progressId = progressTracker.start({
            type: "tool",
            name: tc.name,
            message: getString("agent-executing", { args: { name: tc.name } }),
          });

          try {
            const TOOL_TIMEOUT_MS = 300_000; // 5 min — same as ApprovalCard auto-timeout
            const result = await Promise.race([
              execute(tc),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error(`Tool "${tc.name}" timed out after ${TOOL_TIMEOUT_MS / 1000}s`)), TOOL_TIMEOUT_MS),
              ),
            ]);
            progressTracker.complete(progressId, result.success ? getString("agent-complete") : undefined);

            let parsedArgs;
            try {
              parsedArgs = JSON.parse(tc.arguments);
            } catch {
              parsedArgs = { raw: tc.arguments };
            }

            const toolResult = {
              id: tc.id,
              name: tc.name,
              arguments: parsedArgs,
              result: result.success
                ? truncateToolResult(
                    typeof result.data === "string" ? result.data : JSON.stringify(result.data),
                    tc.name,
                  )
                : truncateToolResult(
                    result.error || `Tool "${tc.name}" failed with no error message`,
                    tc.name,
                  ),
              success: result.success,
              _preState: result._preState,
            };

            onToolComplete?.(globalIdx, {
              name: tc.name,
              success: result.success,
              result: toolResult.result,
              arguments: parsedArgs,
            });

            return toolResult;
          } catch (e: any) {
            progressTracker.fail(progressId, String(e));
            const errorResult = {
              id: tc.id,
              name: tc.name,
              arguments: {},
              result: `[execution_failed] Error: ${this.extractErrorMessage(e)}`,
              success: false,
            };
            onToolComplete?.(globalIdx, {
              name: tc.name,
              success: false,
              result: errorResult.result,
              arguments: {},
            });
            return errorResult;
          }
        }),
      );

      results.push(...batchResults);
    }

    return results;
  }

  // ── F2: Compact Boundary Markers ──────────────────────

  /**
   * Build a compact boundary marker from the messages about to be truncated.
   * Scans for [[itemId:N]] references so they survive compaction.
   */
  private buildCompactBoundary(
    truncatedMessages: AIMessage[],
    reason: CompactBoundary["reason"],
    iteration: number,
  ): { boundaryText: string; metadata: CompactBoundary } {
    const itemIdPattern = /\[\[itemId:(\d+)\]\]/g;
    const keyItems: number[] = [];
    const itemIdSet = new Set<number>();

    let totalChars = 0;
    for (const m of truncatedMessages) {
      totalChars += (m.content || "").length;
      let match: RegExpExecArray | null;
      const text = m.content || "";
      itemIdPattern.lastIndex = 0;
      while ((match = itemIdPattern.exec(text)) !== null) {
        const id = parseInt(match[1], 10);
        if (!isNaN(id) && !itemIdSet.has(id)) {
          itemIdSet.add(id);
          keyItems.push(id);
        }
      }
    }

    const estimatedTokensSaved = Math.floor(totalChars / 3.5);
    const timestamp = Date.now();

    const metadata: CompactBoundary = {
      type: "compact_boundary",
      reason,
      truncatedMessageCount: truncatedMessages.length,
      estimatedTokensSaved,
      keyItems,
      timestamp,
    };

    const parts: string[] = [
      "--- COMPACT BOUNDARY ---",
      `[Context compressed at iteration ${iteration}. ${truncatedMessages.length} messages summarized.]`,
    ];
    if (keyItems.length > 0) {
      parts.push(`Key Items: ${keyItems.map(id => `[[itemId:${id}]]`).join(", ")}`);
    }
    parts.push("--- END BOUNDARY ---");

    return { boundaryText: parts.join("\n"), metadata };
  }

  // ── F3: Per-Message Tool Result Budget ────────────────

  /**
   * Apply a round-level budget across all tool results from one iteration.
   * Proportionally truncates results that exceed the budget using 70/30 head-tail split.
   */
  private applyRoundBudget(
    toolResults: Array<{ result: string }>,
    budget: number,
  ): void {
    let totalChars = 0;
    for (const r of toolResults) {
      totalChars += r.result.length;
    }
    if (totalChars <= budget) return;

    const ratio = budget / totalChars;
    for (const r of toolResults) {
      if (r.result.length <= 500) continue;

      const newLen = Math.floor(r.result.length * ratio);
      const head = Math.floor(newLen * 0.7);
      const tail = newLen - head;
      const originalLen = r.result.length;
      r.result =
        r.result.slice(0, head) +
        `\n\n... [round budget: truncated ${originalLen} -> ${newLen} chars] ...\n\n` +
        r.result.slice(-tail);
    }
  }

  /**
   * Compress conversation history into structured summary.
   * Works across all providers (not just Tongyi).
   * Returns empty string on failure (graceful degradation).
   */
  private async summarizeConversation(question: string, history: AIMessage[]): Promise<string> {
    // Try configured compress model first, then Tongyi, then chat provider
    let provider = modelRouter.resolve("ctx.summarize");
    if (!provider) {
      provider = AIProviderRegistry.getProviderForFeature("chat");
    }
    if (!provider) return "";

    const recentHistory = history.slice(-20);
    const historyStr = recentHistory
      .map(m => {
        if (m.role === "tool") {
          return `[Tool Result: ${m.name || "unknown"}] ${(m.content || "").slice(0, 300)}`;
        }
        if (m.role === "assistant" && m.toolCalls?.length) {
          const toolSummary = m.toolCalls
            .map(tc => `${tc.function?.name}(${typeof tc.function?.arguments === "string" ? tc.function.arguments.slice(0, 100) : JSON.stringify(tc.function?.arguments || {}).slice(0, 100)})`)
            .join(", ");
          const content = (m.content || "").trim();
          return `Assistant: [Called ${toolSummary}]${content ? " " + content.slice(0, 200) : ""}`;
        }
        return `${m.role}: ${(m.content || "").slice(0, 500)}`;
      })
      .join("\n");

    try {
      const { z } = await import("zod");
      const schema = z.object({
        analysis: z.string().max(300).describe("Brief analysis: which information is critical, what can be discarded, what is the current state"),
        keyFindings: z.array(z.string().max(200)).max(5),
        sourcesVisited: z.array(z.string().max(100)).max(10),
        pendingQuestions: z.array(z.string().max(200)).max(3),
        zoteroItems: z.array(z.number()).max(10).describe("Zotero item IDs from [[itemId:123]] patterns"),
        pendingTasks: z.array(z.string().max(200)).max(3).describe("Incomplete tasks or follow-ups"),
        currentState: z.string().max(200).describe("What the agent was doing when this summary was triggered"),
        summary: z.string().max(500),
      });
      const result = await RequestQueue.enqueue(() =>
        provider.generateObject!(
          { messages: [{ role: "user" as const, content: [
            "Compress this research conversation into a structured summary following the template below.",
            "",
            "## Goal",
            "- [single-sentence task summary]",
            "",
            "## Constraints & Preferences",
            "- [user constraints, preferences, specs, or \"(none)\"]",
            "",
            "## Progress",
            "### Done",
            "- [completed work or \"(none)\"]",
            "### In Progress",
            "- [current work or \"(none)\"]",
            "### Blocked",
            "- [blockers or \"(none)\"]",
            "",
            "## Key Decisions",
            "- [decision and why, or \"(none)\"]",
            "",
            "## Next Steps",
            "- [ordered next actions or \"(none)\"]",
            "",
            "## Critical Context",
            "- [important technical facts, errors, open questions, or \"(none)\"]",
            "",
            "## Relevant Files",
            "- [file or directory path: why it matters, or \"(none)\"]",
            "",
            "Rules:",
            "- Preserve all key findings, paper references ([[itemId:N]]), and pending tasks",
            "- Discard verbose tool outputs, repeated attempts, and resolved errors",
            "- Keep total output concise",
            "- Map this template structure to the JSON fields: Goal+Constraints→analysis, Done+Blocked+InProgress→currentState, KeyDecisions→keyFindings, NextSteps→pendingTasks, CriticalContext→summary, RelevantFiles→sourcesVisited",
            "",
            "Question: " + question,
            "",
            "Conversation:",
            historyStr,
          ].join("\n") }] },
          schema,
        ),
      );

      const parts: string[] = [];
      if (result.object.analysis) {
        parts.push(`[Analysis] ${result.object.analysis}`);
      }
      parts.push(
        `Key Findings: ${result.object.keyFindings.join("; ")}`,
        `Sources: ${result.object.sourcesVisited.join("; ")}`,
        `Pending: ${result.object.pendingQuestions.join("; ")}`,
      );
      if (result.object.zoteroItems?.length) {
        parts.push(`Zotero Items: ${result.object.zoteroItems.join(", ")}`);
      }
      if (result.object.pendingTasks?.length) {
        parts.push(`Pending Tasks: ${result.object.pendingTasks.join("; ")}`);
      }
      if (result.object.currentState) {
        parts.push(`Current State: ${result.object.currentState}`);
      }
      parts.push(`Summary: ${result.object.summary}`);

      return parts.join("\n");
    } catch {
      return "";
    }
  }
}

export default new AgentEngine();
export { AgentEngine };
