import type {
  AgentInput,
  AgentOutput,
  AgentAction,
  AgentState,
  AgentMode,
} from "../../types/agent";
import type { AIMessage, AIResponse, AIStreamChunk, StreamChunkType } from "../../types/ai";
import AIProviderRegistry from "../ai/AIProviderRegistry";
import RequestQueue from "../ai/RequestQueue";
import ContextBuilder from "./ContextBuilder";
import SkillManager from "../skill/SkillManager";
import SoulManager from "../soul/SoulManager";
import MemoryManager from "../memory/MemoryManager";
import { getPref } from "../../utils/prefs";

import progressTracker from "../progress/ProgressTracker";
import appStateManager from "../state/AppStateManager";

class AgentEngine {
  private state: AgentState = {
    status: "idle",
    currentIteration: 0,
  };

  private onStateChange?: (state: AgentState) => void;
  private cancelToken: { aborted: boolean } | null = null;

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

  private async withTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
    errorMessage: string = "Operation timeout",
  ): Promise<T> {
    const timeout = new Promise<never>((_, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(errorMessage));
      }, timeoutMs);
      // Don't keep timer reference in memory after timeout
      timer.unref?.();
    });

    return Promise.race([promise, timeout]);
  }

  async execute(input: AgentInput): Promise<AgentOutput> {
    // Get timeout preference (default 5 minutes)
    const timeoutMs = (getPref("advanced.timeout") as number) || 300000;

    return this.withTimeout(
      this.executeInternal(input),
      timeoutMs,
      `Agent execution timeout after ${timeoutMs}ms`,
    );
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

    const provider = AIProviderRegistry.getActive();
    if (!provider) {
      const error = new Error("No AI provider configured");
      callbacks?.onError?.(error);
      yield { type: "error" as StreamChunkType.ERROR, error: error.message };
      throw error;
    }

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
        temperature: getPref("ai.temperature"),
        maxTokens: getPref("ai.maxTokens"),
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
                  message: `正在执行 ${toolCall.name}...`,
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

                  progressTracker.complete(progressId, result.success ? "完成" : undefined);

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

              // Clear tool calls for next iteration
              currentToolCalls.clear();
            }
            break;

          case "error":
            const error = new Error(chunk.error || "Stream error");
            callbacks?.onError?.(error);
            throw error;
        }
      }

      // Store assistant response in memory
      await MemoryManager.addHistoryEntry(soulId, "assistant", fullContent);

      this.updateState({ status: "idle" });

      const output: AgentOutput = {
        content: fullContent,
        actions,
        iterations: 1,
        soulId,
        usage: undefined, // Usage not available in streaming mode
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
    const provider = AIProviderRegistry.getActive();
    if (!provider) {
      return this.execute(input);
    }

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
      const maxSteps = getPref("ai.maxIterations") || 10;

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
            message: `正在执行 ${toolCall.function.name}...`,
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
  }

  private async executeInternal(input: AgentInput): Promise<AgentOutput> {
    const provider = AIProviderRegistry.getActive();
    if (!provider) {
      throw new Error("No AI provider configured");
    }

    const mode: AgentMode = input.mode || "chat";
    const thinking = input.thinking ?? (getPref("ai.thinking.enabled") as boolean);
    const providerId = getPref("ai.provider") as string;
    const maxContext = (getPref("ai.model.maxContext") as number) || 128000;
    const compactThreshold = ((getPref("ai.compact.threshold") as number) || 90) / 100;

    const soulId = input.soulId || SoulManager.getActiveSoulId();

    // Select model based on mode/thinking
    let modelOverride: string | undefined;
    if (mode === "agent") {
      modelOverride = (getPref(`ai.${providerId}.modelAgent` as any) as string) || undefined;
    } else if (thinking) {
      modelOverride = (getPref("ai.thinking.model") as string) || undefined;
    }

    // Select tools based on mode
    const tools = mode === "agent"
      ? SkillManager.toAITools()
      : SkillManager.toReadOnlyTools();

    // Build messages with mode-specific context
    const chatRounds = mode === "chat"
      ? ((getPref("ai.chat.contextRounds") as number) || 5)
      : undefined;

    const messages = await ContextBuilder.buildMessages(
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
      if (contextParts.length > 0) {
        userContent += `\n\n[Context: ${contextParts.join("; ")}]`;
      }
    }

    messages.push({ role: "user", content: userContent });

    await MemoryManager.addHistoryEntry(soulId, "user", input.message);

    // chat mode: 1 iteration (AI can return content + tool_calls in one response)
    // agent mode: full multi-step loop
    const maxIterations = mode === "chat"
      ? 1
      : (getPref("ai.maxIterations") || 10);

    const actions: AgentAction[] = [];
    this.updateState({
      status: "thinking",
      currentIteration: 0,
    });

    let totalUsage = {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    };

    for (let i = 0; i < maxIterations; i++) {
      this.updateState({ currentIteration: i + 1 });

      // Auto-compact context when approaching token limit (agent mode only)
      if (mode === "agent") {
        const estimatedTokens = estimateTokens(messages);
        if (estimatedTokens > maxContext * compactThreshold) {
          const systemMessages = messages.filter((m) => m.role === "system");
          const nonSystem = messages.filter((m) => m.role !== "system");
          const targetTokens = maxContext * 0.7;

          const kept: AIMessage[] = [];
          let keptTokens = systemMessages.reduce(
            (sum, m) => sum + Math.ceil((m.content || "").length / 3), 0,
          );

          for (let j = nonSystem.length - 1; j >= 0 && keptTokens < targetTokens; j--) {
            kept.unshift(nonSystem[j]);
            keptTokens += Math.ceil((nonSystem[j].content || "").length / 3);
          }

          if (nonSystem.length > kept.length) {
            kept.unshift({
              role: "system",
              content: "[Earlier conversation was summarized to fit context. Some details may be omitted.]",
            });
          }

          messages.length = 0;
          messages.push(...systemMessages, ...kept);
        }
      }

      let response: AIResponse;

      try {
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
          iterations: i + 1,
          soulId,
          usage: totalUsage,
        };
      }

      if (response.usage) {
        totalUsage.promptTokens += response.usage.promptTokens;
        totalUsage.completionTokens += response.usage.completionTokens;
        totalUsage.totalTokens += response.usage.totalTokens;
      }

      if (response.toolCalls && response.toolCalls.length > 0) {
        this.updateState({ status: "executing" });

        // Add assistant message with tool calls to conversation
        messages.push({
          role: "assistant",
          content: response.content || "",
          toolCalls: response.toolCalls,
        });

        for (const toolCall of response.toolCalls) {

          const progressId = progressTracker.start({
            type: "tool",
            name: toolCall.function.name,
            message: `正在执行 ${toolCall.function.name}...`,
          });

          try {
            const result = await SkillManager.executeToolCall(toolCall);

            progressTracker.complete(progressId);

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

        // Continue the loop to let the LLM process tool results
        continue;
      }

      // No tool calls - this is the final response
      const finalContent = response.content || "";

      // Store assistant response in memory
      await MemoryManager.addHistoryEntry(soulId, "assistant", finalContent);

      this.updateState({ status: "idle" });

      return {
        content: finalContent,
        actions,
        iterations: i + 1,
        soulId,
        usage: totalUsage,
      };
    }

    this.updateState({ status: "idle" });
    const lastContent = messages[messages.length - 1]?.content || "";
    await MemoryManager.addHistoryEntry(
      soulId,
      "assistant",
      lastContent + "\n[Max iterations reached]",
    );

    return {
      content:
        lastContent +
        "\n\n*[Reached maximum iteration limit. Some tasks may be incomplete.]*",
      actions,
      iterations: maxIterations,
      soulId,
      usage: totalUsage,
    };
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
