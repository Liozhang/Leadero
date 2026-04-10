import { expect } from "chai";
import { parseSkillMarkdown, skillFromParsed } from "../../src/core/skill/SkillParser";

describe("SkillParser", () => {
  describe("parseSkillMarkdown", () => {
    it("should parse a valid SKILL.md with frontmatter and body", () => {
      const content = `---
id: test-skill
name: Test Skill
description: A test skill for testing
category: test
---

This skill does something useful.`;

      const result = parseSkillMarkdown(content);

      expect(result.frontmatter.id).to.equal("test-skill");
      expect(result.frontmatter.name).to.equal("Test Skill");
      expect(result.frontmatter.description).to.equal("A test skill for testing");
      expect(result.frontmatter.category).to.equal("test");
      expect(result.body).to.equal("This skill does something useful.");
    });

    it("should parse skill with parameters", () => {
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

      const result = parseSkillMarkdown(content);

      expect(result.frontmatter.id).to.equal("search");
      expect(result.frontmatter.parameters).to.have.length(2);
      expect(result.frontmatter.parameters![0].name).to.equal("query");
      expect(result.frontmatter.parameters![0].type).to.equal("string");
      expect(result.frontmatter.parameters![0].required).to.equal(true);
      expect(result.frontmatter.parameters![1].name).to.equal("limit");
    });

    it("should parse skill with handler", () => {
      const content = `---
id: builtin
name: Builtin Skill
description: Has a handler
category: builtin
handler: searchLibrary
---

Description body.`;

      const result = parseSkillMarkdown(content);
      expect(result.frontmatter.handler).to.equal("searchLibrary");
    });

    it("should throw for missing frontmatter", () => {
      expect(() => parseSkillMarkdown("No frontmatter")).to.throw(
        "missing frontmatter",
      );
    });
  });

  describe("skillFromParsed", () => {
    it("should convert parsed skill to SkillConfig", () => {
      const parsed = {
        frontmatter: {
          id: "test",
          name: "Test Skill",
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
        body: "Skill body",
      };

      const config = skillFromParsed(parsed, false);

      expect(config.id).to.equal("test");
      expect(config.name).to.equal("Test Skill");
      expect(config.description).to.equal("A test");
      expect(config.category).to.equal("test");
      expect(config.parameters).to.have.length(1);
      expect(config.parameters[0].name).to.equal("query");
      expect(config.parameters[0].required).to.equal(true);
      expect(config.isPreset).to.equal(false);
    });

    it("should handle skill without parameters", () => {
      const parsed = {
        frontmatter: {
          id: "simple",
          name: "Simple Skill",
          description: "No params",
          category: "general",
        },
        body: "Body",
      };

      const config = skillFromParsed(parsed, true);
      expect(config.parameters).to.deep.equal([]);
    });
  });
});
