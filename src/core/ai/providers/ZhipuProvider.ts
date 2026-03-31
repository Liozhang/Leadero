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
import { log, logError } from "../../../utils/logger";
import { getPref } from "../../../utils/prefs";

export class ZhipuProvider implements IAIProvider {
  readonly id = "zhipu";
  readonly name = "Zhipu (GLM)";
  private currentXhr: XMLHttpRequest | null = null;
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

  private apiKey = "";
  private baseUrl = "https://open.bigmodel.cn/api/paas/v4";
  private model = "glm-4";

  configure(config: Record<string, string>): void {
    this.apiKey = config.apiKey || getPref("ai.zhipu.apiKey");
    this.baseUrl = config.baseUrl || getPref("ai.zhipu.baseUrl");
    this.model = config.model || getPref("ai.zhipu.model");
  }

  async execute(request: AIRequest): Promise<AIResponse> {
    if (!this.apiKey) {
      throw new Error("Zhipu API key not configured");
    }

    // Zhipu uses OpenAI-compatible API format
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

  /**
   * Execute request with streaming response
   */
  async *streamExecute(request: AIRequest): AsyncIterable<AIStreamChunk> {
    if (!this.apiKey) {
      yield { type: StreamChunkType.ERROR, error: "Zhipu API key not configured" };
      return;
    }

    const body: any = {
      model: this.model,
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
      const stream = this.makeStreamingRequest(
        "POST",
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

      for await (const chunk of stream) {
        yield chunk;
        if (chunk.type === StreamChunkType.DONE) {
          break;
        }
      }
    } catch (error: any) {
      logError("Zhipu streaming error:", error);
      yield { type: StreamChunkType.ERROR, error: error.message || "Streaming failed" };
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

  /**
   * Make streaming HTTP request using XMLHttpRequest
   */
  private async *makeStreamingRequest(
    method: string,
    url: string,
    options: {
      headers?: Record<string, string>;
      body?: string;
      timeout?: number;
    }
  ): AsyncIterable<AIStreamChunk> {
    const timeout = options.timeout || 60000;
    const chunkQueue: AIStreamChunk[] = [];
    let resolveWait: (() => void) | null = null;
    let isDone = false;
    let error: Error | null = null;

    const waitForChunk = (): Promise<void> => {
      return new Promise((resolve) => {
        resolveWait = resolve;
      });
    };

    const xhr = new XMLHttpRequest();
    this.currentXhr = xhr;
    xhr.open(method, url, true);

    if (options.headers) {
      for (const [key, value] of Object.entries(options.headers)) {
        xhr.setRequestHeader(key, value);
      }
    }
    xhr.timeout = timeout;

    let buffer = "";

    xhr.onprogress = () => {
      const responseText = xhr.responseText;
      const newData = responseText.slice(buffer.length);
      buffer = responseText;

      const lines = newData.split("\n");
      let inData = false;
      let currentJson = "";

      for (const line of lines) {
        if (line.startsWith("data: ")) {
          const data = line.slice(6).trim();
          if (data === "[DONE]") {
            chunkQueue.push({ type: StreamChunkType.DONE });
            inData = false;
            if (resolveWait) resolveWait();
            continue;
          }
          currentJson = data;
          inData = true;
        } else if (line.trim() === "" && inData && currentJson) {
          try {
            const parsed = JSON.parse(currentJson);
            const choice = parsed.choices?.[0];
            const delta = choice?.delta;
            const finishReason = choice?.finish_reason;

            if (finishReason === "stop") {
              chunkQueue.push({ type: StreamChunkType.DONE });
            } else if (delta) {
              if (delta.content) {
                chunkQueue.push({ type: StreamChunkType.CONTENT, content: delta.content });
              }
              if (delta.tool_calls) {
                for (const toolCall of delta.tool_calls) {
                  chunkQueue.push({
                    type: StreamChunkType.TOOL_CALL,
                    toolCall: {
                      index: toolCall.index,
                      id: toolCall.id,
                      name: toolCall.function?.name,
                      arguments: toolCall.function?.arguments,
                    },
                  });
                }
              }
            }
          } catch (e) {
            // Ignore parse errors for incomplete chunks
          }
          if (resolveWait) resolveWait();
          currentJson = "";
          inData = false;
        }
      }
    };

    xhr.onloadend = () => {
      isDone = true;
      if (resolveWait) resolveWait();
    };

    xhr.onerror = () => {
      error = new Error("Network error");
      isDone = true;
      if (resolveWait) resolveWait();
    };

    xhr.ontimeout = () => {
      error = new Error(`${this.name} request timeout after ${timeout}ms`);
      isDone = true;
      if (resolveWait) resolveWait();
    };

    xhr.send(options.body || null);

    try {
      while (!isDone || chunkQueue.length > 0) {
        if (chunkQueue.length === 0) {
          if (isDone) break;
          await waitForChunk();
          continue;
        }

        const chunk = chunkQueue.shift()!;
        yield chunk;

        if (chunk.type === StreamChunkType.DONE || chunk.type === StreamChunkType.ERROR) {
          break;
        }
      }

      if (error) {
        yield { type: StreamChunkType.ERROR, error: error.message };
      }
    } catch (e: any) {
      yield { type: StreamChunkType.ERROR, error: e.message || "Streaming error" };
    } finally {
      this.currentXhr = null;
    }
  }

  abort(): void {
    if (this.currentXhr) {
      this.currentXhr.abort();
      this.currentXhr = null;
    }
  }
}
