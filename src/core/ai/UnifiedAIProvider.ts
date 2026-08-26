import { ZoteroFetch } from "./ZoteroFetch";
import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { generateText, generateObject, embed, LanguageModel, type ModelMessage } from 'ai';
import { jsonSchema } from '@ai-sdk/provider-utils';
import { streamChatCompletion, type StreamingFetchResult } from './StreamingFetch';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';

import { getPref } from "../../utils/prefs";
import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";
import ConfigManager from "../../utils/config/ConfigManager";
import type {
  IAIProvider,
  AIRequest,
  AIResponse,
  AIModel,
  AIMessage,
  AIToolCall,
  AIUsage,
} from "../../types/ai";
import type { AIFeature } from "../../types/config";
import * as CopilotAuth from "../../core/auth/CopilotAuth";
import * as CodexAuth from "../../core/auth/CodexAuth";
import * as HuggingFaceAuth from "../../core/auth/HuggingFaceAuth";
import * as GoogleAuth from "../../core/auth/GoogleAuth";

export class UnifiedAIProvider implements IAIProvider {
  readonly id: string;
  readonly name: string;
  readonly supportedModels: AIModel[] = [];
  configured = false;

  private apiKey = '';
  private baseUrl = '';
  private model = '';
  private providerType: 'openai' | 'anthropic' | 'google' | 'custom';
  private languageModel: LanguageModel | null = null;
  private languageModelOverrides = new Map<string, LanguageModel>();
  private zoteroFetch = new ZoteroFetch();
  /** Active abort signals from concurrent executeStreaming calls. Using a Set prevents
   *  race conditions when chat + research share the same cached provider instance. */
  private activeAbortSignals = new Set<{ aborted: boolean }>();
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

  /** Abort all in-flight streaming XHRs. Called by AgentEngine.cancelExecution(). */
  abort(): void {
    for (const sig of this.activeAbortSignals) sig.aborted = true;
    this.activeAbortSignals = new Set();
  }

  destroy(): void {
    this.activeAbortSignals = new Set();
    this.languageModelOverrides.clear();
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
   * Uses priority: 1. config param, 2. prefs, 3. external config, 4. env vars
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

    if (authMode === "huggingface_auth") {
      return (async (input: any, init: any = {}) => {
        const token = await HuggingFaceAuth.getValidAccessToken();
        return baseFetch(input, {
          ...init,
          headers: {
            ...(init.headers || {}),
            Authorization: `Bearer ${token}`,
          },
        });
      }) as any;
    }

    if (authMode === "google_auth") {
      return (async (input: any, init: any = {}) => {
        const token = await GoogleAuth.getValidAccessToken();
        const headers: Record<string, string> = { ...(init.headers || {}) };
        // The google adapter sends x-goog-api-key; OAuth goes via Bearer.
        delete headers["x-goog-api-key"];
        headers.Authorization = `Bearer ${token}`;
        return baseFetch(input, { ...init, headers });
      }) as any;
    }

    return baseFetch as any;
  }

  private createLanguageModel(): LanguageModel {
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
          });
          return openaiProvider.responses(this.model);
        }

        // AI SDK v7: createOpenAI 移除了 compatibility/structuredOutputs 选项;
        // 且 provider 默认可调用签名走 Responses API。OpenAI-compatible 第三方
        // (deepseek/qwen/glm 等) 不支持 Responses API,必须显式 .chat() 走 chat completions。
        const openaiProvider = createOpenAI({
          apiKey: this.apiKey,
          baseURL: this.baseUrl || undefined,
          fetch: fetchFn,
        });
        return openaiProvider.chat(this.model);
      }

      case 'anthropic':
        return createAnthropic({
          apiKey: this.apiKey,
          baseURL: this.baseUrl || undefined,
          fetch: fetchFn,
        })(this.model);

      case 'google':
        return createGoogleGenerativeAI({
          // OAuth mode has no key; pass a dummy so the SDK constructs while
          // the fetch wrapper swaps auth to Bearer (same trick as Codex).
          apiKey: this.currentAuthMode === "google_auth" && !this.apiKey
            ? "dummy"
            : this.apiKey,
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
  private getModelForRequest(request: AIRequest): LanguageModel {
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
            inputSchema: jsonSchema(schema as any),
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
              try { args = JSON.parse(tc.function.arguments); } catch (e) { Zotero.debug("[Leadero] UnifiedAIProvider: tool args JSON.parse failed (id=" + tc.id + "): " + e); }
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
            } catch (e) { Zotero.debug("[Leadero] UnifiedAIProvider: skip invalid image (url=" + img.dataUrl + "): " + e); }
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
        ...(request.thinking && this.providerType === 'google' ? {
          settings: {
            generationConfig: {
              thinkingConfig: { thinkingBudget: 8192 },
            },
          },
        } : {}),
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

      // Streaming path: openai/anthropic-compatible providers ALWAYS use
      // StreamingFetch (XHR + SSE), even when the caller wants no token
      // stream (onStream absent — e.g. discussion turns, facilitator
      // one-shots, citation analysis). Many OpenAI-compatible gateways
      // only implement stream:true and return an EMPTY body for
      // non-streaming requests, which surfaced as "Invalid JSON response:
      // Text: ." on every discussion-room LLM call while chat (which passes
      // onStream) worked fine (2026-08-23). executeStreaming treats
      // onStream as optional.
      const supportsStreaming = this.providerType === 'openai' || this.providerType === 'anthropic';

      if (supportsStreaming) {
        const streamResp = await this.executeStreaming(request, generateOptions);
        await this.recordTokenUsage(request, streamResp.usage);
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
              arguments: typeof tc.input === "string" ? tc.input : JSON.stringify(tc.input),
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
          promptTokens: result.usage.inputTokens ?? 0,
          completionTokens: result.usage.outputTokens ?? 0,
          totalTokens: result.usage.totalTokens ?? 0,
          ...this.extractExtendedTokens(result),
        } : undefined,
        finishReason: result.finishReason,
      };
      await this.recordTokenUsage(request, response.usage);
      return response;
    } catch (error: any) {
      // If streaming failed, try falling back to non-streaming generateText
      // (SSE parsing hiccups / gateway quirks) — same provider family only
      if (this.providerType === 'openai' || this.providerType === 'anthropic') {
        Zotero.debug('[Leadero] Streaming failed, falling back to generateText: ' + error.message);
        // Retry without streaming — remove onStream to force generateText path
        const nonStreamRequest: AIRequest = { ...request, onStream: undefined };
        return await this.execute(nonStreamRequest);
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
      ...LEADERO_HTTP_HEADERS,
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
        throw new Error(`Copilot authentication failed: ${e?.message || 'unknown error'}`, { cause: e });
      }
    } else if (this.currentAuthMode === "codex_auth") {
      try {
        const token = await CodexAuth.getValidAccessToken();
        headers['Authorization'] = `Bearer ${token}`;
      } catch (e: any) {
        throw new Error(`Codex authentication failed: ${e?.message || 'unknown error'}`, { cause: e });
      }
    } else if (this.currentAuthMode === "huggingface_auth") {
      try {
        const token = await HuggingFaceAuth.getValidAccessToken();
        headers['Authorization'] = `Bearer ${token}`;
      } catch (e: any) {
        throw new Error(`HuggingFace authentication failed: ${e?.message || 'unknown error'}`, { cause: e });
      }
    } else if (this.currentAuthMode === "google_auth") {
      try {
        const token = await GoogleAuth.getValidAccessToken();
        delete headers['x-goog-api-key'];
        headers['Authorization'] = `Bearer ${token}`;
      } catch (e: any) {
        throw new Error(`Google authentication failed: ${e?.message || 'unknown error'}`, { cause: e });
      }
    }

    // Build request body from AIMessage[]
    const bodyObj: Record<string, any> = {
      model: (request as any).model || this.model,
      stream: true,
    };
    if (request.temperature !== undefined) bodyObj.temperature = request.temperature;
    if (request.maxTokens) bodyObj.max_tokens = request.maxTokens;

    // Inject provider-specific extended thinking config
    if (request.thinking) {
      if (this.providerType === 'anthropic') {
        bodyObj.thinking = { type: 'enabled', budget_tokens: 10000 };
      } else if (this.providerType === 'google') {
        bodyObj.generationConfig = { thinkingConfig: { thinkingBudget: 8192 } };
      }
    }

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
    this.activeAbortSignals.add(signal);
    let streamResult: StreamingFetchResult;
    try {
    streamResult = await streamChatCompletion({
      url,
      headers,
      body,
      providerType: this.providerType as 'openai' | 'anthropic',
      onChunk: (token) => {
        request.onStream?.({ type: 'content_delta', token });
      },
      onToolCallDelta: (tc) => {
        request.onStream?.({ type: 'tool_call_delta', toolCall: tc });
      },
      signal,
    });
    } finally {
      this.activeAbortSignals.delete(signal);
    }

    // Signal stream end
    request.onStream?.({ type: 'stream_end' });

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
        })) as ModelMessage[],
        temperature: request.temperature ?? this.modelTemperature,
        // Disable AI SDK built-in retry — RequestQueue handles network-level retries
        maxRetries: 0,
      });

      const objResult = {
        object: result.object,
        usage: result.usage ? {
          promptTokens: result.usage.inputTokens ?? 0,
          completionTokens: result.usage.outputTokens ?? 0,
          totalTokens: result.usage.totalTokens ?? 0,
          ...this.extractExtendedTokens(result),
        } : {
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
        },
      };
      this.recordTokenUsage(request, objResult.usage);
      return objResult;
    } catch (_error: any) {
      // Fallback: even with structuredOutputs=true, the API might reject it.
      return this.generateObjectViaPrompt(request, schema);
    }
  }

  /**
   * Extract the first top-level JSON object from text by brace matching.
   * Handles LLM outputs where JSON is wrapped in markdown fences or surrounded by explanatory text.
   * Falls back to returning the original text if no balanced JSON object is found.
   */
  private extractJsonFromText(text: string): string {
    let depth = 0;
    let start = -1;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '{') {
        if (depth === 0) start = i;
        depth++;
      } else if (text[i] === '}') {
        depth--;
        if (depth === 0 && start >= 0) return text.slice(start, i + 1);
      }
    }
    return text;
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
      const { $schema: _, ...clean } = jsonSchema as any;
      schemaDescription = JSON.stringify(clean, null, 2);
    } catch (e) {
      Zotero.debug("[Leadero] UnifiedAIProvider: zodToJsonSchema failed, falling back to 'object': " + e);
      schemaDescription = "object";
    }

    const schemaHint = `\n\nIMPORTANT: Respond ONLY with valid JSON matching this schema:\n${schemaDescription}\n\nNo markdown, no explanation, no code fences.`;
    const fallbackMessages = request.messages.map(msg => ({
      ...msg,
      content: msg.role === "user" ? msg.content + schemaHint : msg.content,
    }));
    const response = await this.execute({
      messages: fallbackMessages,
      // Low temperature for structured extraction tasks
      temperature: request.temperature ?? 0.1,
      // Only pass maxTokens if explicitly requested; don't fallback to modelMaxTokens
      // (which represents context window, not output limit — some providers reject large values)
      ...(request.maxTokens ? { maxTokens: request.maxTokens } : {}),
    });
    const text = typeof response.content === "string" ? response.content : JSON.stringify(response.content);
    const cleaned = this.extractJsonFromText(text).trim();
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

    // Resolve embedding-specific model + credentials from feature config.
    let embedApiKey = this.apiKey;
    let embedBaseUrl = this.baseUrl;
    let embedApiModelId = 'text-embedding-3-small';

    try {
      const embedModelId = ConfigManager.getModelForFeature('embedding');
      if (embedModelId) {
        const config = ConfigManager.getModelFullConfig(embedModelId);
        if (config?.provider) {
          embedApiKey = config.provider.apiKey || embedApiKey;
          embedBaseUrl = config.provider.baseUrl || embedBaseUrl;
        }
        if (config?.model?.modelId) {
          embedApiModelId = config.model.modelId;
        }
      }
    } catch (e) { Zotero.debug("[Leadero] UnifiedAIProvider: embedding credential refresh failed: " + e); /* keep current credentials */ }

    // Create embedding model (OpenAI-compatible — all providers use createOpenAI)
    if (!embedApiKey) {
      throw new Error('Embedding requires an API key. Configure an embedding model in Settings → AI Models.');
    }
    const embeddingProvider = createOpenAI({
      apiKey: embedApiKey,
      baseURL: embedBaseUrl || undefined,
      fetch: fetchFn,
    });

    const embeddingModel = embeddingProvider(embedApiModelId);

    const { embedding } = await embed({
      model: embeddingModel as any,
      value: text,
    });

    // Record estimated token usage
    try {
      const { default: TokenUsageStore } = await import('./TokenUsageStore');
      const estimatedTokens = Math.ceil(text.length / 4);
      TokenUsageStore.record({
        feature: 'embedding',
        modelId: embedApiModelId,
        promptTokens: estimatedTokens,
        completionTokens: 0,
        totalTokens: estimatedTokens,
        isEstimated: true,
      });
    } catch (e) { Zotero.debug("[Leadero] UnifiedAIProvider: token usage record failed (embedding estimate): " + e); }

    return embedding;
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
  private async recordTokenUsage(request: AIRequest, usage: AIUsage | undefined): Promise<void> {
    if (!usage) return;
    const totalTokens = usage.totalTokens ?? ((usage.promptTokens ?? 0) + (usage.completionTokens ?? 0));
    if (!totalTokens) return;
    try {
      const { default: TokenUsageStore } = await import('./TokenUsageStore');
      TokenUsageStore.record({
        feature: request.feature || (() => { Zotero.debug('[Leadero] TokenUsage: feature is unknown, sessionId=' + (request.sessionId || 'none')); return 'unknown'; })(),
        modelId: this.model,
        promptTokens: usage.promptTokens ?? 0,
        completionTokens: usage.completionTokens ?? 0,
        totalTokens,
        cacheReadTokens: (usage as any).cacheReadTokens ?? 0,
        cacheWriteTokens: (usage as any).cacheWriteTokens ?? 0,
        reasoningTokens: (usage as any).reasoningTokens ?? 0,
        sessionId: request.sessionId,
        soulId: request.soulId,
        itemId: request.itemId,
        collectionId: request.collectionId,
      });
    } catch (e) { Zotero.debug("[Leadero] UnifiedAIProvider: extended token record failed: " + e); }
  }

  /** Extract extended tokens (cache + reasoning) from AI SDK result.
   *  Returns { cacheReadTokens, cacheWriteTokens, reasoningTokens } — all default to 0.
   */
  private extractExtendedTokens(result: any): { cacheReadTokens: number; cacheWriteTokens: number; reasoningTokens: number } {
    try {
      const raw = result?.response?.usage;
      const cacheRead = raw?.cache_read_input_tokens ?? raw?.cached_tokens ?? 0;
      const cacheWrite = raw?.cache_creation_input_tokens ?? 0;
      // Reasoning tokens: OpenAI o1/o3 via providerMetadata, or raw completion_tokens_details
      const reasoning = result?.providerMetadata?.openai?.reasoningTokens
        ?? raw?.completion_tokens_details?.reasoning_tokens
        ?? 0;
      return { cacheReadTokens: cacheRead, cacheWriteTokens: cacheWrite, reasoningTokens: reasoning };
    } catch (e) {
      Zotero.debug("[Leadero] UnifiedAIProvider: extractExtendedTokens failed: " + e);
      return { cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 };
    }
  }

  supportsToolCalling(): boolean {
    return this.supportedModels.some(m => m.supportsToolCalling);
  }

}
