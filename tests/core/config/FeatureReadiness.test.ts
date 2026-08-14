/**
 * FeatureReadiness unit tests — pure-function checks with a fake context.
 *
 * The contract under test mirrors AIProviderRegistry.getProviderForModel's
 * resolution chain (feature → modelId → full config → apiKey gate): whenever
 * checkAIFeature returns ready, the registry must resolve a provider.
 */
import { describe, expect, it } from "vitest";
import {
  checkFeatureReadiness,
  checkAllReadiness,
  type ReadinessContext,
} from "../../../src/core/config/FeatureReadiness";

function makeCtx(overrides: Partial<ReadinessContext> = {}): ReadinessContext {
  const selections: Record<string, string> = {};
  const prefs: Record<string, unknown> = {};
  const fullConfigs: Record<string, { model: any; provider: any } | null> = {};
  return {
    getModelForFeature: (f) => selections[f] ?? "",
    getModelFullConfig: (id) => fullConfigs[id] ?? null,
    getPref: (k) => prefs[k],
    ...overrides,
    // expose mutators via closure capture
    ...({
      __selections: selections,
      __prefs: prefs,
      __fullConfigs: fullConfigs,
    } as any),
  } as ReadinessContext;
}

/** Configure a resolvable model for a feature (api_key mode with a key). */
function assignModel(
  ctx: any,
  feature: string,
  modelId = "m1",
  opts: { apiKey?: string; authMode?: string; drop?: boolean } = {},
) {
  ctx.__selections[feature] = modelId;
  ctx.__fullConfigs[modelId] = opts.drop
    ? null
    : {
        model: { id: modelId, providerId: "p1" },
        provider: {
          id: "p1",
          authMode: opts.authMode ?? "api_key",
          apiKey: opts.apiKey ?? "sk-test",
        },
      };
}

describe("checkAIFeature chain (chat/agent/research)", () => {
  it("unassigned feature → one missing step pointing at ai-models", () => {
    const ctx = makeCtx();
    const r = checkFeatureReadiness("chat", ctx);
    expect(r.ready).toBe(false);
    expect(r.missing).toEqual([
      {
        prefKey: "ai.selection.chat",
        reasonKey: "readiness-reason-assign-model",
        hubSection: "ai-models",
      },
    ]);
  });

  it("assigned + resolvable → ready", () => {
    const ctx = makeCtx();
    assignModel(ctx, "agent");
    expect(checkFeatureReadiness("agent", ctx).ready).toBe(true);
  });

  it("stale model reference (config gone) → stale-model reason", () => {
    const ctx = makeCtx();
    assignModel(ctx, "chat", "m1", { drop: true });
    const r = checkFeatureReadiness("chat", ctx);
    expect(r.missing[0].reasonKey).toBe("readiness-reason-stale-model");
  });

  it("api_key provider without key → provider-key reason", () => {
    const ctx = makeCtx();
    assignModel(ctx, "chat", "m1", { apiKey: "" });
    const r = checkFeatureReadiness("chat", ctx);
    expect(r.missing[0].reasonKey).toBe("readiness-reason-provider-key");
  });

  it("OAuth provider (authMode oauth) without stored key → still ready", () => {
    const ctx = makeCtx();
    assignModel(ctx, "chat", "m1", { authMode: "oauth", apiKey: "" });
    expect(checkFeatureReadiness("chat", ctx).ready).toBe(true);
  });

  it("research resolves via the agent feature (PipelineEngine contract)", () => {
    const ctx = makeCtx();
    assignModel(ctx, "agent");
    expect(checkFeatureReadiness("research", ctx).ready).toBe(true);
    const r = checkFeatureReadiness("research", makeCtx());
    expect(r.missing[0].prefKey).toBe("ai.selection.agent");
  });
});

describe("translation engine matrix", () => {
  it("ai engine delegates to translation model resolution", () => {
    const ctx = makeCtx();
    assignModel(ctx, "translation");
    expect(checkFeatureReadiness("translation", ctx).ready).toBe(true);
  });

  it("google engine only needs its key", () => {
    const ctx: any = makeCtx();
    ctx.__prefs["translate.engineType"] = "google";
    expect(checkFeatureReadiness("translation", ctx).ready).toBe(false);
    ctx.__prefs["translate.google.apiKey"] = "k";
    expect(checkFeatureReadiness("translation", ctx).ready).toBe(true);
  });

  it("custom engine needs apiUrl AND apiKey (two missing steps)", () => {
    const ctx: any = makeCtx();
    ctx.__prefs["translate.engineType"] = "custom";
    const r = checkFeatureReadiness("translation", ctx);
    expect(r.missing).toHaveLength(2);
    ctx.__prefs["translate.custom.apiUrl"] = "https://x";
    ctx.__prefs["translate.custom.apiKey"] = "k";
    expect(checkFeatureReadiness("translation", ctx).ready).toBe(true);
  });
});

describe("brain / embedding / pdfParse", () => {
  it("brain requires token ack + enable + agent model in order", () => {
    const ctx: any = makeCtx();
    let r = checkFeatureReadiness("brain", ctx);
    expect(r.missing.map((m) => m.reasonKey)).toEqual([
      "readiness-reason-brain-token",
      "readiness-reason-brain-enabled",
      "readiness-reason-assign-model",
    ]);
    ctx.__prefs["brain.tokenWarningAccepted"] = true;
    ctx.__prefs["brain.enabled"] = true;
    assignModel(ctx, "agent");
    r = checkFeatureReadiness("brain", ctx);
    expect(r.ready).toBe(true);
  });

  it("embedding: local mode always ready; api mode needs selection", () => {
    const ctx: any = makeCtx();
    ctx.__prefs["embedding.mode"] = "local";
    expect(checkFeatureReadiness("embedding", ctx).ready).toBe(true);
    ctx.__prefs["embedding.mode"] = "api";
    expect(checkFeatureReadiness("embedding", ctx).ready).toBe(false);
    assignModel(ctx, "embedding");
    expect(checkFeatureReadiness("embedding", ctx).ready).toBe(true);
  });

  it("pdfParse: opendataloader ready; mineru cloud needs token", () => {
    const ctx: any = makeCtx();
    expect(checkFeatureReadiness("pdfParse", ctx).ready).toBe(true);
    ctx.__prefs["pdfParser.backend"] = "mineru";
    ctx.__prefs["pdfParser.mineru.mode"] = "cloud";
    expect(checkFeatureReadiness("pdfParse", ctx).ready).toBe(false);
    ctx.__prefs["pdfParser.mineru.apiToken"] = "sk";
    expect(checkFeatureReadiness("pdfParse", ctx).ready).toBe(true);
    // local mode: default serverUrl counts as ready
    ctx.__prefs["pdfParser.mineru.mode"] = "local";
    expect(checkFeatureReadiness("pdfParse", ctx).ready).toBe(true);
  });
});

describe("checkAllReadiness", () => {
  it("returns every feature in display order with consistent shape", () => {
    const all = checkAllReadiness(makeCtx());
    expect(all.map((r) => r.feature)).toEqual([
      "chat",
      "agent",
      "translation",
      "research",
      "brain",
      "embedding",
      "pdfParse",
    ]);
    for (const r of all) {
      expect(r.ready).toBe(r.missing.length === 0);
    }
  });
});
