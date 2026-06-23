/**
 * AI Provider Health Checker — Startup connectivity check for AI providers.
 *
 * Unlike ProviderHealthChecker (which tests search/patent/academic APIs),
 * this module checks whether AI providers (OpenAI, Anthropic, Google, etc.)
 * are properly configured and reachable.
 *
 * Uses static config validation (key exists, provider resolvable) by default.
 * Static check is synchronous-fast (µs-level) and safe to await at startup.
 * Optional probe mode sends a 1-token request for actual connectivity verification.
 *
 * Status is stored in-memory (same pattern as ProviderHealthChecker).
 */

import type { AIFeature } from "../../types/config";
import ConfigManager from "../../utils/config/ConfigManager";
import AIProviderRegistry from "./AIProviderRegistry";

type AIHealthStatus = "ok" | "unreachable" | "untested" | "no_config";

interface AIHealthResult {
  feature: AIFeature;
  status: AIHealthStatus;
  modelId: string | null;
  reason?: string;
}

const CHECKABLE_FEATURES: AIFeature[] = ["agent", "embedding"];

const aiHealthChecker = {
  /** Per-feature health status. */
  status: new Map<AIFeature, AIHealthStatus>(),
  /** Per-feature diagnostic reason (for user-facing messages). */
  reasons: new Map<AIFeature, string>(),
  /** Per-feature modelId at time of check. */
  modelIds: new Map<AIFeature, string | null>(),
  /** Prevent concurrent checks. */
  _running: false,
  _lastCheckedAt: 0,

  /**
   * Run health checks for all checkable features.
   * Static-only by default (no API calls). Pass `probe: true` to send
   * a 1-token request for actual connectivity verification.
   */
  async runCheck(options?: { probe?: boolean }): Promise<void> {
    if (this._running) return;
    this._running = true;

    try {
      const probe = options?.probe ?? false;

      for (const feature of CHECKABLE_FEATURES) {
        const result = probe
          ? await this.checkWithProbe(feature)
          : this.checkStatic(feature);
        this.status.set(feature, result.status);
        this.modelIds.set(feature, result.modelId ?? null);
        if (result.reason) {
          this.reasons.set(feature, result.reason);
        } else {
          this.reasons.delete(feature);
        }
      }

      this._lastCheckedAt = Date.now();
    } finally {
      this._running = false;
    }
  },

  /**
   * Static config check — no API calls.
   * Verifies: modelId configured → provider resolvable → apiKey present.
   */
  checkStatic(feature: AIFeature): AIHealthResult {
    const modelId = ConfigManager.getModelForFeature(feature);
    if (!modelId) {
      return { feature, status: "no_config", modelId: null, reason: "No model configured" };
    }

    const config = ConfigManager.getModelFullConfig(modelId);
    if (!config) {
      return { feature, status: "unreachable", modelId, reason: `Model "${modelId}" not found in configuration` };
    }

    if (config.provider.authMode === "api_key" && !config.provider.apiKey) {
      return { feature, status: "unreachable", modelId, reason: `API key missing for model "${modelId}" (${config.provider.name})` };
    }

    return { feature, status: "ok", modelId };
  },

  /**
   * Probe check — sends a minimal request to verify actual connectivity.
   * Falls back to static check if probe fails for non-network reasons.
   */
  async checkWithProbe(feature: AIFeature): Promise<AIHealthResult> {
    const staticResult = this.checkStatic(feature);
    if (staticResult.status !== "ok") return staticResult;

    try {
      const provider = AIProviderRegistry.getProviderForFeature(feature);
      if (!provider) {
        return { feature, status: "unreachable", modelId: staticResult.modelId, reason: "Provider initialization failed" };
      }

      // Send a 1-token ping to verify actual API connectivity
      await provider.execute({
        messages: [{ role: "user", content: "ping" }],
        maxTokens: 1,
        feature,
      });

      return { feature, status: "ok", modelId: staticResult.modelId };
    } catch (e: any) {
      const code = e?.statusCode ?? e?.code ?? e?.status;
      if (code === 401 || code === 403) {
        return { feature, status: "unreachable", modelId: staticResult.modelId, reason: `Authentication failed (HTTP ${code})` };
      }
      // Network/transient errors — mark as untested rather than unreachable
      return { feature, status: "untested", modelId: staticResult.modelId, reason: `Probe failed: ${e?.message ?? "unknown error"}` };
    }
  },

  getStatus(feature: AIFeature): AIHealthStatus {
    return this.status.get(feature) ?? "untested";
  },

  getReason(feature: AIFeature): string | undefined {
    return this.reasons.get(feature);
  },

  getModelId(feature: AIFeature): string | null {
    return this.modelIds.get(feature) ?? null;
  },

  /**
   * Build a human-readable summary of all feature statuses.
   * Returns empty string if all features are ok or untested.
   */
  getSummary(): string {
    const issues: string[] = [];
    for (const feature of CHECKABLE_FEATURES) {
      const status = this.getStatus(feature);
      if (status === "unreachable" || status === "no_config") {
        const reason = this.getReason(feature);
        issues.push(`${feature}: ${reason ?? status}`);
      }
    }
    return issues.length > 0 ? issues.join("\n") : "";
  },

};

export default aiHealthChecker;
export type { AIHealthStatus };
