/**
 * FeatureReadiness — capability-based configuration preflight.
 *
 * For each user-facing feature, computes {ready, missing[]} from the CURRENT
 * preference values. This is the shared engine behind:
 *  - the Hub Home setup checklist (Phase 2)
 *  - the chat no-model banner (fixes the old lie where the banner only
 *    checked `chat` while AgentEngine hard-codes feature "agent")
 *  - the Deep Research start preflight (replaces regex-sniffing error text)
 *  - tool visibility ("disabled with reason" instead of silently filtered)
 *
 * Resolution semantics REUSE ConfigManager primitives — the exact same calls
 * AIProviderRegistry.getProviderForModel() makes (feature → modelId → full
 * config → authMode/apiKey gate; see AIProviderRegistry.ts getProviderForModel
 * and ConfigManager.getModelFullConfig). No parallel truth: if this module
 * says ready, the registry resolves a provider; if not, it returns null.
 *
 * Pure & testable: the production context is injected by callers (host side
 * binds ConfigManager + getPrefDynamic); unit tests inject fakes.
 */

import type { AIFeature } from "../../types/config";
import type { ModelConfig, ProviderConfig } from "../../types/provider";
import {
  DEFAULT_EMBEDDING_MODE,
  DEFAULT_PDF_PARSER_BACKEND,
  DEFAULT_TRANSLATE_ENGINE_TYPE,
} from "../../utils/defaults";
import ConfigManager from "../../utils/config/ConfigManager";
import { getPrefDynamic } from "../../utils/prefs";

// ==================== Types ====================

/** Features a user can aim to enable (broader than AIFeature: includes pipelines). */
export type ReadinessFeatureId =
  | "chat"
  | "agent"
  | "translation"
  | "research"
  | "brain"
  | "embedding"
  | "pdfParse";

/** One missing prerequisite, with everything needed to render a fix affordance. */
export interface MissingStep {
  /** Pref the user (or a wizard) should change. "" when not a single pref. */
  prefKey: string;
  /** Fluent message id explaining WHY this is needed (readiness-reason-*). */
  reasonKey: string;
  /** Hub SettingsPane section id for the deep link. */
  hubSection: string;
}

export interface FeatureReadiness {
  feature: ReadinessFeatureId;
  ready: boolean;
  missing: MissingStep[];
}

/** Dependency-injection surface. Production binds ConfigManager + prefs. */
export interface ReadinessContext {
  /** ConfigManager.getModelForFeature — "" when unassigned. */
  getModelForFeature(feature: AIFeature): string;
  /** ConfigManager.getModelFullConfig — null when model or provider is gone. */
  getModelFullConfig(modelId: string): { model: ModelConfig; provider: ProviderConfig } | null;
  /** Raw pref read (undefined = unregistered/default). */
  getPref(key: string): unknown;
}

// ==================== AI feature resolution ====================

/**
 * Stepwise diagnosis of the feature → model → provider → key chain.
 * Mirrors AIProviderRegistry.getProviderForModel's null-return conditions:
 *   (a) no model assigned,
 *   (b) model/provider config missing (stale assignment),
 *   (c) authMode "api_key" with empty key.
 */
function checkAIFeature(
  ctx: ReadinessContext,
  feature: AIFeature,
  hubSection: string,
): MissingStep[] {
  const modelId = ctx.getModelForFeature(feature);
  if (!modelId) {
    return [
      {
        prefKey: `ai.selection.${feature}`,
        reasonKey: "readiness-reason-assign-model",
        hubSection,
      },
    ];
  }
  const full = ctx.getModelFullConfig(modelId);
  if (!full) {
    return [
      {
        prefKey: `ai.selection.${feature}`,
        reasonKey: "readiness-reason-stale-model",
        hubSection,
      },
    ];
  }
  const authMode = full.provider.authMode || "api_key";
  if (authMode === "api_key" && !full.provider.apiKey) {
    return [
      {
        prefKey: "ai.providers",
        reasonKey: "readiness-reason-provider-key",
        hubSection,
      },
    ];
  }
  return [];
}

// ==================== Per-feature checks ====================

function checkTranslation(ctx: ReadinessContext): MissingStep[] {
  const engine = String(
    ctx.getPref("translate.engineType") ?? DEFAULT_TRANSLATE_ENGINE_TYPE,
  );
  switch (engine) {
    case "ai":
      return checkAIFeature(ctx, "translation", "ai-models");
    case "google":
    case "bing":
    case "deepl": {
      const key = `translate.${engine}.apiKey`;
      return ctx.getPref(key)
        ? []
        : [{ prefKey: key, reasonKey: "readiness-reason-engine-key", hubSection: "translation" }];
    }
    case "custom": {
      const missing: MissingStep[] = [];
      if (!ctx.getPref("translate.custom.apiUrl")) {
        missing.push({
          prefKey: "translate.custom.apiUrl",
          reasonKey: "readiness-reason-engine-url",
          hubSection: "translation",
        });
      }
      if (!ctx.getPref("translate.custom.apiKey")) {
        missing.push({
          prefKey: "translate.custom.apiKey",
          reasonKey: "readiness-reason-engine-key",
          hubSection: "translation",
        });
      }
      return missing;
    }
    default:
      // Unknown engine id — fall back to the AI path (createTranslator default).
      return checkAIFeature(ctx, "translation", "ai-models");
  }
}

function checkBrain(ctx: ReadinessContext): MissingStep[] {
  const missing: MissingStep[] = [];
  if (ctx.getPref("brain.tokenWarningAccepted") !== true) {
    missing.push({
      prefKey: "brain.tokenWarningAccepted",
      reasonKey: "readiness-reason-brain-token",
      hubSection: "brain",
    });
  }
  if (ctx.getPref("brain.enabled") !== true) {
    missing.push({
      prefKey: "brain.enabled",
      reasonKey: "readiness-reason-brain-enabled",
      hubSection: "brain",
    });
  }
  missing.push(...checkAIFeature(ctx, "agent", "ai-models"));
  return missing;
}

function checkEmbedding(ctx: ReadinessContext): MissingStep[] {
  const mode = String(ctx.getPref("embedding.mode") ?? DEFAULT_EMBEDDING_MODE);
  if (mode === "local") {
    // Local mode always has a model default (embedding.local.model) — download
    // state is checked at runtime with a guided flow, not a config gap.
    return [];
  }
  return checkAIFeature(ctx, "embedding", "ai-models");
}

function checkPdfParse(ctx: ReadinessContext): MissingStep[] {
  const backend = String(ctx.getPref("pdfParser.backend") ?? DEFAULT_PDF_PARSER_BACKEND);
  if (backend !== "mineru") {
    // OpenDataLoader: no static config gap — a missing Java runtime is
    // detected at runtime with a guided JRE download (splitViewFactory).
    return [];
  }
  const mode = String(ctx.getPref("pdfParser.mineru.mode") ?? "cloud");
  if (mode === "cloud" && !ctx.getPref("pdfParser.mineru.apiToken")) {
    return [
      {
        prefKey: "pdfParser.mineru.apiToken",
        reasonKey: "readiness-reason-mineru-token",
        hubSection: "opendataloader-pdf",
      },
    ];
  }
  // local mode: serverUrl ships a default; unreachable servers are a runtime
  // health-check concern (settings.mineruHealth.check), not readiness.
  return [];
}

// ==================== Public API ====================

/** Compute readiness for one feature. Pure: no pref writes, no side effects. */
export function checkFeatureReadiness(
  feature: ReadinessFeatureId,
  ctx: ReadinessContext,
): FeatureReadiness {
  let missing: MissingStep[];
  switch (feature) {
    case "chat":
      missing = checkAIFeature(ctx, "chat", "ai-models");
      break;
    case "agent":
    case "research":
      // PipelineEngine snapshots getModelForFeature("agent") at session start.
      missing = checkAIFeature(ctx, "agent", "ai-models");
      break;
    case "translation":
      missing = checkTranslation(ctx);
      break;
    case "brain":
      missing = checkBrain(ctx);
      break;
    case "embedding":
      missing = checkEmbedding(ctx);
      break;
    case "pdfParse":
      missing = checkPdfParse(ctx);
      break;
  }
  return { feature, ready: missing.length === 0, missing };
}

/** All features at once (checklist consumers). Order is display order. */
export function checkAllReadiness(ctx: ReadinessContext): FeatureReadiness[] {
  const order: ReadinessFeatureId[] = [
    "chat",
    "agent",
    "translation",
    "research",
    "brain",
    "embedding",
    "pdfParse",
  ];
  return order.map((f) => checkFeatureReadiness(f, ctx));
}

/**
 * Production context: binds the ConfigManager singleton and Zotero prefs.
 * Host-side consumers (bridge RPC, ToolManager, pipeline preflight) use this;
 * React reaches the same data via the settings.readiness RPC.
 */
export function createDefaultReadinessContext(): ReadinessContext {
  return {
    getModelForFeature: (feature) => ConfigManager.getModelForFeature(feature),
    getModelFullConfig: (modelId) => ConfigManager.getModelFullConfig(modelId),
    getPref: (key) => getPrefDynamic(key),
  };
}
