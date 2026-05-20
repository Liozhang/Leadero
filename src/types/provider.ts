/**
 * Dynamic Provider/Model Configuration Types
 *
 * Three-tier architecture: Provider (connection) -> Model (params) -> Feature Assignment
 */

/** Adapter format for Vercel AI SDK */
export type AdapterType = "openai" | "anthropic" | "google";

/** Authentication mode for providers */
export type AuthMode = "api_key" | "copilot_auth" | "codex_auth";

/** Provider configuration (connection-level) */
export interface ProviderConfig {
  id: string;
  name: string;
  adapter: AdapterType;
  baseUrl: string;
  apiKey: string;
  isPreset: boolean;
  /** Whether the provider supports strict JSON schema mode (response_format json_schema with strict:true). Default false. */
  structuredOutputs?: boolean;
  /** Timestamp of last successful connection test. 0 = never tested. */
  testedAt?: number;
  /** Authentication mode. Default "api_key". */
  authMode?: AuthMode;
}

/** Image generation parameters (per-model defaults) */
export interface ImageGenParams {
  /** Default resolution, e.g. "1024x1024", "512x512" */
  size?: string;
  /** Quality: "standard" | "hd" (DALL-E) */
  quality?: string;
  /** Style: "vivid" | "natural" (DALL-E 3) */
  style?: string;
  /** Output format: "png" | "webp" | "jpg" */
  format?: string;
  /** Diffusion steps (Flux, SDXL, etc.) */
  steps?: number;
  /** Guidance scale / CFG (Flux, SDXL, etc.) */
  guidanceScale?: number;
  /** Random seed for reproducibility */
  seed?: number;
  /** Provider-specific parameters not covered above */
  extra?: Record<string, any>;
}

/** Model configuration (linked to a provider) */
export interface ModelConfig {
  id: string;
  name: string;
  modelId: string;
  providerId: string;
  temperature: number;
  contextWindow: number;
  thinkingEnabled: boolean;
  thinkingModel: string;
  /** Maximum output tokens per response */
  maxOutputTokens?: number;
  /** Whether this model supports text-to-image generation */
  supportsImageGen?: boolean;
  /** Default image generation parameters */
  imageParams?: ImageGenParams;
}

/** Preset providers (pre-populated on first use) */
export const PRESET_PROVIDERS: ProviderConfig[] = [
  // ===== International =====
  { id: "openai", name: "OpenAI", adapter: "openai", baseUrl: "https://api.openai.com/v1", apiKey: "", isPreset: true, structuredOutputs: true },
  { id: "anthropic", name: "Anthropic (Claude)", adapter: "anthropic", baseUrl: "https://api.anthropic.com", apiKey: "", isPreset: true },
  { id: "google", name: "Google Gemini", adapter: "google", baseUrl: "https://generativelanguage.googleapis.com", apiKey: "", isPreset: true },
  { id: "openrouter", name: "OpenRouter", adapter: "openai", baseUrl: "https://openrouter.ai/api/v1", apiKey: "", isPreset: true },
  { id: "mistral", name: "Mistral AI", adapter: "openai", baseUrl: "https://api.mistral.ai/v1", apiKey: "", isPreset: true },
  { id: "groq", name: "Groq", adapter: "openai", baseUrl: "https://api.groq.com/openai/v1", apiKey: "", isPreset: true },
  { id: "together", name: "Together AI", adapter: "openai", baseUrl: "https://api.together.xyz/v1", apiKey: "", isPreset: true },
  { id: "xai", name: "xAI (Grok)", adapter: "openai", baseUrl: "https://api.x.ai/v1", apiKey: "", isPreset: true },
  { id: "perplexity", name: "Perplexity", adapter: "openai", baseUrl: "https://api.perplexity.ai", apiKey: "", isPreset: true },
  { id: "deepinfra", name: "DeepInfra", adapter: "openai", baseUrl: "https://api.deepinfra.com/v1/openai", apiKey: "", isPreset: true },
  { id: "fireworks", name: "Fireworks AI", adapter: "openai", baseUrl: "https://api.fireworks.ai/inference/v1", apiKey: "", isPreset: true },

  // ===== China =====
  { id: "zhipu", name: "Z.ai", adapter: "openai", baseUrl: "https://open.bigmodel.cn/api/paas/v4", apiKey: "", isPreset: true },
  { id: "glmcoding", name: "Z.ai Coding", adapter: "openai", baseUrl: "https://open.bigmodel.cn/api/coding/paas/v4", apiKey: "", isPreset: true },
  { id: "deepseek", name: "DeepSeek", adapter: "openai", baseUrl: "https://api.deepseek.com", apiKey: "", isPreset: true },
  { id: "qwen", name: "\u901a\u4e49\u5343\u95ee (Qwen)", adapter: "openai", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", apiKey: "", isPreset: true },
  { id: "moonshot", name: "Moonshot (Kimi)", adapter: "openai", baseUrl: "https://api.moonshot.cn/v1", apiKey: "", isPreset: true },
  { id: "minimax", name: "MiniMax", adapter: "openai", baseUrl: "https://api.minimax.chat/v1", apiKey: "", isPreset: true },
  { id: "stepfun", name: "\u9636\u8dc3\u661f\u8fb0 (StepFun)", adapter: "openai", baseUrl: "https://api.stepfun.com/v1", apiKey: "", isPreset: true },
  { id: "siliconflow", name: "\u7845\u57fa\u6d41\u52a8 (SiliconFlow)", adapter: "openai", baseUrl: "https://api.siliconflow.cn/v1", apiKey: "", isPreset: true },
  { id: "baichuan", name: "\u767e\u5ddd (Baichuan)", adapter: "openai", baseUrl: "https://api.baichuan-ai.com/v1", apiKey: "", isPreset: true },
  { id: "yi", name: "\u96f6\u4e00\u4e07\u7269 (Yi)", adapter: "openai", baseUrl: "https://api.lingyiwanwu.com/v1", apiKey: "", isPreset: true },
  { id: "spark", name: "\u8baf\u98de\u661f\u706b (Spark)", adapter: "openai", baseUrl: "https://spark-api-open.xf-yun.com/v1", apiKey: "", isPreset: true },
  { id: "modelscope", name: "\u9b54\u642d (ModelScope)", adapter: "openai", baseUrl: "https://api-inference.modelscope.cn/v1", apiKey: "", isPreset: true },

  // ===== Local =====
  { id: "ollama", name: "Ollama", adapter: "openai", baseUrl: "http://localhost:11434/v1", apiKey: "ollama", isPreset: true },
  { id: "vllm", name: "vLLM", adapter: "openai", baseUrl: "http://localhost:8000/v1", apiKey: "", isPreset: true },
  { id: "lmstudio", name: "LM Studio", adapter: "openai", baseUrl: "http://localhost:1234/v1", apiKey: "", isPreset: true },

  // ===== OAuth / Special Auth =====
  { id: "copilot", name: "GitHub Copilot", adapter: "openai", baseUrl: "https://api.githubcopilot.com", apiKey: "", isPreset: true, authMode: "copilot_auth" },
  { id: "codex", name: "Codex (ChatGPT)", adapter: "openai", baseUrl: "https://chatgpt.com/backend-api/codex", apiKey: "", isPreset: true, authMode: "codex_auth" },
];

/** Adapter display names */
export const ADAPTER_NAMES: Record<AdapterType, string> = {
  openai: "OpenAI Compatible",
  anthropic: "Anthropic",
  google: "Google",
};

/** Generate unique ID for user-added providers/models */
export function generateProviderId(): string {
  return `provider_${Date.now()}`;
}

export function generateModelId(): string {
  return `model_${Date.now()}`;
}
