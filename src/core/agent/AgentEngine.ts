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
import { MCPManager } from "../mcp/MCPManager";
import SoulManager from "../soul/SoulManager";
import { getPref } from "../../utils/prefs";

import agentSessionManager from "./AgentSessionManager";
import chatHistoryStore from "../memory/ChatHistoryStore";
import costTracker from "../ai/CostTracker";
import permissionManager from "../security/PermissionManager";
import toolManager from "../tool/ToolManager";
import { info as logInfo, error as logError } from "../../utils/logger";
import { resolveVerificationFlags } from "./resolveVerificationFlags";
// Re-export so existing callers importing from AgentEngine still work, and
// to keep a single canonical home for the helper.
export { resolveVerificationFlags } from "./resolveVerificationFlags";

import { AgentApprovalManager } from "./AgentApprovalManager";
import { AgentStateMachine } from "./AgentStateMachine";
import { AgentVerifier } from "./AgentVerifier";
import { AgentExecutionLoop } from "./AgentExecutionLoop";
import { ClaimSourceVerifier } from "../verification/ClaimSourceVerifier";
import type { MetadataMismatch } from "../verification/MetadataVerifier";
import {
  isRecoverableError,
  isContextOverflowError,
  extractErrorMessage,
  getRetryDelay,
} from "./agentErrors";

import {
  emergencyCompact,
  recoverPaperReferences,
  summarizeConversation,
} from "./errorRecovery";

// ── Pi-style message queues ──────────────────────────────
// Steer messages are injected before each LLM call within a run
// (mid-run user input without interrupting current tool batch).
// Follow-up messages are processed after the agent would otherwise stop,
// letting background work (sub-agent results, async tasks) continue the
// conversation without competing with live user input.
type QueueMode = "all" | "one-at-a-time";

class PendingMessageQueue {
  private messages: AIMessage[] = [];
  constructor(private mode: QueueMode = "one-at-a-time") {}
  enqueue(msg: AIMessage): void { this.messages.push(msg); }
  drain(): AIMessage[] {
    if (this.mode === "all") { const d = this.messages.slice(); this.messages = []; return d; }
    const first = this.messages[0]; if (!first) return [];
    this.messages = this.messages.slice(1);
    return [first];
  }
  hasItems(): boolean { return this.messages.length > 0; }
  clear(): void { this.messages = []; }
}

class AgentEngine {

  // ── Extracted sub-modules ──────────────────────────────
  private readonly stateMachine = new AgentStateMachine();
  private readonly approvalManager = new AgentApprovalManager();
  private readonly verifier = new AgentVerifier();
  private readonly executionLoop = new AgentExecutionLoop(this);

  /** 标记此 engine 是否运行在子 agent 上下文中（由 AgentOrchestrator 设置）。
   *  子 agent 不允许调用 agent 工具（递归防护）。 */
  private _isSubAgent = false;

  private cancelToken: { aborted: boolean } | null = null;
  private executionLock: Promise<void> | null = null;
  /** Resolve function for executionLock — stored as a field so forceReset()
   *  can release the lock when execute()'s finally block never runs. */
  private executionLockReleaser: (() => void) | null = null;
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
  // ── Pi-style message queues (replaces single currentSteeringCallback) ──
  private steeringQueue = new PendingMessageQueue("one-at-a-time");
  private followUpQueue = new PendingMessageQueue("all");
  /** Legacy single-message steering callback. Kept for backward compatibility;
   *  AgentExecutionLoop drains the queue first, then falls back to this. */
  private currentSteeringCallback?: AgentInput["onSteering"];
  private retryCount = 0;
  private emergencyCompactCount = 0;
  private summarizeFailCount = 0;
  private _contextWarningSent = false;
  private _contextLimitNoticeSent = false;
  /** H8: active tool allowlist for phase-restricted execution. Set by
   *  AgentExecutionLoop from input.allowedTools; read by toolExecutor to
   *  reject non-whitelisted builtin tools at dispatch time. */
  private _allowedTools: Set<string> | null = null;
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

  /** H8: set the active tool allowlist (called by AgentExecutionLoop per execute). */
  setAllowedTools(tools: string[] | undefined): void {
    this._allowedTools = tools && tools.length > 0 ? new Set(tools) : null;
  }

  /** H8: toolExecutor reads this to reject non-whitelisted builtin tools. */
  getAllowedTools(): Set<string> | null {
    return this._allowedTools;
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

  // ── Pi-style message queue API ─────────────────────────

  /** Enqueue a steering message to be injected before the next LLM call. */
  steer(message: AIMessage): void {
    this.steeringQueue.enqueue(message);
  }

  /** Enqueue a follow-up message to be processed after the agent would otherwise stop. */
  followUp(message: AIMessage): void {
    this.followUpQueue.enqueue(message);
  }

  /** Drain pending steering messages for the next loop iteration. */
  drainSteeringQueue(): AIMessage[] {
    return this.steeringQueue.drain();
  }

  /** Drain follow-up messages after the agent finishes its current run. */
  drainFollowUpQueue(): AIMessage[] {
    return this.followUpQueue.drain();
  }

  /** Check whether any queued messages are pending. */
  hasQueuedMessages(): boolean {
    return this.steeringQueue.hasItems() || this.followUpQueue.hasItems();
  }

  /** Clear both queues (used by cancel / destroy). */
  clearAllQueues(): void {
    this.steeringQueue.clear();
    this.followUpQueue.clear();
  }

  async execute(input: AgentInput): Promise<AgentOutput> {
    // Async mutex: wait for any previous execution to finish
    while (this.executionLock) {
      await this.executionLock;
    }
    this.executionLock = new Promise<void>((resolve) => {
      this.executionLockReleaser = resolve;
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
    // Keep legacy onSteering for backward compatibility.
    // AgentExecutionLoop drains the queue first, then falls back to this callback.
    this.currentSteeringCallback = input.onSteering;
    this.retryCount = 0;
    this.emergencyCompactCount = 0;
    this.summarizeFailCount = 0;
    this._contextWarningSent = false;
    this._contextLimitNoticeSent = false;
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
      this.steeringQueue.clear();
      this.followUpQueue.clear();
      // Reset reader sidebar context
      toolManager.setReaderSidebarMode(false);
      // Clear any unresolved approvals/continuations so Promises don't hang.
      this.clearAllPending();
      // Clear agent-specific permission overrides to prevent leaks across sessions.
      permissionManager.clearAgentPermissions();
      // Always reset status to idle — if executeInternal throws after setting
      // "executing", the status would otherwise remain stuck, breaking the
      // 200ms safety net in handleCancelExecution and session switching.
      this.stateMachine.reset();
      this.executionLockReleaser?.();
      this.executionLockReleaser = null;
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
    // Release executionLock so the next execute() doesn't deadlock.
    // Without this, if execute() is stuck on an unresponsive await (e.g. a
    // hung MCP tool), its finally block never runs and the lock is never freed.
    this.executionLockReleaser?.();
    this.executionLockReleaser = null;
    this.executionLock = null;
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
    // Release executionLock — the disable→enable path reuses engine instances,
    // so a stuck lock from before disable would block all post-enable execute().
    this.executionLockReleaser?.();
    this.executionLockReleaser = null;
    this.executionLock = null;
  }

  private async executeInternal(
    input: AgentInput,
    onProgress?: () => void,
  ): Promise<AgentOutput> {
    return this.executionLoop.executeInternal(input, onProgress);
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
    return AgentVerifier.verify(
      content,
      actions,
      this.claimVerifier,
      flags,
    );
  }
}

export default new AgentEngine();
export { AgentEngine };
