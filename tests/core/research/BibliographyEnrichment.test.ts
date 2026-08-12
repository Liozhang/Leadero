/**
 * Unit tests for BibliographyEnrichment — Layer 2 open-format enrichment.
 *
 * Covers the pure helpers (formatAuthors / extractYear / yamlScalar /
 * YAML emitter / boundary hash) and the Zotero-backed resolvers
 * (generateBibtexEntry / resolveLayer2Fields) via a minimal Zotero stub,
 * mirroring the pattern in tests/core/pipeline/citation-verification.test.ts.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  formatAuthors,
  extractYear,
  generateBibtexEntry,
  resolveLayer2Fields,
  yamlScalar,
  buildBibliographyYamlBlock,
  computeBoundaryHash,
  buildBoundaryMarker,
  enrichCitationMarkers,
  parseCiteMeta,
  isValidCiteMarkerInner,
} from "../../../src/core/research/BibliographyEnrichment";
import type { BibliographyEntry } from "../../../src/core/research/types";

// ── Zotero stub ──

interface MockItem {
  id: number;
  itemTypeID: number;
  getCreators: () => any[];
  getField: (field: string) => string;
}

function makeMockItem(opts: {
  id: number;
  itemTypeID?: number;
  title?: string;
  date?: string;
  doi?: string;
  publicationTitle?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  url?: string;
  creators?: Array<{ lastName?: string; firstName?: string; creatorTypeID?: number }>;
}): MockItem {
  const fields: Record<string, string> = {
    title: opts.title ?? "",
    date: opts.date ?? "",
    DOI: opts.doi ?? "",
    publicationTitle: opts.publicationTitle ?? "",
    volume: opts.volume ?? "",
    issue: opts.issue ?? "",
    pages: opts.pages ?? "",
    url: opts.url ?? "",
  };
  return {
    id: opts.id,
    itemTypeID: opts.itemTypeID ?? 1,
    getCreators: () => opts.creators ?? [],
    getField: (field: string) => fields[field] ?? "",
  };
}

function stubZotero(items: Record<number, MockItem>): void {
  (globalThis as any).Zotero = {
    Items: {
      get: (id: number) => items[id] ?? null,
    },
    ItemTypes: {
      // itemTypeID 1 → journalArticle (matches BIBTEX_TYPE_MAP)
      getName: (id: number) => (id === 1 ? "journalArticle" : "misc"),
    },
    CreatorTypes: { getID: (name: string) => (name === "author" ? 1 : 2) },
    Utilities: {
      Item: {
        itemToCSLJSON: (item: MockItem) => ({
          type: "article-journal",
          title: item.getField("title"),
          id: String(item.id),
        }),
      },
    },
  };
}

beforeEach(() => {
  stubZotero({});
});
afterEach(() => {
  delete (globalThis as any).Zotero;
});

// ── formatAuthors ──

describe("formatAuthors", () => {
  it("formats lastName, firstName pairs joined by ';'", () => {
    expect(
      formatAuthors([
        { lastName: "Smith", firstName: "John" },
        { lastName: "Doe", firstName: "Alice" },
      ]),
    ).toBe("Smith, John; Doe, Alice");
  });

  it("returns undefined for empty / undefined input", () => {
    expect(formatAuthors([])).toBeUndefined();
    expect(formatAuthors(undefined)).toBeUndefined();
    expect(formatAuthors([{ lastName: "", firstName: "" }])).toBeUndefined();
  });
});

// ── extractYear ──

describe("extractYear", () => {
  it("extracts a 4-digit year", () => {
    expect(extractYear("2023-05-01")).toBe("2023");
    expect(extractYear("Published 2019")).toBe("2019");
  });
  it("returns undefined when no year present", () => {
    expect(extractYear(undefined)).toBeUndefined();
    expect(extractYear("no date here")).toBeUndefined();
  });
});

// ── generateBibtexEntry ──

describe("generateBibtexEntry", () => {
  it("emits a valid @article entry with citeKey suffixed by itemId", () => {
    stubZotero({
      123: makeMockItem({
        id: 123,
        title: "Paper Title",
        date: "2023",
        doi: "10.1234/example",
        publicationTitle: "Nature",
        creators: [{ lastName: "Smith", firstName: "John", creatorTypeID: 1 }],
      }),
    });
    const entry = generateBibtexEntry(Zotero.Items.get(123) as any);
    expect(entry).toContain("@article{smith2023_123,");
    expect(entry).toContain('title = {Paper Title}');
    expect(entry).toContain('author = {Smith, John}');
    expect(entry).toContain('year = {2023}');
    expect(entry).toContain('doi = {10.1234/example}');
    expect(entry?.endsWith("}")).toBe(true);
  });

  it("returns undefined when Zotero access throws", () => {
    (globalThis as any).Zotero = undefined;
    expect(generateBibtexEntry({} as any)).toBeUndefined();
  });
});

// ── resolveLayer2Fields ──

describe("resolveLayer2Fields", () => {
  it("populates all Layer 2 fields for a resolvable item", () => {
    stubZotero({
      7: makeMockItem({
        id: 7,
        title: "Deep Learning",
        date: "2020-01-01",
        doi: "10.1/dl",
        url: "https://example.com",
        publicationTitle: "JMLR",
        creators: [{ lastName: "LeCun", firstName: "Yann" }],
      }),
    });
    const fields = resolveLayer2Fields(7);
    expect(fields.title).toBe("Deep Learning");
    expect(fields.year).toBe("2020");
    expect(fields.author).toBe("LeCun, Yann");
    expect(fields.doi).toBe("10.1/dl");
    expect(fields.url).toBe("https://example.com");
    expect(fields.journal).toBe("JMLR");
    expect(fields.bibtex).toContain("@article{lecun2020_7");
    expect(fields.csljson).toMatchObject({ type: "article-journal" });
  });

  it("returns {} (no throw) when item does not exist", () => {
    stubZotero({});
    expect(resolveLayer2Fields(99999)).toEqual({});
  });
});

// ── yamlScalar ──

describe("yamlScalar", () => {
  it("quotes strings and escapes special chars", () => {
    expect(yamlScalar("plain")).toBe('"plain"');
    expect(yamlScalar('has "quote"')).toBe('"has \\"quote\\""');
    expect(yamlScalar("back\\slash")).toBe('"back\\\\slash"');
    expect(yamlScalar("multi\nline")).toBe('"multi\\nline"');
  });
  it("emits numbers bare and nulls as empty quotes", () => {
    expect(yamlScalar(42)).toBe("42");
    expect(yamlScalar(undefined)).toBe('""');
  });
});

// ── buildBibliographyYamlBlock ──

describe("buildBibliographyYamlBlock", () => {
  it("emits a fenced yaml block only for identifiable entries", () => {
    const bib: BibliographyEntry[] = [
      { itemId: 1, citation: "[a](zotero://select?itemId=1)", title: "T1", author: "A1", year: "2021", doi: "10.1/t1" },
      { itemId: 2, citation: "[b](zotero://select?itemId=2)" }, // no title/author → skipped
    ];
    const block = buildBibliographyYamlBlock(bib);
    expect(block.startsWith("```yaml\n")).toBe(true);
    expect(block.endsWith("```\n")).toBe(true);
    expect(block).toContain("- id: 1");
    expect(block).not.toContain("- id: 2");
    expect(block).toContain('title: "T1"');
    expect(block).toContain('doi: "10.1/t1"');
  });

  it("returns empty string when nothing is identifiable", () => {
    expect(buildBibliographyYamlBlock([{ citation: "x" }])).toBe("");
    expect(buildBibliographyYamlBlock([])).toBe("");
  });
});

// ── computeBoundaryHash + buildBoundaryMarker ──

describe("computeBoundaryHash", () => {
  it("returns an algorithm-prefixed digest and is deterministic", async () => {
    const a = await computeBoundaryHash("hello world");
    const b = await computeBoundaryHash("hello world");
    const c = await computeBoundaryHash("different");
    expect(a).toMatch(/^(sha256|djb2):.+$/);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it("prefers sha256 when crypto.subtle is available", async () => {
    if (typeof crypto !== "undefined" && (crypto as any).subtle?.digest) {
      const digest = await computeBoundaryHash("payload");
      expect(digest.startsWith("sha256:")).toBe(true);
      // sha256 hex digest is 64 chars
      expect(digest.slice(7)).toHaveLength(64);
    }
  });
});

describe("buildBoundaryMarker", () => {
  it("wraps the digest in the leadero-verified-boundary comment", () => {
    expect(buildBoundaryMarker("sha256:abcd")).toBe(
      "<!-- leadero-verified-boundary: sha256:abcd -->",
    );
  });
});

// ── parseCiteMeta / isValidCiteMarkerInner ──

describe("parseCiteMeta", () => {
  it("parses pipe-separated key=value blob", () => {
    expect(parseCiteMeta("title=A|doi=10.1/x|verified=2026-08-12")).toEqual({
      title: "A",
      doi: "10.1/x",
      verified: "2026-08-12",
    });
  });
  it("returns empty object for undefined / empty", () => {
    expect(parseCiteMeta(undefined)).toEqual({});
    expect(parseCiteMeta("")).toEqual({});
  });
});

describe("isValidCiteMarkerInner", () => {
  it("accepts plain, :extra, and |meta variants", () => {
    expect(isValidCiteMarkerInner("123")).toBe(true);
    expect(isValidCiteMarkerInner("123:page=5")).toBe(true);
    expect(isValidCiteMarkerInner("123|title=A|doi=10.1/x")).toBe(true);
    expect(isValidCiteMarkerInner("123:page=5|title=A")).toBe(true);
  });
  it("rejects non-digit-leading payloads", () => {
    expect(isValidCiteMarkerInner("abc")).toBe(false);
    expect(isValidCiteMarkerInner("123|bad]]")).toBe(false);
  });
});

// ── enrichCitationMarkers ──

describe("enrichCitationMarkers", () => {
  it("embeds title/doi/url/verified into a resolvable marker", () => {
    stubZotero({
      42: makeMockItem({
        id: 42,
        title: "Deep RL",
        date: "2024-01-01",
        doi: "10.1/drl",
        url: "https://example.com/drl",
        creators: [{ lastName: "Lee", firstName: "Min" }],
      }),
    });
    const out = enrichCitationMarkers("See [[itemId:42]] for details.");
    expect(out).toContain("[[itemId:42|");
    expect(out).toContain("title=Deep RL");
    expect(out).toContain("doi=10.1/drl");
    expect(out).toContain("url=https://example.com/drl");
    expect(out).toMatch(/verified=\d{4}-\d{2}-\d{2}/);
  });

  it("leaves unresolved item markers untouched", () => {
    stubZotero({});
    const src = "See [[itemId:999]] here.";
    expect(enrichCitationMarkers(src)).toBe(src);
  });

  it("preserves existing :page= extra", () => {
    stubZotero({
      7: makeMockItem({ id: 7, title: "T", date: "2020", doi: "10.1/t" }),
    });
    const out = enrichCitationMarkers("[[itemId:7:page=5]]");
    expect(out).toMatch(/^\[\[itemId:7:page=5\|/);
    expect(out).toContain("title=T");
  });

  it("merges with already-present metadata (idempotent-ish)", () => {
    stubZotero({
      7: makeMockItem({ id: 7, title: "Real Title", date: "2020", doi: "10.1/t" }),
    });
    const out = enrichCitationMarkers("[[itemId:7|title=Existing]]");
    // existing title preserved, doi filled in
    expect(out).toContain("title=Existing");
    expect(out).toContain("doi=10.1/t");
  });

  it("sanitizes pipe / bracket chars in title to avoid breaking marker grammar", () => {
    stubZotero({
      9: makeMockItem({ id: 9, title: "A | B ] C", date: "2021" }),
    });
    const out = enrichCitationMarkers("[[itemId:9]]");
    // The enriched marker must still match the valid grammar, and the title
    // VALUE must be free of pipe/bracket (the | between entries is the separator).
    const inner = out.match(/\[\[itemId:9\|([^\]]*)\]\]/)?.[1];
    expect(inner).toBeDefined();
    expect(isValidCiteMarkerInner(`9|${inner}`)).toBe(true);
    const meta = parseCiteMeta(inner);
    expect(meta.title).toBe("A B C");
    expect(meta.title).not.toContain("|");
    expect(meta.title).not.toContain("]");
  });
});
