/**
 * SectionTreeBuilder — Build hierarchical section tree from PdfDocumentAnalysis.
 *
 * Consumes the structured IR (not flat Markdown) to produce a SectionTree
 * with real page numbers, heading levels, and full text content per section.
 *
 * Post-processing filters:
 * - Front-matter removal (title page blocks before first real section)
 * - False positive heading filtering (headings with no body text nearby)
 * - Orphan subsection handling (subsections without parent headings)
 */

import type { PdfDocumentAnalysis, PdfTextBlock, PdfPageAnalysis } from "./PdfIR";
import { classifyBlock, type BlockRole } from "./layout/SectionDetector";
import { analyzePdf } from "./PdfAnalyzerPipeline";

// ─── Types ────────────────────────────────────────────────────────

export interface SectionNode {
  /** Auto-generated or heading-derived ID */
  id: string;
  /** Original heading text (e.g. "2.1 Experimental Setup") */
  headingText: string;
  /** Markdown heading level: 2=##, 3=###, 4=#### */
  level: number;
  /** Classification confidence from SectionDetector (0-1) */
  confidence: number;
  /** Real page number (from PdfPageAnalysis.pageNumber) */
  startPage: number;
  endPage: number;
  /** Character count of text content */
  charCount: number;
  /** Full original text, no truncation */
  text: string;
  /** Child sections (deeper heading levels) */
  children: SectionNode[];
}

export interface SectionTree {
  itemId: number;
  title: string;
  authors: string;
  journal: string;
  year: string;
  doi: string;
  /** Full abstract text */
  abstract: string;
  /** Hierarchical section tree */
  sections: SectionNode[];
  totalPages: number;
  /** Build time in ms */
  parseTimeMs: number;
  /** Overall confidence (0-1) */
  confidence: number;
}

// ─── Internal types ────────────────────────────────────────────────

interface ClassifiedBlock {
  block: PdfTextBlock;
  pageNumber: number;
  role: BlockRole;
  level?: number;
  confidence: number;
}

// ─── Body font size estimation ────────────────────────────────────

/**
 * Compute global body font size using two-pass median+mode approach.
 * Mirrors PdfAnalyzerPipeline.computeGlobalBodyFontSize but standalone.
 */
function computeGlobalBodyFontSize(pages: PdfPageAnalysis[]): number {
  const allSizes: number[] = [];
  for (const page of pages) {
    for (const block of page.textBlocks) {
      const rounded = Math.round(block.fontSize * 2) / 2;
      const weight = Math.max(1, Math.floor(block.text.length / 20));
      for (let i = 0; i < weight; i++) {
        allSizes.push(rounded);
      }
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
  for (const page of pages) {
    for (const block of page.textBlocks) {
      const rounded = Math.round(block.fontSize * 2) / 2;
      if (rounded > upperBound) continue;
      const weight = Math.max(1, Math.floor(block.text.length / 20));
      sizeCounts.set(rounded, (sizeCounts.get(rounded) ?? 0) + weight);
    }
  }

  if (sizeCounts.size === 0) return median;

  let bestSize = 10;
  let bestCount = 0;
  for (const [size, count] of sizeCounts) {
    if (count > bestCount) {
      bestCount = count;
      bestSize = size;
    }
  }
  return bestSize;
}

// ─── Block classification ─────────────────────────────────────────

/**
 * Classify all text blocks across all pages.
 * Returns a flat list in reading order (page-first, then block order within page).
 */
function classifyAllBlocks(
  pages: PdfPageAnalysis[],
  bodyFontSize: number,
): ClassifiedBlock[] {
  const classified: ClassifiedBlock[] = [];

  for (const page of pages) {
    for (const block of page.textBlocks) {
      const trimmed = block.text.trim();
      if (!trimmed) continue;

      const { role, level, confidence } = classifyBlock(block, bodyFontSize);
      classified.push({
        block,
        pageNumber: page.pageNumber,
        role,
        level,
        confidence,
      });
    }
  }

  return classified;
}

// ─── Section node construction ───────────────────────────────────

/**
 * Build flat section list from classified blocks.
 * Each heading/subheading starts a new section; body text appends to current section.
 */
function buildFlatSections(blocks: ClassifiedBlock[]): SectionNode[] {
  const sections: SectionNode[] = [];
  let current: SectionNode | null = null;
  let sectionCounter = 0;

  function flushCurrent(): void {
    if (current) {
      // Keep sections even if text is empty (e.g. References, Acknowledgements)
      sections.push(current);
    }
    current = null;
  }

  function startNewSection(block: ClassifiedBlock): void {
    flushCurrent();
    current = {
      id: `sec-${sectionCounter++}`,
      headingText: block.block.text.trim(),
      level: block.level || 3,
      confidence: block.confidence,
      startPage: block.pageNumber,
      endPage: block.pageNumber,
      charCount: 0,
      text: "",
      children: [],
    };
  }

  for (const cb of blocks) {
    if (cb.role === "heading" || cb.role === "subheading") {
      startNewSection(cb);
    } else if (cb.role === "body") {
      if (current) {
        const cur = current as SectionNode;
        cur.text += (cur.text ? "\n" : "") + cb.block.text.trim();
        cur.charCount = cur.text.length;
        cur.endPage = cb.pageNumber;
      }
      // Body blocks before any heading are front-matter (handled later)
    }
    // caption: ignored — not part of section text
  }

  flushCurrent();
  return sections;
}

// ─── Post-processing filters ───────────────────────────────────────

/**
 * Extract abstract from flat sections.
 * Removes the abstract section from the list and returns it separately.
 */
function extractAbstract(sections: SectionNode[]): { abstract: string; remaining: SectionNode[] } {
  for (let i = 0; i < sections.length; i++) {
    const heading = sections[i].headingText.toLowerCase();
    if (/^abstract|^摘要|^要旨/.test(heading)) {
      const abstract = sections[i].text;
      return { abstract, remaining: [...sections.slice(0, i), ...sections.slice(i + 1)] };
    }
  }
  return { abstract: "", remaining: sections };
}

/**
 * Remove front-matter sections (title page blocks before first real section).
 * Front-matter detection: sections on page 1 with confidence < 0.85
 * that appear before any section matching standard academic headings.
 */
function removeFrontMatter(sections: SectionNode[]): SectionNode[] {
  const standardHeadingPattern = /^(abstract|introduction|method|result|discuss|conclusion|refer|background|related|preliminary|problem|approach|experiment|evaluat|supplementary|appendix|acknowledge)/i;
  let firstRealIndex = -1;

  for (let i = 0; i < sections.length; i++) {
    if (standardHeadingPattern.test(sections[i].headingText)) {
      firstRealIndex = i;
      break;
    }
  }

  // If no standard heading found, keep everything (non-standard paper)
  if (firstRealIndex === -1) return sections;

  // Remove low-confidence sections before the first real heading
  // But keep sections on page 1 that have high confidence (real headings)
  return sections.filter((sec, idx) => {
    if (idx >= firstRealIndex) return true;
    // Keep if high confidence heading (could be a real non-standard section)
    return sec.confidence >= 0.85 && sec.startPage > 1;
  });
}

/**
 * Filter false positive headings.
 * A heading is likely a false positive if:
 * - It has very little body text after it (< 50 chars within 2 pages)
 * - Multiple consecutive headings without body text between them
 */
function filterFalsePositives(sections: SectionNode[]): SectionNode[] {
  const filtered: SectionNode[] = [];

  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];

    // Check body text amount
    if (sec.charCount < 50) {
      // Keep well-known academic section headings even if empty (e.g. References, Acknowledgements)
      const knownPattern = /^(references|bibliography|acknowledge|appendix|supplementary|supplemental|declaration|conflict|data.availability|author.contributions|funding|ethics)/i;
      if (knownPattern.test(sec.headingText)) {
        filtered.push(sec);
        continue;
      }
      // Very short section — check if next section exists and is close
      if (i + 1 < sections.length) {
        const next = sections[i + 1];
        // If next section starts within 1 page and is also short, this might be
        // a multi-line heading (second line detected as separate heading)
        if (next.startPage - sec.endPage <= 1 && next.charCount < 50) {
          // Merge: keep next, skip this one (it's probably a continuation)
          // Actually skip both short consecutive headings — likely false positives
          continue;
        }
        // If next section has real content, this short section might be valid
        // (e.g., a "Theorem" section with just a statement)
        if (next.startPage - sec.endPage <= 0 && next.charCount > 200) {
          // This is likely a subsection label within body text
          filtered.push(sec);
          continue;
        }
      }
      // Truly isolated short heading with no following content
      continue;
    }

    filtered.push(sec);
  }

  return filtered;
}

// ─── Tree construction ────────────────────────────────────────────

/**
 * Build parent-child hierarchy from flat section list based on heading levels.
 * Orphan subsections (e.g., 2.1 without 2) are promoted to root level.
 */
function buildHierarchy(flatSections: SectionNode[]): SectionNode[] {
  if (flatSections.length === 0) return [];

  const roots: SectionNode[] = [];
  const stack: SectionNode[] = []; // ancestor chain

  for (const sec of flatSections) {
    // Pop stack until we find a parent with lower level number
    while (stack.length > 0 && stack[stack.length - 1].level >= sec.level) {
      stack.pop();
    }

    if (stack.length > 0) {
      // Add as child of current top of stack
      stack[stack.length - 1].children.push(sec);
    } else {
      // No parent — root level
      roots.push(sec);
    }

    stack.push(sec);
  }

  return roots;
}

/**
 * Merge adjacent body blocks within each section into paragraphs.
 * Joins body text that was split into separate blocks by PdfPageAnalyzer.
 * This is a no-op if text is already continuous — it only cleans up
 * excessive newlines from block boundaries.
 */
function mergeBodyParagraphs(tree: SectionNode[]): void {
  function cleanText(text: string): string {
    // Collapse 3+ newlines into 2 (paragraph break)
    return text.replace(/\n{3,}/g, "\n\n").trim();
  }

  function visit(node: SectionNode): void {
    node.text = cleanText(node.text);
    node.charCount = node.text.length;
    for (const child of node.children) {
      visit(child);
    }
  }

  for (const root of tree) {
    visit(root);
  }
}

// ─── Metadata extraction ──────────────────────────────────────────

function formatCreators(item: any): string {
  const creators = item.getCreators?.() ?? [];
  if (creators.length === 0) return "";
  return creators.map((c: any) => {
    const last = c.lastName || "";
    const first = c.firstName || "";
    return first ? `${last}, ${first}` : last;
  }).join("; ");
}

function extractMetadata(itemId: number): Pick<SectionTree, "title" | "authors" | "journal" | "year" | "doi"> {
  try {
    const item = Zotero.Items.get(itemId);
    if (!item) return { title: "", authors: "", journal: "", year: "", doi: "" };
    return {
      title: item.getField("title") || "",
      authors: formatCreators(item),
      journal: item.getField("publicationTitle") || "",
      year: item.getField("date") || "",
      doi: item.getField("DOI") || "",
    };
  } catch {
    return { title: "", authors: "", journal: "", year: "", doi: "" };
  }
}

// ─── Main API ────────────────────────────────────────────────────

/**
 * Build a SectionTree from a Zotero item's PDF attachment.
 *
 * @param itemId - Zotero parent item ID
 * @returns SectionTree with hierarchical sections and full text
 */
export async function buildSectionTree(itemId: number): Promise<SectionTree> {
  const startTime = Date.now();

  // Run the full PDF analysis pipeline
  const analysis = await analyzePdf(itemId, { maxPages: 100 });

  if (analysis.totalPages === 0 || analysis.pages.length === 0) {
    return {
      itemId,
      ...extractMetadata(itemId),
      abstract: "",
      sections: [],
      totalPages: 0,
      parseTimeMs: Date.now() - startTime,
      confidence: 0,
    };
  }

  // Compute global body font size
  const bodyFontSize = computeGlobalBodyFontSize(analysis.pages);

  // Classify all blocks
  const classified = classifyAllBlocks(analysis.pages, bodyFontSize);

  // Build flat section list
  let flatSections = buildFlatSections(classified);

  // Post-processing pipeline
  flatSections = removeFrontMatter(flatSections);
  flatSections = filterFalsePositives(flatSections);

  // Extract abstract separately
  const { abstract, remaining } = extractAbstract(flatSections);

  // Build hierarchy
  const sections = buildHierarchy(remaining);

  // Clean up paragraph breaks
  mergeBodyParagraphs(sections);

  // Compute confidence
  const totalSections = sections.length;
  const avgConfidence = totalSections > 0
    ? sections.reduce((sum, s) => sum + s.confidence, 0) / totalSections
    : 0;

  return {
    itemId,
    ...extractMetadata(itemId),
    abstract,
    sections,
    totalPages: analysis.totalPages,
    parseTimeMs: Date.now() - startTime,
    confidence: Math.min(1, avgConfidence * (analysis.confidence ?? 0.8)),
  };
}

// ─── Section lookup helpers ───────────────────────────────────────

/**
 * Find a section by heading text (fuzzy match, case-insensitive).
 * Searches recursively through the tree.
 */
export function findSectionByHeading(
  tree: SectionTree,
  headingText: string,
): SectionNode | null {
  const normalized = headingText.toLowerCase().trim();

  function search(nodes: SectionNode[]): SectionNode | null {
    // Pass 1: exact match
    for (const node of nodes) {
      if (node.headingText.toLowerCase().trim() === normalized) {
        return node;
      }
      const found = search(node.children);
      if (found) return found;
    }
    // Pass 2: heading text contains query (e.g. "2. Methods" contains "Methods")
    // But NOT query contains heading (prevents "Methods" matching "2.1 Comparison Methods")
    let bestMatch: SectionNode | null = null;
    let bestScore = 0;
    for (const node of nodes) {
      const nodeText = node.headingText.toLowerCase().trim();
      if (nodeText.includes(normalized)) {
        // Prefer shorter headings (more specific match)
        const score = normalized.length / nodeText.length;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = node;
        }
      }
      const childMatch = searchChildren(node.children, normalized);
      if (childMatch && (!bestMatch || childMatch.score > bestScore)) {
        bestScore = childMatch.score;
        bestMatch = childMatch.node;
      }
    }
    return bestMatch;
  }

  function searchChildren(nodes: SectionNode[], query: string): { node: SectionNode; score: number } | null {
    let best: { node: SectionNode; score: number } | null = null;
    for (const node of nodes) {
      const nodeText = node.headingText.toLowerCase().trim();
      if (nodeText.includes(query)) {
        const score = query.length / nodeText.length;
        if (!best || score > best.score) {
          best = { node, score };
        }
      }
      const childMatch = searchChildren(node.children, query);
      if (childMatch && (!best || childMatch.score > best.score)) {
        best = childMatch;
      }
    }
    return best;
  }

  return search(tree.sections);
}

/**
 * Build a compact section index string for injection into AI context.
 * Format: "## Heading (p.N-M, X chars)"
 */
export function buildSectionIndex(tree: SectionTree): string {
  const parts: string[] = [];

  function visit(nodes: SectionNode[], indent: string): void {
    for (const node of nodes) {
      const hashes = indent + "#".repeat(node.level);
      const pageRange = node.startPage === node.endPage
        ? `p.${node.startPage}`
        : `p.${node.startPage}-${node.endPage}`;
      const charInfo = node.charCount > 1000
        ? `${(node.charCount / 1000).toFixed(1)}K chars`
        : `${node.charCount} chars`;
      parts.push(`${hashes} ${node.headingText} (${pageRange}, ${charInfo})`);
      visit(node.children, indent);
    }
  }

  visit(tree.sections, "");
  return parts.join("\n");
}

/**
 * List all section headings in the tree (for error messages when AI picks a wrong heading).
 */
export function listAllHeadings(sections: SectionNode[], indent = ""): string {
  const lines: string[] = [];
  for (const node of sections) {
    lines.push(`${indent}- ${node.headingText}`);
    if (node.children.length > 0) {
      lines.push(listAllHeadings(node.children, indent + "  "));
    }
  }
  return lines.join("\n");
}
