import type {
  IAIProvider,
  AIRequest,
  AIResponse,
  AIModel,
  AIMessage,
  AIToolCall,
  AITool,
} from "../../../types/ai";
import { log, logError } from "../../../utils/logger";
import { getPref } from "../../../utils/prefs";

export class OpenAIProvider implements IAIProvider {
  readonly id = "openai";
  readonly name = "OpenAI";
  readonly supportedModels: AIModel[] = [
    {
      id: "gpt-4o",
      name: "GPT-4o",
      maxContextTokens: 128000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: "gpt-4o-mini",
      name: "GPT-4o Mini",
      maxContextTokens: 128000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: "gpt-4-turbo",
      name: "GPT-4 Turbo",
      maxContextTokens: 128000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
  ];

  private apiKey = "";
  private baseUrl = "https://api.openai.com/v1";
  private model = "gpt-4o";

  configure(config: Record<string, string>): void {
    this.apiKey = config.apiKey || getPref("ai.openai.apiKey");
    this.baseUrl = config.baseUrl || getPref("ai.openai.baseUrl");
    this.model = config.model || getPref("ai.openai.model");
  }

  async execute(request: AIRequest): Promise<AIResponse> {
    if (!this.apiKey) {
      throw new Error("OpenAI API key not configured");
    }

    const body: any = {
      model: this.model,
      messages: this.convertMessages(request.messages),
      temperature: request.temperature ?? getPref("ai.temperature"),
      max_tokens: request.maxTokens ?? getPref("ai.maxTokens"),
    };

    if (request.tools?.length) {
      body.tools = request.tools.map((t) => ({
        type: "function",
        function: t.function,
      }));
    }

    const response = await Zotero.HTTP.request(
      "POST",
      `${this.baseUrl}/chat/completions`,
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        responseType: "json",
        timeout: getPref("advanced.timeout"),
      },
    );

    const data = response.response as any;
    const choice = data.choices?.[0];
    const message = choice?.message;

    return {
      content: message?.content || "",
      toolCalls: message?.tool_calls?.map(
        (tc: any): AIToolCall => ({
          id: tc.id,
          type: "function",
          function: {
            name: tc.function.name,
            arguments: tc.function.arguments,
          },
        }),
      ),
      usage: data.usage
        ? {
            promptTokens: data.usage.prompt_tokens,
            completionTokens: data.usage.completion_tokens,
            totalTokens: data.usage.total_tokens,
          }
        : undefined,
      finishReason: choice?.finish_reason,
    };
  }

  getCapabilities() {
    return {
      toolCalling: true,
      streaming: true,
      vision: true,
    };
  }

  private convertMessages(messages: AIMessage[]): any[] {
    return messages.map((msg) => {
      const converted: any = { role: msg.role, content: msg.content };
      if (msg.toolCalls) {
        converted.tool_calls = msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: "function",
          function: tc.function,
        }));
      }
      if (msg.toolCallId) {
        converted.tool_call_id = msg.toolCallId;
      }
      return converted;
    });
  }
}
