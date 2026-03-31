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

export class ClaudeProvider implements IAIProvider {
  readonly id = "claude";
  readonly name = "Claude (Anthropic)";
  private currentXhr: XMLHttpRequest | null = null;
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
          let parsedArgs: any;
          try {
            parsedArgs = JSON.parse(tc.function.arguments);
          } catch (e) {
            logError(`Failed to parse tool arguments: ${tc.function.arguments}`);
            parsedArgs = {};
          }
          content.push({
            type: "tool_use",
            id: tc.id,
            name: tc.function.name,
            input: parsedArgs,
          });
        }
        claudeMessages.push({ role: "assistant", content });
      } else if (msg.images && msg.images.length > 0 && msg.role === "user") {
        // Handle multimodal content (text + images) for Claude
        const content: any[] = [{ type: "text", text: msg.content }];
        for (const img of msg.images) {
          const match = img.dataUrl.match(/^data:(image\/[^;]+);base64,(.+)$/);
          if (match) {
            content.push({
              type: "image",
              source: { type: "base64", media_type: match[1], data: match[2] },
            });
          }
        }
        claudeMessages.push({ role: msg.role, content });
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

  /**
   * Execute request with streaming response
   */
  async *streamExecute(request: AIRequest): AsyncIterable<AIStreamChunk> {
    if (!this.apiKey) {
      yield { type: StreamChunkType.ERROR, error: "Claude API key not configured" };
      return;
    }

    // Build Claude messages
    let systemPrompt = "";
    const claudeMessages: any[] = [];

    for (const msg of request.messages) {
      if (msg.role === "system") {
        systemPrompt += (systemPrompt ? "\n" : "") + msg.content;
      } else if (msg.role === "tool") {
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
          let parsedArgs: any;
          try {
            parsedArgs = JSON.parse(tc.function.arguments);
          } catch (e) {
            logError(`Failed to parse tool arguments: ${tc.function.arguments}`);
            parsedArgs = {};
          }
          content.push({
            type: "tool_use",
            id: tc.id,
            name: tc.function.name,
            input: parsedArgs,
          });
        }
        claudeMessages.push({ role: "assistant", content });
      } else if (msg.images && msg.images.length > 0 && msg.role === "user") {
        // Handle multimodal content (text + images) for Claude
        const content: any[] = [{ type: "text", text: msg.content }];
        for (const img of msg.images) {
          const match = img.dataUrl.match(/^data:(image\/[^;]+);base64,(.+)$/);
          if (match) {
            content.push({
              type: "image",
              source: { type: "base64", media_type: match[1], data: match[2] },
            });
          }
        }
        claudeMessages.push({ role: msg.role, content });
      } else {
        claudeMessages.push({ role: msg.role, content: msg.content });
      }
    }

    const body: any = {
      model: this.model,
      messages: claudeMessages,
      max_tokens: request.maxTokens ?? getPref("ai.maxTokens"),
      stream: true,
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

    try {
      const stream = this.makeStreamingRequest(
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
      logError("Claude streaming error:", error);
      yield { type: StreamChunkType.ERROR, error: error.message || "Streaming failed" };
    }
  }

  /**
   * Make streaming HTTP request for Claude API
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

    // Create a queue for chunks
    const chunkQueue: AIStreamChunk[] = [];
    let resolveWait: (() => void) | null = null;
    let isDone = false;
    let error: Error | null = null;

    const waitforChunk = (): Promise<void> => {
      return new Promise((resolve) => {
        resolveWait = resolve;
      });
    };

    const xhr = new XMLHttpRequest();
    this.currentXhr = xhr;
    xhr.open(method, url, true);

    // Set headers
    if (options.headers) {
      for (const [key, value] of Object.entries(options.headers)) {
        xhr.setRequestHeader(key, value);
      }
    }

    // Set timeout
    xhr.timeout = timeout;

    let buffer = "";
    let currentToolIndex: number | null = null;
    let currentToolId: string | null = null;
    let currentToolName: string | null = null;
    let currentToolArgs: string | null = null;

    xhr.onprogress = () => {
      const responseText = xhr.responseText;
      const newData = responseText.slice(buffer.length);
      buffer = responseText;

      // Parse SSE format
      const lines = newData.split("\n");
      let eventType = "";
      let currentJson = "";

      for (const line of lines) {
        if (line.startsWith("event: ")) {
          eventType = line.slice(7).trim();
        } else if (line.startsWith("data: ")) {
          const data = line.slice(6).trim();
          if (data === "[DONE]") {
            chunkQueue.push({ type: StreamChunkType.DONE });
            if (resolveWait) resolveWait();
            continue;
          }
          currentJson = data;
        } else if (line.trim() === "" && currentJson) {
          try {
            const parsed = JSON.parse(currentJson);

            // Handle different event types
            if (eventType === "content_block_start" && parsed.content_block?.type === "tool_use") {
              currentToolIndex = parsed.index;
              currentToolId = parsed.content_block.id;
              currentToolName = null;
              currentToolArgs = "";
            } else if (eventType === "content_block_delta" && parsed.delta?.type === "tool_use") {
              if (parsed.delta?.name !== undefined) {
                currentToolName = parsed.delta.name;
              }
              if (parsed.delta?.partial_json) {
                currentToolArgs = (currentToolArgs || "") + parsed.delta.partial_json;
              }
            } else if (eventType === "content_block_stop") {
              if (currentToolIndex !== null && currentToolName && currentToolId) {
                chunkQueue.push({
                  type: StreamChunkType.TOOL_CALL,
                  toolCall: {
                    index: currentToolIndex,
                    id: currentToolId,
                    name: currentToolName,
                    arguments: currentToolArgs || "{}",
                  },
                });
                if (resolveWait) resolveWait();
              }
              currentToolIndex = null;
              currentToolId = null;
              currentToolName = null;
              currentToolArgs = null;
            } else if (eventType === "message_stop") {
              chunkQueue.push({ type: StreamChunkType.DONE });
              if (resolveWait) resolveWait();
            } else if (eventType === "message_delta" && parsed.usage) {
              chunkQueue.push({
                type: StreamChunkType.METADATA,
                metadata: {
                  usage: {
                    promptTokens: parsed.usage.input_tokens || 0,
                    completionTokens: parsed.usage.output_tokens || 0,
                    totalTokens: (parsed.usage.input_tokens || 0) + (parsed.usage.output_tokens || 0),
                  },
                  finishReason: parsed.stop_reason,
                },
              });
              if (resolveWait) resolveWait();
            } else if (eventType === "content_block_delta" && parsed.delta?.type === "text_delta") {
              if (parsed.delta?.text) {
                chunkQueue.push({ type: StreamChunkType.CONTENT, content: parsed.delta.text });
                if (resolveWait) resolveWait();
              }
            } else if (parsed.type === "content_block_delta" && parsed.delta?.text) {
              // Some events don't have explicit event type
              chunkQueue.push({ type: StreamChunkType.CONTENT, content: parsed.delta.text });
              if (resolveWait) resolveWait();
            }
          } catch (e) {
            // Ignore parse errors for incomplete chunks
          }
          currentJson = "";
          eventType = "";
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

    // Send request
    xhr.send(options.body || null);

    // Yield chunks as they arrive
    try {
      while (!isDone || chunkQueue.length > 0) {
        if (chunkQueue.length === 0) {
          if (isDone) break;
          await waitforChunk();
          continue;
        }

        const chunk = chunkQueue.shift()!;
        yield chunk;

        if (chunk.type === StreamChunkType.DONE) {
          break;
        }
        if (chunk.type === StreamChunkType.ERROR) {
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
