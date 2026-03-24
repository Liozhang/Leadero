import type {
  AgentInput,
  AgentOutput,
  AgentAction,
  AgentState,
} from "../../types/agent";
import type { AIMessage, AIResponse } from "../../types/ai";
import AIProviderRegistry from "../ai/AIProviderRegistry";
import RequestQueue from "../ai/RequestQueue";
import ContextBuilder from "./ContextBuilder";
import SkillManager from "../skill/SkillManager";
import SoulManager from "../soul/SoulManager";
import MemoryManager from "../memory/MemoryManager";
import { getPref } from "../../utils/prefs";
import { log, logError } from "../../utils/logger";

class AgentEngine {
  private state: AgentState = {
    status: "idle",
    currentIteration: 0,
  };

  private onStateChange?: (state: AgentState) => void;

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

  /**
   * Wrap a promise with timeout
   */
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

  /**
   * Execute a user message through the ReAct loop.
   */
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
   * Internal execute implementation without timeout wrapper.
   */
  private async executeInternal(input: AgentInput): Promise<AgentOutput> {
    const provider = AIProviderRegistry.getActive();
    if (!provider) {
      throw new Error("No AI provider configured");
    }

    const soulId = input.soulId || SoulManager.getActiveSoulId();
    const maxIterations = getPref("ai.maxIterations") || 10;

    // Build context
    const messages = await ContextBuilder.buildMessages(soulId);

    // Add user message
    let userContent = input.message;

    // Add context info if available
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

    // Store user message in memory
    await MemoryManager.addHistoryEntry(soulId, "user", input.message);

    // Get tools
    const tools = SkillManager.toAITools();

    // ReAct loop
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
      log(`Agent iteration ${i + 1}/${maxIterations}`);

      let response: AIResponse;

      try {
        response = await RequestQueue.enqueue(() =>
          provider.execute({
            messages: [...messages],
            tools: tools.length > 0 ? tools : undefined,
            temperature: getPref("ai.temperature"),
            maxTokens: getPref("ai.maxTokens"),
          }),
        );
      } catch (e: any) {
        logError(`Agent iteration ${i + 1} failed:`, e);
        this.updateState({
          status: "error",
          lastError: e.message || String(e),
        });

        // Store error in memory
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

      // Accumulate usage
      if (response.usage) {
        totalUsage.promptTokens += response.usage.promptTokens;
        totalUsage.completionTokens += response.usage.completionTokens;
        totalUsage.totalTokens += response.usage.totalTokens;
      }

      // Check for tool calls
      if (response.toolCalls && response.toolCalls.length > 0) {
        this.updateState({ status: "executing" });

        // Add assistant message with tool calls to conversation
        messages.push({
          role: "assistant",
          content: response.content || "",
          toolCalls: response.toolCalls,
        });

        // Execute each tool call
        for (const toolCall of response.toolCalls) {
          log(`Executing tool: ${toolCall.function.name}`);

          const result = await SkillManager.executeToolCall(toolCall);

          let parsedArgs;
          try {
            parsedArgs = JSON.parse(toolCall.function.arguments);
          } catch (e) {
            logError("Failed to parse tool arguments:", e);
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

    // Max iterations reached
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

export default new AgentEngine();
