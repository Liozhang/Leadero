/**
 * GLM Coding Plan Provider
 * 智谱 GLM 专门的代码生成模型
 * https://open.bigmodel.cn/dev/api#coding
 *
 * GLM-Coding 是专门为代码生成和优化设计的模型
 * 支持代码补全、代码解释、代码重构等功能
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

export class GLMCodingProvider implements IAIProvider {
  readonly id = "glmcoding";
  readonly name = "GLM Coding";
  private currentXhr: XMLHttpRequest | null = null;
  readonly supportedModels: AIModel[] = [
    {
      id: "glm-coding",
      name: "GLM-Coding",
      maxContextTokens: 128000,
      supportsToolCalling: false,
      supportsStreaming: true,
    },
    {
      id: "glm-4-code",
      name: "GLM-4 Code",
      maxContextTokens: 128000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
  ];

  private apiKey = "";
  private baseUrl = "https://open.bigmodel.cn/api/coding/paas/v4";
  private model = "glm-coding";

  configure(config: Record<string, string>): void {
    this.apiKey = config.apiKey || getPref("ai.glmcoding.apiKey" as any) || "";
    // GLM Coding uses a special base URL: https://open.bigmodel.cn/api/coding/paas/v4
    this.baseUrl = config.baseUrl || getPref("ai.glmcoding.baseUrl" as any) || "https://open.bigmodel.cn/api/coding/paas/v4";
    this.model = config.model || getPref("ai.glmcoding.model" as any) || "glm-coding";

    log(`GLM Coding provider configured with model: ${this.model}, baseUrl: ${this.baseUrl}`);
  }

  async execute(request: AIRequest): Promise<AIResponse> {
    if (!this.apiKey) {
      throw new Error("GLM Coding API key not configured. Please configure it in preferences.");
    }

    log(`Executing GLM Coding request with model: ${this.model}`);

    try {
      // GLM Coding API 使用类似 Zhipu 的格式
      const body: any = {
        model: this.model,
        messages: this.convertMessages(request.messages),
        temperature: request.temperature ?? getPref("ai.temperature") ?? 0.3, // 代码生成建议使用较低温度
        max_tokens: request.maxTokens ?? getPref("ai.maxTokens") ?? 8192,
        top_p: 0.7,
      };

      // GLM-Coding 支持工具调用
      if (request.tools?.length && this.model === "glm-4-code") {
        body.tools = request.tools;
      }

      const response = await Zotero.HTTP.request("POST", `${this.baseUrl}/chat/completions`, {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        responseType: "json",
        timeout: getPref("advanced.timeout") || 120000,
      });

      if (response.status >= 400) {
        const errorData = response.response as any;
        throw new Error(`GLM Coding API error (${response.status}): ${errorData?.error?.message || errorData?.message || 'Unknown error'}`);
      }

      const data = response.response as any;

      // 检查错误响应
      if (data.error) {
        throw new Error(`GLM Coding API error: ${data.error.message || JSON.stringify(data.error)}`);
      }

      const choice = data.choices?.[0];
      if (!choice) {
        throw new Error("GLM Coding API returned no choices");
      }

      const message = choice.message;

      return {
        content: message?.content || "",
        toolCalls: message?.tool_calls?.map((tc: any) => this.convertToolCall(tc)),
        usage: data.usage ? this.convertUsage(data.usage) : undefined,
        finishReason: choice?.finish_reason,
      };
    } catch (error: any) {
      logError("GLM Coding request failed:", error);
      throw new Error(`GLM Coding request failed: ${error.message || String(error)}`);
    }
  }

  /**
   * Execute request with streaming response
   */
  async *streamExecute(request: AIRequest): AsyncIterable<AIStreamChunk> {
    if (!this.apiKey) {
      yield { type: StreamChunkType.ERROR, error: "GLM Coding API key not configured" };
      return;
    }

    const body: any = {
      model: this.model,
      messages: this.convertMessages(request.messages),
      temperature: request.temperature ?? getPref("ai.temperature") ?? 0.3,
      max_tokens: request.maxTokens ?? getPref("ai.maxTokens") ?? 8192,
      stream: true,
    };

    if (request.tools?.length && this.model === "glm-4-code") {
      body.tools = request.tools;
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
          timeout: getPref("advanced.timeout") || 120000,
        }
      );

      for await (const chunk of stream) {
        yield chunk;
        if (chunk.type === StreamChunkType.DONE) {
          break;
        }
      }
    } catch (error: any) {
      logError("GLM Coding streaming error:", error);
      yield { type: StreamChunkType.ERROR, error: error.message || "Streaming failed" };
    }
  }

  getCapabilities() {
    return {
      toolCalling: this.model === "glm-4-code",
      streaming: true,
      vision: false,
    };
  }

  private convertMessages(messages: AIMessage[]): any[] {
    return messages.map((msg) => {
      const converted: any = {
        role: msg.role,
        content: msg.content,
      };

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

  private convertToolCall(tc: any): AIToolCall {
    return {
      id: tc.id,
      type: "function",
      function: {
        name: tc.function.name,
        arguments: tc.function.arguments,
      },
    };
  }

  private convertUsage(usage: any) {
    return {
      promptTokens: usage.prompt_tokens,
      completionTokens: usage.completion_tokens,
      totalTokens: usage.total_tokens,
    };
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

/**
 * GLM Coding Plan 专用功能
 * 提供代码相关任务的辅助方法
 */
export class GLMCodingHelper {
  /**
   * 为代码生成优化系统提示
   */
  static getCodeGenerationPrompt(language: string, description: string): string {
    return `You are an expert ${language} programmer. Write clean, efficient, and well-documented code.

Requirements:
${description}

Please provide:
1. The complete code implementation
2. Brief explanations for complex logic
3. Comments for important sections
4. Error handling where appropriate

Respond only with the code and necessary explanations, no additional commentary.`;
  }

  /**
   * 为代码解释优化提示
   */
  static getCodeExplanationPrompt(code: string): string {
    return `Please explain this code in detail:

\`\`\`
${code}
\`\`\`

Provide:
1. Overall purpose of the code
2. Step-by-step breakdown of how it works
3. Key functions/methods and their roles
4. Any potential issues or improvements`;
  }

  /**
   * 为代码重构优化提示
   */
  static getCodeRefactorPrompt(code: string, requirements: string): string {
    return `Please refactor this code according to these requirements:
${requirements}

Original code:
\`\`\`
${code}
\`\`\`

Provide:
1. Refactored code with improved structure
2. Explanation of changes made
3. Benefits of the refactoring`;
  }

  /**
   * 为代码调试优化提示
   */
  static getCodeDebugPrompt(code: string, error: string): string {
    return `Please help debug this code.

Error encountered:
${error}

Code:
\`\`\`
${code}
\`\`\`

Analyze:
1. Root cause of the error
2. Fixed code with explanation
3. Prevention tips for similar issues`;
  }
}
