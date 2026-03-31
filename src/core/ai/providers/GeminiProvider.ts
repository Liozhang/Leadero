/**
 * Google Gemini Provider
 * https://ai.google.dev/gemini-api/docs
 *
 * Note: Gemini API uses a different format than OpenAI
 * - No system role support (system message should be in first user message)
 * - Different request/response structure
 * - Uses "contents" instead of "messages"
 * - Uses "parts" instead of direct content
 */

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

export class GeminiProvider implements IAIProvider {
  readonly id = "gemini";
  readonly name = "Google Gemini";
  private currentXhr: XMLHttpRequest | null = null;
  readonly supportedModels: AIModel[] = [
    {
      id: "gemini-1.5-pro",
      name: "Gemini 1.5 Pro",
      maxContextTokens: 2800000,
      supportsToolCalling: true,
      supportsStreaming: true,
      supportsVision: true,
    },
    {
      id: "gemini-1.5-flash",
      name: "Gemini 1.5 Flash",
      maxContextTokens: 2800000,
      supportsToolCalling: true,
      supportsStreaming: true,
      supportsVision: true,
    },
    {
      id: "gemini-1.5-flash-8b",
      name: "Gemini 1.5 Flash 8B",
      maxContextTokens: 2800000,
      supportsToolCalling: true,
      supportsStreaming: true,
      supportsVision: true,
    },
    {
      id: "gemini-2.0-flash-exp",
      name: "Gemini 2.0 Flash (Experimental)",
      maxContextTokens: 1000000,
      supportsToolCalling: true,
      supportsStreaming: true,
      supportsVision: true,
    },
  ];

  private apiKey = "";
  private model = "gemini-1.5-pro";

  configure(config: Record<string, string>): void {
    this.apiKey = config.apiKey || getPref("ai.gemini.apiKey") || "";
    this.model = config.model || getPref("ai.gemini.model") || "gemini-1.5-pro";

    log(`Gemini provider configured with model: ${this.model}`);
  }

  async execute(request: AIRequest): Promise<AIResponse> {
    if (!this.apiKey) {
      throw new Error("Gemini API key not configured. Please configure it in preferences.");
    }

    log(`Executing Gemini request with model: ${this.model}`);

    try {
      // Convert messages to Gemini format
      const contents = this.convertMessagesToGemini(request.messages);

      // Build request body
      const body: any = {
        contents,
        generationConfig: {
          temperature: request.temperature ?? getPref("ai.temperature") ?? 0.7,
          maxOutputTokens: request.maxTokens ?? getPref("ai.maxTokens") ?? 8192,
        },
      };

      // Add tools if supported
      if (request.tools?.length) {
        body.tools = this.convertToolsToGemini(request.tools);
      }

      // Make request
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.apiKey}`;

      const response = await Zotero.HTTP.request("POST", url, {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        responseType: "json",
        timeout: getPref("advanced.timeout") || 120000,
      });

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

      // Check for errors
      if (data.error) {
        throw new Error(`Gemini API error: ${data.error.message || JSON.stringify(data.error)}`);
      }

      const candidate = data.candidates?.[0];
      if (!candidate) {
        throw new Error("Gemini API returned no candidates");
      }

      // Extract content from response
      const content = this.extractContent(candidate);
      const toolCalls = this.extractToolCalls(candidate);

      return {
        content,
        toolCalls,
        usage: data.usageMetadata ? this.convertUsage(data.usageMetadata) : undefined,
        finishReason: this.convertFinishReason(candidate.finishReason),
      };
    } catch (error: any) {
      logError("Gemini request failed:", error);
      throw new Error(`Gemini request failed: ${error.message || String(error)}`);
    }
  }

  /**
   * Execute request with streaming response
   */
  async *streamExecute(request: AIRequest): AsyncIterable<AIStreamChunk> {
    if (!this.apiKey) {
      yield { type: StreamChunkType.ERROR, error: "Gemini API key not configured" };
      return;
    }

    try {
      const contents = this.convertMessagesToGemini(request.messages);
      const body: any = {
        contents,
        generationConfig: {
          temperature: request.temperature ?? getPref("ai.temperature") ?? 0.7,
          maxOutputTokens: request.maxTokens ?? getPref("ai.maxTokens") ?? 8192,
        },
      };

      if (request.tools?.length) {
        body.tools = this.convertToolsToGemini(request.tools);
      }

      // Gemini streaming endpoint: streamGenerateContent with alt=sse
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:streamGenerateContent?key=${this.apiKey}&alt=sse`;

      const stream = this.makeStreamingRequest("POST", url, {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        timeout: getPref("advanced.timeout") || 120000,
      });

      for await (const chunk of stream) {
        yield chunk;
        if (chunk.type === StreamChunkType.DONE) {
          break;
        }
      }
    } catch (error: any) {
      logError("Gemini streaming error:", error);
      yield { type: StreamChunkType.ERROR, error: error.message || "Streaming failed" };
    }
  }

  getCapabilities() {
    return {
      toolCalling: true,
      streaming: true,
      vision: true,
    };
  }

  /**
   * Convert OpenAI-style messages to Gemini contents format
   * Gemini doesn't have a system role - prepend to first user message
   */
  private convertMessagesToGemini(messages: AIMessage[]): any[] {
    const contents: any[] = [];
    let systemInstruction = "";

    for (const msg of messages) {
      if (msg.role === "system") {
        // Collect system instruction to prepend later
        systemInstruction += msg.content + "\n";
        continue;
      }

      const role = msg.role === "assistant" ? "model" : "user";

      // Handle tool response messages
      if (msg.role === "tool" && msg.toolCallId) {
        let toolResponseContent: any;
        try {
          toolResponseContent = JSON.parse(msg.content || "{}");
        } catch (e) {
          logError(`Failed to parse tool response content for toolCallId ${msg.toolCallId}: ${msg.content}`);
          toolResponseContent = {};
        }
        contents.push({
          role: "user",
          parts: [
            {
              functionResponse: {
                name: msg.toolCallId,
                response: toolResponseContent,
              },
            },
          ],
        });
        continue;
      }

      // Handle tool calls in assistant messages
      if (msg.role === "assistant" && msg.toolCalls) {
        const parts: any[] = [];

        // Add text content if present
        if (msg.content) {
          parts.push({ text: msg.content });
        }

        // Add function calls
        for (const tc of msg.toolCalls) {
          let parsedArgs: any;
          try {
            parsedArgs = JSON.parse(tc.function.arguments || "{}");
          } catch (e) {
            logError(`Failed to parse tool arguments: ${tc.function.arguments}`);
            parsedArgs = {};
          }
          parts.push({
            functionCall: {
              name: tc.function.name,
              args: parsedArgs,
            },
          });
        }

        contents.push({ role, parts });
        continue;
      }

      // Regular user/assistant message
      let content = msg.content;

      // Prepend system instruction to first user message
      if (role === "user" && systemInstruction && !contents.some(c => c.role === "user")) {
        content = systemInstruction + "\n\n" + content;
        systemInstruction = ""; // Clear after use
      }

      // Handle multimodal content (text + images)
      if (msg.images && msg.images.length > 0 && msg.role === "user") {
        const parts: any[] = [{ text: content }];
        for (const img of msg.images) {
          // Parse data URL: data:image/png;base64,xxxx
          const match = img.dataUrl.match(/^data:(image\/[^;]+);base64,(.+)$/);
          if (match) {
            parts.push({
              inline_data: { mime_type: match[1], data: match[2] },
            });
          }
        }
        contents.push({ role, parts });
      } else {
        contents.push({
          role,
          parts: [{ text: content }],
        });
      }
    }

    // If system instruction wasn't added to any user message, add it as first content
    if (systemInstruction && contents.length === 0) {
      contents.push({
        role: "user",
        parts: [{ text: systemInstruction.trim() }],
      });
    }

    return contents;
  }

  /**
   * Convert OpenAI-style tools to Gemini format
   */
  private convertToolsToGemini(tools: any[]): any {
    const functionDeclarations = tools.map((tool) => ({
      name: tool.function.name,
      description: tool.function.description,
      parameters: tool.function.parameters,
    }));

    return [{ functionDeclarations }];
  }

  /**
   * Extract text content from Gemini response
   */
  private extractContent(candidate: any): string {
    if (!candidate.content?.parts) {
      return "";
    }

    const parts = candidate.content.parts;
    const textParts = parts.filter((p: any) => p.text).map((p: any) => p.text);

    return textParts.join("") || "";
  }

  /**
   * Extract tool calls from Gemini response
   */
  private extractToolCalls(candidate: any): AIToolCall[] | undefined {
    if (!candidate.content?.parts) {
      return undefined;
    }

    const parts = candidate.content.parts;
    const functionCalls = parts.filter((p: any) => p.functionCall);

    if (functionCalls.length === 0) {
      return undefined;
    }

    return functionCalls.map((fc: any, index: number) => ({
      id: `call_${Date.now()}_${index}`,
      type: "function",
      function: {
        name: fc.functionCall.name,
        arguments: JSON.stringify(fc.functionCall.args || {}),
      },
    }));
  }

  /**
   * Convert Gemini usage to our format
   */
  private convertUsage(usage: any) {
    return {
      promptTokens: usage.totalTokenCount - usage.candidatesTokenCount,
      completionTokens: usage.candidatesTokenCount,
      totalTokens: usage.totalTokenCount,
    };
  }

  /**
   * Convert Gemini finish reason to OpenAI format
   */
  private convertFinishReason(reason: string): string {
    const reasonMap: Record<string, string> = {
      STOP: "stop",
      MAX_TOKENS: "length",
      SAFETY: "content_filter",
      RECITATION: "recitation",
      OTHER: "stop",
    };

    return reasonMap[reason] || "stop";
  }

  /**
   * Make streaming HTTP request for Gemini API using XMLHttpRequest
   * Gemini SSE format: data: {"candidates":[{"content":{"parts":[{"text":"..."}]}}]}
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

      // Parse SSE format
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

            // Check for API errors
            if (parsed.error) {
              chunkQueue.push({
                type: StreamChunkType.ERROR,
                error: parsed.error.message || JSON.stringify(parsed.error),
              });
              if (resolveWait) resolveWait();
              currentJson = "";
              inData = false;
              continue;
            }

            const candidate = parsed.candidates?.[0];
            if (!candidate) {
              if (resolveWait) resolveWait();
              currentJson = "";
              inData = false;
              continue;
            }

            const finishReason = candidate.finishReason;
            if (finishReason === "STOP" || finishReason === "MAX_TOKENS") {
              chunkQueue.push({ type: StreamChunkType.DONE });
            }

            // Extract text from parts
            const parts = candidate.content?.parts || [];
            for (const part of parts) {
              if (part.text) {
                chunkQueue.push({ type: StreamChunkType.CONTENT, content: part.text });
              }
              if (part.functionCall) {
                chunkQueue.push({
                  type: StreamChunkType.TOOL_CALL,
                  toolCall: {
                    id: `call_${Date.now()}`,
                    name: part.functionCall.name,
                    arguments: JSON.stringify(part.functionCall.args || {}),
                  },
                });
              }
            }

            // Include usage metadata if present
            if (parsed.usageMetadata) {
              chunkQueue.push({
                type: StreamChunkType.METADATA,
                metadata: {
                  usage: this.convertUsage(parsed.usageMetadata),
                  finishReason: this.convertFinishReason(finishReason),
                },
              });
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
