/**
 * mergeResults — pure merge / dedup / sort contract tests for the Hub merged
 * search page (library semantic hits + external articles in one list).
 */
import { describe, it, expect } from "vitest";
import {
  normalizeDoi,
  mergeResults,
  sortMixedResults,
  countMixed,
} from "../../../../../src/react/components/Hub/search/mergeResults";
import type { SearchResult } from "../../../../../src/react/components/Semantic/types";
import type { ArticleResult } from "../../../../../src/types/literatureSearch";

const lib = (over: Partial<SearchResult> = {}): SearchResult => ({
  itemID: 1,
  similarity: 0.8,
  title: "Library Item",
  ...over,
});

const art = (over: Partial<ArticleResult> = {}): ArticleResult => ({
  title: "External Article",
  authors: "A. Author",
  journal: "Nature",
  year: "2024",
  doi: "",
  isOpenAccess: false,
  source: "arxiv",
  ...over,
});

describe("normalizeDoi", () => {
  it("normalizes casing, trimming, doi: prefix and doi.org URL forms", () => {
    expect(normalizeDoi("10.1234/ABC.def")).toBe("10.1234/abc.def");
    expect(normalizeDoi(" 10.1234/abc.def ")).toBe("10.1234/abc.def");
    expect(normalizeDoi("https://doi.org/10.1234/abc.def")).toBe(
      "10.1234/abc.def",
    );
    expect(normalizeDoi("http://doi.org/10.1234/abc.def")).toBe(
      "10.1234/abc.def",
    );
    expect(normalizeDoi("doi.org/10.1234/abc.def")).toBe("10.1234/abc.def");
    expect(normalizeDoi("doi:10.1234/abc.def")).toBe("10.1234/abc.def");
  });

  it("returns undefined for empty / nullish / prefix-only input", () => {
    expect(normalizeDoi(undefined)).toBeUndefined();
    expect(normalizeDoi(null)).toBeUndefined();
    expect(normalizeDoi("")).toBeUndefined();
    expect(normalizeDoi("   ")).toBeUndefined();
    expect(normalizeDoi("https://doi.org/")).toBeUndefined();
  });
});

describe("mergeResults", () => {
  it("places library hits before external articles (relevance order)", () => {
    const merged = mergeResults(
      [lib({ itemID: 1, title: "Lib One" })],
      [art({ title: "Ext One" })],
    );
    expect(merged.map((e) => e.kind)).toEqual(["library", "article"]);
  });

  it("drops an external article whose DOI matches a library hit", () => {
    const merged = mergeResults(
      [lib({ itemID: 7, doi: "10.1234/abc.def" })],
      [
        art({ title: "Same Work", doi: "https://doi.org/10.1234/ABC.DEF" }),
        art({ title: "Other Work", doi: "10.9999/xyz" }),
      ],
    );
    expect(merged).toHaveLength(2);
    expect(merged[0].kind).toBe("library");
    expect(merged[1].kind).toBe("article");
    if (merged[1].kind === "article") {
      expect(merged[1].article.title).toBe("Other Work");
    }
  });

  it("keeps external articles when the library hit has no DOI", () => {
    const merged = mergeResults(
      [lib({ doi: undefined })],
      [art({ doi: "10.1234/abc" })],
    );
    expect(merged).toHaveLength(2);
  });

  it("keeps external articles with duplicate DOIs among themselves (backend dedups)", () => {
    // cross-source dedup is the backend's job (deduplicateArticles); the
    // client only dedups against library DOIs
    const merged = mergeResults([], [
      art({ title: "A", doi: "10.1/x" }),
      art({ title: "B", doi: "10.1/X" }),
    ]);
    expect(merged).toHaveLength(2);
  });
});

describe("sortMixedResults", () => {
  const merged = mergeResults(
    [
      lib({ itemID: 1, title: "Banana", dateAdded: "2023-05-01" }),
      lib({ itemID: 2, title: "Apple", dateAdded: "2021-01-01" }),
    ],
    [art({ title: "Cherry", year: "2025" })],
  );

  it("relevance keeps merge order (library first, response order)", () => {
    const titles = sortMixedResults(merged, "relevance").map((e) =>
      e.kind === "library" ? e.result.title : e.article.title,
    );
    expect(titles).toEqual(["Banana", "Apple", "Cherry"]);
  });

  it("date sorts the whole list by year desc (year from dateAdded)", () => {
    const titles = sortMixedResults(merged, "date").map((e) =>
      e.kind === "library" ? e.result.title : e.article.title,
    );
    expect(titles).toEqual(["Cherry", "Banana", "Apple"]);
  });

  it("title sorts the whole list asc, case- and locale-aware", () => {
    const titles = sortMixedResults(merged, "title").map((e) =>
      e.kind === "library" ? e.result.title : e.article.title,
    );
    expect(titles).toEqual(["Apple", "Banana", "Cherry"]);
  });

  it("does not mutate the input array", () => {
    const before = [...merged];
    sortMixedResults(merged, "date");
    expect(merged).toEqual(before);
  });
});

describe("countMixed", () => {
  it("counts each kind", () => {
    const merged = mergeResults(
      [lib(), lib({ itemID: 2 })],
      [art(), art({ title: "B" }), art({ title: "C" })],
    );
    expect(countMixed(merged)).toEqual({ library: 2, article: 3 });
  });
});
