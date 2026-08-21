/**
 * AuthorYearResolver — resolve "(Author, Year)" citation clicks to library items.
 *
 * Used by the chat renderer: clicking a `citation-author-year` span asks the
 * backend to find which Zotero item(s) the in-text citation refers to. This is
 * library-wide (unlike CitationVerifier's session-scoped author-year index,
 * which only covers items that appeared in tool results).
 *
 * Strategy (two-pass, cheap → broader):
 *   Pass A: Zotero search — creator contains lastName AND date contains year.
 *   Pass B: creator contains lastName only, then JS-filter by parsed year
 *           (catches items whose date field stores e.g. "May 2020" formats
 *           the SQL contains pass can mismatch).
 *
 * Results are capped; ambiguity (multi-match) is surfaced to the caller so
 * the UI can show a picker.
 *
 * @module core/citation/AuthorYearResolver
 */

import { CitationVerifier } from "../verification/CitationVerifier";

export interface AuthorYearMatch {
  itemId: number;
  title: string;
  firstCreator: string;
  year: string;
}

export interface AuthorYearResolution {
  matchType: "single" | "multi" | "none";
  matches: AuthorYearMatch[];
}

const MAX_MATCHES = 8;

function extractYear(dateField: string): string {
  const m = (dateField || "").match(/\b((?:19|20)\d{2})\b/);
  return m ? m[1] : "";
}

async function searchByCreatorAndDate(
  lastName: string,
  year: string,
): Promise<number[]> {
  const s = new (Zotero as any).Search();
  s.addCondition("creator", "contains", lastName, false);
  s.addCondition("date", "contains", year, false);
  s.addCondition("itemType", "isNot", "attachment", false);
  s.addCondition("itemType", "isNot", "note", false);
  return (await s.search()) as number[];
}

async function searchByCreator(lastName: string): Promise<number[]> {
  const s = new (Zotero as any).Search();
  s.addCondition("creator", "contains", lastName, false);
  s.addCondition("itemType", "isNot", "attachment", false);
  s.addCondition("itemType", "isNot", "note", false);
  return (await s.search()) as number[];
}

function toMatch(id: number): AuthorYearMatch | null {
  try {
    const item = Zotero.Items.get(id);
    if (!item || item.isNote() || item.isAttachment()) return null;
    const dateField = (item.getField("date") as string) || "";
    const year = extractYear(dateField);
    if (!year) return null;
    return {
      itemId: id,
      title: (item.getField("title") as string) || "",
      firstCreator: (item.getField("firstCreator") as string) || "",
      year,
    };
  } catch (e) {
    Zotero.debug("[Leadero] AuthorYearResolver: " + e);
    return null;
  }
}

/**
 * Resolve an in-text "(Author, Year)" citation against the Zotero library.
 * `author` is the raw author segment ("Smith", "Smith et al.", "Smith and Jones").
 */
export async function resolveAuthorYear(
  author: string,
  year: string,
): Promise<AuthorYearResolution> {
  const empty: AuthorYearResolution = { matchType: "none", matches: [] };
  if (!author || !/^(?:19|20)\d{2}$/.test(year || "")) return empty;

  // Normalize "Smith et al." / "Smith and Jones" / "Smith & Jones" → "Smith".
  // Reuses the same normalization the verifier applies when building its index.
  const lastName = CitationVerifier.extractLastName(author);
  if (!lastName || /\d/.test(lastName)) return empty;

  let ids = await searchByCreatorAndDate(lastName, year);
  if (ids.length === 0) {
    // Pass B — creator-only, then JS year filter (see class doc). Cap the
    // candidate walk so a very common last name can't spin the main thread.
    ids = (await searchByCreator(lastName)).slice(0, 200);
  }

  const seen = new Set<number>();
  const matches: AuthorYearMatch[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const m = toMatch(id);
    if (m && m.year === year) matches.push(m);
    if (matches.length >= MAX_MATCHES) break;
  }

  if (matches.length === 0) return empty;
  return {
    matchType: matches.length === 1 ? "single" : "multi",
    matches,
  };
}
