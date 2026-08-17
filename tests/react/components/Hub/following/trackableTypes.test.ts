/**
 * trackableTypes + parseGithubRepo pure-logic tests.
 * Only the pure parts (URL parsing, input validation, strategy building) —
 * resolvers hit the network and stay out of unit scope.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseGithubRepo } from "../../../../../src/core/tracking/registry/resolvers/parseGithubRepo";
import {
  TRACKABLE_TYPES,
  getTrackableType,
} from "../../../../../src/core/tracking/registry/trackableTypes";
import { looksLikeDoi } from "../../../../../src/core/tracking/registry/resolvers/PaperResolver";
import {
  parseVersionTarget,
  parseNctId,
} from "../../../../../src/core/tracking/registry/resolvers/parseVersionTargets";

describe("parseGithubRepo", () => {
  it.each([
    ["https://github.com/owner/repo", "owner/repo"],
    ["http://github.com/owner/repo/tree/main", "owner/repo"],
    ["https://www.github.com/owner/repo/issues/12", "owner/repo"],
    ["github.com/owner/repo", "owner/repo"],
    ["owner/repo", "owner/repo"],
    ["https://github.com/owner/repo.git", "owner/repo"],
  ])("parses %s → %s", (input, expected) => {
    const ref = parseGithubRepo(input);
    expect(ref).not.toBeNull();
    expect(ref!.fullName).toBe(expected);
  });

  it.each([
    "",
    "not a url",
    "https://gitlab.com/owner/repo",
    "https://github.com/onlyowner",
    "github.com/owner/",
  ])("rejects %j", (input) => {
    expect(parseGithubRepo(input)).toBeNull();
  });
});

describe("looksLikeDoi", () => {
  it("accepts bare and URL-wrapped DOIs", () => {
    expect(looksLikeDoi("10.1038/nature12373")).toBe(true);
    expect(looksLikeDoi("https://doi.org/10.1038/nature12373")).toBe(true);
  });
  it("rejects titles and partial ids", () => {
    expect(looksLikeDoi("Attention is all you need")).toBe(false);
    expect(looksLikeDoi("10.1/short")).toBe(false);
    expect(looksLikeDoi("")).toBe(false);
  });
});

describe("TRACKABLE_TYPES registry", () => {
  it("has stable, unique type ids", () => {
    const ids = TRACKABLE_TYPES.map(t => t.type);
    expect(new Set(ids).size).toBe(ids.length);
    for (const expected of [
      "person",
      "venue",
      "organization",
      "work",
      "custom",
      "rss",
      "github",
      "topic",
    ]) {
      expect(ids).toContain(expected);
    }
  });

  it("every entry has locale keys and a valid schedule", () => {
    for (const def of TRACKABLE_TYPES) {
      expect(def.labelKey).toMatch(/^tracker-type-/);
      expect(def.descKey).toMatch(/^tracker-type-/);
      expect(["hourly", "daily", "weekly", "monthly"]).toContain(
        def.defaultSchedule,
      );
    }
  });

  it("github builds a release_tags strategy from a URL", async () => {
    const def = getTrackableType("github")!;
    const res = await def.resolveInput({
      identifier: "https://github.com/facebook/react",
    });
    expect(res.name).toBe("facebook/react");
    expect(res.strategies).toHaveLength(1);
    expect(res.strategies[0]).toMatchObject({
      source: "github",
      identifier: "facebook/react",
      detector: "release_tags",
      enabled: true,
    });
  });

  it("github rejects non-GitHub URLs", async () => {
    const def = getTrackableType("github")!;
    await expect(def.resolveInput({ identifier: "https://example.com/x" })).rejects.toThrow();
  });

  it("topic builds dual-source strategies and enforces a query", async () => {
    const def = getTrackableType("topic")!;
    const res = await def.resolveInput({ identifier: "lora inference", name: "LoRA" });
    expect(res.name).toBe("LoRA");
    expect(res.metadata.query).toBe("lora inference");
    expect(res.strategies.map(s => s.source)).toEqual([
      "semantic_scholar",
      "arxiv",
    ]);
    await expect(def.resolveInput({ identifier: "a" })).rejects.toThrow();
  });

  it("custom form validates URL and requires a prompt for LLM detector", async () => {
    const def = getTrackableType("custom")!;
    await expect(def.resolveInput({ identifier: "ftp://x" })).rejects.toThrow();
    await expect(
      def.resolveInput({ identifier: "https://x.example", detector: "llm" }),
    ).rejects.toThrow(/prompt/i);
    const ok = await def.resolveInput({
      name: "Conf",
      identifier: "https://x.example",
      detector: "llm",
      detectorPrompt: "watch deadlines",
      selector: ".dates",
    });
    expect(ok.strategies[0]).toMatchObject({
      source: "llm",
      detector: "llm",
      detectorPrompt: "watch deadlines",
      selector: ".dates",
      isCustom: true,
    });
  });

  it("rss builds an isCustom rss strategy", async () => {
    const def = getTrackableType("rss")!;
    const res = await def.resolveInput({
      identifier: "https://example.com/feed.xml",
    });
    expect(res.strategies[0]).toMatchObject({
      source: "rss",
      identifier: "https://example.com/feed.xml",
      isCustom: true,
    });
  });

  it("search-mode types require a candidate", async () => {
    for (const type of ["person", "venue", "organization", "work"]) {
      const def = getTrackableType(type)!;
      await expect(def.resolveInput({ identifier: "x" })).rejects.toThrow(
        /candidate/i,
      );
    }
  });

  it("person attaches ORCID as a secondary strategy when present", async () => {
    const def = getTrackableType("person")!;
    const res = await def.resolveInput({
      candidate: {
        identifier: "A123",
        name: "Ada Lovelace",
        confidence: 0.95,
        source: "openalex_author",
        meta: { orcid: "0000-0002-1825-0097" },
      },
    });
    expect(res.strategies.map(s => s.source)).toEqual([
      "openalex_author",
      "orcid",
    ]);
    expect(res.metadata.tracking).toEqual({
      openalexId: "A123",
      orcid: "0000-0002-1825-0097",
    });
  });
});

describe("parseVersionTarget", () => {
  it("parses PyPI URLs, bare package names, and HuggingFace URLs", () => {
    expect(parseVersionTarget("https://pypi.org/project/torch/")).toEqual({
      kind: "pypi", package: "torch", identifier: "pypi:torch",
    });
    expect(parseVersionTarget("torch")).toEqual({
      kind: "pypi", package: "torch", identifier: "pypi:torch",
    });
    expect(parseVersionTarget("https://huggingface.co/meta-llama/Llama-3.2-1B")).toEqual({
      kind: "huggingface", repoType: "model", org: "meta-llama",
      name: "Llama-3.2-1B", identifier: "model:meta-llama/Llama-3.2-1B",
    });
    expect(parseVersionTarget("https://huggingface.co/datasets/wikitext/wikitext-2-raw-v1")).toEqual({
      kind: "huggingface", repoType: "dataset", org: "wikitext",
      name: "wikitext-2-raw-v1", identifier: "dataset:wikitext/wikitext-2-raw-v1",
    });
  });

  it("rejects foreign URLs and org/name shorthands", () => {
    expect(parseVersionTarget("https://npmjs.com/package/react")).toBeNull();
    expect(parseVersionTarget("meta-llama/Llama-3.2-1B")).toBeNull();
    expect(parseVersionTarget("")).toBeNull();
  });

  it("builds a pypi strategy from a bare name via the version type", async () => {
    const def = getTrackableType("version")!;
    const res = await def.resolveInput({ identifier: "torch" });
    expect(res.strategies[0]).toMatchObject({ source: "pypi", identifier: "pypi:torch" });
  });
});

describe("parseNctId", () => {
  it("extracts ids from bare and URL forms", () => {
    expect(parseNctId("NCT04179526")).toBe("NCT04179526");
    expect(parseNctId("https://clinicaltrials.gov/study/NCT04179526")).toBe("NCT04179526");
    expect(parseNctId("nct04179526")).toBe("NCT04179526");
  });
  it("rejects malformed ids", () => {
    expect(parseNctId("NCT123")).toBeNull();
    expect(parseNctId("https://clinicaltrials.gov/")).toBeNull();
  });

  it("builds a clinicaltrials strategy via the clinical type", async () => {
    const def = getTrackableType("clinical")!;
    const res = await def.resolveInput({ identifier: "https://clinicaltrials.gov/study/NCT04179526" });
    expect(res.name).toBe("NCT04179526");
    expect(res.strategies[0]).toMatchObject({ source: "clinicaltrials", identifier: "NCT04179526" });
  });
});

// ── track-entity tool description ↔ registry contract ────────────────
//
// The agent decides which `type` values it may pass to track-entity by
// reading the tool description (core/tool/builtin/definitions/tracking.ts).
// That file cannot import TRACKABLE_TYPES (layering: definitions are static
// data), so its enum is a hand-mirrored list. This contract test reads the
// definitions source (same readFileSync approach as slashCommands.test.ts)
// and fails when the mirror drifts from the registry.

const TRACKING_DEFINITIONS_PATH = join(
  process.cwd(),
  "src",
  "core",
  "tool",
  "builtin",
  "definitions",
  "tracking.ts",
);

describe("track-entity tool definition ↔ TRACKABLE_TYPES contract", () => {
  const source = readFileSync(TRACKING_DEFINITIONS_PATH, "utf-8");

  it("type enum lists exactly the registry types (no missing, no extra)", () => {
    const enumMatch = source.match(/Tracker type:\s*([a-z|]+)/);
    expect(
      enumMatch,
      "track-entity 'type' parameter enum description not found in definitions/tracking.ts",
    ).not.toBeNull();
    const enumTypes = enumMatch![1].split("|");
    expect(new Set(enumTypes).size).toBe(enumTypes.length); // no duplicates
    expect([...enumTypes].sort()).toEqual(
      [...TRACKABLE_TYPES.map((t) => t.type)].sort(),
    );
  });

  it("tool description mentions every trackable type", () => {
    const descMatch = source.match(/'Start tracking an external entity[^']*'/);
    expect(
      descMatch,
      "track-entity tool description not found in definitions/tracking.ts",
    ).not.toBeNull();
    const description = descMatch![0];
    for (const def of TRACKABLE_TYPES) {
      expect(
        description.includes(def.type),
        `track-entity description is missing the '${def.type}' type`,
      ).toBe(true);
    }
  });
});
