/**
 * Multi-Provider Configuration Types
 *
 * 定义 Feature-based provider selection 系统的核心类型
 */

/** AI 功能模块标识 */
export type AIFeature = "chat" | "agent" | "vision" | "synthesize" | "embedding";

/** 自定义供应商配置 */
export interface CustomProvider {
  /** 唯一标识符，用户自定义，如 "my-openai-proxy" */
  id: string;
  /** 显示名称 */
  name: string;
  /** API 基础 URL（必须以 /v1 结尾或完整 endpoint） */
  baseUrl: string;
  /** API Key */
  apiKey: string;
  /** 默认模型名 */
  defaultModel: string;
  /** 是否启用（软删除标记） */
  enabled: boolean;
}

/** Feature → Provider ID 的默认映射 */
export const DEFAULT_FEATURE_PROVIDER: Record<AIFeature, string> = {
  chat: "openai",
  agent: "glmcoding",
  vision: "openai",
  synthesize: "claude",
  embedding: "openai",
};

/** Feature 显示名称映射（i18n key 前缀） */
export const FEATURE_DISPLAY_NAMES: Record<AIFeature, string> = {
  chat: "Chat",
  agent: "Agent",
  vision: "Vision",
  synthesize: "Synthesize",
  embedding: "Embedding",
};
