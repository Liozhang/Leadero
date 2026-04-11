import type {
  AgentInput,
  AgentOutput,
  AgentAction,
  AgentState,
  AgentMode,
} from "../../types/agent";
import type { AIMessage, AIResponse, AIStreamChunk, StreamChunkType } from "../../types/ai";
import AIProviderRegistry from "../ai/AIProviderRegistry";
import ConfigManager from "../../utils/config/ConfigManager";
import type { AIFeature } from "../../types/config";
import RequestQueue from "../ai/RequestQueue";
import ContextBuilder from "./ContextBuilder";
import SkillManager from "../skill/SkillManager";
import SoulManager from "../soul/SoulManager";
import MemoryManager from "../memory/MemoryManager";
import { getPref, getPrefDynamic } from "../../utils/prefs";

import agentSessionManager from "./AgentSessionManager";

import progressTracker from "../progress/ProgressTracker";
import { getString } from "../../utils/locale";
import appStateManager from "../state/AppStateManager";

class AgentEngine {
  private state: AgentState = {
    status: "idle",
    currentIteration: 0,
  };

  private onStateChange?: (state: AgentState) => void;
  private cancelToken: { aborted: boolean } | null = null;
  private cancelExecution: (() => void) | null = null;

  setStateChangeCallback(callback: (state: AgentState) => void): void {
    this.onStateChange = callback;
  }

  private updateState(partial: Partial<AgentState>): void {
    this.state = { ...this.state, ...partial };
    this.onStateChange?.(this.state);
  }

  getState(): AgentState {
    return { ...this.state };
  }

  async execute(input: AgentInput): Promise<AgentOutput> {
    this.cancelToken = { aborted: false };

    // Idle timeout: reset after each progress step (AI response or tool execution)
    // Only triggers if no progress is made for the configured duration
    const idleTimeoutMs = (getPref("advanced.timeout") as number) || 120000;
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
      const mode: AgentMode = input.mode || "chat";
      const feature: AIFeature = mode === "agent" ? "agent" : "chat";
      const modelId = ConfigManager.getModelForFeature(feature);
      const registry = AIProviderRegistry;
      const previousProviderId = registry.getActiveId();

      registry.setActiveProvider(modelId || null);

      try {
        const result = await this.executeInternal(input, resetIdleTimer);

        if (executionAborted) {
          return {
            content: result.content + "\n\n*[Execution timed out due to inactivity. Results may be incomplete.]*",
            actions: result.actions,
            iterations: result.iterations,
            soulId: result.soulId,
            usage: result.usage,
          };
        }

        return result;
      } finally {
        // Restore previous provider
        registry.setActiveProvider(previousProviderId);
      }
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
      this.cancelExecution = null;
    }
  }

  /**
   * Execute with streaming response
   * Returns an async generator that yields stream chunks
   */
  async *executeStream(
    input: AgentInput,
    callbacks?: {
      onChunk?: (chunk: AIStreamChunk) => void;
      onError?: (error: Error) => void;
      onComplete?: (output: AgentOutput) => void;
    }
  ): AsyncGenerator<AIStreamChunk, AgentOutput, unknown> {
    // Set up cancellation token for this stream
    const token = { aborted: false };
    this.cancelToken = token;

    // === Feature-based provider selection ===
    const mode: AgentMode = input.mode || "chat";
    const feature: AIFeature = mode === "agent" ? "agent" : "chat";
    const registry = AIProviderRegistry;
    const provider = registry.getProviderForFeature(feature);
    if (!provider) {
      const error = new Error("No AI provider configured");
      callbacks?.onError?.(error);
      yield { type: "error" as StreamChunkType.ERROR, error: error.message };
      throw error;
    }

    // Set active for downstream calls (SkillManager etc.)
    const previousProviderId = registry.getActiveId();
    registry.setActiveProvider(ConfigManager.getModelForFeature(feature));

    try {
      // Check if provider supports streaming
      if (!provider.streamExecute) {
        // Fall back to non-streaming execute
        const output = await this.execute(input);
        callbacks?.onComplete?.(output);
        return output;
      }

      const soulId = input.soulId || SoulManager.getActiveSoulId();

      const messages = await ContextBuilder.buildMessages(soulId);

      let userContent = input.message;

      if (input.context) {
        const contextParts: string[] = [];
        if (input.context.itemId) {
          contextParts.push(`Current item ID: ${input.context.itemId}`);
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
        if (contextParts.length > 0) {
          userContent += `\n\n[Context: ${contextParts.join("; ")}]`;
        }
      }

      messages.push({ role: "user", content: userContent });

      await MemoryManager.addHistoryEntry(soulId, "user", input.message);

      const tools = SkillManager.toAITools();

      this.updateState({
        status: "thinking",
        currentIteration: 0,
      });

      let fullContent = "";
      let currentToolCalls: Map<number, any> = new Map();
      const actions: AgentAction[] = [];

      try {
        const stream = provider.streamExecute!({
          messages,
          tools: tools.length > 0 ? tools : undefined,
          temperature: undefined,
          maxTokens: undefined,
        });

        for await (const chunk of stream) {
          if (token.aborted) {
            break;
          }

          if (callbacks?.onChunk) {
            callbacks.onChunk(chunk);
          }

          yield chunk;

          switch (chunk.type) {
            case "content":
              if (chunk.content) {
                fullContent += chunk.content;
              }
              break;

            case "tool_call":
              if (chunk.toolCall) {
                const { index, id, name, arguments: args } = chunk.toolCall;

                if (!currentToolCalls.has(index!)) {
                  currentToolCalls.set(index!, {
                    id: id || "",
                    name: name || "",
                    arguments: args || "",
                  });
                } else {
                  const existing = currentToolCalls.get(index!)!;
                  if (id) existing.id = id;
                  if (name) existing.name = name;
                  if (args) existing.arguments += args;
                }
              }
              break;

            case "done":
              if (currentToolCalls.size > 0) {
                for (const [index, toolCall] of currentToolCalls) {
                  const progressId = progressTracker.start({
                    type: "tool",
                    name: toolCall.name,
                    message: getString("agent-executing", { args: { name: toolCall.name } }),
                  });

                  try {
                    const result = await SkillManager.executeToolCall({
                      id: toolCall.id,
                      type: "function",
                      function: {
                        name: toolCall.name,
                        arguments: toolCall.arguments,
                      },
                    });

                    const parsedArgs = JSON.parse(toolCall.arguments);

                    progressTracker.complete(progressId, result.success ? getString("agent-complete") : undefined);

                    actions.push({
                      toolCallId: toolCall.id,
                      toolName: toolCall.name,
                      arguments: parsedArgs,
                      result: typeof result.data === "string" ? result.data : JSON.stringify(result.data),
                      success: result.success,
                    });
                  } catch (e: any) {
                    progressTracker.fail(progressId, String(e));

                    actions.push({
                      toolCallId: toolCall.id,
                      toolName: toolCall.name,
                      arguments: {},
                      result: `Error: ${e.message}`,
                      success: false,
                    });
                  }
                }

                currentToolCalls.clear();
              }
              break;

            case "error":
              const error = new Error(chunk.error || "Stream error");
              callbacks?.onError?.(error);
              throw error;
          }
        }

        await MemoryManager.addHistoryEntry(soulId, "assistant", fullContent);

        this.updateState({ status: "idle" });

        const output: AgentOutput = {
          content: fullContent,
          actions,
          iterations: 1,
          soulId,
          usage: undefined,
        };

        callbacks?.onComplete?.(output);
        return output;
      } catch (error: any) {
        this.updateState({
          status: "error",
          lastError: error.message || String(error),
        });

        const output: AgentOutput = {
          content: fullContent || `Error: ${error.message || "Unknown error"}`,
          actions,
          iterations: 1,
          soulId,
          usage: undefined,
        };

        callbacks?.onError?.(error);
        return output;
      } finally {
        this.cancelToken = null;
      }
    } finally {
      // Restore previous provider
      registry.setActiveProvider(previousProviderId);
    }
  }

  cancelStream(): void {
    if (this.cancelToken) {
      this.cancelToken.aborted = true;
    }
    // Also abort at the provider level
    const provider = AIProviderRegistry.getActive();
    provider?.abort?.();
  }

  /**
   * Execute using AI SDK maxSteps for automatic tool calling
   * This is a simplified version that uses Vercel AI SDK's built-in maxSteps
   */
  async executeWithMaxSteps(input: AgentInput): Promise<AgentOutput> {
    // === Feature-based provider selection ===
    const mode: AgentMode = input.mode || "agent"; // executeWithMaxSteps always agent mode
    const feature: AIFeature = "agent"; // This method is specifically for agent tasks
    const registry = AIProviderRegistry;
    const provider = registry.getProviderForFeature(feature);
    if (!provider) {
      return this.execute(input); // fallback
    }

    const previousProviderId = registry.getActiveId();
    registry.setActiveProvider(ConfigManager.getModelForFeature(feature));

    try {
      const soulId = input.soulId || SoulManager.getActiveSoulId();

      const messages = await ContextBuilder.buildMessages(soulId, undefined, { customInstructions: input.customInstructions });

      let userContent = input.message;

      if (input.context) {
        const contextParts: string[] = [];
        if (input.context.itemId) {
          contextParts.push(`Current item ID: ${input.context.itemId}`);
        }
        if (input.context.selectedText) {
          contextParts.push(`Selected text: "${input.context.selectedText}"`);
        }
        if (input.context.collectionId) {
          contextParts.push(`Current collection ID: ${input.context.collectionId}`);
        }
        if (contextParts.length > 0) {
          userContent += `\n\n[Context: ${contextParts.join("; ")}]`;
        }
      }

      messages.push({ role: "user", content: userContent });

      await MemoryManager.addHistoryEntry(soulId, "user", input.message);

      const tools = SkillManager.toAITools();

      this.updateState({
        status: "thinking",
        currentIteration: 0,
      });

      const actions: AgentAction[] = [];

      try {
        // Use generateText with maxSteps - AI SDK handles the loop
        const maxSteps = getPref("ai.maxIterations") || 100;

        const result = await RequestQueue.enqueue(() =>
          provider.execute({
            messages: [...messages],
            tools: tools.length > 0 ? tools : undefined,
            temperature: getPref("ai.temperature"),
            maxTokens: getPref("ai.maxTokens"),
            // Note: maxSteps is handled internally by AI SDK when available
            // For providers that support it, this enables automatic multi-step tool calling
          })
        );

        // Process tool calls from the result
        if (result.toolCalls && result.toolCalls.length > 0) {
          for (const toolCall of result.toolCalls) {
            const progressId = progressTracker.start({
              type: "tool",
              name: toolCall.function.name,
              message: getString("agent-executing", { args: { name: toolCall.function.name } }),
            });

            try {
              const skillResult = await SkillManager.executeToolCall(toolCall);

              progressTracker.complete(progressId);

              let parsedArgs;
              try {
                parsedArgs = JSON.parse(toolCall.function.arguments);
              } catch {
                parsedArgs = { raw: toolCall.function.arguments };
              }

              actions.push({
                toolCallId: toolCall.id,
                toolName: toolCall.function.name,
                arguments: parsedArgs,
                result: typeof skillResult.data === "string"
                  ? skillResult.data
                  : JSON.stringify(skillResult.data),
                success: skillResult.success,
              });
            } catch (e: any) {
              progressTracker.fail(progressId, String(e));

              actions.push({
                toolCallId: toolCall.id,
                toolName: toolCall.function.name,
                arguments: {},
                result: `Error: ${e.message || String(e)}`,
                success: false,
              });
            }
          }
        }

        // Store assistant response in memory
        await MemoryManager.addHistoryEntry(soulId, "assistant", result.content || "");

        this.updateState({ status: "idle" });

        return {
          content: result.content || "",
          actions,
          iterations: 1, // With maxSteps, iterations are handled internally
          soulId,
          usage: result.usage,
        };

      } catch (error: any) {
        this.updateState({
          status: "error",
          lastError: error.message || String(error),
        });

        return {
          content: `Error: ${error.message || "Unknown error occurred"}`,
          actions,
          iterations: 1,
          soulId,
          usage: undefined,
        };
      }
    } finally {
      // Restore previous provider
      registry.setActiveProvider(previousProviderId);
    }
  }

  private async executeInternal(input: AgentInput, onProgress?: () => void): Promise<AgentOutput> {
    const provider = AIProviderRegistry.getActive();
    if (!provider) {
      throw new Error("No AI provider configured");
    }

    const mode: AgentMode = input.mode || "chat";
    const feature: AIFeature = mode === "agent" ? "agent" : "chat";
    const modelId = ConfigManager.getModelForFeature(feature);
    const modelConfig = modelId ? ConfigManager.getModel(modelId) : null;
    const thinking = input.thinking ?? modelConfig?.thinkingEnabled ?? false;

    const soulId = input.soulId || SoulManager.getActiveSoulId();

    // Select model based on thinking mode (if enabled)
    let modelOverride: string | undefined;
    if (thinking && modelConfig?.thinkingModel) {
      modelOverride = modelConfig.thinkingModel;
    }

    // Select tools based on mode
    const tools = mode === "agent"
      ? SkillManager.toAITools()
      : SkillManager.toReadOnlyTools();

    // Build messages with mode-specific context
    const chatRounds = mode === "chat"
      ? ((getPrefDynamic("ai.chat.contextRounds") as number) || 5)
      : undefined;

    let messages = await ContextBuilder.buildMessages(
      soulId,
      input.conversationHistory,
      { maxRounds: chatRounds, mode, customInstructions: input.customInstructions },
    );

    let userContent = input.message;

    if (input.context) {
      const contextParts: string[] = [];
      if (input.context.itemId) {
        contextParts.push(`Current item ID: ${input.context.itemId}`);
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
      if (input.context.selectedItems?.length) {
        contextParts.push(`Selected item IDs: [${input.context.selectedItems.join(", ")}]`);
      }
      if (contextParts.length > 0) {
        userContent += `\n\n[Context: ${contextParts.join("; ")}]`;
      }
    }

    messages.push({ role: "user", content: userContent });

    await MemoryManager.addHistoryEntry(soulId, "user", input.message);

    // Both chat and agent mode use the same multi-step tool loop.
    // chat mode: 1 iteration (AI can return content + tool_calls in one response)
    // agent mode: full multi-step loop for complex tool-based tasks
    const maxIterations = input.maxIterations ?? (mode === "chat"
      ? 1
      : (getPref("ai.maxIterations") || 100));

    const actions: AgentAction[] = [];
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
    };

    try {
    let callsAvailable = maxIterations;
    while (callsAvailable > 0) {
      callsAvailable--;
      const currentIteration = maxIterations - callsAvailable;
      if (this.cancelToken?.aborted) break;
      this.updateState({ currentIteration });

      let response: AIResponse;

      try {
        if (this.cancelToken?.aborted) break;
        response = await RequestQueue.enqueue(() =>
          provider.execute({
            messages: [...messages],
            tools: tools.length > 0 ? tools : undefined,
            temperature: getPref("ai.temperature"),
            maxTokens: getPref("ai.maxTokens"),
            model: modelOverride,
          }),
        );
      } catch (e: any) {
        this.updateState({
          status: "error",
          lastError: e.message || String(e),
        });

        await MemoryManager.addHistoryEntry(
          soulId,
          "assistant",
          `[Error] ${e.message || String(e)}`,
        );

        return {
          content: `Error: ${e.message || "Unknown error occurred"}`,
          actions,
          iterations: currentIteration,
          soulId,
          usage: totalUsage,
        };
      }

      if (response.usage) {
        totalUsage.promptTokens += response.usage.promptTokens;
        totalUsage.completionTokens += response.usage.completionTokens;
        totalUsage.totalTokens += response.usage.totalTokens;
      }

      // AI responded successfully — reset idle timer
      onProgress?.();

      if (response.toolCalls && response.toolCalls.length > 0) {
        this.updateState({ status: "executing" });

        // Add assistant message with tool calls to conversation
        messages.push({
          role: "assistant",
          content: response.content || "",
          toolCalls: response.toolCalls,
        });

        for (const toolCall of response.toolCalls) {
          if (this.cancelToken?.aborted) break;

          const progressId = progressTracker.start({
            type: "tool",
            name: toolCall.function.name,
            message: `正在执行 ${toolCall.function.name}...`,
          });

          try {
            const result = await SkillManager.executeToolCall(toolCall);

            progressTracker.complete(progressId);
            onProgress?.();

            let parsedArgs;
            try {
              parsedArgs = JSON.parse(toolCall.function.arguments);
            } catch (e) {
              parsedArgs = { raw: toolCall.function.arguments };
            }

            actions.push({
              toolCallId: toolCall.id,
              toolName: toolCall.function.name,
              arguments: parsedArgs,
              result: typeof result.data === "string" ? result.data : JSON.stringify(result.data),
              success: result.success,
            });

            // Add tool result to conversation
            messages.push({
              role: "tool",
              content: result.success
                ? typeof result.data === "string"
                  ? result.data
                  : JSON.stringify(result.data)
                : `Error: ${result.error}`,
              toolCallId: toolCall.id,
              name: toolCall.function.name,
            });
          } catch (e: any) {
            progressTracker.fail(progressId, String(e));

            actions.push({
              toolCallId: toolCall.id,
              toolName: toolCall.function.name,
              arguments: {},
              result: `Error: ${e.message || String(e)}`,
              success: false,
            });

            messages.push({
              role: "tool",
              content: `Error: ${e.message || String(e)}`,
              toolCallId: toolCall.id,
              name: toolCall.function.name,
            });
          }
        }

        // Check cancel before expensive context management
        if (this.cancelToken?.aborted) break;

        // === Tongyi context management (only when enabled) ===
        if (input.enableContextCompression || input.enableForceAnswer) {
          const estimatedTokens = estimateTokens(messages);
          const contextLimit = 128000;

          // Tongyi WebResummer: compress at 90% context limit
          if (input.enableContextCompression && estimatedTokens >= contextLimit * 0.9 && callsAvailable > 1) {
            const summary = await this.summarizeConversation(input.message, messages.slice(1));
            if (summary) {
              messages = [
                messages[0], // keep system prompt
                {
                  role: "user" as const,
                  content: [
                    `Question: ${input.message}`,
                    "Below is a summary of the previous conversation. This summary condenses key information from earlier steps, so please consider it carefully. Assess whether the summary provides enough information to answer the question and use it as the basis for further reasoning and information gathering.",
                    `Summary: ${summary}`,
                  ].join("\n"),
                },
              ];
              onProgress?.();
              continue;
            }
          }

          // Tongyi force answer: at 95% context limit, force synthesis without tools
          if (this.cancelToken?.aborted) break;
          if (input.enableForceAnswer && estimatedTokens >= contextLimit * 0.95) {
            messages.push({
              role: "user" as const,
              content: "You have now reached the maximum context length you can handle. " +
                "You should stop making tool calls and, based on all the information above, " +
                "provide your final comprehensive answer. Do not call any more tools.",
            });

            const finalResponse = await provider.execute({
              messages,
              tools: undefined, // no tools — force synthesis
              temperature: getPref("ai.temperature"),
              maxTokens: getPref("ai.maxTokens"),
            });

            const finalContent = finalResponse.content || "";
            await MemoryManager.addHistoryEntry(soulId, "assistant", finalContent);
            this.updateState({ status: "idle" });

            return {
              content: finalContent,
              actions,
              iterations: currentIteration,
              soulId,
              usage: totalUsage,
            };
          }
        }

        // Notify iteration callback with last tool call info
        const lastAction = actions[actions.length - 1];
        input.onIteration?.(currentIteration, {
          status: "executing",
          ...(lastAction ? {
            lastTool: {
              name: lastAction.toolName,
              arguments: lastAction.arguments,
              success: lastAction.success,
              result: lastAction.result,
            },
          } : {}),
        });

        // Continue the loop to let the LLM process tool results
        continue;
      }

      // No tool calls - this is the final response
      input.onIteration?.(currentIteration, { status: "responding" });
      const finalContent = response.content || "";

      // Store assistant response in memory
      await MemoryManager.addHistoryEntry(soulId, "assistant", finalContent);

      this.updateState({ status: "idle" });

      return {
        content: finalContent,
        actions,
        iterations: currentIteration,
        soulId,
        usage: totalUsage,
      };
    }

    this.updateState({ status: "idle" });

    // Distinguish between cancelled and max iterations reached
    if (this.cancelToken?.aborted) {
      return {
        content: "",
        actions,
        iterations: maxIterations,
        soulId,
        cancelled: true,
        usage: totalUsage,
      };
    }

    const lastContent = messages[messages.length - 1]?.content || "";
    await MemoryManager.addHistoryEntry(
      soulId,
      "assistant",
      lastContent + "\n[Max iterations reached]",
    );

    return {
      content:
        lastContent +
        "\n\n" + getString("agent-max-iterations-reached"),
      actions,
      iterations: maxIterations,
      soulId,
      needsMore: true,
      usage: totalUsage,
    };
    } finally {
      agentSessionManager.setCurrentLeaderId(null);
    }
  }

  /**
   * Tongyi WebResummer: compress conversation history into structured summary.
   * Resets messages to [system, user_with_summary] so the agent can continue working.
   */
  private async summarizeConversation(question: string, history: AIMessage[]): Promise<string> {
    const provider = AIProviderRegistry.getActive();
    if (!provider) return "";

    const recentHistory = history.slice(-20);
    const historyStr = recentHistory
      .map(m => {
        if (m.role === "tool") return `[Tool: ${m.name}] ${(m.content || "").slice(0, 300)}`;
        return `${m.role}: ${(m.content || "").slice(0, 500)}`;
      })
      .join("\n");

    try {
      const { z } = await import("zod");
      const result = await provider.generateObject(
        { messages: [{ role: "user" as const, content: `Compress the following research conversation into a structured summary.\n\nQuestion: ${question}\n\nConversation:\n${historyStr}` }] },
        z.object({
          keyFindings: z.array(z.string()),
          sourcesVisited: z.array(z.string()),
          pendingQuestions: z.array(z.string()),
          summary: z.string(),
        }),
      );

      return [
        `Key Findings: ${result.object.keyFindings.join("; ")}`,
        `Sources: ${result.object.sourcesVisited.join("; ")}`,
        `Pending: ${result.object.pendingQuestions.join("; ")}`,
        `Summary: ${result.object.summary}`,
      ].join("\n");
    } catch {
      return "";
    }
  }
}

/**
 * Estimate token count for messages (conservative: 1 token ≈ 3 chars).
 * Cannot use tiktoken in Zotero plugin environment.
 */
function estimateTokens(messages: AIMessage[]): number {
  let totalChars = 0;
  for (const m of messages) {
    totalChars += (m.content || "").length;
    if (m.toolCalls) {
      for (const tc of m.toolCalls) {
        totalChars += (tc.function?.arguments || "").length;
      }
    }
  }
  return Math.ceil(totalChars / 3);
}

export default new AgentEngine();
export { AgentEngine };
