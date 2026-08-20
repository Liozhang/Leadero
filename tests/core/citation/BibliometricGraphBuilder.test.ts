/**
 * Unit tests for BibliometricGraphBuilder — tag co-occurrence, author collaboration,
 * and Kleinberg burst detection. Mocks the Zotero global to verify normalization,
 * edge building, and burst annotation without a live Zotero.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeItem(
  id: number,
  opts: {
    title?: string;
    tags?: string[];
    creators?: Array<{ lastName?: string; firstName?: string }>;
    dateAdded?: string;
    getField?: (field: string) => any;
  } = {},
) {
  const {
    title = `Paper ${id}`,
    tags = [],
    creators = [],
    dateAdded = "2024-01-01",
    getField = (_: string) => "",
  } = opts;
  return {
    id,
    getTags: () => tags.map((t) => ({ name: t })),
    getCreators: () => creators,
    dateAdded,
    getField,
  };
}

// ---------------------------------------------------------------------------
// Stubs
// ---------------------------------------------------------------------------

const fakeItems = new Map<number, any>();
const returnedIds = { current: [] as number[] };

vi.stubGlobal("Zotero", {
  Search: class {
    conditions: any[] = [];
    addCondition(..._args: any[]) {
      this.conditions.push(_args);
    }
    async search() {
      return returnedIds.current;
    }
  },
  Items: {
    get: (id: number) => fakeItems.get(id) ?? null,
  },
  Date: {
    sqlToDate(_sql: string, _time?: boolean) {
      // Zotero.Date.sqlToDate accepts "YYYY-MM-DD" or "YYYY-MM-DD HH:mm:ss"
      const m = _sql.match(/(\d{4})-(\d{2})-(\d{2})/);
      if (!m) return false;
      return new Date(+m[1], +m[2] - 1, +m[3]);
    },
  },
} as any);

// Mock relationManager for citation edge tests
const citationRelations = new Map<number, {
  cites: Map<number, { type: string; confidence: number; source: string; timestamp: number }>;
  citedBy: Map<number, { type: string; confidence: number; source: string; timestamp: number }>;
}>();

vi.mock("../../../src/core/relations/RelationManager", () => {
  const manager = {
    getCitationRelations: async (itemId: number) => {
      const data = citationRelations.get(itemId);
      if (!data) return { cites: new Map(), citedBy: new Map() };
      return {
        cites: new Map(data.cites),
        citedBy: new Map(data.citedBy),
      };
    },
  };
  return {
    __esModule: true,
    default: manager,
  };
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

import { BibliometricGraphBuilder } from "../../../src/core/citation/BibliometricGraphBuilder";

describe("BibliometricGraphBuilder", () => {
  beforeEach(() => {
    fakeItems.clear();
    returnedIds.current = [];
  });

  // ── Tag normalization ──────────────────────────────────────────────

  it("normalizes tags to lowercase to prevent duplicate nodes", async () => {
    fakeItems.set(1, makeItem(1, { tags: ["AI", "ai", "Machine Learning"] }));
    fakeItems.set(2, makeItem(2, { tags: ["ai", "NLP"] }));

    returnedIds.current = [1, 2];
    const builder = new BibliometricGraphBuilder();
    const result = await builder.build({});

    expect(result.tagNodes.map((n) => n.label).sort()).toEqual(["AI", "Machine Learning", "NLP"]);
    expect(result.tagNodes.find((n) => n.id === "bib:tag:ai")?.count).toBe(2);
  });

  // ── Author key format ──────────────────────────────────────────────

  it("uses 'LastName,FirstName' as author id", async () => {
    fakeItems.set(1, makeItem(1, { creators: [{ lastName: "Smith", firstName: "John" }] }));
    returnedIds.current = [1];
    const builder = new BibliometricGraphBuilder();
    const result = await builder.build({});

    expect(result.authorNodes[0].id).toBe("bib:author:Smith,John");
    expect(result.authorNodes[0].label).toBe("Smith, John");
  });

  // ── Co-occurrence threshold ────────────────────────────────────────

  it("respects minCoOccurrence threshold for tag edges", async () => {
    fakeItems.set(1, makeItem(1, { tags: ["a", "b"] }));
    fakeItems.set(2, makeItem(2, { tags: ["a", "b"] }));
    fakeItems.set(3, makeItem(3, { tags: ["a", "c"] }));
    returnedIds.current = [1, 2, 3];
    const builder = new BibliometricGraphBuilder();

    const low = await builder.build({}, { minCoOccurrence: 2 });
    expect(low.edges.filter((e) => e.type === "co-occurs").map((e) => `${e.source} ${e.target}`).sort()).toEqual([
      "bib:tag:a bib:tag:b",
    ]);

    const high = await builder.build({}, { minCoOccurrence: 3 });
    expect(high.edges.filter((e) => e.type === "co-occurs")).toHaveLength(0);
  });

  // ── Author collaboration edges ─────────────────────────────────────

  it("builds co-authorship edges only when authors share papers", async () => {
    fakeItems.set(1, makeItem(1, { creators: [{ lastName: "Smith" }, { lastName: "Jones" }] }));
    fakeItems.set(2, makeItem(2, { creators: [{ lastName: "Smith" }, { lastName: "Lee" }] }));
    returnedIds.current = [1, 2];
    const builder = new BibliometricGraphBuilder();
    const result = await builder.build({});

    const coAuthorEdges = result.edges.filter((e) => e.type === "co-authors");
    // Smith-Jones (paper 1) + Smith-Lee (paper 2) = 2 edges
    expect(coAuthorEdges).toHaveLength(2);
    const ids = coAuthorEdges.flatMap((e) => [e.source, e.target]);
    expect(ids.sort()).toEqual(
      ["bib:author:Smith,", "bib:author:Jones,", "bib:author:Smith,", "bib:author:Lee,"].sort(),
    );
  });

  // ── Burst detection ────────────────────────────────────────────────

  it("annotates bursty tags via Kleinberg burst detection", async () => {
    // Pattern from kleinberg-burst README: sparse baseline (Jan) + dense burst (Mar).
    const offsets = [
      1, 15, 30, // Jan: sparse (1 event each)
      60, 61, 62, 63, 64, 65, 66, 67, // Mar: dense (1 event per day = 8 events)
    ];
    const items = offsets.map((day, i) =>
      makeItem(i + 1, {
        tags: ["bursty"],
        dateAdded: `2024-${day <= 30 ? "01" : "03"}-${String(day % (day <= 30 ? 31 : 60)).padStart(2, "0")}`,
      }),
    );
    // Fix dates for March (days 60-67 → Mar 1-8)
    const fixedItems = [
      ...offsets.slice(0, 3).map((day, i) => makeItem(i + 1, { tags: ["bursty"], dateAdded: `2024-01-${String(day).padStart(2, "0")}` })),
      ...offsets.slice(3).map((day, i) => makeItem(i + 4, { tags: ["bursty"], dateAdded: `2024-03-${String(day - 59).padStart(2, "0")}` })),
    ];
    for (let i = 0; i < fixedItems.length; i++) {
      fakeItems.set(i + 1, fixedItems[i]);
    }
    returnedIds.current = fixedItems.map((_, i) => i + 1);

    const builder = new BibliometricGraphBuilder();
    const result = await builder.build({}, { minCoOccurrence: 1 });

    const burstEntry = result.tagBursts.find((b) => b.tagId === "bib:tag:bursty");
    expect(burstEntry).toBeDefined();
    expect(burstEntry!.burstLevel).toBeGreaterThanOrEqual(1);
    expect(burstEntry!.burstStart).toMatch(/2024-03/);
  });

  it("returns empty bursts when all tags have fewer than 2 time points", async () => {
    fakeItems.set(1, makeItem(1, { tags: ["lonely"], dateAdded: "2024-01-01" }));
    returnedIds.current = [1];
    const builder = new BibliometricGraphBuilder();
    const result = await builder.build({});

    expect(result.tagBursts).toHaveLength(0);
  });

  // ── Top-N truncation ───────────────────────────────────────────────

  it("truncates tag nodes to maxTagNodes", async () => {
    const tags = Array.from({ length: 50 }, (_, i) => `tag-${i}`);
    fakeItems.set(1, makeItem(1, { tags }));
    returnedIds.current = [1];
    const builder = new BibliometricGraphBuilder();
    const result = await builder.build({}, { maxTagNodes: 10, minCoOccurrence: 1 });

    expect(result.tagNodes).toHaveLength(10);
  });

  // ── Empty scope ────────────────────────────────────────────────────

  it("returns empty result when no items match", async () => {
    returnedIds.current = [];
    const builder = new BibliometricGraphBuilder();
    const result = await builder.build({});

    expect(result.tagNodes).toHaveLength(0);
    expect(result.authorNodes).toHaveLength(0);
    expect(result.edges).toHaveLength(0);
    expect(result.tagBursts).toHaveLength(0);
  });

  // ── Citation edges (cites / cited-by) ──────────────────────────────

  it("builds citation edges from Leadero relation store", async () => {
    // Seed 3 papers: 1 cites 2; 3 cites 2.
    const items = [
      makeItem(1, { title: "A", getField: (f: string) => f === "title" ? "A" : "" }),
      makeItem(2, { title: "B", getField: (f: string) => f === "title" ? "B" : "" }),
      makeItem(3, { title: "C", getField: (f: string) => f === "title" ? "C" : "" }),
    ];
    for (const it of items) fakeItems.set(it.id, it);

    // Setup citation relations: 1→[cites 2], 3→[cites 2]
    const rels = new Map([
      [1, { cites: new Map([[2, { type: "leadero:cites", confidence: 0.9, source: "ai", timestamp: Date.now() }]]), citedBy: new Map() }],
      [2, { cites: new Map(), citedBy: new Map([[1, { type: "leadero:cited-by", confidence: 0.9, source: "ai", timestamp: Date.now() }]]) }],
      [3, { cites: new Map([[2, { type: "leadero:cites", confidence: 0.8, source: "ai", timestamp: Date.now() }]]), citedBy: new Map() }],
    ]);
    // eslint-disable-next-line no-undef
    citationRelations.clear();
    for (const [id, data] of rels) {
      // eslint-disable-next-line no-undef
      citationRelations.set(id, data);
    }

    returnedIds.current = [1, 2, 3];
    const builder = new BibliometricGraphBuilder();
    const result = await builder.build({}, { minCoOccurrence: 1 });

    const citationEdges = result.edges.filter((e) => e.type === "cites" || e.type === "cited-by");
    // 1→[cites 2], 3→[cites 2], and 2's citedBy=[1] gives 2→[cited-by 1]
    expect(citationEdges).toHaveLength(3);
    const sourceTarget = new Set(citationEdges.map((e) => `${e.source}→${e.target} (${e.type})`));
    expect(sourceTarget.has("paper:1→paper:2 (cites)")).toBe(true);
    expect(sourceTarget.has("paper:3→paper:2 (cites)")).toBe(true);
    expect(sourceTarget.has("paper:2→paper:1 (cited-by)")).toBe(true);
    expect(result.paperNodes).toHaveLength(3);
    expect(result.paperNodes.map((n) => n.label).sort()).toEqual(["A", "B", "C"]);
  });
});
