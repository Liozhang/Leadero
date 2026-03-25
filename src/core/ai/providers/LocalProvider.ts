import type {
  IAIProvider,
  AIRequest,
  AIResponse,
  AIModel,
  AIMessage,
  AIToolCall,
} from "../../../types/ai";
import { log, logError } from "../../../utils/logger";
import { getPref } from "../../../utils/prefs";

export class LocalProvider implements IAIProvider {
  readonly id = "local";
  readonly name = "Local (Ollama/LM Studio)";
  readonly supportedModels: AIModel[] = [
    {
      id: "llama3",
      name: "Llama 3",
      maxContextTokens: 8192,
      supportsToolCalling: false,
      supportsStreaming: false,
    },
    {
      id: "mistral",
      name: "Mistral",
      maxContextTokens: 8192,
      supportsToolCalling: false,
      supportsStreaming: false,
    },
    {
      id: "qwen2",
      name: "Qwen 2",
      maxContextTokens: 8192,
      supportsToolCalling: false,
      supportsStreaming: false,
    },
  ];

  private baseUrl = "http://localhost:11434";
  private model = "llama3";

  configure(config: Record<string, string>): void {
    this.baseUrl = config.baseUrl || getPref("ai.local.baseUrl");
    this.model = config.model || getPref("ai.local.model");
  }

  async execute(request: AIRequest): Promise<AIResponse> {
    const body: any = {
      model: this.model,
      messages: this.convertMessages(request.messages),
      stream: false,
    };

    if (request.temperature !== undefined) {
      body.options = { temperature: request.temperature };
    }

    // For local models without tool calling support, inject tool descriptions into system prompt
    let systemContent = "";
    const nonSystemMessages: AIMessage[] = [];

    for (const msg of request.messages) {
      if (msg.role === "system") {
        systemContent = msg.content;
      } else {
        nonSystemMessages.push(msg);
      }
    }

    if (request.tools?.length) {
      const toolDescriptions = request.tools
        .map(
          (t) =>
            `## ${t.function.name}\n${t.function.description}\nParameters: ${JSON.stringify(t.function.parameters)}`,
        )
        .join("\n\n");
      systemContent += `\n\nYou have the following tools available. To use a tool, respond with a JSON object: {"tool": "name", "arguments": {...}}.\n\n${toolDescriptions}`;
    }

    if (systemContent) {
      body.messages = [
        { role: "system", content: systemContent },
        ...this.convertMessages(nonSystemMessages),
      ];
    }

    try {
      const response = await Zotero.HTTP.request(
        "POST",
        `${this.baseUrl}/api/chat`,
        {
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          responseType: "json",
          timeout: getPref("advanced.timeout"),
        },
      );

      // Check for HTTP errors
      if (response.status >= 400) {
        const errorBody = response.response as any;
        let errorMessage = 'Unknown error';
        if (typeof errorBody === 'string') {
          try { errorMessage = JSON.parse(errorBody)?.error?.message || errorBody; } catch { errorMessage = errorBody; }
        } else {
          errorMessage = errorBody?.error?.message || errorBody?.message || JSON.stringify(errorBody);
        }
        if (response.status === 401) {
          throw new Error(`${this.name} authentication failed: ${errorMessage}`);
        } else if (response.status === 429) {
          throw new Error(`${this.name} rate limit exceeded: ${errorMessage}`);
        } else if (response.status >= 500) {
          throw new Error(`${this.name} server error (${response.status}): ${errorMessage}`);
        }
        throw new Error(`${this.name} error (${response.status}): ${errorMessage}`);
      }

      const data = response.response as any;
      const content = data.message?.content || data.response || "";

      // Parse prompt-based tool calls from response
      const toolCalls = this.parsePromptToolCalls(content, request.tools);

      return {
        content: toolCalls ? "" : content,
        toolCalls: toolCalls || undefined,
        usage: data.prompt_eval_count
          ? {
              promptTokens: data.prompt_eval_count,
              completionTokens: data.eval_count || 0,
              totalTokens:
                data.prompt_eval_count + (data.eval_count || 0),
            }
          : undefined,
        finishReason: data.done ? "stop" : "length",
      };
    } catch (e) {
      logError(`Local model request failed: ${e}`);
      throw new Error(
        `Failed to connect to local model at ${this.baseUrl}. Is Ollama/LM Studio running?`,
      );
    }
  }

  getCapabilities() {
    return {
      toolCalling: false,
      streaming: false,
      vision: false,
    };
  }

  private convertMessages(messages: AIMessage[]): any[] {
    return messages
      .filter((m) => m.role !== "tool")
      .map((msg) => ({
        role: msg.role,
        content: msg.content,
      }));
  }

  private parsePromptToolCalls(
    content: string,
    tools?: any[],
  ): AIToolCall[] | null {
    if (!tools?.length) return null;

    try {
      // Try to parse JSON tool call from content
      const jsonMatch = content.match(/\{[\s\S]*"tool"[\s\S]*\}/);
      if (!jsonMatch) return null;

      const parsed = JSON.parse(jsonMatch[0]);
      if (!parsed.tool || !parsed.arguments) return null;

      return [
        {
          id: `local_${Date.now()}`,
          type: "function",
          function: {
            name: parsed.tool,
            arguments: JSON.stringify(parsed.arguments),
          },
        },
      ];
    } catch {
      return null;
    }
  }
}
