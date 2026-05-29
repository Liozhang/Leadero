/**
 * Unit tests for ConfigManager
 *
 * Tests provider/model CRUD, feature assignment, validation,
 * cascade delete, and get() priority chain.
 */

import { expect } from "chai";
import type { ProviderConfig, ModelConfig } from "../../src/types/provider";
import { ConfigManagerClass, ConfigSource } from "../../src/utils/config/ConfigManager";

// ─── Helpers ──────────────────────────────────────────────────────

function makeProvider(overrides: Partial<ProviderConfig> = {}): ProviderConfig {
  return {
    id: "test-provider",
    name: "Test Provider",
    adapter: "openai",
    baseUrl: "https://api.test.com/v1",
    apiKey: "test-key",
    isPreset: false,
    ...overrides,
  };
}

function makeModel(overrides: Partial<ModelConfig> = {}): ModelConfig {
  return {
    id: "model_test",
    name: "Test Model",
    modelId: "test-model-id",
    providerId: "test-provider",
    temperature: 0.7,
    contextWindow: 4096,
    thinkingEnabled: false,
    thinkingModel: "",
    ...overrides,
  };
}

// ─── Tests ────────────────────────────────────────────────────────

describe("ConfigManager", () => {
  let cm: ConfigManagerClass;

  beforeEach(() => {
    cm = new ConfigManagerClass();
    // Clean up any prefs set during tests
    const zotero = (globalThis as any).Zotero;
    zotero.Prefs.clear("extensions.zotero.leadero.ai.providers");
    zotero.Prefs.clear("extensions.zotero.leadero.ai.models");
    const features = ["translation", "chat", "agent", "vision", "embedding", "image-gen", "image-edit"];
    for (const f of features) {
      zotero.Prefs.clear(`extensions.zotero.leadero.ai.selection.${f}`);
    }
  });

  // ── isValidProvider (via module-level function) ──────────────

  describe("provider validation (isValidProvider)", () => {
    it("should accept a valid provider", () => {
      // addProvider internally uses isValidProvider filter when loading from prefs
      const p = makeProvider();
      cm.addProvider(p);
      const providers = cm.getAllProviders();
      const found = providers.find((pr) => pr.id === "test-provider");
      expect(found).to.not.be.undefined;
      expect(found!.name).to.equal("Test Provider");
    });

    it("should reject provider with missing required fields via prefs load", () => {
      // Store an invalid provider in prefs, reload should skip it
      const zotero = (globalThis as any).Zotero;
      zotero.Prefs.set(
        "extensions.zotero.leadero.ai.providers",
        JSON.stringify([{ id: "bad", name: 123 }]), // missing adapter, baseUrl, apiKey
      );

      // Create a fresh instance that will load from prefs
      const fresh = new ConfigManagerClass();
      const providers = fresh.getAllProviders();
      const found = providers.find((p) => p.id === "bad");
      expect(found).to.be.undefined;
    });
  });

  // ── isValidModel (via module-level function) ─────────────────

  describe("model validation (isValidModel)", () => {
    it("should accept a valid model", () => {
      cm.addProvider(makeProvider());
      const m = makeModel();
      cm.addModel(m);
      const models = cm.getAllModels();
      const found = models.find((mo) => mo.id === "model_test");
      expect(found).to.not.be.undefined;
      expect(found!.modelId).to.equal("test-model-id");
    });

    it("should reject model with missing required fields via prefs load", () => {
      const zotero = (globalThis as any).Zotero;
      zotero.Prefs.set(
        "extensions.zotero.leadero.ai.models",
        JSON.stringify([{ id: "bad-model", name: "Bad" }]), // missing modelId, providerId, etc.
      );

      const fresh = new ConfigManagerClass();
      const models = fresh.getAllModels();
      const found = models.find((m) => m.id === "bad-model");
      expect(found).to.be.undefined;
    });
  });

  // ── addProvider + getAllProviders ─────────────────────────────

  describe("addProvider() + getAllProviders()", () => {
    it("should add and retrieve a provider", () => {
      cm.addProvider(makeProvider());
      const providers = cm.getAllProviders();
      // Includes preset providers + our test provider
      expect(providers.length).to.be.greaterThan(0);
      const found = providers.find((p) => p.id === "test-provider");
      expect(found).to.not.be.undefined;
    });

    it("should return a copy (not internal reference)", () => {
      cm.addProvider(makeProvider());
      const p1 = cm.getAllProviders();
      const p2 = cm.getAllProviders();
      expect(p1).to.not.equal(p2);
    });
  });

  // ── removeProvider cascade ───────────────────────────────────

  describe("removeProvider()", () => {
    it("should cascade delete associated models", () => {
      cm.addProvider(makeProvider());
      cm.addModel(makeModel());
      cm.addModel(makeModel({ id: "model_test2", modelId: "test-model-id-2" }));

      cm.removeProvider("test-provider");

      const models = cm.getAllModels();
      expect(models.find((m) => m.providerId === "test-provider")).to.be.undefined;
    });

    it("should reset feature assignments for deleted models", () => {
      const zotero = (globalThis as any).Zotero;
      cm.addProvider(makeProvider());
      cm.addModel(makeModel());

      // Assign the model to a feature
      zotero.Prefs.set("extensions.zotero.leadero.ai.selection.chat", "model_test");
      expect(cm.getModelForFeature("chat")).to.equal("model_test");

      cm.removeProvider("test-provider");

      // Feature assignment should be cleared
      expect(cm.getModelForFeature("chat")).to.equal("");
    });

    it("should not affect feature assignments for other models", () => {
      const zotero = (globalThis as any).Zotero;
      cm.addProvider(makeProvider());
      cm.addProvider(makeProvider({ id: "other-provider" }));
      cm.addModel(makeModel());
      cm.addModel(makeModel({ id: "model_other", modelId: "other-model-id", providerId: "other-provider" }));

      zotero.Prefs.set("extensions.zotero.leadero.ai.selection.chat", "model_other");
      zotero.Prefs.set("extensions.zotero.leadero.ai.selection.agent", "model_test");

      cm.removeProvider("test-provider");

      // chat uses other-provider's model, should remain
      expect(cm.getModelForFeature("chat")).to.equal("model_other");
      // agent used deleted model, should be cleared
      expect(cm.getModelForFeature("agent")).to.equal("");
    });
  });

  // ── removeModel cascade ──────────────────────────────────────

  describe("removeModel()", () => {
    it("should reset feature assignments that reference the removed model", () => {
      const zotero = (globalThis as any).Zotero;
      cm.addProvider(makeProvider());
      cm.addModel(makeModel());

      zotero.Prefs.set("extensions.zotero.leadero.ai.selection.translation", "model_test");
      expect(cm.getModelForFeature("translation")).to.equal("model_test");

      cm.removeModel("model_test");
      expect(cm.getModelForFeature("translation")).to.equal("");
    });

    it("should reset feature assignments that reference the model by modelId", () => {
      const zotero = (globalThis as any).Zotero;
      cm.addProvider(makeProvider());
      cm.addModel(makeModel());

      // Assign using modelId (not internal id)
      zotero.Prefs.set("extensions.zotero.leadero.ai.selection.chat", "test-model-id");

      cm.removeModel("model_test");
      expect(cm.getModelForFeature("chat")).to.equal("");
    });

    it("should not affect feature assignments for other models", () => {
      const zotero = (globalThis as any).Zotero;
      cm.addProvider(makeProvider());
      cm.addProvider(makeProvider({ id: "other-provider" }));
      cm.addModel(makeModel());
      cm.addModel(makeModel({ id: "model_other", providerId: "other-provider" }));

      zotero.Prefs.set("extensions.zotero.leadero.ai.selection.chat", "model_other");
      cm.removeModel("model_test");

      expect(cm.getModelForFeature("chat")).to.equal("model_other");
    });
  });

  // ── getModelFullConfig ───────────────────────────────────────

  describe("getModelFullConfig()", () => {
    it("should return model + provider when found by id", () => {
      cm.addProvider(makeProvider());
      cm.addModel(makeModel());

      const config = cm.getModelFullConfig("model_test");
      expect(config).to.not.be.null;
      expect(config!.model.id).to.equal("model_test");
      expect(config!.provider.id).to.equal("test-provider");
    });

    it("should return model + provider when found by modelId", () => {
      cm.addProvider(makeProvider());
      cm.addModel(makeModel());

      const config = cm.getModelFullConfig("test-model-id");
      expect(config).to.not.be.null;
      expect(config!.model.id).to.equal("model_test");
    });

    it("should return null for unknown model", () => {
      const config = cm.getModelFullConfig("nonexistent");
      expect(config).to.be.null;
    });

    it("should return null when provider is missing", () => {
      // Add a model referencing a provider that doesn't exist
      const zotero = (globalThis as any).Zotero;
      zotero.Prefs.set(
        "extensions.zotero.leadero.ai.models",
        JSON.stringify([makeModel({ providerId: "ghost-provider" })]),
      );

      const fresh = new ConfigManagerClass();
      const config = fresh.getModelFullConfig("model_test");
      expect(config).to.be.null;
    });
  });

  // ── getModelForFeature / setModelForFeature ──────────────────

  describe("getModelForFeature() / setModelForFeature()", () => {
    it("should return empty string when no model is assigned", () => {
      expect(cm.getModelForFeature("chat")).to.equal("");
    });

    it("should set and get model for a feature", () => {
      cm.setModelForFeature("chat", "my-model-id");
      expect(cm.getModelForFeature("chat")).to.equal("my-model-id");
    });

    it("should overwrite existing assignment", () => {
      cm.setModelForFeature("agent", "model-a");
      cm.setModelForFeature("agent", "model-b");
      expect(cm.getModelForFeature("agent")).to.equal("model-b");
    });
  });

  // ── get() priority chain ─────────────────────────────────────

  describe("get() priority chain", () => {
    it("should return value from prefs first", async () => {
      const zotero = (globalThis as any).Zotero;
      // getFromPrefs constructs "extensions.zotero.leadero." + key, then getPref adds prefix again
      // So final lookup key = "extensions.zotero.leadero.extensions.zotero.leadero.test.myKey"
      zotero.Prefs.set("extensions.zotero.leadero.extensions.zotero.leadero.test.myKey", "prefs-value");

      const result = await cm.get("test.myKey");
      expect(result.value).to.equal("prefs-value");
      expect(result.source).to.equal(ConfigSource.PREFS);
    });

    it("should return default when no value exists anywhere", async () => {
      const result = await cm.get("nonexistent.key", "fallback");
      expect(result.value).to.equal("fallback");
      expect(result.source).to.equal(ConfigSource.DEFAULT);
    });

    it("should return empty string with DEFAULT source when nothing is set", async () => {
      const result = await cm.get("totally.missing.key");
      expect(result.value).to.equal("");
      expect(result.source).to.equal(ConfigSource.DEFAULT);
    });
  });

  // ── reload ───────────────────────────────────────────────────

  describe("reload()", () => {
    it("should pick up new prefs after reload", () => {
      const zotero = (globalThis as any).Zotero;

      // Initial load
      const providers1 = cm.getAllProviders();
      const initialCount = providers1.length;

      // Add a custom provider via prefs
      zotero.Prefs.set(
        "extensions.zotero.leadero.ai.providers",
        JSON.stringify([makeProvider({ id: "reload-provider", name: "Reloaded" })]),
      );

      // Reload
      cm.reload();

      const providers2 = cm.getAllProviders();
      const found = providers2.find((p) => p.id === "reload-provider");
      expect(found).to.not.be.undefined;
      expect(found!.name).to.equal("Reloaded");
    });
  });

  // ── getModelsByProvider ──────────────────────────────────────

  describe("getModelsByProvider()", () => {
    it("should return models filtered by provider", () => {
      cm.addProvider(makeProvider());
      cm.addProvider(makeProvider({ id: "other-provider" }));
      cm.addModel(makeModel());
      cm.addModel(makeModel({ id: "model_other", providerId: "other-provider" }));

      const models = cm.getModelsByProvider("test-provider");
      expect(models).to.have.length(1);
      expect(models[0].id).to.equal("model_test");
    });

    it("should return empty array for unknown provider", () => {
      const models = cm.getModelsByProvider("nonexistent");
      expect(models).to.deep.equal([]);
    });
  });
});
