/**
 * Provider Factory - Creates AI provider instances using Vercel AI SDK
 *
 * This module provides factory functions for creating various AI providers
 * with predefined model configurations.
 */

import { UnifiedAIProvider } from './AIProviderRegistryV2';
import type { AIModel } from '../../types/ai';

/**
 * Model definitions for each provider
 */
const MODEL_DEFINITIONS: Record<string, AIModel[]> = {
  openai: [
    {
      id: 'gpt-4o',
      name: 'GPT-4o',
      maxContextTokens: 128000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'gpt-4o-mini',
      name: 'GPT-4o Mini',
      maxContextTokens: 128000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'gpt-4-turbo',
      name: 'GPT-4 Turbo',
      maxContextTokens: 128000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'gpt-3.5-turbo',
      name: 'GPT-3.5 Turbo',
      maxContextTokens: 16385,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
  ],
  anthropic: [
    {
      id: 'claude-sonnet-4-20250514',
      name: 'Claude Sonnet 4 (2025-05-14)',
      maxContextTokens: 200000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'claude-3-5-sonnet-20241022',
      name: 'Claude 3.5 Sonnet',
      maxContextTokens: 200000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'claude-3-opus-20240229',
      name: 'Claude 3 Opus',
      maxContextTokens: 200000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'claude-3-sonnet-20240229',
      name: 'Claude 3 Sonnet',
      maxContextTokens: 200000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'claude-3-haiku-20240307',
      name: 'Claude 3 Haiku',
      maxContextTokens: 200000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
  ],
  google: [
    {
      id: 'gemini-2.5-pro',
      name: 'Gemini 2.5 Pro',
      maxContextTokens: 1000000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'gemini-2.0-flash',
      name: 'Gemini 2.0 Flash',
      maxContextTokens: 1000000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'gemini-1.5-pro',
      name: 'Gemini 1.5 Pro',
      maxContextTokens: 1000000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
  ],
  deepseek: [
    {
      id: 'deepseek-chat',
      name: 'DeepSeek Chat',
      maxContextTokens: 128000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'deepseek-coder',
      name: 'DeepSeek Coder',
      maxContextTokens: 128000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
  ],
  moonshot: [
    {
      id: 'moonshot-v1-128k',
      name: 'Moonshot V1 128K',
      maxContextTokens: 128000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'moonshot-v1-32k',
      name: 'Moonshot V1 32K',
      maxContextTokens: 32000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
  ],
  qwen: [
    {
      id: 'qwen-max',
      name: 'Qwen Max',
      maxContextTokens: 32000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'qwen-plus',
      name: 'Qwen Plus',
      maxContextTokens: 32000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'qwen-turbo',
      name: 'Qwen Turbo',
      maxContextTokens: 8192,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
  ],
  zhipu: [
    {
      id: 'glm-4-plus',
      name: 'GLM-4 Plus',
      maxContextTokens: 128000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'glm-4',
      name: 'GLM-4',
      maxContextTokens: 128000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
    {
      id: 'glm-4-flash',
      name: 'GLM-4 Flash',
      maxContextTokens: 128000,
      supportsToolCalling: true,
      supportsStreaming: true,
    },
  ],
  ollama: [
    {
      id: 'llama3.2',
      name: 'Llama 3.2',
      maxContextTokens: 128000,
      supportsToolCalling: false,
      supportsStreaming: true,
    },
    {
      id: 'qwen2.5',
      name: 'Qwen 2.5',
      maxContextTokens: 32768,
      supportsToolCalling: false,
      supportsStreaming: true,
    },
  ],
};

/**
 * Create an OpenAI provider
 */
export function createOpenAIProvider(config?: {
  id?: string;
  name?: string;
  baseUrl?: string;
  models?: AIModel[];
}): UnifiedAIProvider {
  return new UnifiedAIProvider({
    id: config?.id || 'openai',
    name: config?.name || 'OpenAI',
    providerType: 'openai',
    models: config?.models || MODEL_DEFINITIONS.openai,
    defaultBaseUrl: config?.baseUrl || 'https://api.openai.com/v1',
  });
}

/**
 * Create an Anthropic provider
 */
export function createAnthropicProvider(config?: {
  id?: string;
  name?: string;
  baseUrl?: string;
  models?: AIModel[];
}): UnifiedAIProvider {
  return new UnifiedAIProvider({
    id: config?.id || 'anthropic',
    name: config?.name || 'Anthropic',
    providerType: 'anthropic',
    models: config?.models || MODEL_DEFINITIONS.anthropic,
    defaultBaseUrl: config?.baseUrl || 'https://api.anthropic.com',
  });
}

/**
 * Create a Google provider
 */
export function createGoogleProvider(config?: {
  id?: string;
  name?: string;
  baseUrl?: string;
  models?: AIModel[];
}): UnifiedAIProvider {
  return new UnifiedAIProvider({
    id: config?.id || 'google',
    name: config?.name || 'Google',
    providerType: 'google',
    models: config?.models || MODEL_DEFINITIONS.google,
  });
}

/**
 * Create a DeepSeek provider (OpenAI-compatible)
 */
export function createDeepSeekProvider(config?: {
  id?: string;
  name?: string;
  baseUrl?: string;
  models?: AIModel[];
}): UnifiedAIProvider {
  return new UnifiedAIProvider({
    id: config?.id || 'deepseek',
    name: config?.name || 'DeepSeek',
    providerType: 'openai',
    models: config?.models || MODEL_DEFINITIONS.deepseek,
    defaultBaseUrl: config?.baseUrl || 'https://api.deepseek.com/v1',
  });
}

/**
 * Create a Moonshot provider (OpenAI-compatible)
 */
export function createMoonshotProvider(config?: {
  id?: string;
  name?: string;
  baseUrl?: string;
  models?: AIModel[];
}): UnifiedAIProvider {
  return new UnifiedAIProvider({
    id: config?.id || 'moonshot',
    name: config?.name || 'Moonshot AI',
    providerType: 'openai',
    models: config?.models || MODEL_DEFINITIONS.moonshot,
    defaultBaseUrl: config?.baseUrl || 'https://api.moonshot.cn/v1',
  });
}

/**
 * Create a Qwen provider (OpenAI-compatible)
 */
export function createQwenProvider(config?: {
  id?: string;
  name?: string;
  baseUrl?: string;
  models?: AIModel[];
}): UnifiedAIProvider {
  return new UnifiedAIProvider({
    id: config?.id || 'qwen',
    name: config?.name || 'Qwen',
    providerType: 'openai',
    models: config?.models || MODEL_DEFINITIONS.qwen,
    defaultBaseUrl: config?.baseUrl || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  });
}

/**
 * Create a Zhipu provider (OpenAI-compatible)
 */
export function createZhipuProvider(config?: {
  id?: string;
  name?: string;
  baseUrl?: string;
  models?: AIModel[];
}): UnifiedAIProvider {
  return new UnifiedAIProvider({
    id: config?.id || 'zhipu',
    name: config?.name || 'Zhipu AI',
    providerType: 'openai',
    models: config?.models || MODEL_DEFINITIONS.zhipu,
    defaultBaseUrl: config?.baseUrl || 'https://open.bigmodel.cn/api/paas/v4',
  });
}

/**
 * Create an Ollama provider (OpenAI-compatible)
 */
export function createOllamaProvider(config?: {
  id?: string;
  name?: string;
  baseUrl?: string;
  models?: AIModel[];
}): UnifiedAIProvider {
  return new UnifiedAIProvider({
    id: config?.id || 'ollama',
    name: config?.name || 'Ollama (Local)',
    providerType: 'custom',
    models: config?.models || MODEL_DEFINITIONS.ollama,
    defaultBaseUrl: config?.baseUrl || 'http://localhost:11434/v1',
  });
}

/**
 * Create a custom OpenAI-compatible provider
 */
export function createCustomProvider(config: {
  id: string;
  name: string;
  baseUrl: string;
  models: AIModel[];
}): UnifiedAIProvider {
  return new UnifiedAIProvider({
    id: config.id,
    name: config.name,
    providerType: 'openai',
    models: config.models,
    defaultBaseUrl: config.baseUrl,
  });
}

/**
 * Register all standard providers with the registry
 */
export function registerStandardProviders(registry: {
  register(provider: any): void;
}): void {
  // Core providers
  registry.register(createOpenAIProvider());
  registry.register(createAnthropicProvider());
  registry.register(createGoogleProvider());

  // Chinese providers
  registry.register(createDeepSeekProvider());
  registry.register(createMoonshotProvider());
  registry.register(createQwenProvider());
  registry.register(createZhipuProvider());

  // Local provider
  registry.register(createOllamaProvider());
}

/**
 * Get all available provider IDs
 */
export function getAvailableProviderIds(): string[] {
  return Object.keys(MODEL_DEFINITIONS);
}

/**
 * Get model definitions for a provider
 */
export function getModelsForProvider(providerId: string): AIModel[] {
  return MODEL_DEFINITIONS[providerId] || [];
}

/**
 * Export all model definitions
 */
export const PROVIDER_MODELS = MODEL_DEFINITIONS;
