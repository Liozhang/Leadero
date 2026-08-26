/**
 * aiModelsTypes — AiModelsSection 的类型与静态映射。
 *
 * 从 AiModelsSection.tsx 拆出（2026-08-22 组件复杂度整理批）。
 *
 * @module react/components/Hub/settings/models/aiModelsTypes
 */

import { getString } from "../../../../utils/locale";

export interface ProviderRow {
  id: string;
  name: string;
  adapter: string;
  baseUrl: string;
  apiKey: string;
  isPreset: boolean;
  authMode?: string;
  recommendedModels?: string[];
}

export interface ModelRow {
  id: string;
  providerId: string;
  name: string;
  modelId: string;
  adapter: string;
  baseUrl: string;
  apiKey: string;
  temperature: number;
  contextWindow: number;
  maxOutputTokens?: number;
  thinkingEnabled: boolean;
  capabilities: string[];
}

/** Lean capability rows from config.getModelsByCapabilityFlagged RPC. */
export interface CapabilityRows {
  rows: { id: string; name: string; modelId: string }[];
  /** false = fallback (all models, none verified-capable). */
  verified: boolean;
}

export const FEATURES = [
  "translation",
  "chat",
  "agent",
  "vision",
  "embedding",
] as const;
export type Feature = (typeof FEATURES)[number];
/**
 * api_key presets that can additionally acquire their key via OAuth
 * sign-in (the OAuth product is a plain API key — both paths coexist).
 */
export const OAUTH_KEY_ACQUISITION_IDS = new Set(["openrouter"]);

/** 本地 ONNX 嵌入模型清单（与 ModelDownloadManager.AVAILABLE_MODELS 对齐)。 */
export const LOCAL_EMBEDDING_MODELS = [
  "Xenova/multilingual-e5-small",
  "Xenova/all-MiniLM-L6-v2",
  "Xenova/paraphrase-multilingual-mpnet-base-v2",
  "Xenova/multilingual-e5-large",
];

export const FEATURE_LABEL_KEY: Record<Feature, string> = {
  translation: "pref-ai-feature-translation-label",
  chat: "pref-ai-feature-chat-label",
  agent: "pref-ai-feature-agent-label",
  vision: "pref-ai-feature-vision-label",
  embedding: "pref-ai-feature-embedding-label",
};

/**
 * 能力徽章展示名映射（修 UX-L1 部分)：已知能力枚举走 FTL，
 * 未知/自定义枚举原样显示（避免缺 key 时渲染裸 key)。
 */
export const CAPABILITY_LABEL_KEY: Record<string, string> = { ...FEATURE_LABEL_KEY };

/** 能力枚举 → 本地化显示名。 */
export function capabilityLabel(c: string): string {
  const key = CAPABILITY_LABEL_KEY[c];
  return key ? getString(key) : c;
}
