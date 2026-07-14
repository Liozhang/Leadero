import { describe, it, expect } from "vitest";
import { parseMethodologyMarkdown } from "../../../src/core/methodology/MethodologyManager";

const wrap = (frontmatter: string, body: string): string =>
  `---\n${frontmatter}\n---\n\n${body}`;

describe("parseMethodologyMarkdown", () => {
  it("parses required id/name + body", () => {
    const cfg = parseMethodologyMarkdown(wrap("id: x\nname: X", "body text"));
    expect(cfg).not.toBeNull();
    expect(cfg!.id).toBe("x");
    expect(cfg!.name).toBe("X");
    expect(cfg!.content).toBe("body text");
  });

  it("returns null when frontmatter delimiter missing", () => {
    expect(parseMethodologyMarkdown("no frontmatter here")).toBeNull();
  });

  it("returns null when id or name missing", () => {
    expect(parseMethodologyMarkdown(wrap("id: x", "body"))).toBeNull();
    expect(parseMethodologyMarkdown(wrap("name: X", "body"))).toBeNull();
  });

  it("coerces single-string appliesTo to array", () => {
    const cfg = parseMethodologyMarkdown(
      wrap("id: x\nname: X\nappliesTo: writing-coach", "b"),
    );
    expect(cfg!.appliesTo).toEqual(["writing-coach"]);
  });

  it("parses array appliesTo", () => {
    const cfg = parseMethodologyMarkdown(
      wrap("id: x\nname: X\nappliesTo:\n  - writing-coach\n  - peer-reviewer", "b"),
    );
    expect(cfg!.appliesTo).toEqual(["writing-coach", "peer-reviewer"]);
  });

  it("parses shared boolean + priority number", () => {
    const cfg = parseMethodologyMarkdown(
      wrap("id: x\nname: X\nshared: true\npriority: 20", "b"),
    );
    expect(cfg!.shared).toBe(true);
    expect(cfg!.priority).toBe(20);
  });

  it("strips quotes from string values", () => {
    const cfg = parseMethodologyMarkdown(wrap('id: x\nname: "X Name"', "b"));
    expect(cfg!.name).toBe("X Name");
  });

  it("leaves optional fields undefined when absent", () => {
    const cfg = parseMethodologyMarkdown(wrap("id: x\nname: X", "b"));
    expect(cfg!.appliesTo).toBeUndefined();
    expect(cfg!.shared).toBeUndefined();
    expect(cfg!.priority).toBeUndefined();
    expect(cfg!.description).toBeUndefined();
  });
});
