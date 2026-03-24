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

export class ClaudeProvider implements IAIProvider {
  readonly id = "claude";
  readonly name = "Claude (Anthropic)";
  readonly supportedModels: AIModel[] = [
    {
      id: "claude-sonnet-4-20250514",
      name: "Claude Sonnet 4",
      maxContextTokens: 200000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: "claude-opus-4-20250514",
      name: "Claude Opus 4",
      maxContextTokens: 200000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: "claude-haiku-4-5-20251001",
      name: "Claude Haiku 4.5",
      maxContextTokens: 200000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
  ];

  private apiKey = "";
  private baseUrl = "https://api.anthropic.com";
  private model = "claude-sonnet-4-20250514";

  configure(config: Record<string, string>): void {
    this.apiKey = config.apiKey || getPref("ai.claude.apiKey");
    this.baseUrl = config.baseUrl || getPref("ai.claude.baseUrl");
    this.model = config.model || getPref("ai.claude.model");
  }

  async execute(request: AIRequest): Promise<AIResponse> {
    if (!this.apiKey) {
      throw new Error("Claude API key not configured");
    }

    // Claude uses a different API format: system is separate from messages
    let systemPrompt = "";
    const claudeMessages: any[] = [];

    for (const msg of request.messages) {
      if (msg.role === "system") {
        systemPrompt += (systemPrompt ? "\n" : "") + msg.content;
      } else if (msg.role === "tool") {
        // Claude uses "user" role with tool_result content block
        claudeMessages.push({
          role: "user",
          content: [
            {
              type: "tool_result",
              tool_use_id: msg.toolCallId,
              content: msg.content,
            },
          ],
        });
      } else if (msg.role === "assistant" && msg.toolCalls?.length) {
        const content: any[] = [];
        if (msg.content) {
          content.push({ type: "text", text: msg.content });
        }
        for (const tc of msg.toolCalls) {
          content.push({
            type: "tool_use",
            id: tc.id,
            name: tc.function.name,
            input: JSON.parse(tc.function.arguments),
          });
        }
        claudeMessages.push({ role: "assistant", content });
      } else {
        claudeMessages.push({ role: msg.role, content: msg.content });
      }
    }

    const body: any = {
      model: this.model,
      messages: claudeMessages,
      max_tokens: request.maxTokens ?? getPref("ai.maxTokens"),
    };

    if (systemPrompt) {
      body.system = systemPrompt;
    }

    if (request.temperature !== undefined) {
      body.temperature = request.temperature;
    }

    if (request.tools?.length) {
      body.tools = request.tools.map((t) => ({
        name: t.function.name,
        description: t.function.description,
        input_schema: t.function.parameters,
      }));
    }

    const response = await Zotero.HTTP.request(
      "POST",
      `${this.baseUrl}/v1/messages`,
      {
        headers: {
          "Content-Type": "application/json",
          "x-api-key": this.apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify(body),
        responseType: "json",
        timeout: getPref("advanced.timeout"),
      },
    );

    const data = response.response as any;
    const content = data.content || [];

    let textContent = "";
    const toolCalls: AIToolCall[] = [];

    for (const block of content) {
      if (block.type === "text") {
        textContent += block.text;
      } else if (block.type === "tool_use") {
        toolCalls.push({
          id: block.id,
          type: "function",
          function: {
            name: block.name,
            arguments: JSON.stringify(block.input),
          },
        });
      }
    }

    return {
      content: textContent,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      usage: data.usage
        ? {
            promptTokens: data.usage.input_tokens,
            completionTokens: data.usage.output_tokens,
            totalTokens:
              data.usage.input_tokens + data.usage.output_tokens,
          }
        : undefined,
      finishReason: data.stop_reason,
    };
  }

  getCapabilities() {
    return {
      toolCalling: true,
      streaming: true,
      vision: true,
    };
  }
}
