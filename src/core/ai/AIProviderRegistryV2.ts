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
import { log, logError } from "../../utils/logger";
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

/**
 * Streaming fetch using XMLHttpRequest for Vercel AI SDK
 */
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

    // Set headers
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
            // Ignore incomplete chunks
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

    // Yield chunks as they arrive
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

/**
 * Convert provider-specific chunk format to AIStreamChunk
 */
function convertProviderChunkToStreamChunk(data: any): AIStreamChunk | null {
  // OpenAI format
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

  // Anthropic format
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

/**
 * Unified AI Provider using Vercel AI SDK
 */
class UnifiedAIProvider implements IAIProvider {
  readonly id: string;
  readonly name: string;
  readonly supportedModels: AIModel[] = [];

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

    // Same for baseUrl
    this.baseUrl = config.baseUrl || '';
    if (!this.baseUrl) {
      this.baseUrl = await ConfigManager.getBaseUrl(this.id);
    }
    // Still empty? use default
    if (!this.baseUrl) {
      this.baseUrl = getPref(`ai.${this.id}.baseUrl` as any) as string || this.baseUrl;
    }

    // Same for model
    this.model = config.model || '';
    if (!this.model) {
      this.model = await ConfigManager.getModel(this.id);
    }
    // Still empty? use default
    if (!this.model) {
      this.model = getPref(`ai.${this.id}.model` as any) as string;
    }

    // Initialize the language model
    this.languageModel = this.createLanguageModel();

    log(`[UnifiedAIProvider] ${this.name} configured (key source: ${this.apiKey ? 'configured' : 'missing'})`);
  }

  /**
   * Synchronous configure for backward compatibility
   * @deprecated Use async configure() instead
   */
  configureSync(config: Record<string, string>): void {
    this.apiKey = config.apiKey || getPref(`ai.${this.id}.apiKey` as any) as string;
    this.baseUrl = config.baseUrl || getPref(`ai.${this.id}.baseUrl` as any) as string || this.baseUrl;
    this.model = config.model || getPref(`ai.${this.id}.model` as any) as string;

    // Initialize the language model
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
            parameters: tool.function.inputSchema || JSON.parse(tool.function.parameters || '{}'),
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
      logError(`${this.name} provider error:`, error);
      throw error;
    }
  }

  async *streamExecute(request: AIRequest): AsyncIterable<AIStreamChunk> {
    if (!this.languageModel) {
      yield { type: StreamChunkType.ERROR, error: `${this.name} provider not configured` };
      return;
    }

    if (!this.apiKey) {
      yield { type: StreamChunkType.ERROR, error: `${this.name} API key not configured` };
      return;
    }

    try {
      // Convert tools to Vercel AI SDK format (Record<string, CoreTool>)
      const tools: Record<string, any> = {};
      if (request.tools) {
        for (const tool of request.tools) {
          const toolName = tool.function.name;
          tools[toolName] = {
            description: tool.function.description,
            parameters: tool.function.inputSchema || JSON.parse(tool.function.parameters || '{}'),
          };
        }
      }

      // Use Vercel AI SDK streamText
      const result = await streamText({
        model: this.languageModel,
        messages: request.messages.map(msg => ({
          role: msg.role,
          content: msg.content,
        })),
        temperature: request.temperature ?? getPref('ai.temperature') as number,
        maxTokens: request.maxTokens ?? getPref('ai.maxTokens') as number,
        tools: Object.keys(tools).length > 0 ? tools : undefined,
      });

      // Stream text chunks
      for await (const chunk of result.textStream) {
        yield { type: StreamChunkType.CONTENT, content: chunk };
      }

      // Stream tool calls if any (toolCalls is a Promise in streamText)
      const toolCalls = await result.toolCalls;
      if (toolCalls && toolCalls.length > 0) {
        for (const tc of toolCalls) {
          yield {
            type: StreamChunkType.TOOL_CALL,
            toolCall: {
              index: 0,
              id: tc.toolCallId,
              name: tc.toolName,
              arguments: JSON.stringify(tc.args),
            },
          };
        }
      }

      // Yield final metadata
      const usage = await result.usage;
      const finishReason = await result.finishReason;

      yield {
        type: StreamChunkType.METADATA,
        metadata: {
          usage: usage ? {
            promptTokens: usage.promptTokens,
            completionTokens: usage.completionTokens,
            totalTokens: usage.totalTokens,
          } : undefined,
          finishReason: finishReason || 'stop',
        },
      };

      yield { type: StreamChunkType.DONE };
    } catch (error: any) {
      logError(`${this.name} streaming error:`, error);
      yield { type: StreamChunkType.ERROR, error: error.message };
    }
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
      logError(`${this.name} generateObject error:`, error);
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
      logError(`${this.name} embedText error:`, error);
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
class AIProviderRegistryV2 {
  private providers = new Map<string, IAIProvider>();
  private activeProviderId: string | null = null;

  /**
   * Register a provider
   */
  register(provider: IAIProvider): void {
    this.providers.set(provider.id, provider);
    log(`Registered AI provider: ${provider.name} (${provider.id})`);
  }

  /**
   * Unregister a provider
   */
  unregister(id: string): void {
    this.providers.delete(id);
    if (this.activeProviderId === id) {
      this.activeProviderId = null;
    }
    log(`Unregistered AI provider: ${id}`);
  }

  /**
   * Get a provider by ID
   */
  get(id: string): IAIProvider | undefined {
    return this.providers.get(id);
  }

  /**
   * Get the active provider
   */
  getActive(): IAIProvider | undefined {
    if (this.activeProviderId) {
      return this.providers.get(this.activeProviderId);
    }
    return undefined;
  }

  /**
   * Set the active provider
   */
  setActive(id: string): void {
    if (!this.providers.has(id)) {
      throw new Error(`Provider not found: ${id}`);
    }
    this.activeProviderId = id;
    log(`Active AI provider set to: ${id}`);
  }

  /**
   * List all registered providers
   */
  listProviders(): IAIProvider[] {
    return Array.from(this.providers.values());
  }

  /**
   * Get all models from all providers
   */
  getAllModels(): AIModel[] {
    const models: AIModel[] = [];
    for (const provider of this.providers.values()) {
      models.push(...provider.supportedModels);
    }
    return models;
  }
}

// Create singleton instance
const registryV2 = new AIProviderRegistryV2();

// Export as default
export default registryV2;
export { UnifiedAIProvider, AIProviderRegistryV2 };
