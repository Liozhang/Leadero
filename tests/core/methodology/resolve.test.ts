import { describe, it, expect, beforeEach } from "vitest";
import { resolveConfigs } from "../../../src/core/methodology/MethodologyManager";
import type { MethodologyConfig } from "../../../src/core/methodology/types";
import tokenBudgetEstimator from "../../../src/core/agent/TokenBudgetEstimator";

function makeCfg(
  id: string,
  opts: Partial<MethodologyConfig> = {},
): MethodologyConfig {
  return { id, name: id, content: `body-${id}`, ...opts };
}

function buildMap(cfgs: MethodologyConfig[]): Map<string, MethodologyConfig> {
  const m = new Map<string, MethodologyConfig>();
  for (const c of cfgs) m.set(c.id, c);
  return m;
}

describe("resolveConfigs", () => {
  beforeEach(() => tokenBudgetEstimator.reset());

  it("empty ids → empty text, no warnings", () => {
    const r = resolveConfigs(buildMap([makeCfg("a")]), []);
    expect(r.text).toBe("");
    expect(r.warnings).toEqual([]);
  });

  it("dedupes repeated ids (keeps one copy)", () => {
    const r = resolveConfigs(buildMap([makeCfg("a")]), ["a", "a"]);
    expect(r.text).toContain("body-a");
    expect((r.text.match(/body-a/g) || []).length).toBe(1);
  });

  it("warns and skips unknown ids", () => {
    const r = resolveConfigs(buildMap([makeCfg("a")]), ["a", "ghost"]);
    expect(r.text).toContain("body-a");
    expect(r.warnings.some((w) => w.includes("ghost"))).toBe(true);
  });

  it("all ids unknown → empty text, all warned", () => {
    const r = resolveConfigs(buildMap([makeCfg("a")]), ["g1", "g2"]);
    expect(r.text).toBe("");
    expect(r.warnings.length).toBe(2);
  });

  it("shared fragments sort before non-shared", () => {
    const r = resolveConfigs(
      buildMap([makeCfg("z", { shared: false }), makeCfg("s", { shared: true })]),
      ["z", "s"],
    );
    expect(r.text.indexOf("body-s")).toBeLessThan(r.text.indexOf("body-z"));
  });

  it("priority ascending within shared-group tiebreak via declaration order", () => {
    const r = resolveConfigs(
      buildMap([makeCfg("hi", { priority: 50 }), makeCfg("lo", { priority: 10 })]),
      ["hi", "lo"],
    );
    expect(r.text.indexOf("body-lo")).toBeLessThan(r.text.indexOf("body-hi"));
  });

  it("declaration order tiebreaks equal priority", () => {
    const r = resolveConfigs(buildMap([makeCfg("a"), makeCfg("b")]), ["b", "a"]);
    expect(r.text.indexOf("body-b")).toBeLessThan(r.text.indexOf("body-a"));
  });

  it("soft cap drops low-priority non-shared fragment", () => {
    const shared = makeCfg("shared", { shared: true, content: "x".repeat(4500) });
    const ns = makeCfg("ns", { shared: false, content: "y".repeat(2500) });
    const r = resolveConfigs(buildMap([shared, ns]), ["shared", "ns"]);
    expect(r.text).toContain("methodology: shared");
    expect(r.text).not.toContain("methodology: ns");
    expect(r.warnings.some((w) => w.includes("soft"))).toBe(true);
  });

  it("hard cap stops accumulation, keeping only what fit before", () => {
    const s1 = makeCfg("s1", { shared: true, content: "x".repeat(5000) });
    const s2 = makeCfg("s2", { shared: true, content: "y".repeat(5000) });
    const r = resolveConfigs(buildMap([s1, s2]), ["s1", "s2"]);
    expect(r.text).toContain("methodology: s1");
    expect(r.text).not.toContain("methodology: s2");
    expect(r.warnings.some((w) => w.includes("hard"))).toBe(true);
  });
});
