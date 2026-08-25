/**
 * mergeResults — pure merge / dedup / sort logic for the Hub merged search
 * page (library semantic hits + external literature hits in one list).
 *
 * Kept free of React so it is unit-testable and reusable by the orchestration
 * hook (useMixedSearch). Rules (see search-page merge plan):
 *
 *   - dedup: an external article whose DOI matches a library hit's DOI is
 *     dropped (the library card represents the work; cross-source dedup
 *     within the external set is already done by the backend)
 *   - relevance order (default): library hits first (similarity desc),
 *     then external articles in backend response order
 *   - date / title order: client-side sort across the whole merged list
 *   - DOI comparison is case-insensitive with a https://doi.org/ prefix
 *     strip — sources disagree on DOI casing more often than one would hope
 *
 * @module react/components/Hub/search/mergeResults
 */

import type { SearchResult } from "../../Semantic/types";
import type { ArticleResult } from "../../LiteratureSearch/types";

/** One entry of the merged result list. `sourceIndex` (articles only) is the
 *  item's index in the original literature response — callers must derive
 *  per-article state keys with it (getArticleKey(article, sourceIndex)) so
 *  selection / import maps stay consistent with useLiteratureSearch. */
export type MixedResult =
  | { kind: "library"; result: SearchResult }
  | { kind: "article"; article: ArticleResult; sourceIndex: number };

/** Display sort modes for the merged list. */
export type MixedSortBy = "relevance" | "date" | "title";

/** Typed option list for the display-sort control（消费点免 cast，§5.4 单选）。
 *  标签键复用 semantic-sort-*：相关度/日期/标题。 */
export const DISPLAY_SORT_OPTIONS: ReadonlyArray<{
  value: MixedSortBy;
  labelKey: string;
}> = [
  { value: "relevance", labelKey: "semantic-sort-relevance" },
  { value: "date", labelKey: "semantic-sort-date" },
  { value: "title", labelKey: "semantic-sort-title" },
];

/** Normalize a DOI string for comparison: trim, lowercase, strip doi.org URL
 *  forms. Returns undefined for empty / URL-but-no-suffix input. */
export function normalizeDoi(doi?: string | null): string | undefined {
  if (!doi) return undefined;
  let s = doi.trim().toLowerCase();
  if (s.startsWith("https://doi.org/")) s = s.slice("https://doi.org/".length);
  else if (s.startsWith("http://doi.org/")) s = s.slice("http://doi.org/".length);
  else if (s.startsWith("doi.org/")) s = s.slice("doi.org/".length);
  else if (s.startsWith("doi:")) s = s.slice("doi:".length);
  return s || undefined;
}

/** Merge library hits and external articles into one list, dropping external
 *  entries already represented by a library hit (DOI match). */
export function mergeResults(
  library: SearchResult[],
  articles: ArticleResult[],
): MixedResult[] {
  const libraryDois = new Set<string>();
  for (const r of library) {
    const doi = normalizeDoi(r.doi);
    if (doi) libraryDois.add(doi);
  }

  const merged: MixedResult[] = library.map((result) => ({
    kind: "library" as const,
    result,
  }));

  articles.forEach((article, sourceIndex) => {
    const doi = normalizeDoi(article.doi);
    if (doi && libraryDois.has(doi)) return; // already in library — drop
    merged.push({ kind: "article", article, sourceIndex });
  });

  return merged;
}

/** Year-of-record for sorting: library items expose dateAdded (ISO-ish),
 *  external articles a plain year string. */
function resultYear(entry: MixedResult): string {
  if (entry.kind === "article") return entry.article.year ?? "";
  const m = (entry.result.dateAdded ?? "").match(/\d{4}/);
  return m ? m[0] : "";
}

function resultTitle(entry: MixedResult): string {
  return (
    (entry.kind === "article" ? entry.article.title : entry.result.title) ?? ""
  );
}

/** Sort the merged list for display. `relevance` (default) keeps the merge
 *  order: library hits (similarity desc, as returned by the backend) first,
 *  then external articles in response order. `date` / `title` sort the whole
 *  list client-side (date desc / title asc). */
export function sortMixedResults(
  merged: MixedResult[],
  sortBy: MixedSortBy,
): MixedResult[] {
  if (sortBy === "relevance") return merged;
  const arr = [...merged];
  if (sortBy === "date") {
    arr.sort((a, b) => resultYear(b).localeCompare(resultYear(a)));
  } else {
    arr.sort((a, b) => resultTitle(a).localeCompare(resultTitle(b)));
  }
  return arr;
}

/** Convenience: count of each kind in the merged list (drives the count row). */
export function countMixed(merged: MixedResult[]): {
  library: number;
  article: number;
} {
  let library = 0;
  for (const e of merged) if (e.kind === "library") library++;
  return { library, article: merged.length - library };
}
