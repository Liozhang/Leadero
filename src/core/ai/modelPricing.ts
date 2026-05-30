/**
 * Unified model pricing data.
 *
 * Single source of truth for all token cost calculations.
 * Both CostTracker (in-memory, per-session) and TokenUsageStore
 * (persistent, per-call) import from this module.
 *
 * IMPORTANT: Longer/more-specific prefixes MUST appear before shorter
 * fallbacks (e.g. "gemini-2.5-pro" before "gemini") because getPricing
 * uses `includes` and checks entries in array order.
 */

export interface ModelPricingEntry {
  prefix: string;
  inputPer1K: number;
  outputPer1K: number;
  currency: string;
}

export interface PricingInfo {
  inputPer1K: number;
  outputPer1K: number;
  currency: string;
}

/** Standard multipliers for optional token types */
export const CACHE_READ_RATIO = 0.1;
export const CACHE_WRITE_RATIO = 0.25;
export const REASONING_MULTIPLIER = 1.0;

export const MODEL_PRICING: ModelPricingEntry[] = [
  // Z.ai Coding (GLM series)
  { prefix: "glm-4", inputPer1K: 0.01, outputPer1K: 0.01, currency: "CNY" },
  // GPT-4o class
  { prefix: "gpt-4o", inputPer1K: 0.0025, outputPer1K: 0.01, currency: "USD" },
  { prefix: "gpt-4-turbo", inputPer1K: 0.01, outputPer1K: 0.03, currency: "USD" },
  { prefix: "gpt-4.1", inputPer1K: 0.002, outputPer1K: 0.008, currency: "USD" },
  // OpenAI reasoning models
  { prefix: "o1", inputPer1K: 0.015, outputPer1K: 0.06, currency: "USD" },
  { prefix: "o3", inputPer1K: 0.002, outputPer1K: 0.008, currency: "USD" },
  { prefix: "o4-mini", inputPer1K: 0.0011, outputPer1K: 0.0044, currency: "USD" },
  // Claude class
  { prefix: "claude", inputPer1K: 0.003, outputPer1K: 0.015, currency: "USD" },
  // Gemini class — specific models before generic fallback
  { prefix: "gemini-2.5-pro", inputPer1K: 0.00125, outputPer1K: 0.005, currency: "USD" },
  { prefix: "gemini", inputPer1K: 0.000075, outputPer1K: 0.0003, currency: "USD" },
  // DeepSeek class
  { prefix: "deepseek", inputPer1K: 0.001, outputPer1K: 0.002, currency: "USD" },
  // Qwen class
  { prefix: "qwen", inputPer1K: 0.0005, outputPer1K: 0.002, currency: "CNY" },
];

export const DEFAULT_PRICING: PricingInfo = { inputPer1K: 0.005, outputPer1K: 0.015, currency: "USD" };

/**
 * Get pricing info for a model by prefix matching.
 * Checks entries in order; first match wins.
 */
export function getPricing(modelId: string): PricingInfo {
  if (!modelId) return DEFAULT_PRICING;
  const lower = modelId.toLowerCase();
  for (const entry of MODEL_PRICING) {
    if (lower.includes(entry.prefix)) {
      return { inputPer1K: entry.inputPer1K, outputPer1K: entry.outputPer1K, currency: entry.currency };
    }
  }
  return DEFAULT_PRICING;
}

/**
 * Estimate cost for given token counts and model.
 * Includes input, output, cache read/write, and reasoning tokens.
 */
export function estimateCost(params: {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
  modelId: string;
}): number {
  const p = getPricing(params.modelId);
  const input = (params.inputTokens / 1000) * p.inputPer1K;
  const output = (params.outputTokens / 1000) * p.outputPer1K;
  const cacheRead = ((params.cacheReadTokens || 0) / 1000) * p.inputPer1K * CACHE_READ_RATIO;
  const cacheWrite = ((params.cacheWriteTokens || 0) / 1000) * p.inputPer1K * CACHE_WRITE_RATIO;
  const reasoning = ((params.reasoningTokens || 0) / 1000) * p.outputPer1K * REASONING_MULTIPLIER;
  return input + output + cacheRead + cacheWrite + reasoning;
}

/**
 * Backward-compatible shorthand: estimate cost from prompt + completion tokens only.
 */
export function estimateCostSimple(promptTokens: number, completionTokens: number, modelId: string): number {
  return estimateCost({ inputTokens: promptTokens, outputTokens: completionTokens, modelId });
}
