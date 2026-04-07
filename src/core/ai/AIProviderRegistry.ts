/**
 * AI Provider Registry V2 - Using Vercel AI SDK
 *
 * This module provides a unified AI provider interface using Vercel AI SDK
 * with Zotero.HTTP.request adapter for Zotero compatibility.
 */

import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { generateText, streamText, generateObject, embed, LanguageModelV1 } from 'ai';
import { z } from 'zod';

import { getPref } from "../../utils/prefs";
import ConfigManager from "../../utils/config/ConfigManager";
import type {
  IAIProvider,
  AIRequest,
  AIResponse,
  AIModel,
  AIMessage,
  AIToolCall,
  AITool,
  AIStreamChunk,
  AIUsage,
} from "../../types/ai";
import { StreamChunkType } from "../../types/ai";
import type { AIFeature } from "../../types/config";

/**
 * Zotero-compatible fetch implementation
 * Adapts Zotero.HTTP.request to fetch API for Vercel AI SDK
 */
class ZoteroFetch {
  async fetch(url: string, options: RequestInit = {}): Promise<Response> {
    const method = options.method || 'GET';
    const headers = (options.headers as Record<string, string>) || {};
    const body = options.body as string | undefined;

    try {
      // Use Zotero.HTTP.request for non-streaming requests
      const response = await Zotero.HTTP.request(
        method as any,
        url,
        {
          headers,
          body,
          responseType: 'text',
          timeout: 60000,
        }
      );

      // Create a Response-like object
      return {
        ok: response.status >= 200 && response.status < 300,
        status: response.status || 200,
        statusText: response.statusText || 'OK',
        headers: {
          get: (name: string) => headers[name.toLowerCase()],
          has: (name: string) => name.toLowerCase() in headers,
          forEach: (callback: (value: string, name: string) => void) => {
            for (const [key, value] of Object.entries(headers)) {
              callback(value, key);
            }
          },
        } as Headers,
        async text() {
          return response.response as string || '';
        },
        async json() {
          return JSON.parse(response.response as string || '{}');
        },
      } as Response;
    } catch (error: any) {
      throw new Error(`Zotero HTTP request failed: ${error.message}`);
    }
  }
}

class ZoteroStreamingFetch {
  async *stream(
    url: string,
    options: {
      method?: string;
      headers?: Record<string, string>;
      body?: string;
    }
  ): AsyncIterable<AIStreamChunk> {
    const xhr = new XMLHttpRequest();
    xhr.open(options.method || 'POST', url, true);

    if (options.headers) {
      for (const [key, value] of Object.entries(options.headers)) {
        xhr.setRequestHeader(key, value);
      }
    }

    xhr.timeout = 60000;
    let buffer = '';

    const chunkQueue: AIStreamChunk[] = [];
    let resolve: (() => void) | null = null;
    let isDone = false;
    let error: Error | null = null;

    const waitForChunk = () => new Promise<void>(r => { resolve = r; });

    const processChunk = () => {
      const responseText = xhr.responseText;
      const newData = responseText.slice(buffer.length);
      buffer = responseText;

      const lines = newData.split('\n');
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const data = line.slice(6).trim();
          if (data === '[DONE]') {
            chunkQueue.push({ type: StreamChunkType.DONE });
            resolve?.();
            continue;
          }

          try {
            const parsed = JSON.parse(data);
            const chunk = convertProviderChunkToStreamChunk(parsed);
            if (chunk) {
              chunkQueue.push(chunk);
              resolve?.();
            }
          } catch {
          }
        }
      }
    };

    xhr.onprogress = processChunk;

    xhr.onloadend = () => {
      isDone = true;
      resolve?.();
    };

    xhr.onerror = () => {
      error = new Error('Network error');
      isDone = true;
      resolve?.();
    };

    xhr.ontimeout = () => {
      error = new Error('Request timeout');
      isDone = true;
      resolve?.();
    };

    xhr.send(options.body || null);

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
  }
}

function convertProviderChunkToStreamChunk(data: any): AIStreamChunk | null {
  if (data.choices?.[0]?.delta) {
    const delta = data.choices[0].delta;
    if (delta.content) {
      return { type: StreamChunkType.CONTENT, content: delta.content };
    }
    if (delta.tool_calls) {
      for (const tc of delta.tool_calls) {
        return {
          type: StreamChunkType.TOOL_CALL,
          toolCall: {
            index: tc.index,
            id: tc.id,
            name: tc.function?.name,
            arguments: tc.function?.arguments,
          },
        };
      }
    }
  }

  if (data.type === 'content_block_delta' && data.delta?.text) {
    return { type: StreamChunkType.CONTENT, content: data.delta.text };
  }

  if (data.type === 'content_block_stop') {
    return { type: StreamChunkType.METADATA, metadata: { finishReason: 'stop' } };
  }

  // Message delta (usage info)
  if (data.type === 'message_delta') {
    return {
      type: StreamChunkType.METADATA,
      metadata: {
        usage: data.usage ? {
          promptTokens: data.usage.input_tokens || 0,
          completionTokens: data.usage.output_tokens || 0,
          totalTokens: (data.usage.input_tokens || 0) + (data.usage.output_tokens || 0),
        } : undefined,
        finishReason: data.delta?.stop_reason,
      },
    };
  }

  return null;
}

class UnifiedAIProvider implements IAIProvider {
  readonly id: string;
  readonly name: string;
  readonly supportedModels: AIModel[] = [];
  configured = false;

  private apiKey = '';
  private baseUrl = '';
  private model = '';
  private providerType: 'openai' | 'anthropic' | 'google' | 'custom';
  private languageModel: LanguageModelV1 | null = null;
  private zoteroFetch = new ZoteroFetch();
  private zoteroStreamingFetch = new ZoteroStreamingFetch();

  constructor(config: {
    id: string;
    name: string;
    providerType: 'openai' | 'anthropic' | 'google' | 'custom';
    models: AIModel[];
    defaultBaseUrl?: string;
  }) {
    this.id = config.id;
    this.name = config.name;
    this.providerType = config.providerType;
    this.supportedModels = config.models;
    this.baseUrl = config.defaultBaseUrl || '';
  }

  /**
   * Configure the provider with API keys and settings
   * Uses priority: 1. config param, 2. prefs, 3. Claude Code settings, 4. env vars
   */
  async configure(config: Record<string, string>): Promise<void> {
    // Priority 1: Explicit config parameter
    this.apiKey = config.apiKey || '';

    // If not provided, try other sources with priority
    if (!this.apiKey) {
      this.apiKey = await ConfigManager.getApiKey(this.id);
    }

    this.baseUrl = config.baseUrl || '';
    if (!this.baseUrl) {
      this.baseUrl = await ConfigManager.getBaseUrl(this.id);
    }
    // Still empty? use default
    if (!this.baseUrl) {
      this.baseUrl = getPref(`ai.${this.id}.baseUrl` as any) as string || this.baseUrl;
    }

    this.model = config.model || '';
    if (!this.model) {
      this.model = await ConfigManager.getModel(this.id);
    }
    // Still empty? use default
    if (!this.model) {
      this.model = getPref(`ai.${this.id}.model` as any) as string;
    }

    this.configured = !!this.apiKey;
    this.languageModel = this.createLanguageModel();

  }

  /**
   * Synchronous configure for backward compatibility
   * @deprecated Use async configure() instead
   */
  configureSync(config: Record<string, string>): void {
    this.apiKey = config.apiKey || getPref(`ai.${this.id}.apiKey` as any) as string;
    this.baseUrl = config.baseUrl || getPref(`ai.${this.id}.baseUrl` as any) as string || this.baseUrl;
    this.model = config.model || getPref(`ai.${this.id}.model` as any) as string;

    this.configured = !!this.apiKey;
    this.languageModel = this.createLanguageModel();
  }

  private createLanguageModel(): LanguageModelV1 {
    // Cast fetch to match expected signature
    const fetchFn = this.zoteroFetch.fetch.bind(this.zoteroFetch) as (
      input: string | URL | Request,
      init?: RequestInit
    ) => Promise<Response>;

    switch (this.providerType) {
      case 'openai':
        return createOpenAI({
          apiKey: this.apiKey,
          baseURL: this.baseUrl || undefined,
          fetch: fetchFn,
        })(this.model);

      case 'anthropic':
        return createAnthropic({
          apiKey: this.apiKey,
          baseURL: this.baseUrl || undefined,
          fetch: fetchFn,
        })(this.model);

      case 'google':
        return createGoogleGenerativeAI({
          apiKey: this.apiKey,
          baseURL: this.baseUrl || undefined,
          fetch: fetchFn,
        })(this.model);

      default:
        throw new Error(`Unsupported provider type: ${this.providerType}`);
    }
  }

  async execute(request: AIRequest): Promise<AIResponse> {
    if (!this.languageModel) {
      throw new Error(`${this.name} provider not configured. Call configure() first.`);
    }

    if (!this.apiKey) {
      throw new Error(`${this.name} API key not configured`);
    }

    try {
      // Convert tools to Vercel AI SDK format (Record<string, CoreTool>)
      const tools: Record<string, any> = {};
      if (request.tools) {
        for (const tool of request.tools) {
          const toolName = tool.function.name;
          tools[toolName] = {
            description: tool.function.description,
            parameters: tool.function.inputSchema || tool.function.parameters || {},
          };
        }
      }

      // Use Vercel AI SDK generateText
      const result = await generateText({
        model: this.languageModel,
        messages: request.messages.map(msg => ({
          role: msg.role,
          content: msg.content,
          toolCalls: msg.toolCalls?.map(tc => ({
            toolCallId: tc.id,
            toolName: tc.function.name,
          })),
        })),
        temperature: request.temperature ?? getPref('ai.temperature') as number,
        maxTokens: request.maxTokens ?? getPref('ai.maxTokens') as number,
        maxSteps: request.maxSteps, // Enable automatic multi-step tool calling
        tools: Object.keys(tools).length > 0 ? tools : undefined,
      });

      // Convert tool calls back to our format
      const toolCalls: AIToolCall[] = [];
      if (result.toolCalls) {
        for (const tc of result.toolCalls) {
          toolCalls.push({
            id: tc.toolCallId,
            type: 'function',
            function: {
              name: tc.toolName,
              arguments: tc.args as string,
            },
          });
        }
      }

      return {
        content: result.text,
        toolCalls,
        usage: result.usage ? {
          promptTokens: result.usage.promptTokens,
          completionTokens: result.usage.completionTokens,
          totalTokens: result.usage.totalTokens,
        } : undefined,
        finishReason: result.finishReason,
      };
    } catch (error: any) {
      throw error;
    }
  }

  async *streamExecute(request: AIRequest): AsyncIterable<AIStreamChunk> {
    if (!this.apiKey) {
      yield { type: StreamChunkType.ERROR, error: `${this.name} API key not configured` };
      return;
    }

    try {
      const url = `${this.baseUrl}/chat/completions`;

      const body: any = {
        model: this.model,
        messages: this.convertMessages(request.messages),
        temperature: request.temperature ?? getPref('ai.temperature') ?? 0.7,
        max_tokens: request.maxTokens ?? getPref('ai.maxTokens') ?? 4096,
        stream: true,
      };

      // Add tools if requested
      if (request.tools?.length && this.supportedModels[0]?.supportsToolCalling) {
        body.tools = request.tools.map((t) => ({
          type: "function",
          function: t.function,
        }));
      }

      // Use ZoteroStreamingFetch for Zotero-compatible SSE streaming
      // (Vercel AI SDK's streamText requires a real fetch with ReadableStream,
      // which Zotero's HTTP adapter doesn't provide)
      const streamingFetch = new ZoteroStreamingFetch();
      yield* streamingFetch.stream(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
      });
    } catch (error: any) {
      yield { type: StreamChunkType.ERROR, error: error.message };
    }
  }

  /**
   * Convert messages to OpenAI-compatible format
   */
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

  /**
   * Generate structured object from AI
   *
   * @param request - The AI request with messages
   * @param schema - Zod schema for the expected output
   * @returns The generated object with usage info
   */
  async generateObject<T>(
    request: AIRequest,
    schema: z.ZodType<T>
  ): Promise<{ object: T; usage: AIUsage }> {
    if (!this.languageModel) {
      throw new Error(`${this.name} provider not configured. Call configure() first.`);
    }

    if (!this.apiKey) {
      throw new Error(`${this.name} API key not configured`);
    }

    try {
      const result = await generateObject({
        model: this.languageModel,
        schema,
        messages: request.messages.map(msg => ({
          role: msg.role,
          content: msg.content,
        })),
        temperature: request.temperature ?? getPref('ai.temperature') as number,
        maxTokens: request.maxTokens ?? getPref('ai.maxTokens') as number,
      });

      return {
        object: result.object,
        usage: result.usage ? {
          promptTokens: result.usage.promptTokens,
          completionTokens: result.usage.completionTokens,
          totalTokens: result.usage.totalTokens,
        } : {
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
        },
      };
    } catch (error: any) {
      throw error;
    }
  }

  /**
   * Generate embedding for text
   *
   * @param text - The text to embed
   * @returns The embedding vector
   */
  async embedText(text: string): Promise<number[]> {
    // Cast fetch to match expected signature
    const fetchFn = this.zoteroFetch.fetch.bind(this.zoteroFetch) as (
      input: string | URL | Request,
      init?: RequestInit
    ) => Promise<Response>;

    // Create embedding model (typically OpenAI)
    const embeddingProvider = this.providerType === 'openai' ? createOpenAI({
      apiKey: this.apiKey,
      baseURL: this.baseUrl || undefined,
      fetch: fetchFn,
    }) : createOpenAI({
      // Fallback to OpenAI for embeddings
      apiKey: getPref('ai.openai.apiKey') as string || this.apiKey,
      baseURL: getPref('ai.openai.baseUrl') as string || undefined,
      fetch: fetchFn,
    });

    const embeddingModel = embeddingProvider('text-embedding-3-small');

    try {
      const { embedding } = await embed({
        model: embeddingModel as any,
        value: text,
      });

      return embedding;
    } catch (error: any) {
      throw error;
    }
  }

  getModel(modelId: string): AIModel | undefined {
    return this.supportedModels.find(m => m.id === modelId);
  }

  getModels(): AIModel[] {
    return this.supportedModels;
  }

  supportsToolCalling(): boolean {
    return this.supportedModels.some(m => m.supportsToolCalling);
  }

  supportsStreaming(): boolean {
    return this.supportedModels.some(m => m.supportsStreaming);
  }

  getCapabilities(): {
    toolCalling: boolean;
    streaming: boolean;
    vision: boolean;
  } {
    return {
      toolCalling: this.supportsToolCalling(),
      streaming: this.supportsStreaming(),
      vision: this.supportedModels.some(m => m.supportsVision || false),
    };
  }
}

/**
 * AI Provider Registry V2
 * Manages AI provider instances using Vercel AI SDK
 */
class AIProviderRegistry {
  private providers = new Map<string, IAIProvider>();
  private activeProviderId: string | null = null;

  register(provider: IAIProvider): void {
    this.providers.set(provider.id, provider);
  }

  unregister(id: string): void {
    this.providers.delete(id);
    if (this.activeProviderId === id) {
      this.activeProviderId = null;
    }
  }

  get(id: string): IAIProvider | undefined {
    return this.providers.get(id);
  }

  getActive(): IAIProvider | undefined {
    if (this.activeProviderId) {
      return this.providers.get(this.activeProviderId);
    }
    // Fallback: use provider for "chat" feature
    const chatProvider = this.getProviderForFeature("chat");
    if (chatProvider) {
      this.activeProviderId = ConfigManager.getProviderForFeature("chat");
      return chatProvider;
    }
    return undefined;
  }

  getActiveId(): string | null {
    return this.activeProviderId;
  }

  setActive(id: string): void {
    if (!this.providers.has(id)) {
      // Silently ignore invalid provider ID - keep current active provider
      return;
    }
    this.activeProviderId = id;
  }

  listProviders(): IAIProvider[] {
    return Array.from(this.providers.values());
  }

  listModels(providerId?: string): AIModel[] {
    if (providerId) {
      const provider = this.providers.get(providerId);
      return provider?.supportedModels || [];
    }
    return this.getAllModels();
  }

  getAllModels(): AIModel[] {
    const models: AIModel[] = [];
    for (const provider of this.providers.values()) {
      models.push(...provider.supportedModels);
    }
    return models;
  }

  // ==================== Multi-Provider Extensions ====================

  /**
   * 获取指定 ID 的 provider（动态创建，带缓存）
   * @param providerId 内置 ID 或自定义 ID
   * @returns IAIProvider 实例（可能为 null）
   */
  getProvider(providerId: string): IAIProvider | null {
    // 缓存命中
    if (this.providers.has(providerId)) {
      return this.providers.get(providerId)!;
    }

    // 获取配置
    const config = ConfigManager.getProviderConfig(providerId);
    if (!config || !config.apiKey) {
      console.error(`[AIProviderRegistry] No config for provider: ${providerId}`);
      return null;
    }

    // 推断 providerType
    let providerType: 'openai' | 'anthropic' | 'google' | 'custom';
    if (providerId === 'openai' || providerId === 'local' || (config.baseUrl?.includes('openai') || config.baseUrl?.includes('ollama'))) {
      providerType = 'openai';
    } else if (providerId === 'claude' || providerId === 'anthropic') {
      providerType = 'anthropic';
    } else if (providerId === 'gemini') {
      providerType = 'google';
    } else {
      providerType = 'custom';
    }

    // 创建 UnifiedAIProvider
    try {
      const provider = new UnifiedAIProvider({
        id: providerId,
        name: providerId,
        providerType,
        models: [], // 动态加载 models 由 provider 自己填充（通过 configure）
        defaultBaseUrl: config.baseUrl,
      });

      // 同步配置（使用空 config，实际值会从 ConfigManager 读取）
      // 这里直接调用 synchronous configureSync 避免 async 复杂性
      provider.configureSync({
        apiKey: config.apiKey!,
        baseUrl: config.baseUrl,
        model: config.model,
      });

      this.providers.set(providerId, provider);
      return provider;
    } catch (e) {
      console.error(`[AIProviderRegistry] Failed to create provider ${providerId}:`, e);
      return null;
    }
  }

  /**
   * 根据 Feature 获取对应的 provider
   * @param feature AIFeature
   * @returns IAIProvider 实例（可能为 null）
   */
  getProviderForFeature(feature: AIFeature): IAIProvider | null {
    const providerId = ConfigManager.getProviderForFeature(feature);
    return this.getProvider(providerId);
  }

  /**
   * 设置全局活跃 provider（供 UI 或 SkillManager 临时切换使用）
   * @param providerId provider ID，null 表示恢复默认
   */
  setActiveProvider(providerId: string | null): void {
    if (providerId && !this.providers.has(providerId)) {
      console.warn(`[AIProviderRegistry] Provider not loaded yet: ${providerId}`);
    }
    this.activeProviderId = providerId;
  }

  /**
   * 使指定 provider 缓存失效（配置更新时调用）
   * @param providerId provider ID
   */
  invalidateProvider(providerId: string): void {
    const provider = this.providers.get(providerId);
    if (provider) {
      // 尝试调用 destroy 清理资源
      try {
        if (typeof (provider as any).destroy === "function") {
          (provider as any).destroy();
        }
      } catch {}
      this.providers.delete(providerId);
    }

    // 如果清除的是当前活跃 provider，重置
    if (this.activeProviderId === providerId) {
      this.activeProviderId = null;
    }
  }

  /**
   * 清空所有 provider 缓存（用于退出时清理）
   */
  clearAll(): void {
    for (const [id, provider] of this.providers) {
      try {
        if (typeof (provider as any).destroy === "function") {
          (provider as any).destroy();
        }
      } catch {}
    }
    this.providers.clear();
    this.activeProviderId = null;
  }
}

const registry = new AIProviderRegistry();

export default registry;
export { UnifiedAIProvider, AIProviderRegistry };
