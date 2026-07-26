/**
 * PositionalReferenceExtractor — PDF position-aware bibliography extraction.
 *
 * Uses raw text item positions (x/y coordinates) from pdf.js to:
 * - Locate the References section via heading detection
 * - Detect indentation patterns (hanging indent / flush-left numbering)
 * - Merge multi-line reference entries using spatial analysis
 * - Extract DOI, arXiv ID, URL, year, title, authors, source per entry
 *
 * Falls back to pure-text extraction when positional analysis yields no results.
 *
 * Inspired by zotero-reference's approach, adapted for Leadero's IR architecture.
 */

import type { PdfPageAnalysis, RawTextItem } from "./PdfIR";
import type { PdfTextBlock } from "./PdfIR";
import { classifyBlock } from "./layout/SectionDetector";
import { analyzePdf } from "./PdfAnalyzerPipeline";
import { getPref } from "../../utils/prefs";
import {
  extractReferences as textFallbackExtract,
  isReferenceEntryStart,
  isBibliographyHeader,
} from "../tool/builtin/atomic/reference-extractor";

// ─── Types ──────────────────────────────────────────────────────────

export interface PositionalReference {
  /** Full original text */
  text: string;
  /** Starting page number */
  startPage: number;
  /** Starting y coordinate (PDF points, bottom-up) */
  startY: number;
  /** Number of source lines merged */
  lineCount: number;
  /** Detected DOI */
  doi?: string;
  /** Detected arXiv ID */
  arxivId?: string;
  /** Detected URL (non-DOI) */
  url?: string;
  /** Publication year */
  year?: string;
  /** Best-effort title extraction */
  title?: string;
  /** Authors string */
  authors?: string;
  /** Journal/conference name */
  source?: string;
  /** Sequential index (1-based) */
  index: number;
  /** Extraction confidence 0-1 */
  confidence: number;
  /** Which method produced this */
  method: "positional" | "text-fallback";
}

export interface RefExtractionResult {
  references: PositionalReference[];
  /** Which extraction method was used */
  method: "positional" | "text-fallback";
}

// ─── Internal types ──────────────────────────────────────────────────

interface RefLine {
  text: string;
  pageNumber: number;
  y: number;
  x: number;
  fontSize: number;
}

interface MergedEntry {
  text: string;
  startPage: number;
  startY: number;
  lineCount: number;
  confidence: number;
}

// ─── DOI / arXiv / URL patterns (aligned with reference-extractor.ts) ─

const DOI_PATTERN = /10\.\d{4,9}\/[\w./\-()[\]%]+/gi;
const ARXIV_PATTERN = /(?:arXiv[:\s]*)?(\d{4}\.\d{4,5}(?:v\d+)?)/gi;
const URL_PATTERN = /https?:\/\/[^\s,;)\]}>]+/gi;
const YEAR_PATTERN = /(?:19|20)\d{2}/g;

function extractDOI(text: string): string | undefined {
  const match = text.match(DOI_PATTERN);
  return match ? match[0].replace(/[.,;:!?)\]]+$/, '') || undefined : undefined;
}

function extractArxivId(text: string): string | undefined {
  const match = text.match(ARXIV_PATTERN);
  return match ? match[1] || undefined : undefined;
}

function extractURL(text: string): string | undefined {
  const match = text.match(URL_PATTERN);
  if (!match) return undefined;
  const url = match[0].replace(/[.,;:!?)\]]+$/, '');
  return url.includes('doi.org/') ? undefined : url || undefined;
}

function extractYear(text: string): string | undefined {
  const match = text.match(YEAR_PATTERN);
  return match && /^(19|20)\d{2}$/.test(match[0]) ? match[0] : undefined;
}

function extractTitle(text: string): string | undefined {
  const cleaned = text.replace(/^\s*\[\d+\]\s*/, "").replace(/^\s*【\d+】\s*/, "")
    .replace(/^\s*\d+\.\s*/, "").replace(/^\s*\d+\)\s*/, "").trim();
  const m = cleaned.match(/(?:\(\d{4}\)|\d{4}[.\s])\.?\s*([^.]+?)\./);
  return m ? m[1].trim() : undefined;
}

function extractAuthors(text: string): string | undefined {
  const cleaned = text.replace(/^\s*\[\d+\]\s*/, "").replace(/^\s*【\d+】\s*/, "")
    .replace(/^\s*\d+\.\s*/, "").replace(/^\s*\d+\)\s*/, "").trim();
  const m = cleaned.match(/^(.+?)\s*\(\d{4}\)/);
  return m ? m[1].replace(/,\s*$/, "").trim() : undefined;
}

function extractSource(text: string): string | undefined {
  const cleaned = text.replace(/^\s*\[\d+\]\s*/, "").replace(/^\s*【\d+】\s*/, "")
    .replace(/^\s*\d+\.\s*/, "").replace(/^\s*\d+\)\s*/, "").trim();
  const vancouver = cleaned.match(/\.\s+([A-Z\u4e00-\u9fff][^.,;\n]+?)\.\s*\d{4}\s*;/);
  return vancouver && vancouver[1].length > 3 ? vancouver[1].trim() : undefined;
}

// ─── Main entry point ──────────────────────────────────────────────

/**
 * Extract references from a Zotero item's PDF using position-aware analysis.
 * Falls back to pure-text extraction if positional analysis yields nothing.
 */
export async function extractPositionalReferences(
  itemId: number,
): Promise<RefExtractionResult> {
  const useOdl = getPref("pdfParser.opendataloader.enabled") as boolean;
  const analysis = await analyzePdf(itemId, {
    preserveRawItems: true,
    maxPages: 100,
    source: useOdl ? "opendataloader" : "pdfjs",
  });

  if (!analysis.hasRawItems || analysis.pages.length === 0) {
    return fallbackToText(analysis);
  }

  // Step 1: Locate References section
  const refPages = locateReferencePages(analysis);
  if (refPages.length === 0) {
    return fallbackToText(analysis);
  }

  // Step 2: Build ref lines from rawItems (per page)
  const allRefLines = buildRefLines(refPages, analysis);

  if (allRefLines.length === 0) {
    return fallbackToText(analysis);
  }

  // Step 3: Merge multi-line entries via indentation detection
  const entries = mergeLinesByIndentation(allRefLines);

  if (entries.length === 0) {
    return fallbackToText(analysis);
  }

  // Step 4: Parse each entry
  const references = entries.map((entry, idx) => ({
    text: entry.text,
    startPage: entry.startPage,
    startY: entry.startY,
    lineCount: entry.lineCount,
    doi: extractDOI(entry.text),
    arxivId: extractArxivId(entry.text),
    url: extractURL(entry.text),
    year: extractYear(entry.text),
    title: extractTitle(entry.text),
    authors: extractAuthors(entry.text),
    source: extractSource(entry.text),
    index: idx + 1,
    confidence: entry.confidence,
    method: "positional" as const,
  }));

  return { references, method: "positional" };
}

// ─── Locate References section ───────────────────────────────────────

/**
 * Find pages belonging to the References section.
 * Scans last pages backwards looking for a "References" heading.
 */
function locateReferencePages(analysis: Awaited<ReturnType<typeof analyzePdf>>): PdfPageAnalysis[] {
  const bodyFontSize = computeGlobalBodyFontSize(analysis.pages);
  let startPage = -1;

  // Scan last 15 pages for References heading
  for (let pi = analysis.pages.length - 1; pi >= Math.max(0, analysis.pages.length - 15); pi--) {
    const page = analysis.pages[pi];
    for (const block of page.textBlocks) {
      const { role } = classifyBlock(block, bodyFontSize);
      const trimmed = block.text.trim();

      // Heading-level match on References/Bibliography text
      if ((role === "heading" || role === "subheading") && isBibliographyHeader(trimmed)) {
        startPage = page.pageNumber;
        break;
      }
      // Direct text match as fallback (heading may not be classified)
      if (isBibliographyHeader(trimmed)) {
        startPage = page.pageNumber;
        break;
      }
    }
    if (startPage !== -1) break;
  }

  if (startPage === -1) {
    // Fallback: scan text lines for entry density
    return findRefPagesByDensity(analysis);
  }

  // All pages from startPage to end
  return analysis.pages.filter(p => p.pageNumber >= startPage);
}

/**
 * Fallback: find pages with high reference-entry density.
 */
function findRefPagesByDensity(analysis: Awaited<ReturnType<typeof analyzePdf>>): PdfPageAnalysis[] {
  const lastPages = analysis.pages.slice(-15);
  let bestStart = -1;
  let bestDensity = 0;

  for (let i = 0; i < lastPages.length; i++) {
    const page = lastPages[i];
    let entryCount = 0;
    for (const block of page.textBlocks) {
      if (isReferenceEntryStart(block.text.trim())) entryCount++;
    }
    if (entryCount > bestDensity) {
      bestDensity = entryCount;
      bestStart = i;
    }
  }

  if (bestDensity < 3) return [];
  return lastPages.slice(bestStart);
}

// ─── Build ref lines from rawItems ─────────────────────────────────

/**
 * Build position-aware lines from rawItems on reference pages.
 * Groups items with similar y coordinates into lines.
 */
function buildRefLines(refPages: PdfPageAnalysis[], analysis: Awaited<ReturnType<typeof analyzePdf>>): RefLine[] {
  const lines: RefLine[] = [];

  // Collect repeated texts from header/footer detection for filtering
  const repeatedTexts = new Set<string>();
  for (const page of analysis.pages) {
    for (const re of page.repeatedElements) {
      repeatedTexts.add(re.text);
    }
  }

  for (const page of refPages) {
    if (!page.rawItems || page.rawItems.length === 0) continue;

    const pageLines = groupItemsIntoLines(page.rawItems, page.pageNumber);

    // Skip header/footer lines
    for (const line of pageLines) {
      if (repeatedTexts.has(line.text.trim())) continue;
      lines.push(line);
    }
  }

  return lines;
}

/**
 * Group raw items into logical lines based on y-coordinate proximity.
 */
function groupItemsIntoLines(items: RawTextItem[], pageNumber: number): RefLine[] {
  // Sort by reading order: top-to-bottom (descending y), left-to-right (ascending x)
  const sorted = [...items]
    .filter(item => item.str.trim().length > 0)
    .sort((a, b) => {
      const ay = a.transform[5];
      const by = b.transform[5];
      const fontSize = Math.abs(a.transform[0]) || 12;
      if (Math.abs(ay - by) > fontSize * 0.3) return by - ay;
      return a.transform[4] - b.transform[4];
    });

  const lines: RefLine[] = [];
  let current: { parts: string[]; y: number; x: number; fontSize: number } | null = null;

  for (const item of sorted) {
    const fontSize = Math.abs(item.transform[0]) || Math.abs(item.transform[3]) || 12;
    const y = item.transform[5];
    const x = item.transform[4];

    if (!current || Math.abs(current.y - y) > fontSize * 0.3) {
      if (current && current.parts.join("").trim()) {
        lines.push({
          text: current.parts.join(" ").replace(/\s+/g, " ").trim(),
          pageNumber,
          y: current.y,
          x: current.x,
          fontSize: current.fontSize,
        });
      }
      current = { parts: [item.str], y, x, fontSize };
    } else {
      if (item.str) current.parts.push(item.str);
    }
  }

  if (current && current.parts.join("").trim()) {
    lines.push({
      text: current.parts.join(" ").replace(/\s+/g, " ").trim(),
      pageNumber,
      y: current.y,
      x: current.x,
      fontSize: current.fontSize,
    });
  }

  return lines;
}

// ─── Merge multi-line entries ───────────────────────────────────────

/**
 * Merge lines into reference entries using indentation detection.
 * Handles: hanging indent (flush-left first line + indented continuation), reverse indent (indented first line + flush-left continuation),
 * numbered entries ([1], 1., (1)), and cross-page continuations.
 */
function mergeLinesByIndentation(lines: RefLine[]): MergedEntry[] {
  if (lines.length === 0) return [];

  // Compute mode height (most common font size)
  const heightCounts = new Map<number, number>();
  for (const line of lines) {
    const rounded = Math.round(line.fontSize * 2) / 2;
    heightCounts.set(rounded, (heightCounts.get(rounded) ?? 0) + 1);
  }
  let modeHeight = 10;
  let maxCount = 0;
  for (const [h, c] of heightCounts) {
    if (c > maxCount) { maxCount = c; modeHeight = h; }
  }
  // Minimum threshold to avoid division issues
  const indentThreshold = Math.max(3, modeHeight * 0.8);

  // Compute mode x (most common left edge)
  const xCounts = new Map<number, number>();
  for (const line of lines) {
    const rounded = Math.round(line.x / 2) * 2;
    xCounts.set(rounded, (xCounts.get(rounded) ?? 0) + 1);
  }
  let modeX = 0;
  maxCount = 0;
  for (const [x, c] of xCounts) {
    if (c > maxCount) { maxCount = c; modeX = x; }
  }

  // Detect and handle columns (per-page, not global)
  const pageGroups = groupLinesByPage(lines);
  const allEntries: MergedEntry[] = [];

  for (const pageLines of pageGroups) {
    const columns = detectColumns(pageLines, modeHeight);
    for (const colLines of columns) {
      const entries = mergeColumn(colLines, modeX, indentThreshold);
      allEntries.push(...entries);
    }
  }

  // Sort by (page, -y) for reading order
  allEntries.sort((a, b) => {
    if (a.startPage !== b.startPage) return a.startPage - b.startPage;
    return b.startY - a.startY;
  });

  return allEntries;
}

/**
 * Group lines by page number, preserving order within each page.
 */
function groupLinesByPage(lines: RefLine[]): RefLine[][] {
  const map = new Map<number, RefLine[]>();
  for (const line of lines) {
    const arr = map.get(line.pageNumber) || [];
    arr.push(line);
    map.set(line.pageNumber, arr);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a - b)
    .map(([, lines]) => lines);
}

/**
 * Detect columns within a single page's lines using x-position histogram.
 */
function detectColumns(lines: RefLine[], modeHeight: number): RefLine[][] {
  if (lines.length < 10) return [lines];

  const xValues = lines.map(l => l.x);
  const minX = Math.min(...xValues);
  const maxX = Math.max(...xValues);
  const range = maxX - minX;
  if (range < modeHeight * 5) return [lines]; // Too narrow, single column

  // Build 20-bin histogram
  const bins = 20;
  const binWidth = range / bins;
  const histogram = new Array(bins).fill(0) as number[];
  for (const x of xValues) {
    const idx = Math.min(Math.floor((x - minX) / binWidth), bins - 1);
    histogram[idx]++;
  }

  // Find lowest point in middle region
  const mid = Math.floor(bins / 2);
  const searchRadius = Math.floor(bins * 0.3);
  let minBin = mid;
  let minVal = Infinity;
  for (let i = Math.max(0, mid - searchRadius); i <= Math.min(bins - 1, mid + searchRadius); i++) {
    if (histogram[i] < minVal) {
      minVal = histogram[i];
      minBin = i;
    }
  }

  const avg = xValues.length / bins;
  if (minVal < avg * 0.3 && minBin > 2 && minBin < bins - 2) {
    const gutterX = minX + (minBin + 0.5) * binWidth;
    const left = lines.filter(l => l.x < gutterX);
    const right = lines.filter(l => l.x >= gutterX);
    if (left.length > 3 && right.length > 3) {
      return [left, right];
    }
  }

  return [lines];
}

/**
 * Merge lines within a single column into reference entries.
 */
function mergeColumn(lines: RefLine[], modeX: number, indentThreshold: number): MergedEntry[] {
  const entries: MergedEntry[] = [];
  let current: { parts: string[]; startPage: number; startY: number; lineCount: number; x: number } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const prevLine = i > 0 ? lines[i - 1] : null;
    const isPageBreak = !!prevLine && line.pageNumber !== prevLine.pageNumber;

    if (isNewEntry(line, prevLine, modeX, indentThreshold, isPageBreak)) {
      if (current) {
        const text = joinWithHyphenHandling(current.parts);
        if (text.length > 20) {
          entries.push({
            text,
            startPage: current.startPage,
            startY: current.startY,
            lineCount: current.lineCount,
            confidence: 0.85,
          });
        }
      }
      current = {
        parts: [line.text],
        startPage: line.pageNumber,
        startY: line.y,
        lineCount: 1,
        x: line.x,
      };
    } else if (current) {
      current.parts.push(line.text);
      current.lineCount++;
    } else {
      current = {
        parts: [line.text],
        startPage: line.pageNumber,
        startY: line.y,
        lineCount: 1,
        x: line.x,
      };
    }
  }

  // Flush last entry
  if (current) {
    const text = joinWithHyphenHandling(current.parts);
    if (text.length > 20) {
      entries.push({
        text,
        startPage: current.startPage,
        startY: current.startY,
        lineCount: current.lineCount,
        confidence: 0.85,
      });
    }
  }

  return entries;
}

/**
 * Determine if a line starts a new reference entry.
 * Signals:
 *  1. Line starts with a reference number pattern ([1], 1., (1), 【1】)
 *  2. Cross-page with x aligned to modeX (flush-left = new entry)
 *  3. Previous line indented + current line flush-left (hanging indent break)
 *  4. Reverse indent: previous line flush-left + current line indented (Chinese-style first-line indent)
 */
function isNewEntry(
  line: RefLine,
  prevLine: RefLine | null,
  modeX: number,
  threshold: number,
  isPageBreak: boolean,
): boolean {
  // Signal 1: Numbered entry start
  if (isReferenceEntryStart(line.text)) return true;

  if (!prevLine) return true;

  // Signal 2: Cross-page continuation detection
  if (isPageBreak) {
    const currentFlush = Math.abs(line.x - modeX) < threshold;
    const currentIndented = line.x > modeX + threshold;
    // New entry if flush-left on new page; continuation if indented
    if (currentFlush && prevLine.x > modeX + threshold) return true;
    if (currentIndented) return false;
    return true;
  }

  // Signal 3: Hanging indent (Western style) — prev indented, current flush
  const prevIndented = prevLine.x > modeX + threshold;
  const currentFlush = Math.abs(line.x - modeX) < threshold;
  if (prevIndented && currentFlush) return true;

  // Signal 4: Reverse indent (Chinese style) — prev flush, current indented
  const prevFlush = Math.abs(prevLine.x - modeX) < threshold;
  const currentIndented = line.x > modeX + threshold;
  if (prevFlush && currentIndented) return true;

  return false;
}

/**
 * Join multi-line text with hyphen handling.
 * "trans-" + "former" → "transformer"
 */
function joinWithHyphenHandling(parts: string[]): string {
  let result = parts[0] || "";
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i];
    if (result.endsWith("-") && /[a-zA-Z]/.test(result[result.length - 2])) {
      result = result.slice(0, -1) + part;
    } else {
      result += " " + part;
    }
  }
  return result;
}

// ─── Helpers ────────────────────────────────────────────────────────

/**
 * Compute global body font size using median+mode approach.
 */
function computeGlobalBodyFontSize(pages: PdfPageAnalysis[]): number {
  const allSizes: number[] = [];
  for (const page of pages) {
    for (const block of page.textBlocks) {
      const rounded = Math.round(block.fontSize * 2) / 2;
      allSizes.push(rounded);
    }
  }
  if (allSizes.length === 0) return 10;

  allSizes.sort((a, b) => a - b);
  const mid = Math.floor(allSizes.length / 2);
  const median = allSizes.length % 2 !== 0
    ? allSizes[mid]
    : (allSizes[mid - 1] + allSizes[mid]) / 2;

  const upperBound = median * 1.5;
  const sizeCounts = new Map<number, number>();
  for (const s of allSizes) {
    if (s <= upperBound) sizeCounts.set(s, (sizeCounts.get(s) ?? 0) + 1);
  }

  let bestSize = 10;
  let bestCount = 0;
  for (const [size, count] of sizeCounts) {
    if (count > bestCount) { bestCount = count; bestSize = size; }
  }
  return bestSize;
}

/**
 * Fallback to pure-text extraction using filteredMarkdown.
 */
function fallbackToText(analysis: Awaited<ReturnType<typeof analyzePdf>>): RefExtractionResult {
  const fullText = analysis.filteredMarkdown || analysis.filteredText;
  if (!fullText || fullText.length < 100) {
    return { references: [], method: "text-fallback" };
  }

  const refs = textFallbackExtract(fullText);
  return {
    references: refs.map(r => ({
      text: r.text,
      startPage: 0,
      startY: 0,
      lineCount: 1,
      doi: r.doi,
      arxivId: r.arxivId,
      url: r.url,
      year: r.year,
      title: r.title,
      authors: r.authors,
      source: r.source,
      index: r.index,
      confidence: 0.6,
      method: "text-fallback" as const,
    })),
    method: "text-fallback",
  };
}
