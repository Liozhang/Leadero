/**
 * Unit tests for AuthorYearResolver — (Author, Year) → library item resolution.
 * Mocks the Zotero global (Search + Items) to verify normalization, year
 * filtering, and matchType classification without a live Zotero.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

const fakeItems = new Map<number, any>();

function makeItem(
  id: number,
  title: string,
  firstCreator: string,
  date: string,
) {
  return {
    id,
    isNote: () => false,
    isAttachment: () => false,
    getField: (f: string) =>
      f === "title"
        ? title
        : f === "firstCreator"
          ? firstCreator
          : f === "date"
            ? date
            : "",
  };
}

vi.stubGlobal("Zotero", {
  Search: class {
    conditions: any[] = [];
    addCondition(...args: any[]) {
      this.conditions.push(args);
    }
    async search() {
      // Inspect the conditions to emulate search behaviour:
      // pass A (creator+date) returns only exact-year hits; the creator-only
      // fallback returns everything matching the creator term.
      const creator =
        this.conditions.find((c) => c[0] === "creator")?.[2] ?? "";
      const date = this.conditions.find((c) => c[0] === "date")?.[2];
      const hits: number[] = [];
      for (const [id, item] of fakeItems) {
        const hay = `${item.getField("firstCreator")}`.toLowerCase();
        if (!hay.includes(String(creator).toLowerCase())) continue;
        if (date != null && !item.getField("date").includes(date)) continue;
        hits.push(id);
      }
      return hits;
    }
  },
  Items: {
    get: (id: number) => fakeItems.get(id) ?? null,
  },
});

import { resolveAuthorYear } from "../../../src/core/citation/AuthorYearResolver";

describe("resolveAuthorYear", () => {
  beforeEach(() => {
    fakeItems.clear();
  });

  it("returns none for invalid input", async () => {
    expect((await resolveAuthorYear("", "2020")).matchType).toBe("none");
    expect((await resolveAuthorYear("Smith", "20x0")).matchType).toBe("none");
    expect((await resolveAuthorYear("Figure 2", "2020")).matchType).toBe(
      "none",
    );
  });

  it("normalizes 'et al.' and 'and' forms to the first last name", async () => {
    fakeItems.set(1, makeItem(1, "Deep Nets", "Smith et al.", "2020-05"));
    const res = await resolveAuthorYear("Smith et al.", "2020");
    expect(res.matchType).toBe("single");
    expect(res.matches[0].itemId).toBe(1);
    const res2 = await resolveAuthorYear("Smith and Jones", "2020");
    expect(res2.matchType).toBe("single");
  });

  it("filters out items whose parsed year differs (pass B)", async () => {
    fakeItems.set(1, makeItem(1, "Smith 2020", "Smith", "2020"));
    fakeItems.set(2, makeItem(2, "Smith 2019", "Smith", "2019"));
    // pass A (creator+date contains 2021) misses; pass B returns both; year filter keeps none
    const res = await resolveAuthorYear("Smith", "2021");
    expect(res.matchType).toBe("none");
    // pass A hits only item 1 (date contains 2020) → single, pass B never runs
    const res2020 = await resolveAuthorYear("Smith", "2020");
    expect(res2020.matchType).toBe("single");
    expect(res2020.matches[0].itemId).toBe(1);
  });

  it("classifies multi when several items match", async () => {
    fakeItems.set(1, makeItem(1, "A", "Chen", "2022-01-01"));
    fakeItems.set(2, makeItem(2, "B", "Chen and Lee", "2022"));
    fakeItems.set(3, makeItem(3, "C", "Chen", "no year"));
    const res = await resolveAuthorYear("Chen", "2022");
    expect(res.matchType).toBe("multi");
    expect(res.matches.every((m) => m.year === "2022")).toBe(true);
  });
});
