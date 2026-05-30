/**
 * AIProviderRegistry tests — provider CRUD, model lookup, message conversion.
 *
 * Tests the AIProviderRegistry class and pure/utility functions of UnifiedAIProvider
 * without making real network calls.
 */

import { expect } from "chai";
import { AIProviderRegistry, UnifiedAIProvider } from "../../src/core/ai/AIProviderRegistry";
import type { AIModel, AIMessage } from "../../src/types/ai";
import ConfigManager from "../../src/utils/config/ConfigManager";

// ── Helpers ──

function makeProvider(overrides: Partial<{ id: string; name: string; providerType: any; models: AIModel[] }> = {}): UnifiedAIProvider {
  return new UnifiedAIProvider({
    id: overrides.id || "test-provider",
    name: overrides.name || "Test Provider",
    providerType: overrides.providerType || "openai",
    models: overrides.models || [],
    defaultBaseUrl: "https://api.test.com/v1",
  });
}

function makeModel(overrides: Partial<AIModel> = {}): AIModel {
  return {
    id: "test-model",
    name: "Test Model",
    maxContextTokens: 128000,
    supportsToolCalling: true,
    ...overrides,
  };
}

// ── Tests ──

describe("AIProviderRegistry", () => {
  let registry: AIProviderRegistry;

  beforeEach(() => {
    registry = new AIProviderRegistry();
  });

  // ── lookupContextWindow (indirect test) ──

  describe("lookupContextWindow", () => {
    it("should return default context window for provider", () => {
      const provider = makeProvider({ providerType: "openai" });
      // Default modelContextWindow is 128000 (from constructor)
      expect(provider.getContextWindow()).to.equal(128000);
    });

    it("should fall back to pref when modelContextWindow is 0", () => {
      const provider = makeProvider();
      provider.modelContextWindow = 0;
      expect(provider.getContextWindow()).to.be.a("number");
    });
  });

  // ── AIProviderRegistry CRUD ──

  describe("register / get", () => {
    it("should register and retrieve a provider", () => {
      const provider = makeProvider({ id: "model:p1", name: "Provider 1" });
      registry.register(provider);
      expect(registry.get("model:p1")).to.equal(provider);
    });

    it("should return undefined for unregistered provider", () => {
      expect(registry.get("nonexistent")).to.be.undefined;
    });

    it("should overwrite provider on re-register", () => {
      const p1 = makeProvider({ id: "model:p1", name: "First" });
      const p2 = makeProvider({ id: "model:p1", name: "Second" });
      registry.register(p1);
      registry.register(p2);
      expect(registry.get("model:p1")).to.equal(p2);
      expect(registry.get("model:p1")!.name).to.equal("Second");
    });
  });

  describe("unregister", () => {
    it("should remove a registered provider", () => {
      const provider = makeProvider({ id: "model:p1" });
      registry.register(provider);
      registry.unregister("model:p1");
      expect(registry.get("model:p1")).to.be.undefined;
    });

    it("should clear activeProviderId when unregistering active provider", () => {
      const provider = makeProvider({ id: "model:p1" });
      registry.register(provider);
      registry.setActiveProvider("p1");
      expect(registry.getActiveId()).to.equal("model:p1");
      registry.unregister("model:p1");
      expect(registry.getActiveId()).to.be.null;
    });

    it("should not affect activeProviderId when unregistering non-active provider", () => {
      const p1 = makeProvider({ id: "model:p1" });
      const p2 = makeProvider({ id: "model:p2" });
      registry.register(p1);
      registry.register(p2);
      registry.setActiveProvider("p1");
      registry.unregister("model:p2");
      expect(registry.getActiveId()).to.equal("model:p1");
    });
  });

  describe("setActive / getActiveId / getActive", () => {
    it("should set and get active provider ID", () => {
      const provider = makeProvider({ id: "model:p1" });
      registry.register(provider);
      registry.setActive("p1");
      expect(registry.getActiveId()).to.equal("model:p1");
    });

    it("should return active provider via getActive", () => {
      const provider = makeProvider({ id: "model:p1" });
      registry.register(provider);
      registry.setActive("p1");
      expect(registry.getActive()).to.equal(provider);
    });

    it("should return undefined getActive when no active provider set", () => {
      expect(registry.getActive()).to.be.undefined;
    });

    it("should accept model: prefixed IDs directly", () => {
      const provider = makeProvider({ id: "model:my-model" });
      registry.register(provider);
      registry.setActive("model:my-model");
      // setActive detects existing "model:" prefix → uses as-is
      expect(registry.getActiveId()).to.equal("model:my-model");
    });
  });

  describe("setActiveProvider", () => {
    it("should set active provider ID directly", () => {
      registry.setActiveProvider("gpt-4o");
      expect(registry.getActiveId()).to.equal("model:gpt-4o");
    });

    it("should normalize to model: prefix", () => {
      registry.setActiveProvider("gpt-4o");
      expect(registry.getActiveId()).to.equal("model:gpt-4o");
    });

    it("should accept model: prefixed ID", () => {
      registry.setActiveProvider("model:gpt-4o");
      expect(registry.getActiveId()).to.equal("model:gpt-4o");
    });

    it("should reset to null when null is passed", () => {
      registry.setActiveProvider("gpt-4o");
      registry.setActiveProvider(null);
      expect(registry.getActiveId()).to.be.null;
    });
  });

  describe("listProviders", () => {
    it("should return empty array when no providers registered", () => {
      expect(registry.listProviders()).to.deep.equal([]);
    });

    it("should return all registered providers", () => {
      const p1 = makeProvider({ id: "model:p1" });
      const p2 = makeProvider({ id: "model:p2" });
      registry.register(p1);
      registry.register(p2);
      const list = registry.listProviders();
      expect(list).to.have.length(2);
      expect(list.map(p => p.id)).to.include("model:p1");
      expect(list.map(p => p.id)).to.include("model:p2");
    });
  });

  describe("listModels", () => {
    it("should return empty when no providers", () => {
      expect(registry.listModels()).to.deep.equal([]);
    });

    it("should return models for specific provider", () => {
      const m1 = makeModel({ id: "m1" });
      const m2 = makeModel({ id: "m2" });
      const provider = makeProvider({ id: "model:p1", models: [m1, m2] });
      registry.register(provider);
      expect(registry.listModels("model:p1")).to.have.length(2);
    });

    it("should return empty for non-existent provider", () => {
      expect(registry.listModels("nonexistent")).to.deep.equal([]);
    });

    it("should return all models when no provider specified", () => {
      const m1 = makeModel({ id: "m1" });
      const m2 = makeModel({ id: "m2" });
      registry.register(makeProvider({ id: "model:p1", models: [m1] }));
      registry.register(makeProvider({ id: "model:p2", models: [m2] }));
      expect(registry.listModels()).to.have.length(2);
    });
  });

  describe("getAllModels", () => {
    it("should return models from all providers", () => {
      const m1 = makeModel({ id: "m1" });
      const m2 = makeModel({ id: "m2" });
      const m3 = makeModel({ id: "m3" });
      registry.register(makeProvider({ id: "model:p1", models: [m1, m2] }));
      registry.register(makeProvider({ id: "model:p2", models: [m3] }));
      expect(registry.getAllModels()).to.have.length(3);
    });
  });

  describe("invalidateProvider", () => {
    it("should remove provider from cache by model:id", () => {
      const provider = makeProvider({ id: "model:p1" });
      registry.register(provider);
      registry.invalidateProvider("p1");
      expect(registry.get("model:p1")).to.be.undefined;
    });

    it("should reset activeProviderId if invalidated provider was active", () => {
      const provider = makeProvider({ id: "model:test-id" });
      registry.register(provider);
      registry.setActiveProvider("test-id");
      registry.invalidateProvider("test-id");
      expect(registry.getActiveId()).to.be.null;
    });
  });

  describe("invalidateAll", () => {
    it("should remove all providers", () => {
      registry.register(makeProvider({ id: "model:p1" }));
      registry.register(makeProvider({ id: "model:p2" }));
      registry.invalidateAll();
      expect(registry.listProviders()).to.have.length(0);
    });

    it("should reset activeProviderId", () => {
      registry.register(makeProvider({ id: "model:p1" }));
      registry.setActiveProvider("p1");
      registry.invalidateAll();
      expect(registry.getActiveId()).to.be.null;
    });
  });

  describe("clearAll", () => {
    it("should clear all providers and reset active", () => {
      registry.register(makeProvider({ id: "model:p1" }));
      registry.register(makeProvider({ id: "model:p2" }));
      registry.setActiveProvider("p1");
      registry.clearAll();
      expect(registry.listProviders()).to.have.length(0);
      expect(registry.getActiveId()).to.be.null;
    });
  });

  describe("getProviderForModel", () => {
    it("should return null when model not in ConfigManager", () => {
      expect(registry.getProviderForModel("nonexistent-model")).to.be.null;
    });

    it("should return cached provider on second call", () => {
      ConfigManager.addProvider({
        id: "test-p", name: "Test", adapter: "openai",
        baseUrl: "https://api.test.com/v1", apiKey: "sk-test",
        isPreset: false,
      });
      ConfigManager.addModel({
        id: "test-m", name: "Test Model", modelId: "test-model-v1",
        providerId: "test-p", temperature: 0.7, contextWindow: 4096,
        thinkingEnabled: false, thinkingModel: "",
      });

      const p1 = registry.getProviderForModel("test-m");
      expect(p1).to.not.be.null;
      expect(p1!.id).to.equal("test-m");

      const p2 = registry.getProviderForModel("test-m");
      expect(p2).to.equal(p1);

      // Cleanup
      registry.clearAll();
      ConfigManager.removeProvider("test-p");
      ConfigManager.removeModel("test-m");
    });

    it("should return null for model without API key", () => {
      ConfigManager.addProvider({
        id: "nokey-p", name: "NoKey", adapter: "openai",
        baseUrl: "https://api.test.com/v1", apiKey: "",
        isPreset: false,
      });
      ConfigManager.addModel({
        id: "nokey-m", name: "NoKey Model", modelId: "nokey-v1",
        providerId: "nokey-p", temperature: 0.7, contextWindow: 4096,
        thinkingEnabled: false, thinkingModel: "",
      });

      expect(registry.getProviderForModel("nokey-m")).to.be.null;

      // Cleanup
      ConfigManager.removeProvider("nokey-p");
      ConfigManager.removeModel("nokey-m");
    });
  });

  describe("getProviderForFeature", () => {
    it("should return null when feature has no model assigned", () => {
      expect(registry.getProviderForFeature("chat")).to.be.null;
    });

    it("should resolve feature to provider", () => {
      ConfigManager.addProvider({
        id: "feat-p", name: "Feature Test", adapter: "openai",
        baseUrl: "https://api.test.com/v1", apiKey: "sk-test",
        isPreset: false,
      });
      ConfigManager.addModel({
        id: "feat-m", name: "Feature Model", modelId: "feat-v1",
        providerId: "feat-p", temperature: 0.7, contextWindow: 4096,
        thinkingEnabled: false, thinkingModel: "",
      });
      ConfigManager.setModelForFeature("chat", "feat-m");

      const provider = registry.getProviderForFeature("chat");
      expect(provider).to.not.be.null;
      expect(provider!.id).to.equal("feat-m");

      // Cleanup
      registry.clearAll();
      ConfigManager.removeProvider("feat-p");
      ConfigManager.removeModel("feat-m");
      (ConfigManager as any).setModelForFeature("chat", null);
    });
  });
});

// ── UnifiedAIProvider pure function tests ──

describe("UnifiedAIProvider", () => {
  describe("constructor", () => {
    it("should set id, name, providerType, supportedModels", () => {
      const m = makeModel();
      const provider = makeProvider({
        id: "p1", name: "Test",
        providerType: "anthropic",
        models: [m],
      });
      expect(provider.id).to.equal("p1");
      expect(provider.name).to.equal("Test");
      expect(provider.supportedModels).to.have.length(1);
      expect(provider.configured).to.be.false;
    });
  });

  describe("getModel", () => {
    it("should find model by id", () => {
      const m = makeModel({ id: "m1" });
      const provider = makeProvider({ models: [m] });
      expect(provider.getModel("m1")).to.equal(m);
    });

    it("should return undefined for unknown model", () => {
      const provider = makeProvider({ models: [makeModel({ id: "m1" })] });
      expect(provider.getModel("unknown")).to.be.undefined;
    });
  });

  describe("getModels", () => {
    it("should return all supported models", () => {
      const m1 = makeModel({ id: "m1" });
      const m2 = makeModel({ id: "m2" });
      const provider = makeProvider({ models: [m1, m2] });
      expect(provider.getModels()).to.have.length(2);
    });
  });

  describe("supportsToolCalling", () => {
    it("should return true when any model supports tool calling", () => {
      const provider = makeProvider({
        models: [makeModel({ id: "m1", supportsToolCalling: true })],
      });
      expect(provider.supportsToolCalling()).to.be.true;
    });

    it("should return false when no model supports tool calling", () => {
      const provider = makeProvider({
        models: [makeModel({ id: "m1", supportsToolCalling: false })],
      });
      expect(provider.supportsToolCalling()).to.be.false;
    });
  });

  describe("getCapabilities", () => {
    it("should return toolCalling and vision flags", () => {
      const provider = makeProvider({
        models: [makeModel({ id: "m1", supportsToolCalling: true, supportsVision: true })],
      });
      const caps = provider.getCapabilities();
      expect(caps.toolCalling).to.be.true;
      expect(caps.vision).to.be.true;
    });
  });

  describe("getContextWindow", () => {
    it("should return modelContextWindow when set", () => {
      const provider = makeProvider();
      provider.modelContextWindow = 200000;
      expect(provider.getContextWindow()).to.equal(200000);
    });

    it("should fall back to pref when modelContextWindow is 0", () => {
      const provider = makeProvider();
      provider.modelContextWindow = 0;
      expect(provider.getContextWindow()).to.be.a("number");
    });
  });

  describe("getMaxOutputTokens", () => {
    it("should return modelMaxOutputTokens", () => {
      const provider = makeProvider();
      provider.modelMaxOutputTokens = 8192;
      expect(provider.getMaxOutputTokens()).to.equal(8192);
    });

    it("should return 0 when not set", () => {
      const provider = makeProvider();
      expect(provider.getMaxOutputTokens()).to.equal(0);
    });
  });

  describe("extractExtendedTokens", () => {
    it("should extract cache tokens from response.usage", () => {
      const provider = makeProvider();
      const result = {
        response: {
          usage: {
            cache_read_input_tokens: 100,
            cache_creation_input_tokens: 50,
          },
        },
      };
      const tokens = (provider as any).extractExtendedTokens(result);
      expect(tokens.cacheReadTokens).to.equal(100);
      expect(tokens.cacheWriteTokens).to.equal(50);
    });

    it("should return cached_tokens as fallback for cacheReadTokens", () => {
      const provider = makeProvider();
      const result = {
        response: { usage: { cached_tokens: 200 } },
      };
      const tokens = (provider as any).extractExtendedTokens(result);
      expect(tokens.cacheReadTokens).to.equal(200);
      expect(tokens.cacheWriteTokens).to.equal(0);
    });

    it("should return zeros when no cache fields present", () => {
      const provider = makeProvider();
      const result = { response: { usage: {} } };
      const tokens = (provider as any).extractExtendedTokens(result);
      expect(tokens.cacheReadTokens).to.equal(0);
      expect(tokens.cacheWriteTokens).to.equal(0);
    });

    it("should return zeros for null/undefined result", () => {
      const provider = makeProvider();
      const tokens1 = (provider as any).extractExtendedTokens(null);
      expect(tokens1.cacheReadTokens).to.equal(0);
      expect(tokens1.cacheWriteTokens).to.equal(0);

      const tokens2 = (provider as any).extractExtendedTokens(undefined);
      expect(tokens2.cacheReadTokens).to.equal(0);
      expect(tokens2.cacheWriteTokens).to.equal(0);
    });

    it("should return zeros for malformed result", () => {
      const provider = makeProvider();
      const tokens = (provider as any).extractExtendedTokens("not an object");
      expect(tokens.cacheReadTokens).to.equal(0);
      expect(tokens.cacheWriteTokens).to.equal(0);
    });
  });

  describe("convertMessagesForStreaming", () => {
    it("should filter out system messages", () => {
      const provider = makeProvider({ providerType: "openai" });
      (provider as any).providerType = "openai";
      const messages: AIMessage[] = [
        { role: "system", content: "You are helpful." },
        { role: "user", content: "Hello" },
      ];
      const result = (provider as any).convertMessagesForStreaming(messages);
      expect(result).to.have.length(1);
      expect(result[0].role).to.equal("user");
    });

    it("should convert user messages (OpenAI format)", () => {
      const provider = makeProvider({ providerType: "openai" });
      (provider as any).providerType = "openai";
      const messages: AIMessage[] = [{ role: "user", content: "Hello" }];
      const result = (provider as any).convertMessagesForStreaming(messages);
      expect(result[0]).to.deep.equal({ role: "user", content: "Hello" });
    });

    it("should convert assistant messages with toolCalls (OpenAI format)", () => {
      const provider = makeProvider({ providerType: "openai" });
      (provider as any).providerType = "openai";
      const messages: AIMessage[] = [{
        role: "assistant",
        content: "Let me check.",
        toolCalls: [{
          id: "tc1", type: "function" as const,
          function: { name: "search", arguments: '{"q":"test"}' },
        }],
      }];
      const result = (provider as any).convertMessagesForStreaming(messages);
      expect(result[0].role).to.equal("assistant");
      expect(result[0].content).to.equal("Let me check.");
      expect(result[0].tool_calls).to.have.length(1);
      expect(result[0].tool_calls[0].function.name).to.equal("search");
    });

    it("should convert assistant+toolCalls (Anthropic format)", () => {
      const provider = makeProvider({ providerType: "anthropic" });
      (provider as any).providerType = "anthropic";
      const messages: AIMessage[] = [{
        role: "assistant",
        content: "I'll search.",
        toolCalls: [{
          id: "tc1", type: "function" as const,
          function: { name: "search", arguments: '{"q":"test"}' },
        }],
      }];
      const result = (provider as any).convertMessagesForStreaming(messages);
      expect(result[0].role).to.equal("assistant");
      expect(result[0].content).to.be.an("array");
      expect(result[0].content).to.have.length(2);
      expect(result[0].content[0].type).to.equal("text");
      expect(result[0].content[1].type).to.equal("tool_use");
      expect(result[0].content[1].name).to.equal("search");
    });

    it("should convert tool messages (OpenAI format)", () => {
      const provider = makeProvider({ providerType: "openai" });
      (provider as any).providerType = "openai";
      const messages: AIMessage[] = [
        { role: "tool", content: "result data", toolCallId: "tc1", name: "search" },
      ];
      const result = (provider as any).convertMessagesForStreaming(messages);
      expect(result[0].role).to.equal("tool");
      expect(result[0].tool_call_id).to.equal("tc1");
      expect(result[0].content).to.equal("result data");
    });

    it("should convert tool messages (Anthropic format)", () => {
      const provider = makeProvider({ providerType: "anthropic" });
      (provider as any).providerType = "anthropic";
      const messages: AIMessage[] = [
        { role: "tool", content: "result data", toolCallId: "tc1", name: "search" },
      ];
      const result = (provider as any).convertMessagesForStreaming(messages);
      expect(result[0].role).to.equal("user");
      expect(result[0].content).to.be.an("array");
      expect(result[0].content[0].type).to.equal("tool_result");
      expect(result[0].content[0].tool_use_id).to.equal("tc1");
    });

    it("should handle empty messages array", () => {
      const provider = makeProvider({ providerType: "openai" });
      (provider as any).providerType = "openai";
      const result = (provider as any).convertMessagesForStreaming([]);
      expect(result).to.deep.equal([]);
    });

    it("should handle assistant with empty content and toolCalls (OpenAI)", () => {
      const provider = makeProvider({ providerType: "openai" });
      (provider as any).providerType = "openai";
      const messages: AIMessage[] = [{
        role: "assistant",
        content: "",
        toolCalls: [{
          id: "tc1", type: "function" as const,
          function: { name: "search", arguments: '{}' },
        }],
      }];
      const result = (provider as any).convertMessagesForStreaming(messages);
      expect(result[0].content).to.equal(null);
    });
  });

  describe("getDefaultBaseUrl", () => {
    it("should return OpenAI URL for openai type", () => {
      const provider = makeProvider({ providerType: "openai" });
      expect((provider as any).getDefaultBaseUrl()).to.equal("https://api.openai.com/v1");
    });

    it("should return Anthropic URL for anthropic type", () => {
      const provider = makeProvider({ providerType: "anthropic" });
      expect((provider as any).getDefaultBaseUrl()).to.equal("https://api.anthropic.com");
    });

    it("should return empty string for unknown type", () => {
      const provider = makeProvider({ providerType: "google" });
      expect((provider as any).getDefaultBaseUrl()).to.equal("");
    });
  });

  describe("configureSync", () => {
    it("should mark provider as configured with API key", () => {
      const provider = makeProvider();
      expect(provider.configured).to.be.false;
      provider.configureSync({ apiKey: "sk-test", model: "gpt-4o" });
      expect(provider.configured).to.be.true;
    });

    it("should mark provider as NOT configured without API key in api_key mode", () => {
      const provider = makeProvider();
      provider.configureSync({ apiKey: "", model: "gpt-4o", authMode: "api_key" });
      expect(provider.configured).to.be.false;
    });

    it("should mark provider as configured in non-api_key auth mode without API key", () => {
      const provider = makeProvider();
      provider.configureSync({ apiKey: "", model: "gpt-4o", authMode: "copilot_auth" });
      expect(provider.configured).to.be.true;
    });

    it("should strip non-ASCII characters from API key", () => {
      const provider = makeProvider();
      provider.configureSync({ apiKey: "sk-test\u00e9\u4e2d", model: "gpt-4o" });
      expect((provider as any).apiKey).to.equal("sk-test");
    });
  });
});
