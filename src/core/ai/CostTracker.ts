/**
 * Cost Tracker — Per-session token usage accumulation and cost estimation.
 *
 * Accumulates input/output/cache tokens per session and provides
 * cost estimation based on model pricing.
 */

import type { AIUsage } from "../../types/ai";

interface SessionUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  modelId: string;
}

/**
 * Pricing per 1K tokens (input / output).
 * Cache read tokens typically cost 10% of input price.
 */
const MODEL_PRICING: Array<{
  prefix: string;
  inputPer1K: number;
  outputPer1K: number;
  currency: string;
}> = [
  // Z.ai Coding (GLM series)
  { prefix: "glm-4", inputPer1K: 0.01, outputPer1K: 0.01, currency: "CNY" },
  // GPT-4o class
  { prefix: "gpt-4o", inputPer1K: 0.0025, outputPer1K: 0.01, currency: "USD" },
  { prefix: "gpt-4-turbo", inputPer1K: 0.01, outputPer1K: 0.03, currency: "USD" },
  // Claude class
  { prefix: "claude", inputPer1K: 0.003, outputPer1K: 0.015, currency: "USD" },
  // Gemini class
  { prefix: "gemini", inputPer1K: 0.00125, outputPer1K: 0.005, currency: "USD" },
  // DeepSeek class
  { prefix: "deepseek", inputPer1K: 0.001, outputPer1K: 0.002, currency: "USD" },
];

const DEFAULT_PRICING = { inputPer1K: 0.005, outputPer1K: 0.015, currency: "USD" };

class CostTracker {
  private sessions = new Map<string, SessionUsage>();

  /**
   * Record usage from a single API response.
   */
  recordUsage(sessionId: string, usage: AIUsage, modelId: string): void {
    let session = this.sessions.get(sessionId);
    if (!session) {
      session = {
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        reasoningTokens: 0,
        modelId,
      };
      this.sessions.set(sessionId, session);
    }

    session.inputTokens += usage.promptTokens || 0;
    session.outputTokens += usage.completionTokens || 0;
    session.cacheReadTokens += usage.cacheReadTokens || 0;
    session.cacheWriteTokens += usage.cacheWriteTokens || 0;
    session.reasoningTokens += usage.reasoningTokens || 0;
    if (modelId) session.modelId = modelId;
  }

  /**
   * Get accumulated usage for a session.
   */
  getTotal(sessionId: string): SessionUsage | null {
    return this.sessions.get(sessionId) || null;
  }

  /**
   * Estimate cost based on model pricing.
   */
  estimateCost(sessionId: string): number {
    const session = this.sessions.get(sessionId);
    if (!session) return 0;

    const pricing = this.getPricing(session.modelId);
    const inputCost = (session.inputTokens / 1000) * pricing.inputPer1K;
    const outputCost = (session.outputTokens / 1000) * pricing.outputPer1K;
    // Cache read typically costs 10% of input
    const cacheCost = (session.cacheReadTokens / 1000) * pricing.inputPer1K * 0.1;

    return inputCost + outputCost + cacheCost;
  }

  /**
   * Format cost for display.
   */
  formatCost(sessionId: string): string {
    const cost = this.estimateCost(sessionId);
    const session = this.sessions.get(sessionId);
    const pricing = session ? this.getPricing(session.modelId) : DEFAULT_PRICING;

    if (pricing.currency === "CNY") {
      return `\u00A5${cost.toFixed(4)}`;
    }
    return `$${cost.toFixed(4)}`;
  }

  /**
   * Reset a session's usage (e.g., on session switch).
   */
  resetSession(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  private getPricing(modelId: string): { inputPer1K: number; outputPer1K: number; currency: string } {
    const lower = modelId.toLowerCase();
    for (const entry of MODEL_PRICING) {
      if (lower.includes(entry.prefix)) {
        return { inputPer1K: entry.inputPer1K, outputPer1K: entry.outputPer1K, currency: entry.currency };
      }
    }
    return DEFAULT_PRICING;
  }
}

export default new CostTracker();
