import type {
  AgentInput,
  AgentOutput,
  AgentAction,
  AgentState,
  AgentMode,
} from "../../types/agent";
import type {
  AIMessage,
  AIResponse,
  AITool,
  IAIProvider,
} from "../../types/ai";
import AIProviderRegistry from "../ai/AIProviderRegistry";
import ConfigManager from "../../utils/config/ConfigManager";
import type { AIFeature } from "../../types/config";
import RequestQueue from "../ai/RequestQueue";
import toolManager from "../tool/ToolManager";
import { MCPManager } from "../mcp/MCPManager";
import SoulManager from "../soul/SoulManager";
import { getPref } from "../../utils/prefs";

import agentSessionManager from "./AgentSessionManager";
import contextCompactor from "./ContextTruncator";
import { buildCompactBoundary, applyRoundBudget } from "./ContextTruncator";
import tokenBudgetEstimator from "./TokenBudgetEstimator";
import costTracker from "../ai/CostTracker";
import permissionManager from "../security/PermissionManager";
import { sanitizeExternalContent } from "../security/InputSanitizer";
import { info as logInfo, error as logError } from "../../utils/logger";

import { getString } from "../../utils/locale";
import chatHistoryStore from "../memory/ChatHistoryStore";
import { agentEvents } from "./AgentEventBus";
import { CitationVerifier } from "../verification/CitationVerifier";
import { ClaimSourceVerifier } from "../verification/ClaimSourceVerifier";
import { MetadataVerifier } from "../verification/MetadataVerifier";
import type { MetadataMismatch } from "../verification/MetadataVerifier";
import { resolveVerificationFlags } from "./resolveVerificationFlags";
// Re-export so existing callers importing from AgentEngine still work, and
// to keep a single canonical home for the helper.
export { resolveVerificationFlags } from "./resolveVerificationFlags";

import { AgentApprovalManager } from "./AgentApprovalManager";
import { AgentStateMachine } from "./AgentStateMachine";
import {
  isRecoverableError,
  isContextOverflowError,
  extractErrorMessage,
  getRetryDelay,
} from "./agentErrors";

// Extracted sub-modules
import {
  buildInitialMessages,
  appendUserMessageWithContext,
} from "./initialContextBuilder";
import { runToolCallsConcurrently, ROUND_TOOL_BUDGET } from "./toolExecutor";
import {
  emergencyCompact,
  recoverPaperReferences,
  summarizeConversation,
} from "./errorRecovery";
import { getKeepRecentRounds, MESSAGES_PER_ROUND } from "./constants";

class AgentEngine {
  private static readonly MAX_RETRIES = 3;
  private static readonly MAX_EMERGENCY_COMPACTS = 2;
  private static readonly MAX_SUMMARIZE_FAILURES = 3;
  private static readonly MAX_ERROR_INJECTIONS = 2;
  private static readonly MAX_500_RETRIES = 1;
  private static readonly MAX_EMPTY_CONTENT_RETRIES = 2;

  // ── Extracted sub-modules ──────────────────────────────
  private readonly stateMachine = new AgentStateMachine();
  private readonly approvalManager = new AgentApprovalManager();

  /** 标记此 engine 是否运行在子 agent 上下文中（由 AgentOrchestrator 设置）。
   *  子 agent 不允许调用 agent 工具（递归防护）。 */
  private _isSubAgent = false;

  private cancelToken: { aborted: boolean } | null = null;
  private executionLock: Promise<void> | null = null;
  /** Reference to the provider currently being used for streaming, so cancelExecution()
   *  can abort the correct one even after execute() restores the previous provider. */
  private streamingProvider: IAIProvider | null = null;
  private currentApprovalUICallback?: (
    skillId: string,
    argsSummary: string,
  ) => Promise<"block" | "allow_once" | "allow_session">;
  private currentContinuationCallback?: (
    iterations: number,
  ) => Promise<boolean>;
  private currentSteeringCallback?: AgentInput["onSteering"];
  private retryCount = 0;
  private emergencyCompactCount = 0;
  private summarizeFailCount = 0;
  private _contextWarningSent = false;
  private consecutiveErrorInjections = 0;
  private http500RetryCount = 0;
  private consecutiveEmptyContent = 0;
  /** Last known real promptTokens from API response, for accurate context trigger. */
  private _lastPromptTokens = 0;
  private _lastTotalChars = 0;
  private claimVerifier: ClaimSourceVerifier | null = null;
  private pendingSessionReflection = false;
  /** Tracks session IDs whose summary was persisted by compaction this execution. */
  private compactionPersistedSummary = new Set<string>();

  // ── Accessors for extracted modules (internal use only) ───────

  /** Used by toolExecutor to check cancellation state without exposing cancelToken. */
  isCancelled(): boolean {
    return !!this.cancelToken?.aborted;
  }

  /** Used by toolExecutor to access the approval callback without exposing the field. */
  getApprovalUICallback():
    | ((
        skillId: string,
        argsSummary: string,
      ) => Promise<"block" | "allow_once" | "allow_session">)
    | undefined {
    return this.currentApprovalUICallback;
  }

  /** 标记此 engine 为子 agent（由 AgentOrchestrator 在派发时设置）。
   *  toolExecutor 会据此阻止子 agent 调用 `agent` 工具（递归防护兜底）。 */
  setIsSubAgent(value: boolean): void {
    this._isSubAgent = value;
  }

  /** 是否运行在子 agent 上下文。 */
  isSubAgent(): boolean {
    return this._isSubAgent;
  }

  /** Used by errorRecovery.emergencyCompact to access current iteration. */
  getIteration(): number {
    return this.stateMachine.getIteration();
  }

  // ── Public API delegates ───────

  /** Store a pending approval resolver. Delegates to AgentApprovalManager. */
  requestApproval(id: string, resolve: (decision: string) => void): void {
    this.approvalManager.requestApproval(id, resolve);
  }

  /** Resolve a pending approval by ID. Delegates to AgentApprovalManager. */
  resolveApproval(id: string, decision: string): void {
    this.approvalManager.resolveApproval(id, decision);
  }

  /** Store a pending continuation resolver. Delegates to AgentApprovalManager. */
  requestContinuation(
    id: string,
    resolve: (shouldContinue: boolean) => void,
  ): void {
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
    this.executionLock = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    // Only preserve cancel state if explicitly requested (e.g. research orchestrator
    // cancelling between phases). A fresh execute() call from the user should never
    // inherit a stale abort from a previous cancelled execution — that causes the
    // new execution to immediately exit with empty content.
    const preserveCancel = input.preserveCancel === true;
    const wasAborted =
      preserveCancel && this.cancelToken?.aborted ? true : false;
    this.cancelToken = { aborted: wasAborted };
    // Wrap incoming callbacks to create Promises stored in centralized Maps.
    // This allows any bridge (sidebar or chat window) to resolve the pending
    // approval/continuation via AgentEngine.resolveApproval / resolveContinuation.
    this.currentApprovalUICallback = input.onToolApproval
      ? (skillId: string, argsSummary: string) => {
          const approvalId = `approval-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          return new Promise<"block" | "allow_once" | "allow_session">(
            (resolve) => {
              const timer = setTimeout(() => {
                this.approvalManager.resolveApproval(approvalId, "block");
              }, 330_000); // 5.5 min — slightly longer than ApprovalCard's 5 min auto-timeout
              this.approvalManager.requestApproval(
                approvalId,
                (decision) => {
                  clearTimeout(timer);
                  resolve(decision as "block" | "allow_once" | "allow_session");
                },
                timer,
              );
              input.onToolApproval!(skillId, argsSummary, approvalId);
            },
          );
        }
      : undefined;
    this.currentContinuationCallback = input.onContinuation
      ? (iterations: number) => {
          const continuationId = `cont-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          return new Promise<boolean>((resolve) => {
            const timer = setTimeout(() => {
              this.approvalManager.resolveContinuation(continuationId, false);
            }, 300_000); // 5 min timeout for continuation prompt
            this.approvalManager.requestContinuation(
              continuationId,
              (shouldContinue) => {
                clearTimeout(timer);
                resolve(shouldContinue);
              },
              timer,
            );
            input.onContinuation!(iterations, continuationId);
          });
        }
      : undefined;
    this.currentSteeringCallback = input.onSteering;
    this.retryCount = 0;
    this.emergencyCompactCount = 0;
    this.summarizeFailCount = 0;
    this._contextWarningSent = false;
    this.consecutiveErrorInjections = 0;
    this.http500RetryCount = 0;
    this.consecutiveEmptyContent = 0;
    this._lastPromptTokens = 0;
    this._lastTotalChars = 0;

    // Idle timeout: reset after each progress step (AI response or tool execution)
    // Only triggers if no progress is made for the configured duration
    const idleTimeoutMs =
      input.idleTimeoutMs ?? (getPref("advanced.timeout") as number) ?? 300000;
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

    // Structured start log — traceId (defaults to sessionId) lets the full run
    // be correlated across ai.request / tool.invoke events in Debug Output.
    // Declared outside try so the catch/finally siblings can reference them.
    const _traceId = input.context?.traceId ?? input.context?.sessionId;
    const _startedAt = Date.now();

    try {
      resetIdleTimer();

      logInfo(
        "agent.execute.start",
        {
          soul: input.soulId || "default",
          mode: input.mode || "agent",
        },
        _traceId,
      );

      // === Feature-based provider selection ===
      const _mode: AgentMode = input.mode || "agent";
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
          throw new Error(
            `Agent model "${modelId}" is configured but no provider could be resolved for it. Check the model settings.`,
          );
        }
        // No agent model configured at all — let executeInternal try its own fallback.
      }
      this.streamingProvider = provider ?? null;

      try {
        // Apply agent-specific permission overrides so they take effect for this
        // execution (including sub-agents, which bypass sendMessage's external
        // setAgentPermissions call). The finally block at the end clears them.
        // For the main chat path, sendMessage already sets the same values —
        // re-setting here is idempotent and harmless.
        if (input.agentAutoApprove || input.agentAlwaysConfirm) {
          permissionManager.setAgentPermissions(
            input.agentAutoApprove,
            input.agentAlwaysConfirm,
          );
        }
        permissionManager.setActiveSession(input.context?.sessionId ?? "");

        const result = await this.executeInternal(input, resetIdleTimer);

        if (executionAborted) {
          return {
            content:
              result.content +
              "\n\n*[Execution timed out due to inactivity. Results may be incomplete.]*",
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
    } catch (e) {
      logError(
        "agent.execute.error",
        {
          message: e instanceof Error ? e.message : String(e),
          latencyMs: Date.now() - _startedAt,
        },
        _traceId,
      );
      throw e;
    } finally {
      // Structured end log (runs on both success and failure paths).
      logInfo(
        "agent.execute.end",
        {
          latencyMs: Date.now() - _startedAt,
        },
        _traceId,
      );
      if (idleTimer) clearTimeout(idleTimer);
      this.streamingProvider = null;
      this.currentApprovalUICallback = undefined;
      this.currentContinuationCallback = undefined;
      this.currentSteeringCallback = undefined;
      // Reset reader sidebar context
      toolManager.setReaderSidebarMode(false);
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

  cancelExecution(): void {
    if (this.cancelToken) {
      this.cancelToken.aborted = true;
    }
    // Abort at the provider level using the stored reference, not getActive().
    // execute() restores the previous provider in finally, so getActive() may
    // return the wrong provider by the time cancelExecution() is called.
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
   * Plugin shutdown / disable cleanup. Aborts any in-flight execution and
   * revokes pending approval/continuation timers. The disable→enable path does
   * NOT restart the Zotero process, so without this those 5-min timers would
   * survive and fire into a stale engine after re-enable.
   */
  destroy(): void {
    try {
      this.cancelExecution();
    } catch (e) {
      /* best-effort */
    }
    try {
      this.approvalManager.clearAll();
    } catch (e) {
      /* best-effort */
    }
    try {
      this.stateMachine.reset();
    } catch (e) {
      /* best-effort */
    }
  }

  private async executeInternal(
    input: AgentInput,
    onProgress?: () => void,
  ): Promise<AgentOutput> {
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
    // Set reader sidebar context for tool gating
    toolManager.setReaderSidebarMode(!!input.context?.itemId);
    const baseTools = toolManager.toAITools();
    const mcpTools = MCPManager.instance?.toAITools() || [];

    // Apply allowedTools filter: restrict base tools but always include MCP tools
    let tools: AITool[];
    if (input.allowedTools && input.allowedTools.length > 0) {
      const allowed = new Set(input.allowedTools);
      const filtered = baseTools.filter((t) => allowed.has(t.function.name));
      tools = [...filtered, ...mcpTools];
    } else {
      tools = [...baseTools, ...mcpTools];
    }

    // Build messages with context — delegated to initialContextBuilder
    const { messages: builtMessages, systemBlocks } =
      await buildInitialMessages(input, soulId, mode);
    let messages = builtMessages;

    await appendUserMessageWithContext(input, messages);

    // Both chat and agent mode use the same multi-step tool loop.
    // Runs until AI naturally finishes, user cancels, idle timeout, or hard limit.
    // Maximum auto-iterations before prompting the user to continue (see
    // continuationCallback below). Source: ai.maxIterations pref (default 100).
    // Scope: AgentEngine tool-loop only. NOT used for pipeline task-level loops
    // (PipelineEngine has its own loopConfig.maxIterations) nor per-session DB
    // limits (AgentSessionStore.max_iterations is a record field, not a runtime cap).
    const hardLimit = getPref("ai.maxIterations") ?? 100;

    const actions: AgentAction[] = [];
    const thinkingSteps: string[] = [];
    this.updateState({
      status: "thinking",
      currentIteration: 0,
    });

    // Set leaderId context for follower event routing.
    // Multi-agent support: leaderId is tracked per-session so concurrent
    // executions do not overwrite each other's leader context.
    const sessionId = input.context?.sessionId;
    if (sessionId) {
      agentSessionManager.setCurrentLeaderId(sessionId, sessionId);
    }

    const totalUsage = {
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

        // Reset retry counters each iteration so every API call gets a full retry budget
        this.retryCount = 0;
        this.http500RetryCount = 0;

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
            const shouldContinue =
              await this.currentContinuationCallback(currentIteration);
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
          if (isRecoverableError(e) && !this.cancelToken?.aborted) {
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

            if (
              !status500 ||
              this.http500RetryCount <= AgentEngine.MAX_500_RETRIES
            ) {
              if (this.retryCount > AgentEngine.MAX_RETRIES) {
                this.updateState({
                  status: "error",
                  lastError: `${e.message} (retries exhausted)`,
                });
                return {
                  content: `Error: ${extractErrorMessage(e)} (retries exhausted)`,
                  actions,
                  thinkingSteps,
                  iterations: currentIteration,
                  soulId,
                  modelId,
                  error: extractErrorMessage(e),
                  usage: totalUsage,
                };
              }

              const waitMs = getRetryDelay(e, this.retryCount);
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
          if (isContextOverflowError(e) && !this.cancelToken?.aborted) {
            this.emergencyCompactCount++;
            if (
              this.emergencyCompactCount <= AgentEngine.MAX_EMERGENCY_COMPACTS
            ) {
              this.updateState({
                status: "executing",
                lastError: `Context overflow — compressing (attempt ${this.emergencyCompactCount}/${AgentEngine.MAX_EMERGENCY_COMPACTS})`,
              });
              // Fetch existing session summary so emergency compact can fuse it
              let emergencyPrevSummary: string | undefined;
              if (input.context?.sessionId) {
                try {
                  const sess = await chatHistoryStore.getSession(
                    input.context.sessionId,
                  );
                  emergencyPrevSummary = sess?.summary;
                } catch {
                  /* best-effort */
                }
              }
              const compacted = await emergencyCompact(
                this.getIteration(),
                messages,
                input.message,
                emergencyPrevSummary,
              );
              if (compacted) {
                messages = compacted;
                continue;
              }
            }
          }

          this.updateState({
            status: "error",
            lastError: extractErrorMessage(e),
          });

          agentEvents.emit("agent:error", {
            sessionId: input.context?.sessionId,
            error: extractErrorMessage(e),
            isContextOverflow: isContextOverflowError(e),
          });

          // Non-recoverable errors (config, auth, client) should not be injected — terminate immediately
          if (!isRecoverableError(e) && !isContextOverflowError(e)) {
            return {
              content: `Error: ${extractErrorMessage(e)}`,
              actions,
              thinkingSteps,
              iterations: currentIteration,
              soulId,
              modelId,
              usage: totalUsage,
            };
          }

          // Instead of terminating, inject the error into the conversation so the AI
          // can decide what to do (retry, adjust approach, or summarize). Terminate
          // only after too many consecutive error injections.
          this.consecutiveErrorInjections++;
          if (
            this.consecutiveErrorInjections > AgentEngine.MAX_ERROR_INJECTIONS
          ) {
            return {
              content: `Error: ${extractErrorMessage(e)}`,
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
            content: `I encountered an error while processing: ${extractErrorMessage(e)}. Let me adjust my approach.`,
          });
          messages.push({
            role: "user",
            content:
              "The previous API call failed. Please decide whether to retry with different parameters, try an alternative approach, or summarize what you have so far.",
          });

          continue;
        }

        if (response.usage) {
          totalUsage.promptTokens += response.usage.promptTokens;
          totalUsage.completionTokens += response.usage.completionTokens;
          totalUsage.totalTokens += response.usage.totalTokens;
          totalUsage.cacheReadTokens +=
            (response.usage as any).cacheReadTokens ?? 0;
          totalUsage.cacheWriteTokens +=
            (response.usage as any).cacheWriteTokens ?? 0;
          totalUsage.reasoningTokens +=
            (response.usage as any).reasoningTokens ?? 0;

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
            tokenBudgetEstimator.calibrate(
              totalChars,
              response.usage.promptTokens,
            );
            this._lastPromptTokens = response.usage.promptTokens;
            this._lastTotalChars = totalChars;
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
            thinking: response.content || response.reasoning || undefined,
            tools: response.toolCalls.map((tc) => ({
              name: tc.function.name,
              arguments: tc.function.arguments,
            })),
          });

          const concurrency = getPref("ai.toolConcurrency") ?? 3;

          // Track per-tool completions for real-time progress updates
          const iterationThinking =
            response.content || response.reasoning || undefined;
          const completedTools: Array<{
            name: string;
            arguments: any;
            success: boolean;
            result: string;
          }> = [];
          const _totalToolCount = response.toolCalls.length;

          const toolResults = await runToolCallsConcurrently(
            this,
            response.toolCalls.map((tc) => ({
              id: tc.id,
              name: tc.function.name,
              arguments: tc.function.arguments,
            })),
            concurrency,
            (tc) =>
              MCPManager.instance?.isMCPTool(tc.name)
                ? MCPManager.instance.executeToolCall(tc)
                : toolManager.executeToolCall(
                    {
                      id: tc.id,
                      type: "function",
                      function: { name: tc.name, arguments: tc.arguments },
                    },
                    input.context?.sessionId,
                  ),
            // Per-tool completion callback: fire intermediate iteration event
            (_completedIndex, completedResult) => {
              completedTools.push(completedResult);
              // Build tools snapshot: completed ones with results + remaining pending ones
              const completedSoFar = completedTools.length;
              const toolsSnapshot = [
                ...completedTools,
                // Remaining pending tools (those not yet completed)
                ...(response.toolCalls ?? [])
                  .slice(completedSoFar)
                  .map((tc) => ({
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
          const roundChars = toolResults.reduce(
            (s, r) => s + r.result.length,
            0,
          );
          if (roundChars > ROUND_TOOL_BUDGET) {
            applyRoundBudget(toolResults, ROUND_TOOL_BUDGET);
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
              _subTimeline: r._subTimeline,
            });

            // Register tool result for claim verification
            if (this.claimVerifier && r.success !== false) {
              const itemId = r.arguments?.itemId;
              this.claimVerifier.registerToolResult(
                `${currentIteration}_${r.id}`,
                r.name,
                typeof r.result === "string"
                  ? r.result
                  : JSON.stringify(r.result),
                typeof itemId === "number" ? itemId : undefined,
              );
              if (
                r.arguments?.itemId &&
                typeof r.arguments.itemId === "number"
              ) {
                this.claimVerifier.registerReadItemId(r.arguments.itemId);
              }
            }

            // Add tool result to conversation
            // Sanitize string results to defend against prompt injection from
            // external sources (PDFs, web pages, search results, etc.).
            // Non-string results (e.g. JSON objects) are left as-is to preserve
            // structure; stringifiable payloads are sanitized at the consumer side.
            const toolResultContent =
              typeof r.result === "string"
                ? sanitizeExternalContent(r.result)
                : r.result;
            messages.push({
              role: "tool",
              content: toolResultContent,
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
            let estimatedTokens: number;
            if (this._lastPromptTokens > 0) {
              // Use real API token count + estimate for new chars since last calibration
              const newChars = totalChars - this._lastTotalChars;
              estimatedTokens =
                this._lastPromptTokens +
                tokenBudgetEstimator.estimate(Math.max(0, newChars));
            } else {
              estimatedTokens = tokenBudgetEstimator.estimate(totalChars);
            }
            const rawContextLimit =
              provider.getContextWindow?.() ??
              (getPref("ai.model.maxContext") as number) ??
              128000;
            // Reserve space for summary output so compaction request itself doesn't overflow
            const SUMMARY_OUTPUT_RESERVE = Math.min(
              rawContextLimit * 0.15,
              20000,
            );
            const contextLimit = rawContextLimit - SUMMARY_OUTPUT_RESERVE;

            // Warn at 65% of effective context — give user time to /compact manually
            const usageRatio = estimatedTokens / contextLimit;
            if (
              usageRatio >= 0.65 &&
              usageRatio < 0.75 &&
              !this._contextWarningSent
            ) {
              this._contextWarningSent = true;
              input.onIteration?.(currentIteration, {
                status: "executing",
                contextWarning: `context ${Math.round(usageRatio * 100)}%`,
              });
            }

            // Compress at 75% of effective context (auto-trigger) — earlier than
            // before (was 85%) to leave more headroom before force-synthesis.
            // This prevents the scenario where tool-history injection causes a
            // rapid jump from compact threshold to force-synthesis threshold.
            const shouldCompress =
              estimatedTokens >= contextLimit * 0.75 || input.forceCompress;
            if (
              shouldCompress &&
              this.summarizeFailCount < AgentEngine.MAX_SUMMARIZE_FAILURES
            ) {
              const keepRecentCount =
                getKeepRecentRounds() * MESSAGES_PER_ROUND;
              const history = messages.slice(1); // exclude system

              if (history.length > keepRecentCount) {
                const oldMessages = history.slice(0, -keepRecentCount);
                const recentMessages = history.slice(-keepRecentCount);
                // Fetch the existing session summary so the new summary can fuse
                // old + new (recursive summarization, prevents information loss).
                let prevSummary: string | undefined;
                if (input.context?.sessionId) {
                  try {
                    const sess = await chatHistoryStore.getSession(
                      input.context.sessionId,
                    );
                    prevSummary = sess?.summary;
                  } catch {
                    /* best-effort */
                  }
                }
                const summary = await summarizeConversation(
                  input.message,
                  oldMessages,
                  prevSummary,
                );
                if (summary) {
                  this.summarizeFailCount = 0;

                  // F2: Build compact boundary before discarding old messages
                  const boundaryMeta = buildCompactBoundary(
                    oldMessages,
                    "auto_compress",
                    currentIteration,
                  );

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
                  // Recalculate remaining budget from compressed messages (all token units)
                  let compressedChars = 0;
                  for (const m of messages) {
                    compressedChars += (m.content || "").length;
                    if ((m as any).toolCalls) {
                      for (const tc of (m as any).toolCalls) {
                        compressedChars += (tc.function?.arguments || "")
                          .length;
                      }
                    }
                  }
                  const remainingAfterCompact =
                    contextLimit -
                    tokenBudgetEstimator.estimate(compressedChars);
                  await recoverPaperReferences(
                    messages,
                    summary,
                    Math.max(0, remainingAfterCompact),
                  );

                  // Persist summary to session for context restoration on next load
                  if (input.context?.sessionId) {
                    await chatHistoryStore.updateSessionSummary(
                      input.context.sessionId,
                      summary,
                    );
                    this.compactionPersistedSummary.add(
                      input.context.sessionId,
                    );
                  }
                  input.onIteration?.(currentIteration, {
                    status: "executing",
                    compaction: {
                      truncatedCount: oldMessages.length,
                      savedChars: totalChars - summary.length,
                    },
                    contextWarning: undefined,
                  });
                  this._contextWarningSent = false;
                  onProgress?.();
                  continue;
                }
                this.summarizeFailCount++;
              }
            }

            // Force answer: at 90% of effective context, force synthesis without tools
            // (was 95%; lowered to give more buffer after auto-compact at 75%)
            if (this.cancelToken?.aborted) break;
            if (estimatedTokens >= contextLimit * 0.9) {
              if (input.disableForceSynthesis) {
                // Research mode: don't force synthesis, let AI decide when to stop.
                // Context has already been compressed above — just notify the AI.
                messages.push({
                  role: "user" as const,
                  content:
                    "Context is approaching the limit. Your research materials have been " +
                    "automatically archived to Zotero notes. " +
                    "You may continue researching if needed, or if you have gathered sufficient " +
                    "evidence, provide your final comprehensive answer without calling any more tools.",
                });
                continue;
              }
              messages.push({
                role: "user" as const,
                content:
                  "You have now reached the maximum context length you can handle. " +
                  "You should stop making tool calls and, based on all the information above, " +
                  "provide your final comprehensive answer. Do not call any more tools.",
              });

              let finalResponse: any;
              try {
                finalResponse = await RequestQueue.enqueue(() =>
                  provider.execute({
                    messages,
                    tools: undefined, // no tools — force synthesis
                    temperature:
                      input.agentTemperature ?? getPref("ai.temperature"),
                    onStream: input.onStream,
                    feature: input.feature || "agent",
                    itemId: input.context?.itemId,
                    collectionId: input.context?.collectionId,
                  }),
                );
              } catch (synthErr: any) {
                // Force-synthesis API call failed — return partial results rather than crashing
                const recentAssistantMsgs = messages
                  .filter((m) => m.role === "assistant" && m.content)
                  .slice(-3);
                const fallbackContent =
                  recentAssistantMsgs.length > 0
                    ? recentAssistantMsgs
                        .map((m) => m.content as string)
                        .join("\n\n")
                    : `Error: context limit reached and final synthesis failed — ${extractErrorMessage(synthErr)}`;
                this.updateState({ status: "idle" });
                return {
                  content: fallbackContent,
                  actions,
                  iterations: currentIteration,
                  soulId,
                  modelId,
                  usage: totalUsage,
                };
              }

              const finalContent = finalResponse.content || "";

              // Accumulate forced-response tokens into totalUsage
              if (finalResponse.usage) {
                totalUsage.promptTokens +=
                  finalResponse.usage.promptTokens ?? 0;
                totalUsage.completionTokens +=
                  finalResponse.usage.completionTokens ?? 0;
                totalUsage.totalTokens += finalResponse.usage.totalTokens ?? 0;
                totalUsage.cacheReadTokens +=
                  (finalResponse.usage as any).cacheReadTokens ?? 0;
                totalUsage.cacheWriteTokens +=
                  (finalResponse.usage as any).cacheWriteTokens ?? 0;
                totalUsage.reasoningTokens +=
                  (finalResponse.usage as any).reasoningTokens ?? 0;
              }

              this.updateState({ status: "idle" });

              const verified = await this.verifyContent(
                finalContent,
                actions,
                this.resolveVerificationFlags(input),
              );
              return {
                content: verified.content,
                metadataMismatches: verified.metadataMismatches,
                verificationReport: verified.verificationReport,
                actions,
                iterations: currentIteration,
                soulId,
                modelId,
                usage: totalUsage,
              };
            }
          }

          // Notify iteration callback with all tool calls from this iteration
          const iterationTools = toolResults.map((r) => ({
            name: r.name,
            arguments: r.arguments,
            success: r.success,
            result: r.result,
          }));

          // Collect thinking text from this iteration
          const finalIterationThinking =
            thinkingSteps.length > 0
              ? thinkingSteps[thinkingSteps.length - 1]
              : undefined;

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

        // C-Bug1: Detect empty LLM response (no content, no tool calls).
        // If the model returns an empty string, retry up to MAX_EMPTY_CONTENT_RETRIES
        // times with a follow-up prompt. Prevents silent empty phase outputs that
        // propagate downstream as invalid investigation/writing results.
        if (
          finalContent.trim().length === 0 &&
          !(response.toolCalls && response.toolCalls.length > 0)
        ) {
          this.consecutiveEmptyContent++;
          if (
            this.consecutiveEmptyContent <=
            AgentEngine.MAX_EMPTY_CONTENT_RETRIES
          ) {
            messages.push({
              role: "user",
              content:
                "Your previous response was empty. Please provide a substantive response with your findings.",
            });
            continue;
          }
          // Exhausted retries — fall through and return empty content with a warning
          this.updateState({
            status: "error",
            lastError: `[Warning] Empty LLM response after ${this.consecutiveEmptyContent} attempts — returning empty content`,
          });
        } else {
          this.consecutiveEmptyContent = 0;
        }

        this.updateState({ status: "idle" });

        const verified = await this.verifyContent(
          finalContent,
          actions,
          this.resolveVerificationFlags(input),
        );
        return {
          content: verified.content,
          metadataMismatches: verified.metadataMismatches,
          verificationReport: verified.verificationReport,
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
      const lastContent =
        thinkingSteps.length > 0 ? thinkingSteps[thinkingSteps.length - 1] : "";
      const rawHardLimitContent = lastContent
        ? `${lastContent}\n\n${getString("agent-max-iterations-reached")}`
        : getString("agent-max-iterations-reached");
      const verifiedHardLimit = await this.verifyContent(
        rawHardLimitContent,
        actions,
        this.resolveVerificationFlags(input),
      );
      return {
        content: verifiedHardLimit.content,
        metadataMismatches: verifiedHardLimit.metadataMismatches,
        verificationReport: verifiedHardLimit.verificationReport,
        actions,
        thinkingSteps,
        iterations: currentIteration,
        soulId,
        modelId,
        needsMore: true,
        usage: totalUsage,
      };
    } finally {
      if (input.context?.sessionId) {
        agentSessionManager.clearCurrentLeaderId(input.context.sessionId);
      }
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

  /**
   * Trigger post-session summary generation — fire-and-forget, must not block the response.
   */
  private triggerSessionReflection(
    sessionId: string,
    messages: AIMessage[],
    _actions: AgentAction[],
  ): void {
    if (this.pendingSessionReflection) return;
    this.pendingSessionReflection = true;

    (async () => {
      try {
        // Generate session summary for long sessions (>6 user/assistant messages)
        // Skip if compaction already persisted a summary this execution
        const dialogMsgs = messages.filter(
          (m) => m.role === "user" || m.role === "assistant",
        );
        if (
          dialogMsgs.length > 6 &&
          !this.compactionPersistedSummary.has(sessionId)
        ) {
          try {
            const session = await chatHistoryStore.getSession(sessionId);
            // Only generate if no summary exists yet
            if (session && !session.summary) {
              const summary = await summarizeConversation(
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
   * Resolve AgentInput's verification flags into per-layer skip booleans.
   * Delegates to the exported `resolveVerificationFlags` pure function so the
   * linchpin logic is unit-testable without instantiating AgentEngine.
   */
  private resolveVerificationFlags(input: AgentInput): {
    skipCitation: boolean;
    skipClaim: boolean;
    skipMetadata: boolean;
  } {
    return resolveVerificationFlags(input);
  }

  /**
   * Run post-hoc verification layers on the final agent output.
   *
   * Per-layer control via VerificationFlags (each flag is the resolved "skip"
   * boolean for that layer — callers compute these from AgentInput's granular
   * disable* flags + the aggregate disableVerification).
   *
   * Layer 1 (CitationVerifier) and Layer 2 (ClaimSourceVerifier) mutate content
   * in place (annotate/strip). Layer 3 (MetadataVerifier) is read-only and
   * returns mismatches which we surface back to the caller via the return
   * object so it can render them as warnings.
   *
   * Short-circuits when content is empty, no actions were collected, or ALL
   * three layers are skipped (mirrors the legacy single-skip behavior).
   */
  private async verifyContent(
    content: string,
    actions: AgentAction[],
    flags: { skipCitation: boolean; skipClaim: boolean; skipMetadata: boolean },
  ): Promise<{ content: string; metadataMismatches: MetadataMismatch[]; verificationReport: AgentOutput["verificationReport"] }> {
    const noActions = actions.length === 0;
    const allSkipped =
      flags.skipCitation && flags.skipClaim && flags.skipMetadata;
    if (!content || noActions || allSkipped) {
      // Short-circuited — no layers ran. Surface this so callers can show
      // "not checked" rather than implying "verified".
      return { content, metadataMismatches: [], verificationReport: { ran: false } };
    }
    try {
      let verified = content;
      const report: NonNullable<AgentOutput["verificationReport"]> = { ran: true };
      const degraded: string[] = [];
      // V1: Citation verification (mutates content — annotates/strips invalid citations)
      if (!flags.skipCitation) {
        const citationResult = CitationVerifier.verify(verified, actions);
        verified = citationResult.annotatedContent;
        report.citation = {
          ran: true,
          total: citationResult.totalCount,
          valid: citationResult.validCount,
          flagged: citationResult.totalCount - citationResult.validCount,
        };
      }
      // V2: Claim-source verification (async: Jaccard + optional embedding cosine; mutates)
      if (!flags.skipClaim && this.claimVerifier) {
        const claimResult = await this.claimVerifier.verify(verified);
        verified = claimResult.annotatedContent;
        // Flagging only matters when there were claims to check; absence of
        // [[itemId:N]] markers means claim verification had nothing to work on.
        if (claimResult.totalClaims > 0 && !claimResult.embeddingUsed) {
          degraded.push("claim-embedding-unavailable");
        }
        report.claim = {
          ran: true,
          total: claimResult.totalClaims,
          verified: claimResult.verifiedClaims,
          flagged: claimResult.totalClaims - claimResult.verifiedClaims,
          embeddingUsed: claimResult.embeddingUsed,
        };
      }
      // V3: Metadata verification (read-only — returns mismatches, does NOT modify content).
      // Previously the return value was discarded, which meant title/year fabrication
      // detection never surfaced anywhere. Capture it now so callers can warn the user.
      let metadataMismatches: MetadataMismatch[] = [];
      if (!flags.skipMetadata) {
        const mdResult = MetadataVerifier.verify(verified);
        metadataMismatches = mdResult.mismatches;
        report.metadata = { ran: true, mismatches: metadataMismatches.length };
      }
      if (degraded.length > 0) report.degraded = degraded;
      return { content: verified, metadataMismatches, verificationReport: report };
    } catch {
      // Append a visible warning so the user knows the output was not verified.
      // Verification covers: citation accuracy, claim-source matching, metadata integrity.
      return {
        content: `${content}\n\n---\n> ⚠️ **${getString("chat-verification-failed")}**\n> ${getString("chat-verification-failed-detail")}`,
        metadataMismatches: [],
        verificationReport: { ran: false, degraded: ["verification-threw"] },
      };
    }
  }
}

export default new AgentEngine();
export { AgentEngine };
