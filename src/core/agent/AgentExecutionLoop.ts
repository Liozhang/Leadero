/**
 * AgentExecutionLoop — core agent execution loop for AgentEngine
 *
 * Extracted from AgentEngine.executeInternal.
 * Owns the main while(true) loop: AI API calls, tool execution,
 * context compaction, force synthesis, and error recovery.
 */

import AIProviderRegistry from "../ai/AIProviderRegistry";
import ConfigManager from "../../utils/config/ConfigManager";
import type { AIFeature } from "../../types/config";
import RequestQueue from "../ai/RequestQueue";
import toolManager from "../tool/ToolManager";
import { MCPManager } from "../mcp/MCPManager";
import { ClaimSourceVerifier } from "../verification/ClaimSourceVerifier";
import { AgentVerifier } from "./AgentVerifier";
import SoulManager from "../soul/SoulManager";
import { getPref } from "../../utils/prefs";
import agentSessionManager from "./AgentSessionManager";
import contextCompactor from "./ContextTruncator";
import { buildCompactBoundary, applyRoundBudget } from "./ContextTruncator";
import tokenBudgetEstimator from "./TokenBudgetEstimator";
import costTracker from "../ai/CostTracker";
import permissionManager from "../security/PermissionManager";
import { agentEvents, STREAM_EVENTS } from "./AgentEventBus";
import { sanitizeExternalContent } from "../security/InputSanitizer";
import { info as logInfo, error as logError } from "../../utils/logger";
import { getString } from "../../utils/locale";
import chatHistoryStore from "../memory/ChatHistoryStore";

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
import { AgentInterruptManager, shouldInterruptTool, type InterruptDecision } from "./AgentInterruptManager";

import {
  isRecoverableError,
  isContextOverflowError,
  extractErrorMessage,
  getRetryDelay,
} from "./agentErrors";

import type { AgentInput, AgentOutput, AgentAction } from "../../types/agent";
import type { AIMessage, AIResponse, AITool } from "../../types/ai";
import {
  MAX_RETRIES,
  MAX_EMERGENCY_COMPACTS,
  MAX_ERROR_INJECTIONS,
  MAX_SUMMARIZE_FAILURES,
  MAX_500_RETRIES,
  MAX_EMPTY_CONTENT_RETRIES,
} from "./agentConstants";
import { resolveVerificationFlags } from "./resolveVerificationFlags";

export class AgentExecutionLoop {
  constructor(private engine: any) {}

  async executeInternal(
    input: AgentInput,
    onProgress?: () => void,
  ): Promise<AgentOutput> {
    const provider = AIProviderRegistry.getActive();
    if (!provider) {
      throw new Error("No AI provider configured");
    }

    const mode: any = input.mode || "agent";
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

    // Apply allowedTools filter: restrict base tools but always include MCP tools.
    // H8: also store the set on the engine so toolExecutor can ENFORCE it at
    // dispatch time (the filter below only governs which DEFINITIONS are sent to
    // the LLM — without the engine-side check, a hallucinated or MCP-relayed call
    // to a non-whitelisted builtin tool would still execute).
    let tools: AITool[];
    if (input.allowedTools && input.allowedTools.length > 0) {
      const allowed = new Set(input.allowedTools);
      this.engine.setAllowedTools(input.allowedTools);
      const filtered = baseTools.filter((t) => allowed.has(t.function.name));
      tools = [...filtered, ...mcpTools];
    } else {
      this.engine.setAllowedTools(undefined);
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
    const thinkingStepTimestamps: number[] = [];
    this.engine.updateState({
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

    this.engine.claimVerifier = new ClaimSourceVerifier();

    try {
      let currentIteration = 0;
      while (true) {
        if (this.engine.isCancelled()) break;

        // A1: retry counters are reset AFTER a successful API response (L449)
        // and after recovery-path continues (error injection / emergency compact),
        // NOT at the loop top. Resetting here zeroed the counters on every retry
        // `continue` (L308), making retryCount > MAX_RETRIES unreachable — the
        // retry budget was dead code and transient errors retried ~100× until
        // the idle timeout fired.

        // Check for pending steering messages (non-blocking poll).
        // Drain queue first, then fall back to legacy onSteering callback.
        let pendingMessages: AIMessage[] = this.engine.drainSteeringQueue();
        if (pendingMessages.length === 0 && this.engine.currentSteeringCallback) {
          const legacy = this.engine.currentSteeringCallback();
          if (legacy) {
            pendingMessages = [{ role: "user" as const, content: legacy }];
          }
        }
        // Inject drained steering messages into the conversation so they reach
        // the next LLM call. The AnchorProbeJudge (and legacy onSteering) rely
        // on this; without it, engine.steer() messages were drained then dropped.
        if (pendingMessages.length > 0) {
          messages.push(...pendingMessages);
        }

        if (currentIteration >= hardLimit) {
          // Ask user whether to continue — fall through if no callback or user stops
          if (this.engine.currentContinuationCallback) {
            const shouldContinue =
              await this.engine.currentContinuationCallback(currentIteration);
            if (!shouldContinue || this.engine.isCancelled()) break;
          } else {
            break;
          }
        }
        currentIteration++;
        this.engine.updateState({ currentIteration });

        // Pi-style stream events: mark the start of this turn
        agentEvents.emit(STREAM_EVENTS.TURN_START, {
          sessionId: input.context?.sessionId,
          iteration: currentIteration,
        });

        // Notify frontend: AI is thinking (before provider.execute call)
        input.onIteration?.(currentIteration, {
          status: "thinking",
        });

        // Generate a stable ID for the assistant message about to stream
        const assistantMessageId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        // Pi-style: mark assistant message start before LLM call
        agentEvents.emit(STREAM_EVENTS.MESSAGE_START, {
          sessionId: input.context?.sessionId,
          messageId: assistantMessageId,
          iteration: currentIteration,
        });

        // Wrap onStream once so both the normal and force-synthesis paths can
        // emit fine-grained deltas without duplicating the wrapper logic.
        const wrappedOnStream = input.onStream
          ? (event: any) => {
              input.onStream?.(event);
              if (
                event.type === "content_delta" ||
                event.type === "thinking_delta" ||
                event.type === "tool_call_delta"
              ) {
                agentEvents.emit(STREAM_EVENTS.MESSAGE_DELTA, {
                  sessionId: input.context?.sessionId,
                  messageId: assistantMessageId,
                  kind: event.type.replace("_delta", "") as "text" | "thinking" | "toolCall",
                  delta: event.token || event.toolCall?.arguments || "",
                  toolCall: event.toolCall,
                });
              }
              // Whitebox: emit reasoning delta as a separate event so the UI can
              // surface CoT without mixing it into the content stream.
              if (event.type === "thinking_delta" && event.token) {
                agentEvents.emit(STREAM_EVENTS.REASONING_DELTA, {
                  sessionId: input.context?.sessionId,
                  messageId: assistantMessageId,
                  delta: event.token,
                });
              }
              if (event.type === "stream_end") {
                agentEvents.emit(STREAM_EVENTS.MESSAGE_END, {
                  sessionId: input.context?.sessionId,
                  messageId: assistantMessageId,
                });
              }
            }
          : undefined;

        let response: AIResponse;

        try {
          if (this.engine.isCancelled()) break;
          response = await RequestQueue.enqueue(() =>
            provider.execute({
              messages: [...messages],
              tools: tools.length > 0 ? tools : undefined,
              temperature: input.agentTemperature ?? getPref("ai.temperature"),
              model: modelOverride,
              systemBlocks,
              onStream: wrappedOnStream ?? input.onStream,
              feature: input.feature || "agent",
              sessionId: input.context?.sessionId,
              soulId,
              itemId: input.context?.itemId,
              collectionId: input.context?.collectionId,
            }),
          );
        } catch (e: any) {
          if (isRecoverableError(e) && !this.engine.isCancelled()) {
            // HTTP 500: limit retries to avoid hammering a broken endpoint
            const status500 = (e.statusCode || e.status) === 500;
            if (status500) {
              this.engine.http500RetryCount++;
              if (this.engine.http500RetryCount > MAX_500_RETRIES) {
                // Exceeded 500-specific limit — fall through to error injection
              } else {
                this.engine.retryCount++;
              }
            } else {
              this.engine.retryCount++;
            }

            if (
              !status500 ||
              this.engine.http500RetryCount <= MAX_500_RETRIES
            ) {
              if (this.engine.retryCount > MAX_RETRIES) {
                this.engine.updateState({
                  status: "error",
                  lastError: `${e.message} (retries exhausted)`,
                });
                return {
                  content: `Error: ${extractErrorMessage(e)} (retries exhausted)`,
                  actions,
                  thinkingSteps,
                  thinkingStepTimestamps,
                  iterations: currentIteration,
                  soulId,
                  modelId,
                  error: extractErrorMessage(e),
                  usage: totalUsage,
                };
              }

              const waitMs = getRetryDelay(e, this.engine.retryCount);
              this.engine.updateState({
                status: "error",
                lastError: `[Retry ${this.engine.retryCount}/${MAX_RETRIES}] ${e.message} (waiting ${Math.round(waitMs / 1000)}s)`,
              });
              // Interruptible delay: check cancel token every 1s
              const steps = Math.ceil(waitMs / 1000);
              for (let s = 0; s < steps; s++) {
                if (this.engine.isCancelled()) break;
                await Zotero.Promise.delay(1000);
              }
              if (!this.engine.isCancelled()) continue;
            }
          }

          // Reactive compact: context overflow → compress and retry instead of failing
          if (isContextOverflowError(e) && !this.engine.isCancelled()) {
            this.engine.emergencyCompactCount++;
            if (
              this.engine.emergencyCompactCount <= MAX_EMERGENCY_COMPACTS
            ) {
              this.engine.updateState({
                status: "executing",
                lastError: `Context overflow — compressing (attempt ${this.engine.emergencyCompactCount}/${MAX_EMERGENCY_COMPACTS})`,
              });
              // Fetch existing session summary so emergency compact can fuse it
              let emergencyPrevSummary: string | undefined;
              if (input.context?.sessionId) {
                  try {
                    const sess = await chatHistoryStore.getSession(
                      input.context.sessionId,
                    );
                    emergencyPrevSummary = sess?.summary;
                  } catch (e) {
                    Zotero.debug("[Leadero] AgentExecutionLoop: emergency compact session fetch failed: " + e);
                    /* best-effort */
                  }
              }
              const compacted = await emergencyCompact(
                this.engine.getIteration(),
                messages,
                input.message,
                emergencyPrevSummary,
              );
              if (compacted) {
                messages = compacted;
                // A1: fresh retry budget for the post-compact API call (different context).
                // A6: reset context-limit notice so the AI can be re-informed as context grows.
                this.engine.retryCount = 0;
                this.engine.http500RetryCount = 0;
                this.engine._contextLimitNoticeSent = false;
                continue;
              }
            }
          }

          this.engine.updateState({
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
              thinkingStepTimestamps,
              iterations: currentIteration,
              soulId,
              modelId,
              error: extractErrorMessage(e),
              usage: totalUsage,
            };
          }

          // Instead of terminating, inject the error into the conversation so the AI
          // can decide what to do (retry, adjust approach, or summarize). Terminate
          // only after too many consecutive error injections.
          this.engine.consecutiveErrorInjections++;
          if (
            this.engine.consecutiveErrorInjections > MAX_ERROR_INJECTIONS
          ) {
            return {
              content: `Error: ${extractErrorMessage(e)}`,
              actions,
              thinkingSteps,
              thinkingStepTimestamps,
              iterations: currentIteration,
              soulId,
              modelId,
              error: extractErrorMessage(e),
              usage: totalUsage,
            };
          }

          // Inject error as a tool-like assistant message so the AI can react.
          // NOTE: do NOT suggest "try an alternative approach" — the system
          // prompt explicitly forbids tool-substitution fallback (ContextBuilder
          // "No tool fallback" rule). The error was already retried MAX_RETRIES
          // times; the AI should report honestly and summarize, not switch tools.
          messages.push({
            role: "assistant",
            content: `I encountered an error while processing: ${extractErrorMessage(e)}. Let me report this to the user.`,
          });
          messages.push({
            role: "user",
            content:
              "The previous API call failed after retries. Report this failure to the user and summarize what you have gathered so far. If you believe the error was transient, you may retry the same request; do not switch to a different tool to compensate.",
          });

          // A1: fresh retry budget — error injection starts a new iteration type,
          // not a retry of the same failed call.
          this.engine.retryCount = 0;
          this.engine.http500RetryCount = 0;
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
            this.engine._lastPromptTokens = response.usage.promptTokens;
            this.engine._lastTotalChars = totalChars;
          }
        }

        // AI responded successfully — reset idle timer and error counter
        this.engine.consecutiveErrorInjections = 0;
        // A1: reset transient-error retry budget on successful response so the
        // next API call starts with a full budget.
        this.engine.retryCount = 0;
        this.engine.http500RetryCount = 0;
        // A3: tool calls represent progress — reset empty-content counter so
        // intermittent empty final responses don't accumulate across tool rounds.
        this.engine.consecutiveEmptyContent = 0;
        onProgress?.();

        if (response.toolCalls && response.toolCalls.length > 0) {
          this.engine.updateState({ status: "executing" });

          // Collect intermediate thinking content
          if (response.content) {
            thinkingSteps.push(response.content);
            thinkingStepTimestamps.push(Date.now());
          }
          if (response.reasoning) {
            thinkingSteps.push(response.reasoning);
            thinkingStepTimestamps.push(Date.now());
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

          // ── Whitebox interrupt check (Phase 2) ──
          // Before executing tool calls, check if any require user approval.
          // This is a batch-level interrupt: the user sees all risky tools at once
          // and can Approve or Reject the entire batch.
          let effectiveToolCalls = response.toolCalls;
          const rejectedToolResults: Array<{
            id: string;
            name: string;
            arguments: any;
            result: string;
            success: boolean;
            completedAt: number;
            _preState?: any;
            _subTimeline?: any;
          }> = [];

          const riskyToolIndices = new Set<number>();
          for (let i = 0; i < effectiveToolCalls.length; i++) {
            const tc = effectiveToolCalls[i];
            if (shouldInterruptTool(tc.function.name, input.context?.sessionId)) {
              riskyToolIndices.add(i);
            }
          }

          // 提升到 risky 块外：下方 L2-2 PATH_EVALUATED 也要读 decision（无中断时 undefined）
          let decision: InterruptDecision | undefined;
          if (riskyToolIndices.size > 0) {
            const interruptId = `interrupt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            decision = await AgentInterruptManager.getInstance().requestInterrupt({
              interruptId,
              sessionId: input.context?.sessionId || "",
              iteration: currentIteration,
              toolCalls: Array.from(riskyToolIndices).map(i => ({
                id: effectiveToolCalls[i].id,
                name: effectiveToolCalls[i].function.name,
                arguments: effectiveToolCalls[i].function.arguments,
              })),
              reason: `Agent wants to execute ${riskyToolIndices.size} tool(s) that require approval`,
              timestamp: Date.now(),
            });

            if (decision?.action === "reject") {
              for (const i of riskyToolIndices) {
                const tc = effectiveToolCalls[i];
                rejectedToolResults.push({
                  id: tc.id,
                  name: tc.function.name,
                  arguments: tc.function.arguments,
                  result: `[permission_denied] User blocked execution of "${tc.function.name}" during whitebox interrupt.`,
                  success: false,
                  completedAt: Date.now(),
                  _preState: undefined,
                  _subTimeline: undefined,
                } as any);
              }
              // Only execute non-risky tools
              effectiveToolCalls = effectiveToolCalls.filter((_, i) => !riskyToolIndices.has(i));
            } else if (decision?.action === "respond") {
              // User chose to respond with text instead of executing tools.
              // Inject as a user message and skip tool execution this round.
              if (decision.response && decision.response.trim()) {
                messages.push({
                  role: "user",
                  content: `[User intervention during interrupt]: ${decision.response.trim()}`,
                });
              }
              effectiveToolCalls = [];
            }
          }

          // Whitebox L2-2: emit alternative path when user intervention changed
          // the tool batch (reject/respond), so the frontend can show "what was
          // considered vs what was executed".
          if (effectiveToolCalls.length !== response.toolCalls.length) {
            const rejected = response.toolCalls.filter(
              (proposed) => !effectiveToolCalls.some((tc) => tc.id === proposed.id),
            );
            if (rejected.length > 0) {
              agentEvents.emit(STREAM_EVENTS.PATH_EVALUATED, {
                sessionId: input.context?.sessionId || "",
                iteration: currentIteration,
                chosen: effectiveToolCalls.map((tc) => ({
                  id: tc.id,
                  name: tc.function.name,
                  arguments: tc.function.arguments,
                })),
                rejected: rejected.map((tc) => ({
                  id: tc.id,
                  name: tc.function.name,
                  arguments: tc.function.arguments,
                  reason: decision?.action === "respond"
                    ? "User responded with text instead"
                    : "User blocked during interrupt",
                })),
                reason: decision?.action === "respond"
                  ? `User responded instead of executing ${rejected.length} tool(s)`
                  : `User blocked ${rejected.length} of ${response.toolCalls.length} tool(s)`,
              });
            }
          }

          const concurrency = getPref("ai.toolConcurrency") ?? 3;

          // Track per-tool completions for real-time progress updates.
          // Use a Map keyed by toolCall id so the snapshot preserves dispatch
          // order even when tools complete out of order (concurrency > 1).
          const iterationThinking =
            response.content || response.reasoning || undefined;
          const completedToolsById = new Map<string, {
            name: string;
            arguments: any;
            success: boolean;
            result: string;
            completedAt: number;
          }>();
          const _totalToolCount = effectiveToolCalls.length;

          const toolResults = await runToolCallsConcurrently(
            this.engine,
            effectiveToolCalls.map((tc) => ({
              id: tc.id,
              name: tc.function.name,
              arguments: tc.function.arguments,
            })),
            concurrency,
            (tc, signal) =>
              MCPManager.instance?.isMCPTool(tc.name)
                ? MCPManager.instance.executeToolCall(tc)
                : toolManager.executeToolCall(
                    {
                      id: tc.id,
                      type: "function",
                      function: { name: tc.name, arguments: tc.arguments },
                    },
                    input.context?.sessionId,
                    signal,
                  ),
            // Per-tool completion callback: fire intermediate iteration event
            (_completedIndex, completedResult) => {
              const toolCallId = effectiveToolCalls[_completedIndex]?.id;
              if (toolCallId) {
                completedToolsById.set(toolCallId, {
                  name: completedResult.name,
                  arguments: completedResult.arguments,
                  success: completedResult.success,
                  result: completedResult.result,
                  completedAt: completedResult.completedAt,
                });
              }
              // Build snapshot in dispatch order: completed tools carry their
              // results + completedAt; pending tools remain as name/arguments only.
              const toolsSnapshot = effectiveToolCalls.map((tc) => {
                const done = completedToolsById.get(tc.id);
                if (done) {
                  return {
                    name: done.name,
                    arguments: done.arguments,
                    success: done.success,
                    result: done.result,
                    completedAt: done.completedAt,
                  };
                }
                return {
                  name: tc.function.name,
                  arguments: tc.function.arguments,
                };
              });
              input.onIteration?.(currentIteration, {
                status: "executing",
                thinking: iterationThinking,
                tools: toolsSnapshot,
              });
            },
            onProgress,
            input.context?.sessionId,
          );

          // F3: Apply per-round tool result budget if total exceeds threshold
          const roundChars = [...toolResults, ...rejectedToolResults].reduce(
            (s, r) => s + r.result.length,
            0,
          );
          if (roundChars > ROUND_TOOL_BUDGET) {
            applyRoundBudget(toolResults, ROUND_TOOL_BUDGET);
          }

          for (const r of [...rejectedToolResults, ...toolResults]) {
            actions.push({
              toolCallId: r.id,
              toolName: r.name,
              arguments: r.arguments,
              result: r.result,
              success: r.success,
              iteration: currentIteration,
              _preState: r._preState,
              _subTimeline: r._subTimeline,
              completedAt: r.completedAt,
            });

            // Register tool result for claim verification
            if (this.engine.claimVerifier && r.success !== false) {
              const itemId = r.arguments?.itemId;
              this.engine.claimVerifier.registerToolResult(
                `${currentIteration}_${r.id}`,
                r.name,
                typeof r.result === "string"
                  ? r.result
                  : JSON.stringify(r.result),
                typeof itemId === "number" ? itemId : undefined,
              );
              if (
                r.arguments?.itemId &&
                typeof r.arguments?.itemId === "number" &&
                (await import("../verification/ClaimSourceVerifier")).isReadingTool(r.name)
              ) {
                this.engine.claimVerifier.registerReadItemId(r.arguments.itemId);
              }
            }

            // Add tool result to conversation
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
          if (this.engine.isCancelled()) break;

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
            if (this.engine._lastPromptTokens > 0) {
              // Use real API token count + estimate for new chars since last calibration
              const newChars = totalChars - this.engine._lastTotalChars;
              estimatedTokens =
                this.engine._lastPromptTokens +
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
              !this.engine._contextWarningSent
            ) {
              this.engine._contextWarningSent = true;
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
              this.engine.summarizeFailCount < MAX_SUMMARIZE_FAILURES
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
                  } catch (e) {
                    Zotero.debug("[Leadero] AgentExecutionLoop: summary session fetch failed: " + e);
                    /* best-effort */
                  }
                }
                const summary = await summarizeConversation(
                  input.message,
                  oldMessages,
                  prevSummary,
                );
                if (summary) {
                  this.engine.summarizeFailCount = 0;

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
                    this.engine.compactionPersistedSummary.add(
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
                  this.engine._contextWarningSent = false;
                  this.engine._contextLimitNoticeSent = false;
                  // M-5: reset the token-estimation calibration baseline.
                  // The old code kept the PRE-compact _lastPromptTokens while
                  // messages shrank — with `newChars = totalChars -
                  // _lastTotalChars` clamped to >= 0, estimatedTokens stayed
                  // pinned at the pre-compact high until the next usage-
                  // bearing response re-calibrated, spuriously re-triggering
                  // warnings/force-synthesis. Recompute from the compressed
                  // size (pure-estimate mode until the next real usage).
                  this.engine._lastPromptTokens = 0;
                  this.engine._lastTotalChars = 0;
                  onProgress?.();
                  continue;
                }
                this.engine.summarizeFailCount++;
              }
            }

            // Force answer: at 90% of effective context, force synthesis without tools
            // (was 95%; lowered to give more buffer after auto-compact at 75%)
            if (this.engine.isCancelled()) break;
            if (estimatedTokens >= contextLimit * 0.9) {
              if (input.disableForceSynthesis) {
                // Research mode: don't force synthesis, let AI decide when to stop.
                // Context has already been compressed above — just notify the AI.
                // M-Agent-2: dedup — without this guard the same notice was pushed
                // every iteration once context crossed 90% (while compaction couldn't
                // help: summarizeFailCount exhausted or history too short), spinning
                // up to ~hardLimit(100) wasted iterations before needsMore triggered.
                // Reset after successful compaction (line above).
                if (!this.engine._contextLimitNoticeSent) {
                  this.engine._contextLimitNoticeSent = true;
                  messages.push({
                    role: "user" as const,
                    content:
                      "Context is approaching the limit. Your research materials have been " +
                      "automatically archived to Zotero notes. " +
                      "You may continue researching if needed, or if you have gathered sufficient " +
                      "evidence, provide your final comprehensive answer without calling any more tools.",
                  });
                }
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
                    // M-4/L-15: pass a shallow copy (the main call at L250 uses
                    // [...messages]; providers that mutate their input would
                    // otherwise corrupt the session history) and include
                    // sessionId/soulId like the main call.
                    messages: [...messages],
                    tools: undefined, // no tools — force synthesis
                    temperature:
                      input.agentTemperature ?? getPref("ai.temperature"),
                    // A2/A4/A5: this call was a stripped-down copy of the main
                    // execute (L250-265) and dropped systemBlocks (→ lost the
                    // entire system prompt: persona, format rules, language),
                    // modelOverride (→ thinking model not used for the final
                    // answer), and wrappedOnStream (→ MESSAGE_DELTA/END events
                    // never emitted for the final answer).
                    model: modelOverride,
                    systemBlocks,
                    onStream: wrappedOnStream ?? input.onStream,
                    feature: input.feature || "agent",
                    sessionId: input.context?.sessionId,
                    soulId,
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
                this.engine.updateState({ status: "idle" });
                return {
                  content: fallbackContent,
                  actions,
                  iterations: currentIteration,
                  soulId,
                  modelId,
                  usage: totalUsage,
                  // A7: include error field for consistency with all other
                  // error returns in this file (pipeline detects via result.error).
                  error: extractErrorMessage(synthErr),
                  thinkingSteps,
                  thinkingStepTimestamps,
                  // This fallback path bypasses verification entirely — the
                  // content is raw concatenated assistant messages, never
                  // passed through any verifier. Surface that honestly so
                  // the user knows it's unverified (not "verified").
                  verificationReport: {
                    ran: false,
                    degraded: ["context-overflow-fallback"],
                  },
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
                // M-4: the force-synthesis call is usually the LONGEST output
                // of the turn — its tokens previously vanished from per-session
                // cost tracking (the only recordUsage call lives on the main
                // loop path).
                const fsSessionId = input.context?.sessionId;
                if (fsSessionId) {
                  costTracker.recordUsage(
                    fsSessionId,
                    finalResponse.usage,
                    modelId || "",
                  );
                }
              }

              this.engine.updateState({ status: "idle" });

              const verified = await AgentVerifier.verify(
                finalContent,
                actions,
                this.engine.claimVerifier,
                resolveVerificationFlags(input),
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

          // Pi-style: turn_end after tool processing (before next iteration)
          agentEvents.emit(STREAM_EVENTS.TURN_END, {
            sessionId: input.context?.sessionId,
            iteration: currentIteration,
            toolResults: iterationTools.map((t) => ({
              name: t.name,
              success: t.success,
              arguments: t.arguments,
            })),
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
        let emptyExhausted = false;
        if (
          finalContent.trim().length === 0 &&
          !(response.toolCalls && response.toolCalls.length > 0)
        ) {
          // R3 fix: consecutiveEmptyContent was NEVER incremented, so the
          // <= MAX check was always true (0 <= 2) and the "exhausted" safety
          // valve below was dead code — empty responses retried until hardLimit
          // (up to 100 wasted API calls). Now increment so the valve works.
          this.engine.consecutiveEmptyContent++;
          if (
            this.engine.consecutiveEmptyContent <=
            MAX_EMPTY_CONTENT_RETRIES
          ) {
            messages.push({
              role: "user",
              content:
                "Your previous response was empty. Please provide a substantive response with your findings.",
            });
            continue;
          }
          // Exhausted retries — flag so the result carries `error` and the
          // pipeline treats it as a truncation pause (M-Agent-3 detection)
          // instead of flowing an empty string through as valid phase output.
          emptyExhausted = true;
          this.engine.updateState({
            status: "error",
            lastError: `[Warning] Empty LLM response after ${this.engine.consecutiveEmptyContent} attempts — returning empty content`,
          });
        } else {
          this.engine.consecutiveEmptyContent = 0;
        }

        this.engine.updateState({ status: "idle" });

        const verified = await AgentVerifier.verify(
          finalContent,
          actions,
          this.engine.claimVerifier,
          resolveVerificationFlags(input),
        );
        const result: AgentOutput = {
          content: verified.content,
          metadataMismatches: verified.metadataMismatches,
          verificationReport: verified.verificationReport,
          actions,
          thinkingSteps,
          thinkingStepTimestamps,
          iterations: currentIteration,
          soulId,
          modelId,
          usage: totalUsage,
          // R3: when empty-content retries are exhausted, carry `error` so the
          // pipeline's M-Agent-3 detection routes through the truncation-pause
          // path instead of storing "" as valid phase output.
          ...(emptyExhausted
            ? { error: `empty_response_after_${this.engine.consecutiveEmptyContent}_retries` }
            : {}),
        };

        // Pi-style followUp: after a natural stop (no tool calls), check whether
        // background work queued messages that should continue the conversation.
        // If so, inject them and loop back to the top for another LLM call.
        const followUpMessages = this.engine.drainFollowUpQueue();
        if (followUpMessages.length > 0 && !emptyExhausted) {
          messages.push(...followUpMessages);
          continue;
        }
        // L-7: when retries were exhausted the result above carries `error`
        // for M-Agent-3 truncation-pause routing — it must NOT be discarded by
        // the follow-up continue (the error used to be silently dropped and
        // the empty content flowed through as a valid phase output).

        return result;
      }

      this.engine.updateState({ status: "idle" });

      // Distinguish between cancelled and absolute max iterations reached
      if (this.engine.isCancelled()) {
        return {
          content: "",
          actions,
          thinkingSteps,
          thinkingStepTimestamps,
          iterations: currentIteration,
          soulId,
          modelId,
          cancelled: true,
          usage: totalUsage,
        };
      }

      // Absolute hard limit reached — return with last content
      const lastContent =
        thinkingSteps.length > 0
          ? thinkingSteps[thinkingSteps.length - 1]
          : "";
      const rawHardLimitContent = lastContent
        ? `${lastContent}\n\n${getString("agent-max-iterations-reached")}`
        : getString("agent-max-iterations-reached");
      const verifiedHardLimit = await AgentVerifier.verify(
        rawHardLimitContent,
        actions,
        this.engine.claimVerifier,
        resolveVerificationFlags(input),
      );
      return {
        content: verifiedHardLimit.content,
        metadataMismatches: verifiedHardLimit.metadataMismatches,
        verificationReport: verifiedHardLimit.verificationReport,
        actions,
        thinkingSteps,
        thinkingStepTimestamps,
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
      agentEvents.emit(STREAM_EVENTS.STREAM_END, {
        sessionId: input.context?.sessionId,
      });
      agentEvents.emit("session:end", { sessionId: input.context?.sessionId });
      this.engine.claimVerifier = null;

      // Trigger post-session reflection (fire-and-forget)
      if (input.context?.sessionId && messages.length > 2) {
        this.engine.triggerSessionReflection(
          input.context.sessionId,
          messages,
          actions,
        );
      }
      // L-9: clear AFTER the reflection trigger — its guard reads the set
      // synchronously (before the IIFE's first await); clearing first made
      // `!has(sessionId)` always true and the "already persisted" guard dead.
      this.engine.compactionPersistedSummary.clear();
    }
  }
}
