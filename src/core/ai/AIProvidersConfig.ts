/**
 * AI Provider Configuration for Zotero
 * 使用 Vercel AI SDK 配置所有提供商，适配 Zotero 环境
 */

import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import type { LanguageModelV1 } from 'ai';
import { log } from '../../utils/logger';

/**
 * Zotero Fetch 适配器 - 将 Zotero.HTTP.request 转换为 fetch API
 */
class ZoteroFetch {
  async fetch(url: string, options: RequestInit = {}): Promise<Response> {
    const method = options.method || 'GET';
    const headers = (options.headers as Record<string, string>) || {};
    const body = options.body as string | undefined;

    try {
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

// 创建全局 fetch 适配器实例
const zoteroFetch = new ZoteroFetch();
const fetchFn = zoteroFetch.fetch.bind(zoteroFetch) as (
  input: string | URL | Request,
  init?: RequestInit
) => Promise<Response>;

/**
 * 提供商配置类型
 */
interface ProviderConfig {
  name: string;
  create: (apiKey: string, baseURL?: string) => any;
  defaultBaseUrl: string;
  defaultModel: string;
  models: string[];
}

/**
 * 所有 AI 提供商的配置
 * 使用 Vercel AI SDK，传入 Zotero 兼容的 fetch 函数
 */
export const AI_PROVIDERS: Record<string, ProviderConfig> = {
  // OpenAI
  openai: {
    name: 'OpenAI',
    create: (apiKey: string, baseURL?: string) => {
      log('[AI SDK] Creating OpenAI provider');
      return createOpenAI({
        apiKey,
        baseURL,
        fetch: fetchFn,
      });
    },
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o',
    models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo'],
  },

  // Anthropic Claude
  anthropic: {
    name: 'Anthropic',
    create: (apiKey: string, baseURL?: string) => {
      log('[AI SDK] Creating Anthropic provider');
      return createAnthropic({
        apiKey,
        baseURL,
        fetch: fetchFn,
      });
    },
    defaultBaseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-sonnet-4-20250514',
    models: ['claude-sonnet-4-20250514', 'claude-3-5-sonnet-20241022'],
  },

  // Google Gemini
  google: {
    name: 'Google',
    create: (apiKey: string, baseURL?: string) => {
      log('[AI SDK] Creating Google provider');
      return createGoogleGenerativeAI({
        apiKey,
        baseURL,
        fetch: fetchFn,
      });
    },
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    defaultModel: 'gemini-2.0-flash-exp',
    models: ['gemini-2.0-flash-exp', 'gemini-1.5-pro'],
  },

  // 智谱 GLM Coding 套餐
  // Base URL: https://open.bigmodel.cn/api/coding/paas/v4
  glmcoding: {
    name: 'GLM Coding',
    create: (apiKey: string, baseURL?: string) => {
      log('[AI SDK] Creating GLM Coding provider');
      return createOpenAI({
        apiKey,
        baseURL: baseURL || 'https://open.bigmodel.cn/api/coding/paas/v4',
        fetch: fetchFn,
      });
    },
    defaultBaseUrl: 'https://open.bigmodel.cn/api/coding/paas/v4',
    defaultModel: 'glm-coding',
    models: ['glm-coding', 'glm-4-code'],
  },

  // 智谱标准 GLM
  // Base URL: https://open.bigmodel.cn/api/paas/v4
  zhipu: {
    name: 'Zhipu (GLM)',
    create: (apiKey: string, baseURL?: string) => {
      log('[AI SDK] Creating Zhipu provider');
      return createOpenAI({
        apiKey,
        baseURL: baseURL || 'https://open.bigmodel.cn/api/paas/v4',
        fetch: fetchFn,
      });
    },
    defaultBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4',
    models: ['glm-4', 'glm-4-plus', 'glm-4-flash'],
  },

  // DeepSeek
  deepseek: {
    name: 'DeepSeek',
    create: (apiKey: string, baseURL?: string) => {
      log('[AI SDK] Creating DeepSeek provider');
      return createOpenAI({
        apiKey,
        baseURL: baseURL || 'https://api.deepseek.com',
        fetch: fetchFn,
      });
    },
    defaultBaseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-coder'],
  },

  // Moonshot
  moonshot: {
    name: 'Moonshot',
    create: (apiKey: string, baseURL?: string) => {
      log('[AI SDK] Creating Moonshot provider');
      return createOpenAI({
        apiKey,
        baseURL: baseURL || 'https://api.moonshot.cn/v1',
        fetch: fetchFn,
      });
    },
    defaultBaseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'moonshot-v1-8k',
    models: ['moonshot-v1-8k', 'moonshot-v1-32k'],
  },

  // 通义千问
  qwen: {
    name: 'Qwen',
    create: (apiKey: string, baseURL?: string) => {
      log('[AI SDK] Creating Qwen provider');
      return createOpenAI({
        apiKey,
        baseURL: baseURL || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        fetch: fetchFn,
      });
    },
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-turbo',
    models: ['qwen-turbo', 'qwen-plus', 'qwen-max'],
  },

  // Groq
  groq: {
    name: 'Groq',
    create: (apiKey: string, baseURL?: string) => {
      log('[AI SDK] Creating Groq provider');
      return createOpenAI({
        apiKey,
        baseURL: baseURL || 'https://api.groq.com/openai/v1',
        fetch: fetchFn,
      });
    },
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-70b-versatile'],
  },

  // Together AI
  together: {
    name: 'Together',
    create: (apiKey: string, baseURL?: string) => {
      log('[AI SDK] Creating Together provider');
      return createOpenAI({
        apiKey,
        baseURL: baseURL || 'https://api.together.xyz/v1',
        fetch: fetchFn,
      });
    },
    defaultBaseUrl: 'https://api.together.xyz/v1',
    defaultModel: 'meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo',
    models: ['meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo'],
  },

  // 本地 Ollama
  local: {
    name: 'Local (Ollama)',
    create: (apiKey: string, baseURL?: string) => {
      log('[AI SDK] Creating Local provider');
      return createOpenAI({
        apiKey: 'ollama',
        baseURL: baseURL || 'http://localhost:11434',
        fetch: fetchFn,
      });
    },
    defaultBaseUrl: 'http://localhost:11434',
    defaultModel: 'llama3',
    models: ['llama3', 'llama3:70b', 'codellama'],
  },
};

export type ProviderId = keyof typeof AI_PROVIDERS;

/**
 * 创建语言模型实例（Zotero 兼容）
 * @param providerId 提供商 ID
 * @param apiKey API 密钥
 * @param baseURL 可选的自定义 baseURL
 * @param model 模型名称
 * @returns LanguageModelV1 实例
 */
export function createLanguageModel(
  providerId: ProviderId,
  apiKey: string,
  baseURL: string | undefined,
  model: string,
): LanguageModelV1 {
  const provider = AI_PROVIDERS[providerId];

  if (!provider) {
    throw new Error(`Unknown provider: ${providerId}`);
  }

  const providerInstance = provider.create(apiKey, baseURL);

  // 调用提供商函数获取模型实例
  return (providerInstance as any)(model);
}

/**
 * 获取所有支持的提供商列表
 */
export function listProviders(): Array<{
  id: ProviderId;
  name: string;
  baseUrl: string;
  defaultModel: string;
  models: string[];
}> {
  return Object.entries(AI_PROVIDERS).map(([id, config]) => ({
    id: id as ProviderId,
    name: config.name,
    baseUrl: config.defaultBaseUrl,
    defaultModel: config.defaultModel,
    models: config.models,
  }));
}

/**
 * 获取指定提供商的模型列表
 */
export function listModels(providerId: ProviderId): string[] {
  return AI_PROVIDERS[providerId]?.models || [];
}
