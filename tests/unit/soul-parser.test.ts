import { expect } from "chai";
import { parseSoulMarkdown, soulFromParsed } from "../../src/core/soul/SoulParser";

describe("SoulParser", () => {
  describe("parseSoulMarkdown", () => {
    it("should parse a valid SOUL.md with frontmatter and body", () => {
      const content = `---
id: test-soul
name: Test Soul
personality: Helpful and friendly
values: Be nice
constraints: No swearing
---

This is the body content with guidelines.`;

      const result = parseSoulMarkdown(content);

      expect(result.frontmatter.id).to.equal("test-soul");
      expect(result.frontmatter.name).to.equal("Test Soul");
      expect(result.frontmatter.personality).to.equal("Helpful and friendly");
      expect(result.frontmatter.values).to.equal("Be nice");
      expect(result.frontmatter.constraints).to.equal("No swearing");
      expect(result.body).to.equal(
        "This is the body content with guidelines.",
      );
    });

    it("should parse quoted values", () => {
      const content = `---
id: "quoted-id"
name: "Quoted Name"
personality: "Multi-word personality description"
---

Body text.`;

      const result = parseSoulMarkdown(content);
      expect(result.frontmatter.id).to.equal("quoted-id");
      expect(result.frontmatter.name).to.equal("Quoted Name");
      expect(result.frontmatter.personality).to.equal(
        "Multi-word personality description",
      );
    });

    it("should throw for missing frontmatter", () => {
      expect(() => parseSoulMarkdown("No frontmatter here")).to.throw(
        "missing frontmatter",
      );
    });

    it("should throw for missing required fields", () => {
      const content = `---
name: Only Name
---

Body text.`;

      expect(() => parseSoulMarkdown(content)).to.throw(
        "id, name, and personality are required",
      );
    });
  });

  describe("soulFromParsed", () => {
    it("should convert parsed soul to SoulConfig", () => {
      const parsed = {
        frontmatter: {
          id: "test",
          name: "Test",
          personality: "Helpful",
          values: "Be good",
          constraints: "No bad",
        },
        body: "Guidelines here",
      };

      const config = soulFromParsed(parsed, true);

      expect(config.id).to.equal("test");
      expect(config.name).to.equal("Test");
      expect(config.personality).to.equal("Helpful");
      expect(config.values).to.equal("Be good");
      expect(config.constraints).to.equal("No bad");
      expect(config.examples).to.equal("Guidelines here");
      expect(config.isPreset).to.equal(true);
      expect(config.createdAt).to.be.a("number");
      expect(config.updatedAt).to.be.a("number");
    });
  });
});
