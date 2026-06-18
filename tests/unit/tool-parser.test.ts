import { expect } from "chai";
import { parseToolMarkdown, toolFromParsed } from "../../src/core/tool/ToolParser";

describe("ToolParser", () => {
  describe("parseToolMarkdown", () => {
    it("should parse a valid SKILL.md with frontmatter and body", () => {
      const content = `---
id: test-tool
name: Test Tool
description: A test tool for testing
category: test
---

This tool does something useful.`;

      const result = parseToolMarkdown(content);

      expect(result.frontmatter.id).to.equal("test-tool");
      expect(result.frontmatter.name).to.equal("Test Tool");
      expect(result.frontmatter.description).to.equal("A test tool for testing");
      expect(result.frontmatter.category).to.equal("test");
      expect(result.body).to.equal("This tool does something useful.");
    });

    it("should parse tool with parameters", () => {
      const content = `---
id: search
name: Search Items
description: Search library items
category: search
parameters:
  - name: query, type: string, description: Search query, required: true
  - name: limit, type: number, description: Max results
---

Search the library.`;

      const result = parseToolMarkdown(content);

      expect(result.frontmatter.id).to.equal("search");
      expect(result.frontmatter.parameters).to.have.length(2);
      expect(result.frontmatter.parameters![0].name).to.equal("query");
      expect(result.frontmatter.parameters![0].type).to.equal("string");
      expect(result.frontmatter.parameters![0].required).to.equal(true);
      expect(result.frontmatter.parameters![1].name).to.equal("limit");
    });

    it("should parse tool with handler", () => {
      const content = `---
id: builtin
name: Builtin Tool
description: Has a handler
category: builtin
handler: searchLibrary
---

Description body.`;

      const result = parseToolMarkdown(content);
      expect(result.frontmatter.handler).to.equal("searchLibrary");
    });

    it("should throw for missing frontmatter", () => {
      expect(() => parseToolMarkdown("No frontmatter")).to.throw(
        "missing frontmatter",
      );
    });
  });

  describe("toolFromParsed", () => {
    it("should convert parsed tool to ToolConfig", () => {
      const parsed = {
        frontmatter: {
          id: "test",
          name: "Test Tool",
          description: "A test",
          category: "test",
          parameters: [
            {
              name: "query",
              type: "string",
              description: "Search query",
              required: true,
            },
          ],
        },
        body: "Tool body",
      };

      const config = toolFromParsed(parsed, false);

      expect(config.id).to.equal("test");
      expect(config.name).to.equal("Test Tool");
      expect(config.description).to.equal("A test");
      expect(config.category).to.equal("test");
      expect(config.parameters).to.have.length(1);
      expect(config.parameters[0].name).to.equal("query");
      expect(config.parameters[0].required).to.equal(true);
      expect(config.isPreset).to.equal(false);
    });

    it("should handle tool without parameters", () => {
      const parsed = {
        frontmatter: {
          id: "simple",
          name: "Simple Tool",
          description: "No params",
          category: "general",
        },
        body: "Body",
      };

      const config = toolFromParsed(parsed, true);
      expect(config.parameters).to.deep.equal([]);
    });
  });
});
