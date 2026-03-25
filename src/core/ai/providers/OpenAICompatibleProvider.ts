/**
 * OpenAI-Compatible Provider
 * 用于支持所有兼容 OpenAI API 格式的 AI 服务商
 * 包括：DeepSeek, Moonshot, 通义千问, Groq, Together AI 等
 */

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

export class OpenAICompatibleProvider implements IAIProvider {
  readonly id: string;
  readonly name: string;
  readonly supportedModels: AIModel[];
  readonly defaultBaseUrl: string;

  protected apiKey = "";
  protected baseUrl = "";
  protected model = "";

  constructor(
    id: string,
    name: string,
    baseUrl: string,
    models: AIModel[],
  ) {
    this.id = id;
    this.name = name;
    this.defaultBaseUrl = baseUrl;
    this.supportedModels = models;
    this.baseUrl = baseUrl;
  }

  configure(config: Record<string, string>): void {
    this.apiKey = config.apiKey || getPref(`ai.${this.id}.apiKey` as any) || "";
    this.baseUrl = config.baseUrl || getPref(`ai.${this.id}.baseUrl` as any) || this.defaultBaseUrl;
    this.model = config.model || getPref(`ai.${this.id}.model` as any) || this.supportedModels[0]?.id || "";

    log(`${this.name} provider configured with model: ${this.model}`);
  }

  async execute(request: AIRequest): Promise<AIResponse> {
    if (!this.apiKey) {
      throw new Error(`${this.name} API key not configured. Please configure it in preferences.`);
    }

    const body: any = {
      model: this.model,
      messages: this.convertMessages(request.messages),
      temperature: request.temperature ?? getPref("ai.temperature") ?? 0.7,
      max_tokens: request.maxTokens ?? getPref("ai.maxTokens") ?? 4096,
    };

    // 添加工具调用支持（如果模型支持）
    if (request.tools?.length && this.supportedModels[0]?.supportsToolCalling) {
      body.tools = request.tools.map((t) => ({
        type: "function",
        function: t.function,
      }));
    }

    log(`Executing ${this.name} request with model: ${this.model}`);

    try {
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
          timeout: getPref("advanced.timeout") || 120000,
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

      // 检查错误响应
      if (data.error) {
        throw new Error(`${this.name} API error: ${data.error.message || JSON.stringify(data.error)}`);
      }

      const choice = data.choices?.[0];
      if (!choice) {
        throw new Error(`${this.name} API returned no choices`);
      }

      const message = choice.message;

      return {
        content: message?.content || "",
        toolCalls: message?.tool_calls?.map((tc: any) => this.convertToolCall(tc)),
        usage: data.usage ? this.convertUsage(data.usage) : undefined,
        finishReason: choice?.finish_reason,
      };
    } catch (error: any) {
      logError(`${this.name} request failed:`, error);
      throw new Error(`${this.name} request failed: ${error.message || String(error)}`);
    }
  }

  getCapabilities() {
    const model = this.supportedModels.find((m) => m.id === this.model) || this.supportedModels[0];
    return {
      toolCalling: model?.supportsToolCalling || false,
      streaming: model?.supportsStreaming || false,
      vision: model?.supportsVision || false,
    };
  }

  protected convertMessages(messages: AIMessage[]): any[] {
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

  protected convertToolCall(tc: any): AIToolCall {
    return {
      id: tc.id,
      type: "function",
      function: {
        name: tc.function.name,
        arguments: tc.function.arguments,
      },
    };
  }

  protected convertUsage(usage: any) {
    return {
      promptTokens: usage.prompt_tokens,
      completionTokens: usage.completion_tokens,
      totalTokens: usage.total_tokens,
    };
  }
}

/**
 * DeepSeek Provider
 * https://platform.deepseek.com/api-docs/
 */
export class DeepSeekProvider extends OpenAICompatibleProvider {
  readonly id = "deepseek";
  readonly name = "DeepSeek";

  constructor() {
    super(
      "deepseek",
      "DeepSeek",
      "https://api.deepseek.com",
      [
        {
          id: "deepseek-chat",
          name: "DeepSeek Chat",
          maxContextTokens: 32768,
          supportsToolCalling: false,
          supportsStreaming: true,
        },
        {
          id: "deepseek-coder",
          name: "DeepSeek Coder",
          maxContextTokens: 32768,
          supportsToolCalling: false,
          supportsStreaming: true,
        },
      ],
    );
  }
}

/**
 * Moonshot Provider (月之暗面)
 * https://platform.moonshot.cn/docs
 */
export class MoonshotProvider extends OpenAICompatibleProvider {
  readonly id = "moonshot";
  readonly name = "Moonshot";

  constructor() {
    super(
      "moonshot",
      "Moonshot",
      "https://api.moonshot.cn/v1",
      [
        {
          id: "moonshot-v1-8k",
          name: "Moonshot v1 8K",
          maxContextTokens: 8192,
          supportsToolCalling: false,
          supportsStreaming: true,
        },
        {
          id: "moonshot-v1-32k",
          name: "Moonshot v1 32K",
          maxContextTokens: 32768,
          supportsToolCalling: false,
          supportsStreaming: true,
        },
        {
          id: "moonshot-v1-128k",
          name: "Moonshot v1 128K",
          maxContextTokens: 128000,
          supportsToolCalling: false,
          supportsStreaming: true,
        },
      ],
    );
  }
}

/**
 * Qwen Provider (通义千问)
 * https://help.aliyun.com/zh/dashscope/developer-reference/compatibility-of-openai-with-dashscope
 */
export class QwenProvider extends OpenAICompatibleProvider {
  readonly id = "qwen";
  readonly name = "通义千问";

  constructor() {
    super(
      "qwen",
      "通义千问",
      "https://dashscope.aliyuncs.com/compatible-mode/v1",
      [
        {
          id: "qwen-turbo",
          name: "Qwen Turbo",
          maxContextTokens: 8192,
          supportsToolCalling: true,
          supportsStreaming: true,
        },
        {
          id: "qwen-plus",
          name: "Qwen Plus",
          maxContextTokens: 32768,
          supportsToolCalling: true,
          supportsStreaming: true,
        },
        {
          id: "qwen-max",
          name: "Qwen Max",
          maxContextTokens: 32768,
          supportsToolCalling: true,
          supportsStreaming: true,
        },
      ],
    );
  }
}

/**
 * Groq Provider
 * https://console.groq.com/docs
 */
export class GroqProvider extends OpenAICompatibleProvider {
  readonly id = "groq";
  readonly name = "Groq";

  constructor() {
    super(
      "groq",
      "Groq",
      "https://api.groq.com/openai/v1",
      [
        {
          id: "llama-3.3-70b-versatile",
          name: "Llama 3.3 70B Versatile",
          maxContextTokens: 131072,
          supportsToolCalling: true,
          supportsStreaming: true,
        },
        {
          id: "llama-3.1-70b-versatile",
          name: "Llama 3.1 70B Versatile",
          maxContextTokens: 131072,
          supportsToolCalling: true,
          supportsStreaming: true,
        },
        {
          id: "mixtral-8x7b-32768",
          name: "Mixtral 8x7b",
          maxContextTokens: 32768,
          supportsToolCalling: true,
          supportsStreaming: true,
        },
      ],
    );
  }
}

/**
 * Together AI Provider
 * https://docs.together.ai/docs/openai-api-compatibility
 */
export class TogetherProvider extends OpenAICompatibleProvider {
  readonly id = "together";
  readonly name = "Together AI";

  constructor() {
    super(
      "together",
      "Together AI",
      "https://api.together.xyz/v1",
      [
        {
          id: "meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo",
          name: "Llama 3.1 70B Instruct Turbo",
          maxContextTokens: 131072,
          supportsToolCalling: true,
          supportsStreaming: true,
        },
        {
          id: "mistralai/Mixtral-8x7B-Instruct-v0.1",
          name: "Mixtral 8x7B Instruct",
          maxContextTokens: 32768,
          supportsToolCalling: true,
          supportsStreaming: true,
        },
      ],
    );
  }
}
