import type {
  IAIProvider,
  AIRequest,
  AIResponse,
  AIModel,
  AIMessage,
  AIToolCall,
  AITool,
  AIStreamChunk,
} from "../../../types/ai";
import { StreamChunkType } from "../../../types/ai";

import { getPref } from "../../../utils/prefs";
import { createSSEStream } from "../SSEStreamHelper";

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

  configured = false;
  private apiKey = "";
  private baseUrl = "https://api.openai.com/v1";
  private model = "gpt-4o";

  configure(config: Record<string, string>): void {
    this.apiKey = config.apiKey ?? getPref("ai.openai.apiKey");
    this.baseUrl = config.baseUrl ?? getPref("ai.openai.baseUrl");
    this.model = config.model ?? getPref("ai.openai.model");
    this.configured = !!this.apiKey;
  }

  async execute(request: AIRequest): Promise<AIResponse> {
    if (!this.apiKey || this.apiKey.trim() === '') {
      throw new Error("API key not configured");
    }
    if (!this.apiKey.startsWith('sk-')) {
      throw new Error('Invalid API key format');
    }

    const body: any = {
      model: request.model || this.model,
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

  private abortStream: (() => void) | null = null;

  async *streamExecute(request: AIRequest): AsyncIterable<AIStreamChunk> {
    if (!this.apiKey) {
      yield { type: StreamChunkType.ERROR, error: "OpenAI API key not configured" };
      return;
    }

    const body: any = {
      model: request.model || this.model,
      messages: this.convertMessages(request.messages),
      temperature: request.temperature ?? getPref("ai.temperature"),
      max_tokens: request.maxTokens ?? getPref("ai.maxTokens"),
      stream: true,
    };

    if (request.tools?.length) {
      body.tools = request.tools.map((t) => ({
        type: "function",
        function: t.function,
      }));
    }

    try {
      const { stream, abort } = createSSEStream(
        `${this.baseUrl}/chat/completions`,
        {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify(body),
          timeout: getPref("advanced.timeout"),
        }
      );
      this.abortStream = abort;

      for await (const chunk of stream) {
        yield chunk;
        if (chunk.type === StreamChunkType.DONE || chunk.type === StreamChunkType.ERROR) {
          break;
        }
      }
    } catch (error: any) {
      yield { type: StreamChunkType.ERROR, error: error.message || "Streaming failed" };
    } finally {
      this.abortStream = null;
    }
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
      // Handle multimodal content (text + images)
      if (msg.images && msg.images.length > 0 && (msg.role === "user" || msg.role === "system")) {
        const content: any[] = [{ type: "text", text: msg.content }];
        for (const img of msg.images) {
          content.push({ type: "image_url", image_url: { url: img.dataUrl } });
        }
        const converted: any = { role: msg.role, content };
        if (msg.toolCalls) {
          converted.tool_calls = msg.toolCalls.map((tc) => ({
            id: tc.id, type: "function", function: tc.function,
          }));
        }
        if (msg.toolCallId) converted.tool_call_id = msg.toolCallId;
        return converted;
      }

      const converted: any = { role: msg.role, content: msg.content };
      if (msg.toolCalls) {
        converted.tool_calls = msg.toolCalls.map((tc) => ({
          id: tc.id, type: "function", function: tc.function,
        }));
      }
      if (msg.toolCallId) converted.tool_call_id = msg.toolCallId;
      return converted;
    });
  }

  abort(): void {
    if (this.abortStream) {
      this.abortStream();
      this.abortStream = null;
    }
  }
}
