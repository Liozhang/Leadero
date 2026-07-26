/**
 * Reference/Bibliography Extractor Atomic Capability
 *
 * Extract citations and references from academic paper text.
 * Uses regex heuristics to detect bibliography sections.
 *
 * Architecture: Atomic Capability → Used by skill handlers
 */

export interface ExtractedReference {
  /** Raw reference text as it appears */
  text: string;
  /** Detected DOI if present */
  doi?: string;
  /** Detected arXiv ID if present */
  arxivId?: string;
  /** Detected URL (non-DOI) if present */
  url?: string;
  /** Detected title (best effort) */
  title?: string;
  /** Authors (extracted) */
  authors?: string;
  /** Year (extracted) */
  year?: string;
  /** Source journal/conference */
  source?: string;
  /** Position/reference number */
  index: number;
  /** Extraction context (bibliography section vs full-text scan) */
  context?: "bibliography" | "fulltext-doi" | "fulltext-arxiv" | "mid-section";
  /** Confidence level (0-1) */
  confidence?: number;
}

/**
 * Patterns to detect bibliography section boundaries.
 *
 * PDF text extraction often combines section headers with page numbers,
 * running headers, or extra whitespace. Patterns are intentionally
 * lenient to handle these artifacts.
 */
const BIBLIOGRAPHY_MARKERS = [
  // English — standalone headers
  /^\s*References?\s*$/i,
  /^\s*Bibliography\s*$/i,
  /^\s*Works?\s+Cited\s*$/i,
  /^\s*Literature\s+Cited\s*$/i,
  /^\s*References?\s+and\s+Notes?\s*$/i,
  // English — with trailing page numbers or footnotes (PDF artifact)
  /^\s*References?\s+\d+\s*$/i,
  /^\s*Bibliography\s+\d+\s*$/i,
  // English — numbered section headers: "6. References", "7 References"
  /^\s*\d+[.\s]+\s*References?\s*$/i,
  // Chinese
  /^\s*参考文献\s*$/,
  /^\s*引用文献\s*$/,
  /^\s*参考资料\s*$/,
  // Chinese references with section prefix (e.g. 六、参考文献)
  /^\s*[\d一二三四五六七八九十]+[.\s、]+?\s*参考文献\s*$/,
  // Chinese — with trailing page numbers (PDF artifact)
  /^\s*参考文献\s+\d+\s*$/,
];

/**
 * Patterns to split reference entries.
 * Common formats: [1], 1., (1), [Smith2020], etc.
 */
const REFERENCE_ENTRY_PATTERNS = [
  /^\s*\[\d+\]/, // [1], [2], ...
  /^\s*\d+\.\s/, // 1. 2. ...
  /^\s*\(\d+\)\s/, // (1), (2), ...
  /^\s*\[\w+\d{4}\]/, // [Smith2020], [Author2021]
  /^\s*【\d+】/, // 【1】, 【2】 — Chinese full-width brackets
  /^\s*\d+\)\s/, // 1) 2) — close-paren style
];

/**
 * DOI pattern: 10.prefix/suffix
 */
const DOI_PATTERN = /10\.\d{4,9}\/[\w./()[\]%-]+/gi;

/**
 * Year pattern: 4-digit year in parentheses or after author
 */
const YEAR_PATTERN = /(?:19|20)\d{2}/g;

/**
 * arXiv ID pattern: new format 1234.56789 or old format math.GT/0601001
 */
const ARXIV_PATTERN = /(?:arXiv[:\s]*)?(\d{4}\.\d{4,5}(?:v\d+)?)/gi;

/**
 * URL pattern (non-DOI)
 */
const URL_PATTERN = /https?:\/\/[^\s,;)\]}>]+/gi;

/**
 * Check if a line looks like a bibliography section header.
 */
export function isBibliographyHeader(line: string): boolean {
  let trimmed = line.trim();
  // Strip markdown heading prefix (##, ###, etc.) — renderMarkdown() wraps headings
  trimmed = trimmed.replace(/^#{1,6}\s+/, "");
  return BIBLIOGRAPHY_MARKERS.some((p) => p.test(trimmed));
}

/**
 * Check if a line looks like a reference entry start.
 */
export function isReferenceEntryStart(line: string): boolean {
  const trimmed = line.trim();
  return REFERENCE_ENTRY_PATTERNS.some((p) => p.test(trimmed));
}

/**
 * Split text into lines and find the bibliography section.
 *
 * @param fullText - Complete paper text
 * @returns Start line index of bibliography, or -1 if not found
 */
function findBibliographyStart(lines: string[]): number {
  // Look for bibliography header (usually at end of paper)
  for (let i = lines.length - 1; i >= Math.max(0, lines.length - 500); i--) {
    if (isBibliographyHeader(lines[i])) {
      return i + 1; // Content starts after header
    }
  }

  // Fallback: detect reference entry density
  // Bibliography typically has many consecutive entries starting with [1], [2], etc.
  for (let i = Math.max(0, lines.length - 800); i < lines.length - 5; i++) {
    let entryCount = 0;
    for (let j = i; j < Math.min(i + 30, lines.length); j++) {
      if (isReferenceEntryStart(lines[j])) entryCount++;
    }
    if (entryCount >= 5) {
      return i;
    }
  }

  return -1;
}

/**
 * Extract DOI from text string.
 */
function extractDOI(text: string): string | undefined {
  const match = text.match(DOI_PATTERN);
  if (!match) return undefined;
  // Strip trailing punctuation not part of the DOI
  const doi = match[0].replace(/[.,;:!?)\]]+$/, "");
  return doi || undefined;
}

/**
 * Extract arXiv ID from text string.
 */
function extractArxivId(text: string): string | undefined {
  const match = text.match(ARXIV_PATTERN);
  if (!match) return undefined;
  return match[1] || undefined;
}

/**
 * Extract URL from text string (excludes DOI URLs).
 */
function extractURL(text: string): string | undefined {
  const match = text.match(URL_PATTERN);
  if (!match) return undefined;
  const url = match[0].replace(/[.,;:!?)\]]+$/, "");
  // Skip DOI URLs (already handled by extractDOI)
  if (url.includes("doi.org/")) return undefined;
  return url || undefined;
}

/**
 * Extract year from reference text.
 */
function extractYear(text: string): string | undefined {
  const match = text.match(YEAR_PATTERN);
  // Usually the first 4-digit year in range 19xx-20xx is the publication year
  if (match) {
    const year = match[0];
    if (/^(19|20)\d{2}$/.test(year)) {
      return year;
    }
  }
  return undefined;
}

/**
 * Strip leading reference number patterns from text.
 * Handles: [1], 【1】, 1., 1)
 */
function stripRefNumber(text: string): string {
  return text
    .replace(/^\s*\[\d+\]\s*/, "")
    .replace(/^\s*【\d+】\s*/, "")
    .replace(/^\s*\d+\.\s*/, "")
    .replace(/^\s*\d+\)\s*/, "");
}

/**
 * Join multi-line text with hyphen handling.
 * "trans-" + "former" → "transformer"
 */
function joinEntryLines(lines: string[]): string {
  let result = lines[0] || "";
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (result.endsWith("-") && /[a-zA-Z]/.test(result[result.length - 2])) {
      result = result.slice(0, -1) + line;
    } else {
      result += " " + line;
    }
  }
  return result;
}

/**
 * Extract potential title from reference.
 * Usually between authors and year/source.
 */
function extractTitle(text: string): string | undefined {
  // Remove leading reference number
  const cleaned = stripRefNumber(text);

  // Try to extract title between authors and year
  // Pattern: "Author, A., & Author, B. (Year). Title. Source."
  const titleMatch = cleaned.match(/(?:\(\d{4}\)|\d{4}[.\s])\.?\s*([^.]+?)\./);
  if (titleMatch) {
    return titleMatch[1].trim();
  }

  // Vancouver: "Author AB, Jones CD. Title. Journal. Year;Vol(Issue):Pages."
  const vancouverTitle = cleaned.match(
    /\.\s+([^.]+?)\.\s+[A-Z\u4e00-\u9fff][^.,;]+?\.\s*\d{4}\s*;/,
  );
  if (vancouverTitle) {
    return vancouverTitle[1].trim();
  }

  // IEEE: "Author, \"Title,\" in Conference, Year, pp. ..."
  const ieeeMatch = cleaned.match(/["\u201c]([^"\u201d]+)["\u201d]/);
  if (ieeeMatch) {
    return ieeeMatch[1].replace(/,$/, "").trim();
  }

  // Or: "Author A, Author B. Year. Title..."
  const altMatch = cleaned.match(/[.\s]\s*(\d{4})[.\s](.+?)(?:\.|$)/);
  if (altMatch) {
    return altMatch[2].trim();
  }

  return undefined;
}

/**
 * Extract authors from reference text.
 * Handles patterns like:
 *   "Smith, J., & Jones, A. (2020)..."
 *   "Smith J, Jones A. 2020..."
 *   "Smith, John, and Jones, Alice..."
 */
function extractAuthors(text: string): string | undefined {
  // Remove leading reference number
  const cleaned = stripRefNumber(text).trim();

  // Pattern 1: Authors before (Year) — "Smith, J., & Jones, A. (2020)."
  const beforeYear = cleaned.match(/^(.+?)\s*\(\d{4}\)/);
  if (beforeYear) {
    return beforeYear[1].replace(/,\s*$/, "").trim();
  }

  // Pattern 2: Authors before Year. — "Smith J, Jones A. 2020."
  const beforeYear2 = cleaned.match(/^(.+?)\.\s*\d{4}\b/);
  if (beforeYear2) {
    return beforeYear2[1].replace(/,\s*$/, "").trim();
  }

  // Pattern 3: First segment before first period that looks like a title
  // (titles are typically longer, author segments contain commas and ampersands)
  const firstSegment = cleaned.match(/^(.+?)\.\s/);
  if (firstSegment) {
    const segment = firstSegment[1];
    // Heuristic: author segments typically have commas, "&", or "and"
    if (/[,&]/.test(segment) || /\band\b/.test(segment)) {
      return segment.replace(/,\s*$/, "").trim();
    }
  }

  return undefined;
}

/**
 * Extract source (journal/conference) from reference text.
 * Typically the last meaningful segment or follows the title.
 */
function extractSource(text: string): string | undefined {
  // Remove leading reference number
  const cleaned = stripRefNumber(text).trim();
  const _cjkClass = "[A-Z\u4e00-\u9fff]";

  // Pattern 0: Chinese references — "期刊名, 年份" or "期刊名, 年, 卷(期): 页码"
  const chineseJournal = cleaned.match(
    /([^,，.]+?)[,，]\s*(?:\d{4}|(?:19|20)\d{2})/,
  );
  if (chineseJournal) {
    const source = chineseJournal[1].trim();
    if (source.length > 2 && /[\u4e00-\u9fff]/.test(source)) {
      return source;
    }
  }

  // Pattern 0.5: Vancouver — "Title. Journal. Year;Vol:Pages."
  const vancouver = cleaned.match(
    /\.\s+([A-Z\u4e00-\u9fff][^.,;\n]+?)\.\s*\d{4}\s*;/,
  );
  if (vancouver) {
    const source = vancouver[1].trim();
    if (source.length > 3 && !source.includes("http")) {
      return source;
    }
  }

  // Pattern 1: After title — "Author (Year). Title. Journal Name, vol, pp."
  const afterTitle = cleaned.match(
    /\(\d{4}\)\.?\s*[^.]+\.\s*([A-Z][^.]+?)(?:,\s*\d|\.|$)/,
  );
  if (afterTitle) {
    const source = afterTitle[1].trim();
    if (
      source.length > 5 &&
      !source.includes("http") &&
      !/^[a-z]/.test(source)
    ) {
      return source;
    }
  }

  // Pattern 2: After year — "Author. Year. Title. Journal, Volume(Issue), Pages."
  const afterYear = cleaned.match(
    /\d{4}[.\s]\s*[^.]+\.\s*([A-Z][^.]+?)(?:,\s*\d|\.|$)/,
  );
  if (afterYear) {
    const source = afterYear[1].trim();
    if (
      source.length > 5 &&
      !source.includes("http") &&
      !/^[a-z]/.test(source)
    ) {
      return source;
    }
  }

  // Pattern 3: Italicized or quoted journal (from markdown) — "*Journal Name*"
  const italicMatch = text.match(/\*([^*]+)\*/);
  if (italicMatch) {
    return italicMatch[1].trim();
  }

  return undefined;
}

/**
 * Re-split text that was extracted as few very long lines (e.g., pdf.js joined
 * with spaces, one line per page). Splits on reference entry patterns like
 * "[1]", "1.", year patterns like "2024.", and common sentence boundaries
 * so that bibliography headers and individual references land on separate lines.
 */
function resplitLongLines(fullText: string): string[] {
  // Split on patterns that typically indicate reference entries or section headers.
  // Insert a newline before each match so they start their own line.
  const splitPattern =
    /(?=\s*(?:\[\d+\]|\d+\.\s+\w|\(\d{4}\)\s+\w|【\d+】|\d+\)\s+\w)(?:\s|$))/g;
  const resplit = fullText.replace(splitPattern, "\n");
  return resplit.split("\n");
}

/**
 * Extract all references from a paper's full text.
 *
 * @param fullText - Complete paper text (all pages concatenated)
 * @param pageSeparator - String that separates pages (default: "\n\n--- PAGE ---\n\n")
 * @returns Array of extracted references
 */
export function extractReferences(
  fullText: string,
  _pageSeparator: string = "\n\n--- PAGE ---\n\n",
): ExtractedReference[] {
  let lines = fullText.split("\n");
  let bibStart = findBibliographyStart(lines);

  // Fallback for text without line breaks (e.g., pdf.js output joined with spaces):
  // If few lines and long content, the text may be paragraph-level.
  // Try re-splitting on sentence boundaries near the end to find "References".
  if (bibStart === -1 && lines.length < fullText.length / 500) {
    const reprocessed = resplitLongLines(fullText);
    bibStart = findBibliographyStart(reprocessed);
    if (bibStart !== -1) {
      lines = reprocessed;
    }
  }

  if (bibStart === -1) {
    return [];
  }

  const references: ExtractedReference[] = [];

  // Collect reference entry lines
  let currentEntry: string[] = [];
  for (let i = bibStart; i < lines.length; i++) {
    const line = lines[i].trim();

    // Skip empty lines between entries
    if (!line && currentEntry.length > 0) {
      const raw = joinEntryLines(currentEntry);
      if (raw.length > 30) {
        references.push({
          text: raw,
          doi: extractDOI(raw),
          arxivId: extractArxivId(raw),
          url: extractURL(raw),
          year: extractYear(raw),
          title: extractTitle(raw),
          authors: extractAuthors(raw),
          source: extractSource(raw),
          index: references.length + 1,
        });
      }
      currentEntry = [];
      continue;
    }

    if (isReferenceEntryStart(line) && currentEntry.length > 0) {
      // Save previous entry
      const raw = joinEntryLines(currentEntry);
      if (raw.length > 30) {
        references.push({
          text: raw,
          doi: extractDOI(raw),
          arxivId: extractArxivId(raw),
          url: extractURL(raw),
          year: extractYear(raw),
          title: extractTitle(raw),
          authors: extractAuthors(raw),
          source: extractSource(raw),
          index: references.length + 1,
        });
      }
      currentEntry = [line];
    } else {
      currentEntry.push(line);
    }
  }

  // Don't forget last entry
  if (currentEntry.length > 0) {
    const raw = joinEntryLines(currentEntry);
    if (raw.length > 30) {
      references.push({
        text: raw,
        doi: extractDOI(raw),
        arxivId: extractArxivId(raw),
        url: extractURL(raw),
        year: extractYear(raw),
        title: extractTitle(raw),
        authors: extractAuthors(raw),
        source: extractSource(raw),
        index: references.length + 1,
      });
    }
  }

  return references;
}

/**
 * Check if the paper has a references section.
 * Quick check without full parsing.
 */
export function hasReferencesSection(fullText: string): boolean {
  const lines = fullText.split("\n");
  return findBibliographyStart(lines) !== -1;
}

/**
 * Count the number of references (quick estimate).
 */
export function countReferences(fullText: string): number {
  const lines = fullText.split("\n");
  const bibStart = findBibliographyStart(lines);
  if (bibStart === -1) return 0;

  let count = 0;
  for (let i = bibStart; i < lines.length; i++) {
    if (isReferenceEntryStart(lines[i])) count++;
  }
  return count;
}

/**
 * Scan full text for supplementary references not captured by the
 * tail-end bibliography extractor. Only high-confidence patterns:
 *  - DOI (exact identifier → O(1) match)
 *  - arXiv URL (unique identifier → API resolvable)
 *  - Mid-paper References/Bibliography sections (structured entries)
 *
 * Does NOT extract ambiguous in-text citations like (Author, Year).
 *
 * @param fullText - Complete paper text (all pages)
 * @param existingDois - DOIs already extracted from tail bibliography (for dedup)
 * @returns Supplementary references not in the existing set
 */
export function scanFullTextSupplementary(
  fullText: string,
  existingDois?: Set<string>,
): ExtractedReference[] {
  if (!fullText) return [];
  const knownDois = existingDois || new Set<string>();
  const knownArxivIds = new Set<string>();
  const results: ExtractedReference[] = [];

  const lines = fullText.split("\n");

  /** Normalize arXiv ID: strip version suffix and lowercase */
  function normalizeArxivId(id: string): string {
    return id.toLowerCase().replace(/v\d+$/, "");
  }

  // --- Layer 1: Full-text DOI scan ---
  const ARXIV_URL_PATTERN =
    /https?:\/\/arxiv\.org\/abs\/(\d{4}\.\d{4,5}(?:v\d+)?)/gi;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let match: RegExpExecArray | null;

    // DOI scan
    const doiRe = new RegExp(DOI_PATTERN.source, "gi");
    while ((match = doiRe.exec(line)) !== null) {
      const doi = match[0].replace(/[.,;:!?)\]]+$/, "");
      if (!doi || knownDois.has(doi.toLowerCase())) continue;
      knownDois.add(doi.toLowerCase());
      // Find surrounding context (up to 200 chars)
      const start = Math.max(0, i - 2);
      const contextLines = lines
        .slice(start, Math.min(i + 3, lines.length))
        .join(" ")
        .trim();
      results.push({
        text: contextLines,
        doi,
        index: results.length + 1,
        context: "fulltext-doi",
        confidence: 0.95,
      });
    }

    // arXiv URL scan
    const arxivRe = new RegExp(ARXIV_URL_PATTERN.source, "gi");
    while ((match = arxivRe.exec(line)) !== null) {
      const arxivId = match[1];
      const normalized = normalizeArxivId(arxivId);
      if (!arxivId || knownArxivIds.has(normalized)) continue;
      knownArxivIds.add(normalized);
      results.push({
        text: line.trim(),
        arxivId: normalized,
        index: results.length + 1,
        context: "fulltext-arxiv",
        confidence: 0.8,
      });
    }
  }

  // --- Layer 2: Mid-paper References/Bibliography sections ---
  // Find all bibliography headers in the full text (not just the last one)
  const tailBibStart = findBibliographyStart(lines);
  const midSections: number[] = [];

  for (let i = 0; i < lines.length - 5; i++) {
    // Skip the tail bibliography section (already handled by main extractor)
    if (tailBibStart !== -1 && i >= tailBibStart - 1) break;

    if (isBibliographyHeader(lines[i])) {
      midSections.push(i + 1); // Content starts after header
    }
  }

  for (const sectionStart of midSections) {
    const sectionRefs = extractMidSectionReferences(lines, sectionStart);
    for (const ref of sectionRefs) {
      // Dedup against known DOIs and arXiv IDs
      if (ref.doi && knownDois.has(ref.doi.toLowerCase())) continue;
      if (ref.doi) knownDois.add(ref.doi.toLowerCase());
      const normArxiv = ref.arxivId ? normalizeArxivId(ref.arxivId) : "";
      if (normArxiv && knownArxivIds.has(normArxiv)) continue;
      if (normArxiv) knownArxivIds.add(normArxiv);

      results.push({
        ...ref,
        context: "mid-section",
        confidence: 0.85,
        ...(normArxiv && { arxivId: normArxiv }),
      });
    }
  }

  return results;
}

/**
 * Extract references from a mid-paper bibliography section.
 * Stops at the next section header or a line that clearly starts a new section.
 */
function extractMidSectionReferences(
  lines: string[],
  startIdx: number,
): ExtractedReference[] {
  const refs: ExtractedReference[] = [];
  let currentEntry: string[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i].trim();

    // Stop at next bibliography header or major section header (## or ### in markdown)
    if (isBibliographyHeader(line)) break;
    if (/^#{1,3}\s+\S/.test(line) && currentEntry.length > 0) break;

    // Stop at obvious non-reference content (very short lines that look like headers)
    if (!line && currentEntry.length > 0) {
      const raw = joinEntryLines(currentEntry);
      if (raw.length > 30) {
        pushMidRef(refs, raw);
      }
      currentEntry = [];
      continue;
    }

    if (isReferenceEntryStart(line) && currentEntry.length > 0) {
      const raw = joinEntryLines(currentEntry);
      if (raw.length > 30) {
        pushMidRef(refs, raw);
      }
      currentEntry = [line];
    } else {
      currentEntry.push(line);
    }
  }

  // Last entry
  if (currentEntry.length > 0) {
    const raw = joinEntryLines(currentEntry);
    if (raw.length > 30) {
      pushMidRef(refs, raw);
    }
  }

  return refs;
}

function pushMidRef(refs: ExtractedReference[], raw: string): void {
  refs.push({
    text: raw,
    doi: extractDOI(raw),
    arxivId: extractArxivId(raw),
    url: extractURL(raw),
    year: extractYear(raw),
    title: extractTitle(raw),
    authors: extractAuthors(raw),
    source: extractSource(raw),
    index: refs.length + 1,
  });
}
