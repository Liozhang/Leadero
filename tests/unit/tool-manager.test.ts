/**
 * ToolManager tests — Pure-logic unit tests for validateToolArgs, isWriteTool,
 * listTools, listToolsByCategory, listToolbarTools, and toWorkflowContext.
 *
 * Does NOT test executeToolCall or AI provider integration.
 */

import { expect } from "chai";
import { ToolManager, validateToolArgs } from "../../src/core/tool/ToolManager";
import type { ToolParameter, ToolConfig } from "../../src/types/tool";

// ── Fixtures ──

function makeParams(overrides: Partial<ToolParameter> = {}): ToolParameter {
  return {
    name: "query",
    type: "string",
    description: "A test parameter",
    required: true,
    ...overrides,
  };
}

function makeToolConfig(overrides: Partial<ToolConfig> = {}): ToolConfig {
  return {
    id: "test-tool",
    name: "Test Tool",
    description: "A test tool",
    category: "test",
    parameters: [makeParams()],
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe("ToolManager", () => {
  // ── validateToolArgs ──

  describe("validateToolArgs", () => {
    describe("missing required parameter", () => {
      it("should reject when required parameter is undefined", () => {
        const params: ToolParameter[] = [makeParams({ name: "query", required: true })];
        const result = validateToolArgs(params, {});
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("Missing required parameter");
        expect(result.error).to.include("query");
        expect(result.errorType).to.equal("invalid_arguments");
      });

      it("should reject when required parameter is null", () => {
        const params: ToolParameter[] = [makeParams({ name: "query", required: true })];
        const result = validateToolArgs(params, { query: null });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("Missing required parameter");
      });

      it("should reject when required parameter is empty string", () => {
        const params: ToolParameter[] = [makeParams({ name: "query", required: true })];
        const result = validateToolArgs(params, { query: "" });
        expect(result.valid).to.equal(false);
      });

      it("should accept when required parameter is provided", () => {
        const params: ToolParameter[] = [makeParams({ name: "query", required: true })];
        const result = validateToolArgs(params, { query: "hello" });
        expect(result.valid).to.equal(true);
      });
    });

    describe("wrong type", () => {
      it("should reject number type when string expected", () => {
        const params: ToolParameter[] = [makeParams({ name: "count", type: "number", required: true })];
        const result = validateToolArgs(params, { count: "five" });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be a number");
      });

      it("should reject boolean type when number expected", () => {
        const params: ToolParameter[] = [makeParams({ name: "val", type: "number", required: true })];
        const result = validateToolArgs(params, { val: true });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be a number");
      });

      it("should reject string type when boolean expected", () => {
        const params: ToolParameter[] = [makeParams({ name: "flag", type: "boolean", required: true })];
        const result = validateToolArgs(params, { flag: "true" });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be a boolean");
      });

      it("should reject number type when string expected", () => {
        const params: ToolParameter[] = [makeParams({ name: "name", type: "string", required: true })];
        const result = validateToolArgs(params, { name: 42 });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be a string");
      });

      it("should reject non-array when array expected", () => {
        const params: ToolParameter[] = [makeParams({ name: "items", type: "array", required: true })];
        const result = validateToolArgs(params, { items: "not-array" });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be an array");
      });

      it("should accept array when array expected", () => {
        const params: ToolParameter[] = [makeParams({ name: "items", type: "array", required: true })];
        const result = validateToolArgs(params, { items: [1, 2, 3] });
        expect(result.valid).to.equal(true);
      });
    });

    describe("enum violation", () => {
      it("should reject value not in enum", () => {
        const params: ToolParameter[] = [
          makeParams({ name: "mode", type: "string", required: true, enum: ["fast", "slow"] }),
        ];
        const result = validateToolArgs(params, { mode: "medium" });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be one of");
        expect(result.error).to.include("fast");
        expect(result.error).to.include("slow");
      });

      it("should accept valid enum value", () => {
        const params: ToolParameter[] = [
          makeParams({ name: "mode", type: "string", required: true, enum: ["fast", "slow"] }),
        ];
        const result = validateToolArgs(params, { mode: "fast" });
        expect(result.valid).to.equal(true);
      });
    });

    describe("min/max constraints", () => {
      it("should reject number below minimum", () => {
        const params: ToolParameter[] = [
          makeParams({ name: "count", type: "number", required: true, minimum: 1 }),
        ];
        const result = validateToolArgs(params, { count: 0 });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be >=");
        expect(result.error).to.include("1");
      });

      it("should reject number above maximum", () => {
        const params: ToolParameter[] = [
          makeParams({ name: "limit", type: "number", required: true, maximum: 100 }),
        ];
        const result = validateToolArgs(params, { limit: 101 });
        expect(result.valid).to.equal(false);
        expect(result.error).to.include("must be <=");
        expect(result.error).to.include("100");
      });

      it("should accept number within range", () => {
        const params: ToolParameter[] = [
          makeParams({ name: "count", type: "number", required: true, minimum: 1, maximum: 100 }),
        ];
        const result = validateToolArgs(params, { count: 50 });
        expect(result.valid).to.equal(true);
      });

      it("should accept number at exact minimum boundary", () => {
        const params: ToolParameter[] = [
          makeParams({ name: "count", type: "number", required: true, minimum: 0 }),
        ];
        const result = validateToolArgs(params, { count: 0 });
        expect(result.valid).to.equal(true);
      });

      it("should accept number at exact maximum boundary", () => {
        const params: ToolParameter[] = [
          makeParams({ name: "count", type: "number", required: true, maximum: 10 }),
        ];
        const result = validateToolArgs(params, { count: 10 });
        expect(result.valid).to.equal(true);
      });
    });

    describe("optional parameters", () => {
      it("should pass when optional parameter is omitted", () => {
        const params: ToolParameter[] = [
          makeParams({ name: "query", type: "string", required: true }),
          makeParams({ name: "limit", type: "number", required: false }),
        ];
        const result = validateToolArgs(params, { query: "test" });
        expect(result.valid).to.equal(true);
      });

      it("should validate type of optional parameter when provided", () => {
        const params: ToolParameter[] = [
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
        const params: ToolParameter[] = [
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

  // ── isWriteTool ──

  describe("isWriteTool", () => {
    it("should return true for write tools (create-note)", () => {
      expect(ToolManager.isWriteTool("create-note")).to.equal(true);
    });

    it("should return true for write tools (modify-tags)", () => {
      expect(ToolManager.isWriteTool("modify-tags")).to.equal(true);
    });

    it("should return true for write tools (delete-item)", () => {
      expect(ToolManager.isWriteTool("delete-item")).to.equal(true);
    });

    it("should return true for write tools (update-item-field)", () => {
      expect(ToolManager.isWriteTool("update-item-field")).to.equal(true);
    });

    it("should return true for write tools (remember-fact)", () => {
      expect(ToolManager.isWriteTool("remember-fact")).to.equal(true);
    });

    it("should return true for write tools (export-notes)", () => {
      expect(ToolManager.isWriteTool("export-notes")).to.equal(true);
    });

    it("should return false for read tools (search-library)", () => {
      expect(ToolManager.isWriteTool("search-library")).to.equal(false);
    });

    it("should return false for read tools (summarize-paper)", () => {
      expect(ToolManager.isWriteTool("summarize-paper")).to.equal(false);
    });

    it("should return false for unknown tool IDs", () => {
      expect(ToolManager.isWriteTool("nonexistent-tool")).to.equal(false);
    });
  });

  // ── listTools / listToolsByCategory ──

  describe("listTools / listToolsByCategory", () => {
    let sm: ToolManager;

    beforeEach(() => {
      sm = new ToolManager();
      // Manually populate tools for testing
      const tools: ToolConfig[] = [
        makeToolConfig({ id: "tool-a", category: "search" }),
        makeToolConfig({ id: "tool-b", category: "search" }),
        makeToolConfig({ id: "tool-c", category: "write" }),
        makeToolConfig({ id: "tool-d", category: "read" }),
      ];
      for (const s of tools) {
        (sm as any).tools.set(s.id, s);
      }
    });

    describe("listTools", () => {
      it("should return all registered tools", () => {
        const list = sm.listTools();
        expect(list).to.have.length(4);
        const ids = list.map(s => s.id).sort();
        expect(ids).to.deep.equal(["tool-a", "tool-b", "tool-c", "tool-d"]);
      });

      it("should return empty array when no tools registered", () => {
        const empty = new ToolManager();
        expect(empty.listTools()).to.have.length(0);
      });
    });

    describe("listToolsByCategory", () => {
      it("should filter by category", () => {
        const searchTools = sm.listToolsByCategory("search");
        expect(searchTools).to.have.length(2);
        expect(searchTools.every(s => s.category === "search")).to.equal(true);
      });

      it("should return empty for category with no tools", () => {
        const result = sm.listToolsByCategory("nonexistent");
        expect(result).to.have.length(0);
      });
    });
  });

  // ── listToolbarTools ──

  describe("listToolbarTools", () => {
    it("should include tools from TOOLBAR_TOOL_IDS whitelist", () => {
      const sm = new ToolManager();
      (sm as any).tools.set("search-library", makeToolConfig({
        id: "search-library",
        isPreset: true,
      }));
      (sm as any).tools.set("summarize-paper", makeToolConfig({
        id: "summarize-paper",
        isPreset: true,
      }));
      // Not in whitelist but not preset → should be included
      (sm as any).tools.set("my-custom", makeToolConfig({
        id: "my-custom",
        isPreset: false,
      }));
      // In whitelist
      (sm as any).tools.set("export-notes", makeToolConfig({
        id: "export-notes",
        isPreset: true,
      }));
      // Not in whitelist, is preset → excluded
      (sm as any).tools.set("internal-tool", makeToolConfig({
        id: "internal-tool",
        isPreset: true,
      }));

      const toolbarTools = sm.listToolbarTools();
      const ids = toolbarTools.map(s => s.id);
      expect(ids).to.include("search-library");
      expect(ids).to.include("summarize-paper");
      expect(ids).to.include("my-custom");
      expect(ids).to.include("export-notes");
      expect(ids).to.not.include("internal-tool");
    });

    it("should always include custom (non-preset) tools", () => {
      const sm = new ToolManager();
      (sm as any).tools.set("my-custom-tool", makeToolConfig({
        id: "my-custom-tool",
        isPreset: false,
      }));
      const toolbarTools = sm.listToolbarTools();
      expect(toolbarTools).to.have.length(1);
      expect(toolbarTools[0].id).to.equal("my-custom-tool");
    });
  });

  // ── toWorkflowContext ──

  describe("toWorkflowContext", () => {
    it("should return empty string when no workflow docs loaded", () => {
      const sm = new ToolManager();
      expect(sm.toWorkflowContext()).to.equal("");
    });

    it("should format workflow docs with description and tools", () => {
      const sm = new ToolManager();
      (sm as any).workflows.set("test-workflow", {
        id: "test-workflow",
        description: "A test workflow tool",
        whenToUse: "Use when testing",
        arguments: [{ name: "query", required: true }],
        allowedTools: ["search-library", "create-note"],
      });

      const context = sm.toWorkflowContext();
      expect(context).to.include("test-workflow");
      expect(context).to.include("A test workflow tool");
      expect(context).to.include("Use when testing");
      expect(context).to.include("search-library");
      expect(context).to.include("create-note");
      expect(context).to.include("query (required)");
    });
  });

  // ── isToolEnabled / setToolEnabled ──

  describe("isToolEnabled / setToolEnabled", () => {
    it("should return true for tool not in disabled list", () => {
      const sm = new ToolManager();
      expect(sm.isToolEnabled("some-tool")).to.equal(true);
    });

    it("should return false after disabling a tool", () => {
      const sm = new ToolManager();
      sm.setToolEnabled("my-tool", false);
      expect(sm.isToolEnabled("my-tool")).to.equal(false);
    });

    it("should return true after re-enabling a tool", () => {
      const sm = new ToolManager();
      sm.setToolEnabled("my-tool", false);
      sm.setToolEnabled("my-tool", true);
      expect(sm.isToolEnabled("my-tool")).to.equal(true);
    });
  });

  // ── getTool / getWorkflow ──

  describe("getTool / getWorkflow", () => {
    it("should return undefined for non-existent tool", () => {
      const sm = new ToolManager();
      expect(sm.getTool("nonexistent")).to.be.undefined;
      expect(sm.getWorkflow("nonexistent")).to.be.undefined;
    });

    it("should return tool config by id", () => {
      const sm = new ToolManager();
      const config = makeToolConfig({ id: "my-tool" });
      (sm as any).tools.set("my-tool", config);
      expect(sm.getTool("my-tool")).to.equal(config);
    });
  });
});
