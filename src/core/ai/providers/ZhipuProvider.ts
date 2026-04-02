import type {
  IAIProvider,
  AIRequest,
  AIResponse,
  AIModel,
  AIMessage,
  AIToolCall,
  AIStreamChunk,
} from "../../../types/ai";
import { StreamChunkType } from "../../../types/ai";

import { getPref } from "../../../utils/prefs";
import { createSSEStream } from "../SSEStreamHelper";

export class ZhipuProvider implements IAIProvider {
  readonly id = "zhipu";
  readonly name = "Zhipu (GLM)";
  readonly supportedModels: AIModel[] = [
    {
      id: "glm-4",
      name: "GLM-4",
      maxContextTokens: 128000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: "glm-4-plus",
      name: "GLM-4 Plus",
      maxContextTokens: 128000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: "glm-4-flash",
      name: "GLM-4 Flash",
      maxContextTokens: 128000,
      supportsToolCalling: false,
      supportsStreaming: true,
    },
  ];

  configured = false;
  private apiKey = "";
  private baseUrl = "https://open.bigmodel.cn/api/paas/v4";
  private model = "glm-4";

  configure(config: Record<string, string>): void {
    this.apiKey = config.apiKey || getPref("ai.zhipu.apiKey");
    this.baseUrl = config.baseUrl || getPref("ai.zhipu.baseUrl");
    this.model = config.model || getPref("ai.zhipu.model");
    this.configured = !!this.apiKey;
  }

  async execute(request: AIRequest): Promise<AIResponse> {
    if (!this.apiKey) {
      throw new Error("Zhipu API key not configured");
    }

    // Zhipu uses OpenAI-compatible API format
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
      yield { type: StreamChunkType.ERROR, error: "Zhipu API key not configured" };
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
      toolCalling: this.model !== "glm-4-flash",
      streaming: true,
      vision: false,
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

  abort(): void {
    if (this.abortStream) {
      this.abortStream();
      this.abortStream = null;
    }
  }
}
