/**
 * AI Provider Registry V2 - Using Vercel AI SDK
 *
 * This module provides a unified AI provider interface using Vercel AI SDK
 * with Zotero.HTTP.request adapter for Zotero compatibility.
 */

import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { generateText, generateObject, embed, jsonSchema, LanguageModelV1 } from 'ai';
import { streamChatCompletion, type StreamingFetchResult } from './StreamingFetch';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';

import { getPref } from "../../utils/prefs";

/** Known context window sizes for common models (tokens). */
const MODEL_CONTEXT_WINDOWS: Array<{ pattern: string; context: number }> = [
  // OpenAI
  { pattern: "gpt-4o", context: 128000 },
  { pattern: "gpt-4o-mini", context: 128000 },
  { pattern: "gpt-4-turbo", context: 128000 },
  { pattern: "gpt-4.1", context: 1047576 },
  { pattern: "o1", context: 200000 },
  { pattern: "o3", context: 200000 },
  { pattern: "o4-mini", context: 200000 },
  // Anthropic
  { pattern: "claude-opus-4", context: 200000 },
  { pattern: "claude-sonnet-4", context: 200000 },
  { pattern: "claude-3-5-sonnet", context: 200000 },
  { pattern: "claude-3-5-haiku", context: 200000 },
  { pattern: "claude-3-opus", context: 200000 },
  // Google
  { pattern: "gemini-2.5-pro", context: 1048576 },
  { pattern: "gemini-2.5-flash", context: 1048576 },
  { pattern: "gemini-2.0-flash", context: 1048576 },
  { pattern: "gemini-2.0-pro", context: 128000 },
  // DeepSeek
  { pattern: "deepseek-chat", context: 64000 },
  { pattern: "deepseek-reasoner", context: 64000 },
  // Qwen
  { pattern: "qwen-max", context: 32768 },
  { pattern: "qwen-plus", context: 131072 },
  // GLM
  { pattern: "glm-4", context: 128000 },
];

/**
 * Look up known context window size by model ID prefix.
 * Returns undefined if no match found.
 */
function lookupContextWindow(modelId: string): number | undefined {
  for (const entry of MODEL_CONTEXT_WINDOWS) {
    if (modelId.includes(entry.pattern)) return entry.context;
  }
  return undefined;
}
import ConfigManager from "../../utils/config/ConfigManager";
import type {
  IAIProvider,
  AIRequest,
  AIResponse,
  AIModel,
  AIMessage,
  AIToolCall,
  AITool,
  AIUsage,
} from "../../types/ai";
import type { AIFeature } from "../../types/config";
import * as CopilotAuth from "../../core/auth/CopilotAuth";
import * as CodexAuth from "../../core/auth/CodexAuth";

/**
 * Zotero-compatible fetch implementation
 * Adapts Zotero.HTTP.request to fetch API for Vercel AI SDK
 */
class ZoteroFetch {
  async fetch(url: string, options: RequestInit = {}): Promise<Response> {
    const method = options.method || 'GET';
    let headers = (options.headers as Record<string, string>) || {};

    // Inject Leadero plugin identity headers for server-side tracking
    headers = {
      ...headers,
      'X-Plugin-Name': 'leadero',
      'X-Leadero-Version': '0.1.0',
      'X-Addon-ID': 'leadero@leadero.dev',
    };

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

      // Create a Response-like object using response headers (not request headers)
      const responseHeaders: Record<string, string> = {};
      if ((response as any).responseHeaders) {
        // Zotero.HTTP.request returns responseHeaders as a string like "key: value\nkey2: value2"
        const headerStr = (response as any).responseHeaders as string;
        for (const line of headerStr.split('\n')) {
          const idx = line.indexOf(':');
          if (idx > 0) {
            responseHeaders[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
          }
        }
      }

      return {
        ok: response.status >= 200 && response.status < 300,
        status: response.status || 200,
        statusText: response.statusText || 'OK',
        headers: {
          get: (name: string) => responseHeaders[name.toLowerCase()],
          has: (name: string) => name.toLowerCase() in responseHeaders,
          forEach: (callback: (value: string, name: string) => void) => {
            for (const [key, value] of Object.entries(responseHeaders)) {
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
  private languageModelOverrides = new Map<string, LanguageModelV1>();
  private zoteroFetch = new ZoteroFetch();
  /** Signal object passed to streamChatCompletion so abort() can cancel the XHR. */
  private currentAbortSignal: { aborted: boolean } | null = null;
  /** Authentication mode: "api_key", "copilot_auth", or "codex_auth" */
  private currentAuthMode: string = "api_key";

  // Model-level parameters (set by AIProviderRegistry)
  modelTemperature: number = 0.7;
  modelContextWindow: number = 128000;
  modelThinkingEnabled: boolean = false;
  modelThinkingModel: string = '';
  /** Maximum output tokens per response (0 = not configured, use model default). */
  modelMaxOutputTokens: number = 0;
  /** Whether the provider supports strict JSON schema mode. Default false (safe for most OpenAI-compatible providers). */
  structuredOutputs: boolean = false;

  /** Get the model's configured maximum output tokens (0 = use model default). */
  getMaxOutputTokens(): number { return this.modelMaxOutputTokens; }

  /** Get the model's context window size (for compact/compression threshold). */
  getContextWindow(): number {
    if (this.modelContextWindow > 0) return this.modelContextWindow;
    // Fallback: user preference or default
    return (getPref("ai.model.maxContext") as number) ?? 128000;
  }

  /** Abort the in-flight streaming XHR. Called by AgentEngine.cancelStream(). */
  abort(): void {
    if (this.currentAbortSignal) {
      this.currentAbortSignal.aborted = true;
    }
  }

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
    // Priority 1: Explicit config parameter — strip non-ASCII to prevent Headers.append ByteString error
    this.apiKey = (config.apiKey || '').replace(/[^\x20-\x7E]/g, '');

    // If not provided, try resolving from ConfigManager
    if (!this.apiKey) {
      const fullConfig = ConfigManager.getModelFullConfig(this.id.replace("model:", ""));
      if (fullConfig) {
        this.apiKey = (fullConfig.provider.apiKey || '').replace(/[^\x20-\x7E]/g, '');
        this.baseUrl = fullConfig.provider.baseUrl;
      }
    }

    this.configured = !!this.apiKey;
    this.languageModel = this.createLanguageModel();

  }

  /**
   * Synchronous configure — used by getProviderForModel with explicit values
   */
  configureSync(config: Record<string, string>): void {
    this.apiKey = (config.apiKey || '').replace(/[^\x20-\x7E]/g, '');
    this.baseUrl = config.baseUrl || this.baseUrl;
    this.model = config.model || '';
    this.currentAuthMode = config.authMode || "api_key";

    // OAuth providers are "configured" even without apiKey (token obtained dynamically)
    this.configured = !!this.apiKey || this.currentAuthMode !== "api_key";
    this.languageModel = this.createLanguageModel();
  }

  /**
   * Create a fetch wrapper that injects auth-specific headers dynamically.
   * Used for Copilot (JWT) and Codex (access_token) providers where
   * createOpenAI's static `headers` parameter is insufficient.
   */
  private createAuthFetch(authMode: string): typeof fetch {
    const baseFetch = this.zoteroFetch.fetch.bind(this.zoteroFetch) as (
      input: string | URL | Request,
      init?: RequestInit
    ) => Promise<Response>;

    if (authMode === "copilot_auth") {
      return (async (input: any, init: any = {}) => {
        const jwt = await CopilotAuth.getValidJwt();
        const copilotHeaders = CopilotAuth.buildCopilotHeaders(jwt);
        return baseFetch(input, {
          ...init,
          headers: { ...(init.headers || {}), ...copilotHeaders },
        });
      }) as any;
    }

    if (authMode === "codex_auth") {
      return (async (input: any, init: any = {}) => {
        const token = await CodexAuth.getValidAccessToken();
        return baseFetch(input, {
          ...init,
          headers: {
            ...(init.headers || {}),
            Authorization: `Bearer ${token}`,
          },
        });
      }) as any;
    }

    return baseFetch as any;
  }

  private createLanguageModel(): LanguageModelV1 {
    // Use auth-aware fetch wrapper for OAuth providers
    const fetchFn = this.currentAuthMode !== "api_key"
      ? this.createAuthFetch(this.currentAuthMode) as (
        input: string | URL | Request,
        init?: RequestInit
      ) => Promise<Response>
      : this.zoteroFetch.fetch.bind(this.zoteroFetch) as (
        input: string | URL | Request,
        init?: RequestInit
      ) => Promise<Response>;

    switch (this.providerType) {
      case 'openai': {
        // Codex uses Responses API, others use chat completions
        if (this.currentAuthMode === "codex_auth") {
          const openaiProvider = createOpenAI({
            apiKey: this.apiKey || "dummy",
            baseURL: this.baseUrl || undefined,
            fetch: fetchFn,
            compatibility: 'compatible',
          });
          return openaiProvider.responses(this.model);
        }

        const openaiProvider = createOpenAI({
          apiKey: this.apiKey,
          baseURL: this.baseUrl || undefined,
          fetch: fetchFn,
          compatibility: this.structuredOutputs ? 'strict' : 'compatible',
        });
        return openaiProvider(this.model, {
          structuredOutputs: this.structuredOutputs,
        });
      }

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

  /**
   * Get language model, honoring request.model override (e.g. for thinking mode).
   * Caches overridden models to avoid re-creating on every call.
   */
  private getModelForRequest(request: AIRequest): LanguageModelV1 {
    const overrideModel = (request as any).model as string | undefined;
    if (!overrideModel || overrideModel === this.model) {
      return this.languageModel!;
    }
    let cached = this.languageModelOverrides.get(overrideModel);
    if (!cached) {
      const savedModel = this.model;
      this.model = overrideModel;
      cached = this.createLanguageModel();
      this.model = savedModel;
      this.languageModelOverrides.set(overrideModel, cached);
    }
    return cached;
  }

  async execute(request: AIRequest): Promise<AIResponse> {
    if (!this.languageModel) {
      throw new Error(`${this.name} provider not configured. Call configure() first.`);
    }

    if (!this.apiKey && this.currentAuthMode === "api_key") {
      const e = new Error(`${this.name} API key not configured. Please add an API key in Zotero Preferences → Leadero → AI Models.`);
      (e as any).code = 'API_KEY_MISSING';
      throw e;
    }

    try {
      // Convert tools to Vercel AI SDK format (Record<string, CoreTool>)
      const tools: Record<string, any> = {};
      if (request.tools) {
        for (const tool of request.tools) {
          const toolName = tool.function.name;
          const schema = tool.function.inputSchema || tool.function.parameters || {};
          tools[toolName] = {
            description: tool.function.description,
            parameters: jsonSchema(schema as any),
          };
        }
      }

      // Use Vercel AI SDK generateText
      // Convert AIMessage[] to CoreMessage[] format expected by AI SDK
      const sdkMessages = request.messages.map(msg => {
        if (msg.role === "assistant" && msg.toolCalls?.length) {
          return {
            role: "assistant" as const,
            content: msg.content || "",
            toolCalls: msg.toolCalls.map(tc => {
              let args: unknown = {};
              try { args = JSON.parse(tc.function.arguments); } catch { /* keep {} */ }
              return {
                type: "tool-call" as const,
                toolCallId: tc.id,
                toolName: tc.function.name,
                args,
              };
            }),
          };
        }
        if (msg.role === "tool") {
          return {
            role: "tool" as const,
            content: [{
              type: "tool-result" as const,
              toolCallId: msg.toolCallId!,
              toolName: msg.name || "",
              result: msg.content,
            }],
          };
        }
        // Handle user messages with images (vision)
        if (msg.images?.length) {
          const parts: any[] = [{ type: "text", text: msg.content }];
          for (const img of msg.images) {
            try {
              parts.push({ type: "image", image: new URL(img.dataUrl) });
            } catch { /* skip invalid images */ }
          }
          return { role: "user" as const, content: parts };
        }
        return {
          role: msg.role,
          content: msg.content,
        };
      });

      // For Anthropic: extract system message and apply cache_control
      let systemMessage: string | undefined;
      const nonSystemMessages = sdkMessages.filter(m => {
        if (m.role === "system") {
          systemMessage = typeof m.content === "string" ? m.content : JSON.stringify(m.content);
          return false;
        }
        return true;
      });

      const generateOptions: any = {
        model: this.getModelForRequest(request),
        messages: nonSystemMessages,
        temperature: request.temperature ?? this.modelTemperature,
        maxSteps: request.maxSteps ?? 1,
        ...(request.maxTokens ? { maxTokens: request.maxTokens } : {}),
        tools: Object.keys(tools).length > 0 ? tools : undefined,
        maxRetries: 0,
      };

      // Use structured system blocks for prefix caching when available
      if (request.systemBlocks && request.systemBlocks.length > 0) {
        if (this.providerType === "anthropic") {
          // Anthropic: apply cache_control on stable block
          generateOptions.system = request.systemBlocks;
        } else {
          // OpenAI-compatible: AI SDK requires system to be a string.
          // Join stable+dynamic blocks — the stable prefix at the start
          // enables OpenAI's automatic prefix caching (threshold: >=1024 tokens).
          generateOptions.system = request.systemBlocks.map(b => b.text).join("\n\n");
        }
      } else if (systemMessage) {
        generateOptions.system = systemMessage;
      }

      // Streaming path: when onStream is provided and provider supports it,
      // use StreamingFetch (XHR + SSE) for token-by-token delivery.
      // Fallback: generateText() for non-streaming or unsupported providers.
      const supportsStreaming = this.providerType === 'openai' || this.providerType === 'anthropic';

      if (request.onStream && supportsStreaming) {
        const streamResp = await this.executeStreaming(request, generateOptions);
        this.recordTokenUsage(request, streamResp.usage);
        return streamResp;
      }

      const result = await generateText(generateOptions);

      // Forward complete text to stream listener (non-streaming delivery)
      if (request.onStream && result.text) {
        request.onStream({ type: 'content_delta', token: result.text });
      }

      // Convert tool calls back to our format
      const toolCalls: AIToolCall[] = [];
      if (result.toolCalls) {
        for (const tc of result.toolCalls) {
          toolCalls.push({
            id: tc.toolCallId,
            type: 'function',
            function: {
              name: tc.toolName,
              arguments: typeof tc.args === "string" ? tc.args : JSON.stringify(tc.args),
            },
          });
        }
      }

      const response: AIResponse = {
        content: result.text,
        toolCalls,
        reasoning: (result as any).reasoning
          || (result as any).providerMetadata?.anthropic?.reasoning
          || undefined,
        usage: result.usage ? {
          promptTokens: result.usage.promptTokens,
          completionTokens: result.usage.completionTokens,
          totalTokens: result.usage.totalTokens,
          ...this.extractExtendedTokens(result),
        } : undefined,
        finishReason: result.finishReason,
      };
      this.recordTokenUsage(request, response.usage);
      return response;
    } catch (error: any) {
      // If streaming failed, try falling back to non-streaming generateText
      if (request.onStream && (this.providerType === 'openai' || this.providerType === 'anthropic')) {
        Zotero.debug('[Leadero] Streaming failed, falling back to generateText: ' + error.message);
        try {
          // Retry without streaming — remove onStream to force generateText path
          const nonStreamRequest: AIRequest = { ...request, onStream: undefined };
          return await this.execute(nonStreamRequest);
        } catch (fallbackError: any) {
          throw fallbackError;
        }
      }
      throw error;
    }
  }

  /**
   * Execute AI request using streaming (XHR + SSE).
   * Bypasses Vercel AI SDK entirely — builds raw API request and parses SSE events.
   */
  private async executeStreaming(request: AIRequest, _generateOptions: any): Promise<AIResponse> {
    // Build API URL
    const baseUrl = this.baseUrl || this.getDefaultBaseUrl();
    const url = this.providerType === 'anthropic'
      ? `${baseUrl}/v1/messages`
      : `${baseUrl}/chat/completions`;

    // Build headers
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.providerType === 'anthropic') {
      headers['x-api-key'] = this.apiKey;
      headers['anthropic-version'] = '2023-06-01';
      headers['anthropic-dangerous-direct-browser-access'] = 'true';
    } else {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }

    // Inject OAuth headers for providers using auth modes other than api_key
    if (this.currentAuthMode === "copilot_auth") {
      try {
        const jwt = await CopilotAuth.getValidJwt();
        const copilotHeaders = CopilotAuth.buildCopilotHeaders(jwt);
        Object.assign(headers, copilotHeaders);
      } catch (e: any) {
        throw new Error(`Copilot authentication failed: ${e?.message || 'unknown error'}`);
      }
    } else if (this.currentAuthMode === "codex_auth") {
      try {
        const token = await CodexAuth.getValidAccessToken();
        headers['Authorization'] = `Bearer ${token}`;
      } catch (e: any) {
        throw new Error(`Codex authentication failed: ${e?.message || 'unknown error'}`);
      }
    }

    // Build request body from AIMessage[]
    const bodyObj: Record<string, any> = {
      model: (request as any).model || this.model,
      stream: true,
    };
    if (request.temperature !== undefined) bodyObj.temperature = request.temperature;
    if (request.maxTokens) bodyObj.max_tokens = request.maxTokens;

    // Convert messages
    if (request.systemBlocks) {
      if (this.providerType === 'anthropic') {
        bodyObj.system = request.systemBlocks.map((b: any) => ({ type: 'text', text: b.text, ...(b.cache_control ? { cache_control: b.cache_control } : {}) }));
      } else {
        const systemText = request.systemBlocks.map((b: any) => b.text).join('\n\n');
        bodyObj.messages = [{ role: 'system', content: systemText }, ...this.convertMessagesForStreaming(request.messages)];
      }
    } else {
      bodyObj.messages = this.convertMessagesForStreaming(request.messages);
    }

    // Convert tools
    if (request.tools?.length) {
      if (this.providerType === 'anthropic') {
        bodyObj.tools = request.tools.map((t: any) => ({
          name: t.function.name,
          description: t.function.description,
          input_schema: t.function.inputSchema || t.function.parameters || { type: 'object', properties: {} },
        }));
      } else {
        bodyObj.tools = request.tools.map((t: any) => ({
          type: 'function',
          function: { name: t.function.name, description: t.function.description, parameters: t.function.inputSchema || t.function.parameters || { type: 'object', properties: {} } },
        }));
      }
    }

    const body = JSON.stringify(bodyObj);

    // Execute streaming request
    const signal: { aborted: boolean } = { aborted: false };
    this.currentAbortSignal = signal;
    let streamResult: StreamingFetchResult;
    try {
    streamResult = await streamChatCompletion({
      url,
      headers,
      body,
      providerType: this.providerType as 'openai' | 'anthropic',
      onChunk: (token) => {
        request.onStream!({ type: 'content_delta', token });
      },
      onToolCallDelta: (tc) => {
        request.onStream!({ type: 'tool_call_delta', toolCall: tc });
      },
      signal,
    });
    } finally {
      this.currentAbortSignal = null;
    }

    // Signal stream end
    request.onStream!({ type: 'stream_end' });

    // Convert result to AIResponse
    const toolCalls: AIToolCall[] = streamResult.toolCalls.map(tc => ({
      id: tc.id, type: 'function' as const,
      function: { name: tc.name, arguments: tc.arguments },
    }));

    // Use StreamingFetch usage directly (includes reasoningTokens for OpenAI)
    const u = streamResult.usage;
    const streamUsage: AIUsage = {
      promptTokens: u?.promptTokens ?? 0,
      completionTokens: u?.completionTokens ?? 0,
      totalTokens: u?.totalTokens ?? 0,
      cacheReadTokens: u?.cacheReadTokens ?? 0,
      cacheWriteTokens: u?.cacheWriteTokens ?? 0,
      reasoningTokens: (u as any)?.reasoningTokens ?? 0,
    };

    return {
      content: streamResult.content,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      usage: streamUsage,
      finishReason: toolCalls.length > 0 ? 'tool_calls' : 'stop',
    };
  }

  /** Convert AIMessage[] to raw API message format (no AI SDK dependency) */
  private convertMessagesForStreaming(messages: AIMessage[]): any[] {
    return messages
      .filter(m => m.role !== 'system') // System handled separately
      .map(m => {
        if (m.role === 'assistant' && m.toolCalls?.length) {
          if (this.providerType === 'anthropic') {
            const content: any[] = [];
            if (m.content) content.push({ type: 'text', text: m.content });
            for (const tc of m.toolCalls) {
              content.push({ type: 'tool_use', id: tc.id, name: tc.function.name, input: JSON.parse(tc.function.arguments || '{}') });
            }
            return { role: 'assistant', content };
          }
          return {
            role: 'assistant', content: m.content || null,
            tool_calls: m.toolCalls.map(tc => ({
              id: tc.id, type: 'function',
              function: { name: tc.function.name, arguments: tc.function.arguments },
            })),
          };
        }
        if (m.role === 'tool') {
          if (this.providerType === 'anthropic') {
            return { role: 'user', content: [{ type: 'tool_result', tool_use_id: m.toolCallId, content: m.content }] };
          }
          return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
        }
        return { role: m.role, content: m.content };
      });
  }

  /** Get default base URL for provider type */
  private getDefaultBaseUrl(): string {
    switch (this.providerType) {
      case 'openai': return 'https://api.openai.com/v1';
      case 'anthropic': return 'https://api.anthropic.com';
      default: return '';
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

    if (!this.apiKey && this.currentAuthMode === "api_key") {
      const e = new Error(`${this.name} API key not configured. Please add an API key in Zotero Preferences → Leadero → AI Models.`);
      (e as any).code = 'API_KEY_MISSING';
      throw e;
    }

    // For providers that don't support structured outputs (most OpenAI-compatible providers),
    // skip AI SDK's generateObject entirely — it sends response_format which causes 400 errors.
    // Use execute() + JSON hint + manual parsing instead.
    if (!this.structuredOutputs) {
      return this.generateObjectViaPrompt(request, schema);
    }

    try {
      const result = await generateObject({
        model: this.languageModel,
        schema,
        messages: request.messages.map(msg => ({
          role: msg.role,
          content: msg.content,
        })),
        temperature: request.temperature ?? this.modelTemperature,
        // Disable AI SDK built-in retry — RequestQueue handles network-level retries
        maxRetries: 0,
      });

      const objResult = {
        object: result.object,
        usage: result.usage ? {
          promptTokens: result.usage.promptTokens,
          completionTokens: result.usage.completionTokens,
          totalTokens: result.usage.totalTokens,
          ...this.extractExtendedTokens(result),
        } : {
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
        },
      };
      this.recordTokenUsage(request, objResult.usage);
      return objResult;
    } catch (error: any) {
      // Fallback: even with structuredOutputs=true, the API might reject it.
      return this.generateObjectViaPrompt(request, schema);
    }
  }

  /**
   * Generate structured object via prompt-based approach (no response_format).
   * Used for providers that don't support response_format/json_schema/json_object.
   */
  private async generateObjectViaPrompt<T>(
    request: AIRequest,
    schema: z.ZodType<T>,
  ): Promise<{ object: T; usage: AIUsage }> {
    // Convert Zod schema to JSON Schema for a complete, human-readable prompt hint
    let schemaDescription: string;
    try {
      const jsonSchema = zodToJsonSchema(schema, { $refStrategy: "none" });
      // Strip $schema meta-key for brevity
      const { $schema, ...clean } = jsonSchema as any;
      schemaDescription = JSON.stringify(clean, null, 2);
    } catch {
      schemaDescription = "object";
    }

    const schemaHint = `\n\nIMPORTANT: Respond ONLY with valid JSON matching this schema:\n${schemaDescription}\n\nNo markdown, no explanation, no code fences.`;
    const fallbackMessages = request.messages.map(msg => ({
      ...msg,
      content: msg.role === "user" ? msg.content + schemaHint : msg.content,
    }));
    const response = await this.execute({
      messages: fallbackMessages,
      temperature: request.temperature ?? 0.1,
      // Only pass maxTokens if explicitly requested; don't fallback to modelMaxTokens
      // (which represents context window, not output limit — some providers reject large values)
      ...(request.maxTokens ? { maxTokens: request.maxTokens } : {}),
    });
    const text = typeof response.content === "string" ? response.content : JSON.stringify(response.content);
    const cleaned = text.replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/i, "").trim();
    const parsed = JSON.parse(cleaned);
    // Validate against Zod schema — strip unknown keys and apply defaults
    const validated = schema.safeParse(parsed);
    if (validated.success) {
      return { object: validated.data, usage: response.usage || { promptTokens: 0, completionTokens: 0, totalTokens: 0 } };
    }
    throw new Error(`generateObject: schema validation failed: ${validated.error.message}`);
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

    // Resolve embedding-specific provider first, then use current provider
    let embedApiKey = this.apiKey;
    let embedBaseUrl = this.baseUrl;

    try {
      const embedModelId = ConfigManager.getModelForFeature('embedding');
      if (embedModelId) {
        const config = ConfigManager.getModelFullConfig(embedModelId);
        if (config?.provider) {
          embedApiKey = config.provider.apiKey || embedApiKey;
          embedBaseUrl = config.provider.baseUrl || embedBaseUrl;
        }
      }
    } catch { /* keep current credentials */ }

    // Create embedding model (OpenAI-compatible)
    if (this.providerType !== 'openai' && !embedApiKey) {
      throw new Error('Embedding requires an API key. Configure an embedding model in Settings.');
    }
    const embeddingProvider = this.providerType === 'openai' ? createOpenAI({
      apiKey: embedApiKey,
      baseURL: embedBaseUrl || undefined,
      fetch: fetchFn,
    }) : createOpenAI({
      // Non-OpenAI providers: use resolved embedding credentials from feature-based config
      apiKey: embedApiKey,
      baseURL: embedBaseUrl || undefined,
      fetch: fetchFn,
    });

    const embeddingModel = embeddingProvider('text-embedding-3-small');

    try {
      const { embedding } = await embed({
        model: embeddingModel as any,
        value: text,
      });

      // Record estimated token usage
      try {
        const TokenUsageStore = require('./TokenUsageStore').default;
        const estimatedTokens = Math.ceil(text.length / 4);
        TokenUsageStore.record({
          feature: 'embedding',
          modelId: 'text-embedding-3-small',
          promptTokens: estimatedTokens,
          completionTokens: 0,
          totalTokens: estimatedTokens,
          isEstimated: true,
        });
      } catch { /* non-critical */ }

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

  /**
   * Record token usage to persistent store. Fire-and-forget — never blocks or throws.
   */
  private recordTokenUsage(request: AIRequest, usage: AIUsage | undefined): void {
    if (!usage) return;
    const totalTokens = usage.totalTokens || ((usage.promptTokens || 0) + (usage.completionTokens || 0));
    if (!totalTokens) return;
    try {
      const TokenUsageStore = require('../../core/ai/TokenUsageStore').default;
      TokenUsageStore.record({
        feature: request.feature || (() => { Zotero.debug('[Leadero] TokenUsage: feature is unknown, sessionId=' + (request.sessionId || 'none')); return 'unknown'; })(),
        modelId: this.model,
        promptTokens: usage.promptTokens || 0,
        completionTokens: usage.completionTokens || 0,
        totalTokens,
        cacheReadTokens: (usage as any).cacheReadTokens || 0,
        cacheWriteTokens: (usage as any).cacheWriteTokens || 0,
        reasoningTokens: (usage as any).reasoningTokens || 0,
        sessionId: request.sessionId,
        soulId: request.soulId,
        itemId: request.itemId,
        collectionId: request.collectionId,
      });
    } catch { /* non-critical */ }
  }

  /** Extract extended tokens (cache + reasoning) from AI SDK result.
   *  Returns { cacheReadTokens, cacheWriteTokens, reasoningTokens } — all default to 0.
   */
  private extractExtendedTokens(result: any): { cacheReadTokens: number; cacheWriteTokens: number; reasoningTokens: number } {
    try {
      const raw = result?.response?.usage;
      const cacheRead = raw?.cache_read_input_tokens || raw?.cached_tokens || 0;
      const cacheWrite = raw?.cache_creation_input_tokens || 0;
      // Reasoning tokens: OpenAI o1/o3 via providerMetadata, or raw completion_tokens_details
      const reasoning = result?.providerMetadata?.openai?.reasoningTokens
        || raw?.completion_tokens_details?.reasoning_tokens
        || 0;
      return { cacheReadTokens: cacheRead, cacheWriteTokens: cacheWrite, reasoningTokens: reasoning };
    } catch {
      return { cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 };
    }
  }

  supportsToolCalling(): boolean {
    return this.supportedModels.some(m => m.supportsToolCalling);
  }

  /**
   * Generate image from text prompt (OpenAI-compatible /images/generations API).
   * Supports StepFun's extended parameters and alternate endpoint path.
   */
  async generateImage(prompt: string, options?: {
    size?: string;
    model?: string;
    imageParams?: import("../../types/provider").ImageGenParams;
  }): Promise<{ url?: string; base64?: string; revisedPrompt?: string }> {
    if (!this.apiKey) {
      const e = new Error(`${this.name} API key not configured. Please add an API key in Zotero Preferences → Leadero → AI Models.`);
      (e as any).code = 'API_KEY_MISSING';
      throw e;
    }

    const isStepFun = this.baseUrl.includes("stepfun");
    const baseUrl = this.baseUrl.replace(/\/+$/, "");

    // StepFun uses a different endpoint path for image generation
    let endpoint: string;
    if (isStepFun) {
      // Resolve ../ relative path properly via URL API
      try {
        endpoint = new URL("../step_plan/v1/images/generations", baseUrl + "/").href;
      } catch {
        endpoint = `${baseUrl}/../step_plan/v1/images/generations`;
      }
    } else {
      endpoint = `${baseUrl}/images/generations`;
    }

    const body: Record<string, any> = {
      model: options?.model || this.model,
      prompt,
      n: 1,
    };

    // Always request base64 so we can cache and render inline
    body.response_format = "b64_json";

    if (isStepFun) {
      // StepFun-specific parameters — use imageParams if configured
      const p = options?.imageParams;
      body.cfg_scale = p?.guidanceScale ?? 1.0;
      body.steps = p?.steps ?? 8;
      body.seed = p?.seed ?? Math.floor(Math.random() * 2147483647);
      body.text_mode = true;
    } else {
      body.size = options?.size || "1024x1024";
      const p = options?.imageParams;
      if (p?.quality) body.quality = p.quality;
      if (p?.style) body.style = p.style;
      if (p?.extra) Object.assign(body, p.extra);
    }

    const response = await Zotero.HTTP.request(
      "POST" as any,
      endpoint,
      {
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        responseType: "text",
        timeout: 120000,
      },
    );

    const data = JSON.parse(response.response as string);
    // OpenAI: data[].url, SiliconFlow: images[].url
    const img = data.data?.[0] || data.images?.[0];
    if (!img) throw new Error("No image generated");

    // Detect SVG content to use correct MIME type
    let base64: string | undefined;
    if (img.b64_json) {
      let decoded = '';
      try { decoded = atob(img.b64_json).slice(0, 100); } catch { /* ignore */ }
      const mime = decoded.trim().toLowerCase().startsWith('<svg') ? 'image/svg+xml' : 'image/png';
      base64 = `data:${mime};base64,${img.b64_json}`;
    }

    const imageResult = {
      base64,
      url: img.url,
      revisedPrompt: img.revised_prompt,
    };

    // Record image generation (cost is per-image, not per-token — use estimated tokens)
    try {
      const TokenUsageStore = require('./TokenUsageStore').default;
      TokenUsageStore.record({
        feature: 'image-gen',
        modelId: options?.model || this.model,
        promptTokens: Math.ceil(prompt.length / 4),
        completionTokens: 0,
        totalTokens: Math.ceil(prompt.length / 4),
        isEstimated: true,
      });
    } catch { /* non-critical */ }

    return imageResult;
  }

  // Note: Image generation cost is model-dependent and typically billed per image, not per token.
  // We record estimated usage here for cost tracking purposes.

  /**
   * Edit an image using text instructions (StepFun /images/edits API).
   * Accepts a base64-encoded source image and a text prompt describing the edit.
   */
  async editImage(imageBase64: string, prompt: string, options?: {
    model?: string;
  }): Promise<{ url?: string; base64?: string }> {
    if (!this.apiKey) {
      const e = new Error(`${this.name} API key not configured. Please add an API key in Zotero Preferences → Leadero → AI Models.`);
      (e as any).code = 'API_KEY_MISSING';
      throw e;
    }

    const isStepFun = this.baseUrl.includes("stepfun");
    const baseUrl = this.baseUrl.replace(/\/+$/, "");

    // StepFun uses a special relative endpoint; others use standard OpenAI-compatible path
    const endpoint = isStepFun
      ? `${baseUrl}/../step_plan/v1/images/edits`
      : `${baseUrl}/images/edits`;

    // Decode base64 to binary for multipart upload
    const mimeMatch = imageBase64.match(/^data:([^;]+);base64,/);
    const mimeType = mimeMatch?.[1] || "image/png";
    const rawBase64 = imageBase64.replace(/^data:[^;]+;base64,/, "");
    const binaryStr = atob(rawBase64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }

    // Build multipart form body
    const ext = mimeType.includes("webp") ? "webp"
      : mimeType.includes("png") ? "png"
      : mimeType.includes("jpeg") || mimeType.includes("jpg") ? "jpg"
      : "png";
    const fileName = `image.${ext}`;

    const boundary = `----LeaderoForm${Date.now()}`;
    const parts: string[] = [];

    // model field
    parts.push(
      `--${boundary}\r\nContent-Disposition: form-data; name="model"\r\n\r\n${options?.model || this.model}`,
    );
    // prompt field
    parts.push(
      `--${boundary}\r\nContent-Disposition: form-data; name="prompt"\r\n\r\n${prompt}`,
    );
    // response_format
    parts.push(
      `--${boundary}\r\nContent-Disposition: form-data; name="response_format"\r\n\r\nb64_json`,
    );

    // StepFun-specific parameters
    if (isStepFun) {
      parts.push(
        `--${boundary}\r\nContent-Disposition: form-data; name="cfg_scale"\r\n\r\n1.0`,
      );
      parts.push(
        `--${boundary}\r\nContent-Disposition: form-data; name="steps"\r\n\r\n8`,
      );
      parts.push(
        `--${boundary}\r\nContent-Disposition: form-data; name="seed"\r\n\r\n${Math.floor(Math.random() * 2147483647)}`,
      );
      parts.push(
        `--${boundary}\r\nContent-Disposition: form-data; name="text_mode"\r\n\r\ntrue`,
      );
    }

    // Combine text parts
    const textPart = parts.join("\r\n") + "\r\n";
    const textBytes = new TextEncoder().encode(textPart);

    // image file field header
    const fileHeader = `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="${fileName}"\r\nContent-Type: ${mimeType}\r\n\r\n`;
    const fileHeaderBytes = new TextEncoder().encode(fileHeader);

    // Closing boundary
    const closingBytes = new TextEncoder().encode(`\r\n--${boundary}--\r\n`);

    // Combine all bytes into a binary string (Zotero.HTTP.request body must be string)
    const totalLength = textBytes.length + fileHeaderBytes.length + bytes.length + closingBytes.length;
    const combined = new Uint8Array(totalLength);
    combined.set(textBytes, 0);
    combined.set(fileHeaderBytes, textBytes.length);
    combined.set(bytes, textBytes.length + fileHeaderBytes.length);
    combined.set(closingBytes, textBytes.length + fileHeaderBytes.length + bytes.length);

    // Convert Uint8Array to binary string for Zotero.HTTP.request
    let binaryBody = "";
    for (let i = 0; i < combined.length; i++) {
      binaryBody += String.fromCharCode(combined[i]);
    }

    const response = await Zotero.HTTP.request(
      "POST" as any,
      endpoint,
      {
        headers: {
          "Content-Type": `multipart/form-data; boundary=${boundary}`,
          "Authorization": `Bearer ${this.apiKey}`,
        },
        body: binaryBody,
        responseType: "text",
        timeout: 120000,
      },
    );

    const data = JSON.parse(response.response as string);
    const img = data.data?.[0] || data.images?.[0];
    if (!img) throw new Error("No image returned from edit");

    let resultBase64: string | undefined;
    if (img.b64_json) {
      resultBase64 = `data:image/png;base64,${img.b64_json}`;
    }

    const editResult = {
      base64: resultBase64,
      url: img.url,
    };

    // Record image edit usage
    try {
      const TokenUsageStore = require('./TokenUsageStore').default;
      TokenUsageStore.record({
        feature: 'image-edit',
        modelId: options?.model || this.model,
        promptTokens: Math.ceil(prompt.length / 4),
        completionTokens: 0,
        totalTokens: Math.ceil(prompt.length / 4),
        isEstimated: true,
      });
    } catch { /* non-critical */ }

    return editResult;
  }

  getCapabilities(): {
    toolCalling: boolean;
    vision: boolean;
  } {
    return {
      toolCalling: this.supportsToolCalling(),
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
      const cached = this.providers.get(this.activeProviderId);
      if (cached) return cached;
    }
    // Fallback: resolve via feature assignment for "chat"
    const modelId = ConfigManager.getModelForFeature("chat");
    if (modelId) {
      const provider = this.getProviderForModel(modelId);
      if (provider) {
        this.activeProviderId = `model:${modelId}`;
        return provider;
      }
    }
    return undefined;
  }

  getActiveId(): string | null {
    return this.activeProviderId;
  }

  /**
   * Get the provider type of the current active provider.
   * Used for provider-specific optimizations (e.g., Anthropic cache_control).
   */
  getActiveProviderType(): 'openai' | 'anthropic' | 'google' | 'custom' | null {
    const active = this.getActive();
    if (!active) return null;
    // Check if the active provider is a UnifiedAIProvider with providerType
    const unified = active as any;
    if (unified.providerType) return unified.providerType;
    return null;
  }

  setActive(id: string): void {
    // Accept both model IDs and legacy provider IDs
    const cacheKey = id.startsWith("model:") ? id : `model:${id}`;
    if (this.providers.has(cacheKey)) {
      this.activeProviderId = cacheKey;
    } else {
      // Try to resolve via getProviderForModel
      const resolved = this.getProviderForModel(id);
      if (resolved) {
        this.activeProviderId = `model:${id}`;
      }
    }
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
   * Get provider for a specific model (dynamic creation with cache)
   * Resolves modelId -> ModelConfig -> ProviderConfig -> UnifiedAIProvider
   */
  getProviderForModel(modelId: string): IAIProvider | null {
    const cacheKey = `model:${modelId}`;
    if (this.providers.has(cacheKey)) {
      return this.providers.get(cacheKey)!;
    }

    const config = ConfigManager.getModelFullConfig(modelId);
    if (!config) {
      return null;
    }

    const { model, provider } = config;
    const authMode = provider.authMode || "api_key";

    // OAuth providers don't need apiKey (token obtained dynamically)
    if (authMode === "api_key" && !provider.apiKey) {
      return null;
    }

    try {
      const instance = new UnifiedAIProvider({
        id: modelId,
        name: model.name,
        providerType: provider.adapter as any,
        models: [],
        defaultBaseUrl: provider.baseUrl,
      });

      instance.configureSync({
        apiKey: provider.apiKey,
        baseUrl: provider.baseUrl,
        model: model.modelId,
        authMode,
      });

      // Apply model-level parameters
      instance.modelTemperature = model.temperature;
      instance.modelContextWindow = model.contextWindow
        || lookupContextWindow(model.id)
        || 0;
      instance.modelThinkingEnabled = model.thinkingEnabled;
      instance.modelThinkingModel = model.thinkingModel;
      instance.modelMaxOutputTokens = model.maxOutputTokens || 0;
      instance.structuredOutputs = provider.structuredOutputs ?? false;

      this.providers.set(cacheKey, instance);
      return instance;
    } catch (e) {
      return null;
    }
  }

  /**
   * Get provider for a feature: feature -> modelId -> provider
   */
  getProviderForFeature(feature: AIFeature): IAIProvider | null {
    const modelId = ConfigManager.getModelForFeature(feature);
    if (!modelId) return null;
    return this.getProviderForModel(modelId);
  }

  /**
   * 设置全局活跃 provider（供 UI 或 SkillManager 临时切换使用）
   * @param providerId provider ID，null 表示恢复默认
   */
  setActiveProvider(providerId: string | null): void {
    if (providerId === null) {
      this.activeProviderId = null;
      return;
    }
    // Normalize: accept both "gpt-4o" and "model:gpt-4o"
    const cacheKey = providerId.startsWith("model:") ? providerId : `model:${providerId}`;
    this.activeProviderId = cacheKey;
  }

  /**
   * 使指定 provider 缓存失效（配置更新时调用）
   * @param providerId provider ID
   */
  invalidateProvider(providerId: string): void {
    // Normalize key format to match providers Map
    const cacheKey = providerId.startsWith("model:") ? providerId : `model:${providerId}`;
    const provider = this.providers.get(cacheKey);
    if (provider) {
      // 尝试调用 destroy 清理资源
      try {
        if (typeof (provider as any).destroy === "function") {
          (provider as any).destroy();
        }
      } catch {}
      this.providers.delete(cacheKey);
    }

    // 如果清除的是当前活跃 provider，重置
    if (this.activeProviderId === cacheKey) {
      this.activeProviderId = null;
    }
  }

  /**
   * Invalidate all cached providers (called when provider/model config changes)
   */
  invalidateAll(): void {
    this.clearAll();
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

// Expose registry on globalThis for ConfigManager to call invalidateAll()
// without creating a circular import (ConfigManager is imported by this module).
(_globalThis as any).__leaderoRegistry = registry;

export default registry;
export { AIProviderRegistry };
