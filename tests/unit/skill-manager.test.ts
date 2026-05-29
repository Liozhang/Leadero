/**
 * SkillManager tests — Pure-logic unit tests for validateToolArgs, isWriteSkill,
 * listSkills, listSkillsByCategory, listToolbarSkills, and toSkillContext.
 *
 * Does NOT test executeToolCall or AI provider integration.
 */

import { expect } from "chai";
import { SkillManager } from "../../src/core/skill/SkillManager";
import type { SkillParameter, SkillConfig } from "../../src/types/skill";

// ── validateToolArgs — replicated from SkillManager.ts (module-scoped, not exported) ──

function validateToolArgs(
  params: SkillParameter[],
  args: Record<string, any>,
): { valid: boolean; error?: string; errorType?: string } {
  for (const p of params) {
    const val = args[p.name];

    if (p.required && (val === undefined || val === null || val === "")) {
      return { valid: false, error: `Missing required parameter: "${p.name}" (${p.description})`, errorType: "invalid_arguments" };
    }
    if (val === undefined || val === null) continue;

    if (p.type === "number" && typeof val !== "number") {
      return { valid: false, error: `Parameter "${p.name}" must be a number, got ${typeof val}: ${JSON.stringify(val)}`, errorType: "invalid_arguments" };
    }
    if (p.type === "boolean" && typeof val !== "boolean") {
      return { valid: false, error: `Parameter "${p.name}" must be a boolean, got ${typeof val}`, errorType: "invalid_arguments" };
    }
    if (p.type === "string" && typeof val !== "string") {
      return { valid: false, error: `Parameter "${p.name}" must be a string, got ${typeof val}`, errorType: "invalid_arguments" };
    }
    if (p.type === "array" && !Array.isArray(val)) {
      return { valid: false, error: `Parameter "${p.name}" must be an array, got ${typeof val}`, errorType: "invalid_arguments" };
    }

    if (p.enum && p.enum.length > 0 && !p.enum.includes(val)) {
      return { valid: false, error: `Parameter "${p.name}" must be one of [${p.enum.join(", ")}], got "${val}"`, errorType: "invalid_arguments" };
    }

    if (p.type === "number") {
      if (p.minimum !== undefined && val < p.minimum) {
        return { valid: false, error: `Parameter "${p.name}" must be >= ${p.minimum}, got ${val}`, errorType: "invalid_arguments" };
      }
      if (p.maximum !== undefined && val > p.maximum) {
        return { valid: false, error: `Parameter "${p.name}" must be <= ${p.maximum}, got ${val}`, errorType: "invalid_arguments" };
      }
    }
  }
  return { valid: true };
}

// ── Fixtures ──

function makeParams(overrides: Partial<SkillParameter> = {}): SkillParameter {
  return {
    name: "query",
    type: "string",
    description: "A test parameter",
    required: true,
    ...overrides,
  };
}

function makeSkillConfig(overrides: Partial<SkillConfig> = {}): SkillConfig {
  return {
    id: "test-skill",
    name: "Test Skill",
    description: "A test skill",
    category: "test",
    parameters: [makeParams()],
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe("SkillManager", () => {
  // ── validateToolArgs ──

  describe("validateToolArgs", () => {
    describe("missing required parameter", () => {
      it("should reject when required parameter is undefined", () => {
        const params: SkillParameter[] = [makeParams({ name: "query", required: true })];
        const result = validateToolArgs(params, {});
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("Missing required parameter");
        expect(result.error).to.include("query");
        expect(result.errorType).to.equal("invalid_arguments");
      });

      it("should reject when required parameter is null", () => {
        const params: SkillParameter[] = [makeParams({ name: "query", required: true })];
        const result = validateToolArgs(params, { query: null });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("Missing required parameter");
      });

      it("should reject when required parameter is empty string", () => {
        const params: SkillParameter[] = [makeParams({ name: "query", required: true })];
        const result = validateToolArgs(params, { query: "" });
        expect(result.valid).to.equal(false);
      });

      it("should accept when required parameter is provided", () => {
        const params: SkillParameter[] = [makeParams({ name: "query", required: true })];
        const result = validateToolArgs(params, { query: "hello" });
        expect(result.valid).to.equal(true);
      });
    });

    describe("wrong type", () => {
      it("should reject number type when string expected", () => {
        const params: SkillParameter[] = [makeParams({ name: "count", type: "number", required: true })];
        const result = validateToolArgs(params, { count: "five" });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be a number");
      });

      it("should reject boolean type when number expected", () => {
        const params: SkillParameter[] = [makeParams({ name: "val", type: "number", required: true })];
        const result = validateToolArgs(params, { val: true });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be a number");
      });

      it("should reject string type when boolean expected", () => {
        const params: SkillParameter[] = [makeParams({ name: "flag", type: "boolean", required: true })];
        const result = validateToolArgs(params, { flag: "true" });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be a boolean");
      });

      it("should reject number type when string expected", () => {
        const params: SkillParameter[] = [makeParams({ name: "name", type: "string", required: true })];
        const result = validateToolArgs(params, { name: 42 });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be a string");
      });

      it("should reject non-array when array expected", () => {
        const params: SkillParameter[] = [makeParams({ name: "items", type: "array", required: true })];
        const result = validateToolArgs(params, { items: "not-array" });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be an array");
      });

      it("should accept array when array expected", () => {
        const params: SkillParameter[] = [makeParams({ name: "items", type: "array", required: true })];
        const result = validateToolArgs(params, { items: [1, 2, 3] });
        expect(result.valid).to.equal(true);
      });
    });

    describe("enum violation", () => {
      it("should reject value not in enum", () => {
        const params: SkillParameter[] = [
          makeParams({ name: "mode", type: "string", required: true, enum: ["fast", "slow"] }),
        ];
        const result = validateToolArgs(params, { mode: "medium" });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be one of");
        expect(result.error).to.include("fast");
        expect(result.error).to.include("slow");
      });

      it("should accept valid enum value", () => {
        const params: SkillParameter[] = [
          makeParams({ name: "mode", type: "string", required: true, enum: ["fast", "slow"] }),
        ];
        const result = validateToolArgs(params, { mode: "fast" });
        expect(result.valid).to.equal(true);
      });
    });

    describe("min/max constraints", () => {
      it("should reject number below minimum", () => {
        const params: SkillParameter[] = [
          makeParams({ name: "count", type: "number", required: true, minimum: 1 }),
        ];
        const result = validateToolArgs(params, { count: 0 });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be >=");
        expect(result.error).to.include("1");
      });

      it("should reject number above maximum", () => {
        const params: SkillParameter[] = [
          makeParams({ name: "limit", type: "number", required: true, maximum: 100 }),
        ];
        const result = validateToolArgs(params, { limit: 101 });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be <=");
        expect(result.error).to.include("100");
      });

      it("should accept number within range", () => {
        const params: SkillParameter[] = [
          makeParams({ name: "count", type: "number", required: true, minimum: 1, maximum: 100 }),
        ];
        const result = validateToolArgs(params, { count: 50 });
        expect(result.valid).to.equal(true);
      });

      it("should accept number at exact minimum boundary", () => {
        const params: SkillParameter[] = [
          makeParams({ name: "count", type: "number", required: true, minimum: 0 }),
        ];
        const result = validateToolArgs(params, { count: 0 });
        expect(result.valid).to.equal(true);
      });

      it("should accept number at exact maximum boundary", () => {
        const params: SkillParameter[] = [
          makeParams({ name: "count", type: "number", required: true, maximum: 10 }),
        ];
        const result = validateToolArgs(params, { count: 10 });
        expect(result.valid).to.equal(true);
      });
    });

    describe("optional parameters", () => {
      it("should pass when optional parameter is omitted", () => {
        const params: SkillParameter[] = [
          makeParams({ name: "query", type: "string", required: true }),
          makeParams({ name: "limit", type: "number", required: false }),
        ];
        const result = validateToolArgs(params, { query: "test" });
        expect(result.valid).to.equal(true);
      });

      it("should validate type of optional parameter when provided", () => {
        const params: SkillParameter[] = [
          makeParams({ name: "query", type: "string", required: true }),
          makeParams({ name: "limit", type: "number", required: false }),
        ];
        const result = validateToolArgs(params, { query: "test", limit: "ten" });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be a number");
      });
    });

    describe("fully valid arguments", () => {
      it("should pass for all valid arguments with mixed types", () => {
        const params: SkillParameter[] = [
          makeParams({ name: "query", type: "string", required: true }),
          makeParams({ name: "count", type: "number", required: true }),
          makeParams({ name: "verbose", type: "boolean", required: false }),
        ];
        const result = validateToolArgs(params, { query: "search", count: 5, verbose: true });
        expect(result.valid).to.equal(true);
        expect(result.error).to.be.undefined;
      });
    });
  });

  // ── isWriteSkill ──

  describe("isWriteSkill", () => {
    it("should return true for write skills (create-note)", () => {
      expect(SkillManager.isWriteSkill("create-note")).to.equal(true);
    });

    it("should return true for write skills (modify-tags)", () => {
      expect(SkillManager.isWriteSkill("modify-tags")).to.equal(true);
    });

    it("should return true for write skills (delete-item)", () => {
      expect(SkillManager.isWriteSkill("delete-item")).to.equal(true);
    });

    it("should return true for write skills (update-item-field)", () => {
      expect(SkillManager.isWriteSkill("update-item-field")).to.equal(true);
    });

    it("should return true for write skills (remember-fact)", () => {
      expect(SkillManager.isWriteSkill("remember-fact")).to.equal(true);
    });

    it("should return true for write skills (export-notes)", () => {
      expect(SkillManager.isWriteSkill("export-notes")).to.equal(true);
    });

    it("should return false for read skills (search-library)", () => {
      expect(SkillManager.isWriteSkill("search-library")).to.equal(false);
    });

    it("should return false for read skills (summarize-paper)", () => {
      expect(SkillManager.isWriteSkill("summarize-paper")).to.equal(false);
    });

    it("should return false for unknown skill IDs", () => {
      expect(SkillManager.isWriteSkill("nonexistent-skill")).to.equal(false);
    });
  });

  // ── listSkills / listSkillsByCategory ──

  describe("listSkills / listSkillsByCategory", () => {
    let sm: SkillManager;

    beforeEach(() => {
      sm = new SkillManager();
      // Manually populate skills for testing
      const skills: SkillConfig[] = [
        makeSkillConfig({ id: "skill-a", category: "search" }),
        makeSkillConfig({ id: "skill-b", category: "search" }),
        makeSkillConfig({ id: "skill-c", category: "write" }),
        makeSkillConfig({ id: "skill-d", category: "read" }),
      ];
      for (const s of skills) {
        (sm as any).skills.set(s.id, s);
      }
    });

    describe("listSkills", () => {
      it("should return all registered skills", () => {
        const list = sm.listSkills();
        expect(list).to.have.length(4);
        const ids = list.map(s => s.id).sort();
        expect(ids).to.deep.equal(["skill-a", "skill-b", "skill-c", "skill-d"]);
      });

      it("should return empty array when no skills registered", () => {
        const empty = new SkillManager();
        expect(empty.listSkills()).to.have.length(0);
      });
    });

    describe("listSkillsByCategory", () => {
      it("should filter by category", () => {
        const searchSkills = sm.listSkillsByCategory("search");
        expect(searchSkills).to.have.length(2);
        expect(searchSkills.every(s => s.category === "search")).to.equal(true);
      });

      it("should return empty for category with no skills", () => {
        const result = sm.listSkillsByCategory("nonexistent");
        expect(result).to.have.length(0);
      });
    });
  });

  // ── listToolbarSkills ──

  describe("listToolbarSkills", () => {
    it("should include skills from TOOLBAR_SKILL_IDS whitelist", () => {
      const sm = new SkillManager();
      (sm as any).skills.set("search-library", makeSkillConfig({
        id: "search-library",
        isPreset: true,
      }));
      (sm as any).skills.set("summarize-paper", makeSkillConfig({
        id: "summarize-paper",
        isPreset: true,
      }));
      // Not in whitelist but not preset → should be included
      (sm as any).skills.set("my-custom", makeSkillConfig({
        id: "my-custom",
        isPreset: false,
      }));
      // In whitelist
      (sm as any).skills.set("export-notes", makeSkillConfig({
        id: "export-notes",
        isPreset: true,
      }));
      // Not in whitelist, is preset → excluded
      (sm as any).skills.set("internal-tool", makeSkillConfig({
        id: "internal-tool",
        isPreset: true,
      }));

      const toolbarSkills = sm.listToolbarSkills();
      const ids = toolbarSkills.map(s => s.id);
      expect(ids).to.include("search-library");
      expect(ids).to.include("summarize-paper");
      expect(ids).to.include("my-custom");
      expect(ids).to.include("export-notes");
      expect(ids).to.not.include("internal-tool");
    });

    it("should always include custom (non-preset) skills", () => {
      const sm = new SkillManager();
      (sm as any).skills.set("my-custom-skill", makeSkillConfig({
        id: "my-custom-skill",
        isPreset: false,
      }));
      const toolbarSkills = sm.listToolbarSkills();
      expect(toolbarSkills).to.have.length(1);
      expect(toolbarSkills[0].id).to.equal("my-custom-skill");
    });
  });

  // ── toSkillContext ──

  describe("toSkillContext", () => {
    it("should return empty string when no skill docs loaded", () => {
      const sm = new SkillManager();
      expect(sm.toSkillContext()).to.equal("");
    });

    it("should format skill docs with description and tools", () => {
      const sm = new SkillManager();
      (sm as any).skills_docs.set("test-workflow", {
        id: "test-workflow",
        description: "A test workflow skill",
        whenToUse: "Use when testing",
        arguments: [{ name: "query", required: true }],
        allowedTools: ["search-library", "create-note"],
      });

      const context = sm.toSkillContext();
      expect(context).to.include("test-workflow");
      expect(context).to.include("A test workflow skill");
      expect(context).to.include("Use when testing");
      expect(context).to.include("search-library");
      expect(context).to.include("create-note");
      expect(context).to.include("query (required)");
    });
  });

  // ── isSkillEnabled / setSkillEnabled ──

  describe("isSkillEnabled / setSkillEnabled", () => {
    it("should return true for skill not in disabled list", () => {
      const sm = new SkillManager();
      expect(sm.isSkillEnabled("some-skill")).to.equal(true);
    });

    it("should return false after disabling a skill", () => {
      const sm = new SkillManager();
      sm.setSkillEnabled("my-skill", false);
      expect(sm.isSkillEnabled("my-skill")).to.equal(false);
    });

    it("should return true after re-enabling a skill", () => {
      const sm = new SkillManager();
      sm.setSkillEnabled("my-skill", false);
      sm.setSkillEnabled("my-skill", true);
      expect(sm.isSkillEnabled("my-skill")).to.equal(true);
    });
  });

  // ── getSkill / getSkillDoc ──

  describe("getSkill / getSkillDoc", () => {
    it("should return undefined for non-existent skill", () => {
      const sm = new SkillManager();
      expect(sm.getSkill("nonexistent")).to.be.undefined;
      expect(sm.getSkillDoc("nonexistent")).to.be.undefined;
    });

    it("should return skill config by id", () => {
      const sm = new SkillManager();
      const config = makeSkillConfig({ id: "my-skill" });
      (sm as any).skills.set("my-skill", config);
      expect(sm.getSkill("my-skill")).to.equal(config);
    });
  });
});
