/**
 * FormulaDetector — Detect mathematical formulas in PDF pages.
 *
 * Three-signal fusion approach:
 * Signal 1: Font name matching (Math, Symbol, CMMI, STIX Math, etc.)
 * Signal 2: Structure tree (tagged PDFs with Formula/Form role)
 * Signal 3: Unicode math symbol density (>15% in U+2200-U+22FF range)
 *
 * Fusion: Any 2 signals overlapping → high confidence (0.9)
 *         Only 1 signal → medium confidence (0.5–0.6)
 */

import type { PdfTextBlock, PdfFormula } from "../PdfIR";
import type { StructElement } from "../PdfStructAnalyzer";

// ─── Configuration ───────────────────────────────────────────────────

const MATH_FONT_PATTERNS = [
  /math/i,
  /symbol/i,
  /cmmi/i,
  /cmsy/i,
  /stix/i,
  /latin modern/i,
  /cambria math/i,
  /times new roman.*symbol/i,
  /^.+math.+$/,
];

const MATH_UNICODE_RANGES = [
  [0x2200, 0x22ff], // Mathematical Operators
  [0x2a00, 0x2aff], // Supplemental Mathematical Operators
  [0x27c0, 0x27ef], // Miscellaneous Mathematical Symbols-A
  [0x2980, 0x29ff], // Miscellaneous Mathematical Symbols-B
  [0x0300, 0x036f], // Combining Diacritical Marks (accents/superscripts)
  [0x2070, 0x209f], // Superscripts and Subscripts
  [0x0391, 0x03a9], // Greek Capital Letters
  [0x03b1, 0x03c9], // Greek Small Letters
];

const MATH_CHAR_DENSITY_THRESHOLD = 0.15; // 15% of chars must be math-related

// ─── Signal 1: Font name analysis ───────────────────────────────────

function isMathFont(fontName: string): boolean {
  return MATH_FONT_PATTERNS.some((p) => p.test(fontName));
}

interface FormulaCandidate {
  text: string;
  bbox: { x: number; y: number; width: number; height: number };
  pageNumber: number;
  fontSize: number;
  signal1Font: boolean;
  signal3Unicode: boolean;
  confidence: number;
}

// ─── Signal 3: Unicode math density ──────────────────────────────────

function mathCharDensity(text: string): number {
  if (text.length === 0) return 0;

  let mathCount = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    for (const [start, end] of MATH_UNICODE_RANGES) {
      if (code >= start && code <= end) {
        mathCount++;
        break;
      }
    }
  }

  return mathCount / text.length;
}

// ─── Detect formulas from text blocks ────────────────────────────────

/**
 * Detect formulas on a single page from text block analysis.
 */
function detectFromTextBlocks(
  blocks: PdfTextBlock[],
  pageNumber: number,
): FormulaCandidate[] {
  const candidates: FormulaCandidate[] = [];

  for (const block of blocks) {
    if (block.text.trim().length < 2) continue;

    const signal1 = isMathFont(block.fontName);
    const signal3 = mathCharDensity(block.text) >= MATH_CHAR_DENSITY_THRESHOLD;

    if (!signal1 && !signal3) continue;

    let confidence: number;
    if (signal1 && signal3) confidence = 0.9;
    else if (signal1) confidence = 0.6;
    else confidence = 0.5;

    // Determine if display or inline
    const _isDisplay = block.bbox.width > 200 || block.fontSize > 14;

    candidates.push({
      text: block.text,
      bbox: block.bbox,
      pageNumber,
      fontSize: block.fontSize,
      signal1Font: signal1,
      signal3Unicode: signal3,
      confidence,
    });
  }

  return candidates;
}

// ─── Signal 2: Structure tree ────────────────────────────────────────

/**
 * Extract formula regions from structure tree elements.
 */
function detectFromStructTree(
  elements: StructElement[],
): Array<{ pageNumber: number; bbox?: { x: number; y: number; width: number; height: number } }> {
  const formulas: Array<{ pageNumber: number; bbox?: { x: number; y: number; width: number; height: number } }> = [];

  for (const elem of elements) {
    const role = elem.role.toLowerCase();
    if (role === "formula" || role === "form" || role === "math") {
      formulas.push({
        pageNumber: elem.pageNumber,
        bbox: elem.bbox,
      });
    }

    // Recurse into children
    if (elem.children.length > 0) {
      formulas.push(...detectFromStructTree(elem.children));
    }
  }

  return formulas;
}

// ─── Merge signals ───────────────────────────────────────────────────

function mergeCandidates(
  textCandidates: FormulaCandidate[],
  structFormulas: Array<{ pageNumber: number; bbox?: { x: number; y: number; width: number; height: number } }>,
): PdfFormula[] {
  const formulas: PdfFormula[] = [];

  // Process text-based candidates
  for (const cand of textCandidates) {
    // Check if any struct tree formula overlaps
    const hasStructOverlap = structFormulas.some(
      (sf) =>
        sf.pageNumber === cand.pageNumber &&
        sf.bbox &&
        Math.abs(sf.bbox.x - cand.bbox.x) < 30 &&
        Math.abs(sf.bbox.y - cand.bbox.y) < 30,
    );

    const finalConfidence = hasStructOverlap ? 0.95 : cand.confidence;

    formulas.push({
      pageNumber: cand.pageNumber,
      bbox: cand.bbox,
      textRepresentation: cand.text,
      isDisplay: cand.bbox.width > 200 || cand.fontSize > 14,
      confidence: finalConfidence,
    });
  }

  // Add struct tree formulas that don't overlap with text candidates
  for (const sf of structFormulas) {
    if (!sf.bbox) continue;

    const hasTextOverlap = textCandidates.some(
      (tc) =>
        tc.pageNumber === sf.pageNumber &&
        Math.abs(tc.bbox.x - sf.bbox!.x) < 30 &&
        Math.abs(tc.bbox.y - sf.bbox!.y) < 30,
    );

    if (!hasTextOverlap) {
      formulas.push({
        pageNumber: sf.pageNumber,
        bbox: sf.bbox,
        textRepresentation: undefined,
        isDisplay: sf.bbox.width > 200,
        confidence: 0.9, // Structure tree is high confidence
      });
    }
  }

  return formulas;
}

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Detect mathematical formulas on a single page.
 *
 * @param blocks - Text blocks with coordinates
 * @param pageNumber - Page number (1-indexed)
 * @param structElements - Optional structure tree elements for tagged PDFs
 */
export function detectFormulas(
  blocks: PdfTextBlock[],
  pageNumber: number,
  structElements?: StructElement[],
): PdfFormula[] {
  // Signal 1 + Signal 3: text block analysis
  const textCandidates = detectFromTextBlocks(blocks, pageNumber);

  // Signal 2: structure tree
  const structFormulas = structElements
    ? detectFromStructTree(structElements)
    : [];

  // Merge
  return mergeCandidates(textCandidates, structFormulas);
}
