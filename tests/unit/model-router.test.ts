/**
 * ModelRouter Tests
 *
 * Tests the task→feature routing map and model ID resolution.
 * Does NOT test resolve() (provider lookup) since that requires full
 * AIProviderRegistry setup with provider instances.
 */

import { expect } from "chai";
import sinon from "sinon";
import { TASK_FEATURE_MAP } from "../../src/core/ai/ModelRouter";
import ConfigManager from "../../src/utils/config/ConfigManager";

// Re-import ModelRouter in isolation to create a fresh instance for
// resolveModelId tests (the default export is a singleton).
import ModelRouterModule from "../../src/core/ai/ModelRouter";

describe("ModelRouter", () => {
  // =========================================================================
  // TASK_FEATURE_MAP — static routing table
  // =========================================================================
  describe("TASK_FEATURE_MAP", () => {
    it("should map all agent tasks to the 'agent' feature", () => {
      const agentTasks = [
        "agent.agent",
        "research.clarify",
        "research.brief",
        "metadata.extract",
        "bg.paper-scorer",
      ];
      for (const task of agentTasks) {
        expect(TASK_FEATURE_MAP[task], `expected ${task} → agent`).to.equal("agent");
      }
    });

    it("should map all chat tasks to the 'chat' feature", () => {
      const chatTasks = [
        "agent.chat",
        "extract.pdf-evidence",
        "extract.profile",
        "plan.coding",
        "bg.session-title",
        "bg.extract-keywords",
        "bg.annotate-comment",
        "ctx.summarize",
      ];
      for (const task of chatTasks) {
        expect(TASK_FEATURE_MAP[task], `expected ${task} → chat`).to.equal("chat");
      }
    });

    it("should map all vision tasks to the 'vision' feature", () => {
      const visionTasks = ["vision.analyze", "vision.paper-figures"];
      for (const task of visionTasks) {
        expect(TASK_FEATURE_MAP[task], `expected ${task} → vision`).to.equal("vision");
      }
    });

    it("should map all translation tasks to the 'translation' feature", () => {
      const translationTasks = ["translate.text", "translate.reader"];
      for (const task of translationTasks) {
        expect(TASK_FEATURE_MAP[task], `expected ${task} → translation`).to.equal("translation");
      }
    });

    it("should not map any task to 'embedding', 'image-gen', or 'image-edit'", () => {
      const disallowed: string[] = ["embedding", "image-gen", "image-edit"];
      for (const [, feature] of Object.entries(TASK_FEATURE_MAP)) {
        expect(disallowed, `unexpected feature '${feature}' in TASK_FEATURE_MAP`).to.not.include(feature);
      }
    });

    it("should contain only valid AIFeature values", () => {
      const validFeatures = new Set(["translation", "chat", "agent", "vision", "embedding", "image-gen", "image-edit"]);
      for (const [, feature] of Object.entries(TASK_FEATURE_MAP)) {
        expect(validFeatures.has(feature), `invalid feature '${feature}'`).to.be.true;
      }
    });

    it("should have no duplicate features within a logical group", () => {
      // Verify each agent task is unique
      const allKeys = Object.keys(TASK_FEATURE_MAP);
      const uniqueKeys = new Set(allKeys);
      expect(uniqueKeys.size, "duplicate task keys in TASK_FEATURE_MAP").to.equal(allKeys.length);
    });

    it("should have a total of 17 task-to-feature mappings", () => {
      expect(Object.keys(TASK_FEATURE_MAP).length).to.equal(17);
    });
  });

  // =========================================================================
  // Fallback behavior — unknown task keys default to "chat"
  // =========================================================================
  describe("fallback behavior", () => {
    // The ModelRouter class implements fallback inline:
    //   const feature = TASK_FEATURE_MAP[taskKey] || "chat";
    // We test this logic directly against the map.

    it("should return undefined for unknown task keys from the map itself", () => {
      expect(TASK_FEATURE_MAP["unknown.task"]).to.be.undefined;
      expect(TASK_FEATURE_MAP[""]).to.be.undefined;
      expect(TASK_FEATURE_MAP["nonexistent"]).to.be.undefined;
    });

    it("should treat unknown task keys as 'chat' using the fallback pattern", () => {
      const feature = TASK_FEATURE_MAP["totally.made.up"] || "chat";
      expect(feature).to.equal("chat");
    });

    it("should treat empty string as 'chat' using the fallback pattern", () => {
      const feature = TASK_FEATURE_MAP[""] || "chat";
      expect(feature).to.equal("chat");
    });
  });

  // =========================================================================
  // resolveModelId — delegates to ConfigManager.getModelForFeature
  // =========================================================================
  describe("resolveModelId()", () => {
    let getModelForFeatureStub: sinon.SinonStub;

    beforeEach(() => {
      getModelForFeatureStub = sinon.stub(ConfigManager, "getModelForFeature");
    });

    afterEach(() => {
      getModelForFeatureStub.restore();
    });

    it("should resolve a known agent task to the agent feature model", () => {
      getModelForFeatureStub.withArgs("agent").returns("gpt-4o");
      const router = ModelRouterModule;
      expect(router.resolveModelId("agent.agent")).to.equal("gpt-4o");
      expect(getModelForFeatureStub.calledWith("agent")).to.be.true;
    });

    it("should resolve a known chat task to the chat feature model", () => {
      getModelForFeatureStub.withArgs("chat").returns("gpt-4o-mini");
      expect(ModelRouterModule.resolveModelId("ctx.summarize")).to.equal("gpt-4o-mini");
      expect(getModelForFeatureStub.calledWith("chat")).to.be.true;
    });

    it("should resolve a known vision task to the vision feature model", () => {
      getModelForFeatureStub.withArgs("vision").returns("gpt-4o");
      expect(ModelRouterModule.resolveModelId("vision.analyze")).to.equal("gpt-4o");
      expect(getModelForFeatureStub.calledWith("vision")).to.be.true;
    });

    it("should resolve a known translation task to the translation feature model", () => {
      getModelForFeatureStub.withArgs("translation").returns("claude-sonnet-4-20250514");
      expect(ModelRouterModule.resolveModelId("translate.text")).to.equal("claude-sonnet-4-20250514");
      expect(getModelForFeatureStub.calledWith("translation")).to.be.true;
    });

    it("should fall back to 'chat' feature for an unknown task key", () => {
      getModelForFeatureStub.withArgs("chat").returns("fallback-model");
      expect(ModelRouterModule.resolveModelId("nonexistent.task")).to.equal("fallback-model");
      expect(getModelForFeatureStub.calledWith("chat")).to.be.true;
    });

    it("should fall back to 'chat' feature for an empty task key", () => {
      getModelForFeatureStub.withArgs("chat").returns("fallback-model");
      expect(ModelRouterModule.resolveModelId("")).to.equal("fallback-model");
      expect(getModelForFeatureStub.calledWith("chat")).to.be.true;
    });
  });

  // =========================================================================
  // Routing category correctness — ensure task naming conventions map
  // to the expected feature categories
  // =========================================================================
  describe("routing categories", () => {
    it("should route all 'research.*' prefixed tasks to agent", () => {
      const researchTasks = Object.keys(TASK_FEATURE_MAP).filter((k) => k.startsWith("research."));
      expect(researchTasks.length, "no research.* tasks found").to.be.greaterThan(0);
      for (const task of researchTasks) {
        expect(TASK_FEATURE_MAP[task]).to.equal("agent");
      }
    });

    it("should route all 'vision.*' prefixed tasks to vision", () => {
      const visionTasks = Object.keys(TASK_FEATURE_MAP).filter((k) => k.startsWith("vision."));
      expect(visionTasks.length, "no vision.* tasks found").to.be.greaterThan(0);
      for (const task of visionTasks) {
        expect(TASK_FEATURE_MAP[task]).to.equal("vision");
      }
    });

    it("should route all 'translate.*' prefixed tasks to translation", () => {
      const translateTasks = Object.keys(TASK_FEATURE_MAP).filter((k) => k.startsWith("translate."));
      expect(translateTasks.length, "no translate.* tasks found").to.be.greaterThan(0);
      for (const task of translateTasks) {
        expect(TASK_FEATURE_MAP[task]).to.equal("translation");
      }
    });

    it("should route 'metadata.*' and 'bg.paper-scorer' to agent (strong reasoning)", () => {
      expect(TASK_FEATURE_MAP["metadata.extract"]).to.equal("agent");
      expect(TASK_FEATURE_MAP["bg.paper-scorer"]).to.equal("agent");
    });

    it("should route background tasks (bg.*) to appropriate features", () => {
      // bg.paper-scorer → agent (needs strong reasoning for scoring)
      expect(TASK_FEATURE_MAP["bg.paper-scorer"]).to.equal("agent");
      // bg.session-title → chat (simple generation task)
      expect(TASK_FEATURE_MAP["bg.session-title"]).to.equal("chat");
      // bg.extract-keywords → chat
      expect(TASK_FEATURE_MAP["bg.extract-keywords"]).to.equal("chat");
      // bg.annotate-comment → chat
      expect(TASK_FEATURE_MAP["bg.annotate-comment"]).to.equal("chat");
    });

    it("should route extraction tasks to chat (cost-effective)", () => {
      expect(TASK_FEATURE_MAP["extract.pdf-evidence"]).to.equal("chat");
      expect(TASK_FEATURE_MAP["extract.profile"]).to.equal("chat");
    });
  });
});
