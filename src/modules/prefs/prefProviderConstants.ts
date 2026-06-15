import type { ProviderConfig } from "../../types/provider";

// ==================== AI Provider / Model / Feature Constants ====================

export const ALL_FEATURES = ["translation", "chat", "agent", "vision", "embedding"] as const;
export type FeatureKey = typeof ALL_FEATURES[number];

/** Locale key for each feature's description */
export const FEATURE_DESC_KEYS: Record<FeatureKey, string> = {
  translation: "pref-ai-feature-translation-desc",
  chat: "pref-ai-feature-chat-desc",
  agent: "pref-ai-feature-agent-desc",
  vision: "pref-ai-feature-vision-desc",
  embedding: "pref-ai-feature-embedding-desc",
};

/** Locale key for each feature's display label */
export const FEATURE_LABEL_KEYS: Record<FeatureKey, string> = {
  translation: "pref-ai-feature-translation-label",
  chat: "pref-ai-feature-chat-label",
  agent: "pref-ai-feature-agent-label",
  vision: "pref-ai-feature-vision-label",
  embedding: "pref-ai-feature-embedding-label",
};

// ---------- Provider Classification ----------

export const CHINA_PROVIDER_IDS = new Set([
  "zhipu", "glmcoding", "deepseek", "qwen", "moonshot", "minimax", "stepfun",
  "siliconflow", "baichuan", "yi", "spark", "modelscope",
]);
export const LOCAL_PROVIDER_IDS = new Set(["ollama", "vllm", "lmstudio"]);
export const OAUTH_PROVIDER_IDS = new Set(["copilot", "codex"]);

export function isChinaProvider(p: ProviderConfig): boolean { return CHINA_PROVIDER_IDS.has(p.id); }
export function isLocalProvider(p: ProviderConfig): boolean { return LOCAL_PROVIDER_IDS.has(p.id); }
export function isOAuthProvider(p: ProviderConfig): boolean { return OAUTH_PROVIDER_IDS.has(p.id); }

// ---------- Feature Config Inline DOM IDs ----------

// ---------- Embedding Source Prefixes ----------

export const EMBEDDING_LOCAL_PREFIX = "local:";
export const EMBEDDING_SERVER_PREFIX = "server:";
export const EMBEDDING_SERVER_MODES = ["api", "ollama", "vllm", "llamacpp"] as const;

// ---------- Feature Config Inline DOM IDs ----------

export const FEATURE_MENULIST_IDS: Record<FeatureKey, string> = {
  translation: "leadero-feature-select-translation",
  chat: "leadero-feature-select-chat",
  agent: "leadero-feature-select-agent",
  vision: "leadero-feature-select-vision",
  embedding: "leadero-feature-select-embedding",
};
