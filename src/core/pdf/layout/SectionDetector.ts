/**
 * SectionDetector — Identify section headings and figure captions in PDF pages.
 *
 * Uses two complementary signals:
 * 1. Font size analysis: text blocks significantly larger than body text are headings
 * 2. Pattern matching: regex for common academic section names and figure captions
 *
 * Output feeds into renderMarkdown() to produce ## / ### headers,
 * enabling paper-structure-parser.ts to split the document into named sections.
 */

import type { PdfTextBlock } from "../PdfIR";

// ─── Configuration ───────────────────────────────────────────────────

/** Minimum font size ratio (heading / body) to be considered a heading */
const HEADING_SIZE_RATIO = 1.2;
/** Minimum font size for a block to be a heading candidate (absolute) */
const MIN_HEADING_FONT_SIZE = 11;
/** Text blocks per page needed for reliable body font size estimation */
const MIN_BLOCKS_FOR_STATS = 4;

// ─── Section heading patterns (multilingual) ─────────────────────────

const SECTION_HEADING_PATTERNS: Array<{ pattern: RegExp; level: number }> = [
  // Major sections (## level)
  { pattern: /^(abstract|摘要|要旨)\s*$/i, level: 2 },
  { pattern: /^(introduction|引言|介绍|背景)\s*$/i, level: 2 },
  { pattern: /^(method(s|ology)?|approach|材料与方法|研究方法|实验方法|experimental(\s+setup)?|materials?\s+and\s+method)\s*$/i, level: 2 },
  { pattern: /^(result(s)?|finding(s)?|结果|实验结果|实验与分析)\s*$/i, level: 2 },
  { pattern: /^(discussion|分析|讨论|分析与讨论)\s*$/i, level: 2 },
  { pattern: /^(conclusion(s)?|总结|结论|结语|结论与展望|summary)\s*$/i, level: 2 },
  { pattern: /^(reference(s)?|bibliography|参考文献|引用文献)\s*$/i, level: 2 },
  { pattern: /^(acknowledge?ment(s)?|致谢|謝辞)\s*$/i, level: 2 },
  { pattern: /^(appendix|appendices|附录)\s*$/i, level: 2 },
  { pattern: /^(supplementary(\s+(material|information))?|补充材料)\s*$/i, level: 2 },
  // Numbered sections: "1. Introduction", "1.Introduction" (no space after dot)
  { pattern: /^\d+\.\s*[A-Z\u4e00-\u9fff]/, level: 2 },
  { pattern: /^\d+\.\d+[\.\s]*[A-Z\u4e00-\u9fff]/, level: 3 },
  // Parenthetical numbering: "(1) Introduction", "1) Introduction"
  { pattern: /^\(?\d+\)\s+[A-Z\u4e00-\u9fff]/, level: 2 },
  { pattern: /^\(?\d+\.\d+\)\s+[A-Z\u4e00-\u9fff]/, level: 3 },
  // Chinese section numbering patterns (e.g. 第一章, 一、)
  { pattern: /^第[一二三四五六七八九十百千\d]+[章节篇部部分]\s*/, level: 2 },
  { pattern: /^[一二三四五六七八九十]+[、.]\s*/, level: 2 },
  { pattern: /^（[一二三四五六七八九十\d]+）\s*/, level: 2 },
  // Common academic prefixes: PART, Chapter, CHAPTER
  { pattern: /^(part|chapter)\s+[IVXLCDM\d]+\s*/i, level: 2 },
  // Common prefixes with section names
  { pattern: /^(abstract|introduction|method(s|ology)?|result(s)?|discussion|conclusion|reference(s)?)\s/i, level: 2 },
];

// ─── Figure / table caption patterns ─────────────────────────────────

const FIGURE_CAPTION_PATTERNS: RegExp[] = [
  /^(fig\.?\s*\d+|figure\s*\d+|图\s*\d+)/i,
  /^(table\s*\d+|表\s*\d+)/i,
  /^(scheme\s*\d+|scheme\s)/i,
];

// ─── Public types ────────────────────────────────────────────────────

export type BlockRole = "heading" | "subheading" | "caption" | "body";

export interface DetectedHeading {
  blockIndex: number;
  text: string;
  level: number; // 2 = ##, 3 = ###
  confidence: number;
  matchedPattern?: string;
}

export interface DetectedCaption {
  blockIndex: number;
  text: string;
  captionType: "figure" | "table" | "scheme";
  number: string; // e.g. "1", "2a"
  confidence: number;
}

export interface SectionDetectionResult {
  headings: DetectedHeading[];
  captions: DetectedCaption[];
  /** Estimated body font size (mode of all block font sizes) */
  bodyFontSize: number;
}

// ─── Font size statistics ────────────────────────────────────────────

/**
 * Compute the mode (most frequent) font size from text blocks.
 * This represents the "body text" font size.
 */
function computeBodyFontSize(blocks: PdfTextBlock[]): number {
  if (blocks.length === 0) return 10;

  // Round to nearest 0.5pt for clustering
  const sizeCounts = new Map<number, number>();
  for (const b of blocks) {
    const rounded = Math.round(b.fontSize * 2) / 2;
    // Weight by text length — longer blocks should count more
    const weight = Math.max(1, Math.floor(b.text.length / 20));
    sizeCounts.set(rounded, (sizeCounts.get(rounded) || 0) + weight);
  }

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

// ─── Heading detection ───────────────────────────────────────────────

function detectHeading(
  block: PdfTextBlock,
  bodyFontSize: number,
): DetectedHeading | null {
  const text = block.text.trim();
  if (text.length < 2 || text.length > 200) return null;

  // Signal 1: Pattern match (high confidence)
  for (const { pattern, level } of SECTION_HEADING_PATTERNS) {
    if (pattern.test(text)) {
      return {
        blockIndex: -1, // caller fills this in
        text,
        level,
        confidence: 0.9,
        matchedPattern: pattern.source,
      };
    }
  }

  // Signal 2: Font size significantly larger than body
  if (block.fontSize >= bodyFontSize * HEADING_SIZE_RATIO &&
      block.fontSize >= MIN_HEADING_FONT_SIZE) {
    // Determine level by size ratio
    const ratio = block.fontSize / bodyFontSize;
    const level = ratio >= 1.8 ? 2 : 3;
    return {
      blockIndex: -1,
      text,
      level,
      confidence: Math.min(0.85, 0.5 + ratio * 0.1),
    };
  }

  // Signal 3: Bold font name + short text (common in some PDFs)
  const isBold = /bold|heavy|black/i.test(block.fontName);
  if (isBold && text.length < 80 && block.fontSize >= bodyFontSize * 1.05) {
    return {
      blockIndex: -1,
      text,
      level: 3,
      confidence: 0.6,
    };
  }

  return null;
}

// ─── Caption detection ───────────────────────────────────────────────

function detectCaption(block: PdfTextBlock): DetectedCaption | null {
  const text = block.text.trim();
  if (text.length < 3 || text.length > 500) return null;

  for (const pattern of FIGURE_CAPTION_PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      const raw = match[1].toLowerCase();
      let captionType: "figure" | "table" | "scheme" = "figure";
      if (raw.startsWith("table") || raw.startsWith("表")) captionType = "table";
      else if (raw.startsWith("scheme")) captionType = "scheme";

      // Extract number
      const numMatch = raw.match(/(\d+\w?)/);
      const number = numMatch ? numMatch[1] : "0";

      return {
        blockIndex: -1,
        text,
        captionType,
        number,
        confidence: 0.85,
      };
    }
  }

  return null;
}

// ─── Main API ────────────────────────────────────────────────────────

/**
 * Detect section headings and figure captions in a page's text blocks.
 *
 * @param blocks - Text blocks from a single page (already sorted)
 * @returns Detected headings, captions, and body font size
 */
export function detectSections(blocks: PdfTextBlock[]): SectionDetectionResult {
  const bodyFontSize = computeBodyFontSize(blocks);
  const headings: DetectedHeading[] = [];
  const captions: DetectedCaption[] = [];

  for (let i = 0; i < blocks.length; i++) {
    // Check for caption first (higher priority than heading)
    const caption = detectCaption(blocks[i]);
    if (caption) {
      caption.blockIndex = i;
      captions.push(caption);
      continue;
    }

    // Check for heading
    const heading = detectHeading(blocks[i], bodyFontSize);
    if (heading) {
      heading.blockIndex = i;
      headings.push(heading);
    }
  }

  return { headings, captions, bodyFontSize };
}

/**
 * Classify a single text block's role (for inline use in renderMarkdown).
 */
export function classifyBlock(
  block: PdfTextBlock,
  bodyFontSize: number,
): { role: BlockRole; level?: number; confidence: number } {
  const caption = detectCaption(block);
  if (caption) {
    return { role: "caption", confidence: caption.confidence };
  }

  const heading = detectHeading(block, bodyFontSize);
  if (heading) {
    const role = heading.level === 2 ? "heading" : "subheading";
    return { role, level: heading.level, confidence: heading.confidence };
  }

  return { role: "body", confidence: 1.0 };
}
