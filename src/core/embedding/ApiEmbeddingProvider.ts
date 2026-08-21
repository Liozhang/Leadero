/**
 * ApiEmbeddingProvider — remote embedding via OpenAI-compatible /v1/embeddings.
 *
 * Mirrors how LLM/Agent providers work: credentials + endpoint resolved
 * per-call from ConfigManager feature config (`ai.selection.embedding`).
 * Works with any OpenAI-compatible endpoint: OpenAI, vLLM, Ollama, SiliconFlow,
 * LM Studio, etc. (any provider with `adapter: "openai"`).
 *
 * Opt-in (NOT the default): the default embedding path is local ONNX
 * (LocalEmbeddingProvider). This provider activates only when the user
 * explicitly selects `embedding.mode === "api"`.
 *
 * @module core/embedding/ApiEmbeddingProvider
 */

import type { EmbeddingProvider, EmbedMode } from "./EmbeddingProvider";
import { requiresE5Prefix, API_MODEL_DIMENSIONS } from "./EmbeddingProvider";
import { ZoteroFetch } from "../ai/ZoteroFetch";
import { toErrorMessage } from "../../utils/error";

class ApiEmbeddingProvider implements EmbeddingProvider {
  readonly isLocal = false;

  /** Lazily-created ZoteroFetch instance (reused across calls). */
  private zoteroFetch = new ZoteroFetch();

  /**
   * The configured API embedding model's ConfigManager id (e.g.
   * "openai-text-embedding-3-small"). Falls back to "" when unconfigured —
   * callers check isReady() before embed().
   */
  get name(): string {
    try {
      const ConfigManager = require("../../utils/config/ConfigManager").default;
      return ConfigManager.getModelForFeature("embedding") || "";
    } catch (e) {
      Zotero.debug("[Leadero] ApiEmbeddingProvider: " + e);
      return "";
    }
  }

  /**
   * Best-known output dimension for the configured model. 0 = unknown (the
   * actual dimension is discovered at runtime; EmbeddingStore keys by model
   * name, not dimension, so 0 does not affect correctness).
   */
  get dimension(): number {
    const modelId = this.name;
    if (!modelId) return 0;
    try {
      const ConfigManager = require("../../utils/config/ConfigManager").default;
      const config = ConfigManager.getModelFullConfig(modelId);
      const apiModelId = config?.model?.modelId || modelId;
      return API_MODEL_DIMENSIONS[apiModelId] ?? 0;
    } catch (e) {
      Zotero.debug("[Leadero] ApiEmbeddingProvider: " + e);
      return 0;
    }
  }

  isReady(): boolean {
    const modelId = this.name;
    if (!modelId) return false;
    try {
      const ConfigManager = require("../../utils/config/ConfigManager").default;
      const config = ConfigManager.getModelFullConfig(modelId);
      if (!config?.provider) return false;
      // Only OpenAI-compatible providers expose /v1/embeddings
      if (config.provider.adapter !== "openai") return false;
      return !!config.provider.apiKey;
    } catch (e) {
      Zotero.debug("[Leadero] ApiEmbeddingProvider: " + e);
      return false;
    }
  }

  async embed(text: string, mode: EmbedMode = "passage"): Promise<number[]> {
    const modelId = this.name;
    if (!modelId) {
      throw new Error(
        "No API embedding model configured. Assign a model to the embedding feature in Settings → AI Models.",
      );
    }

    const ConfigManager = require("../../utils/config/ConfigManager").default;
    const config = ConfigManager.getModelFullConfig(modelId);
    if (!config?.provider) {
      throw new Error(`Unknown embedding model config: ${modelId}`);
    }
    if (config.provider.adapter !== "openai") {
      throw new Error(
        `Embedding requires an OpenAI-compatible provider (OpenAI/vLLM/Ollama). ` +
          `Model "${modelId}" uses adapter "${config.provider.adapter}".`,
      );
    }

    const apiKey = config.provider.apiKey;
    if (!apiKey) {
      throw new Error(
        `Embedding provider "${config.provider.name}" has no API key configured.`,
      );
    }

    const baseURL = config.provider.baseUrl || undefined;
    const apiModelId = config.model?.modelId || modelId;

    // E5/BGE models need "query: " / "passage: " prefixes; symmetric models
    // (text-embedding-3-*, ada-002) ignore the prefix.
    const prefixedText = requiresE5Prefix(apiModelId)
      ? `${mode === "query" ? "query: " : "passage: "}${text}`
      : text;

    const fetchFn = this.zoteroFetch.fetch.bind(this.zoteroFetch) as (
      input: string | URL | Request,
      init?: RequestInit,
    ) => Promise<Response>;

    try {
      const { createOpenAI } = await import("@ai-sdk/openai");
      const { embed } = await import("ai");

      const embeddingProvider = createOpenAI({
        apiKey,
        baseURL,
        fetch: fetchFn,
      });

      const { embedding } = await embed({
        model: embeddingProvider(apiModelId) as any,
        value: prefixedText,
      });

      // Record estimated token usage (fire-and-forget)
      try {
        const { default: TokenUsageStore } = await import("../ai/TokenUsageStore");
        const estimatedTokens = Math.ceil(text.length / 4);
        TokenUsageStore.record({
          feature: "embedding",
          modelId: apiModelId,
          promptTokens: estimatedTokens,
          completionTokens: 0,
          totalTokens: estimatedTokens,
          isEstimated: true,
        });
      } catch (e) {
        Zotero.debug("[Leadero] ApiEmbeddingProvider: " + e);
        /* non-critical */
      }

      return embedding;
    } catch (e: any) {
      throw new Error(
        `API embedding failed for model "${apiModelId}" at ${baseURL || "default endpoint"}: ${toErrorMessage(e)}`,
        { cause: e },
      );
    }
  }
}

export default new ApiEmbeddingProvider();
